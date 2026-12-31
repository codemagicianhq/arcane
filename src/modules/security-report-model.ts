/** Private, display-only projection. Never consumed by the public ledger or readiness. */
import { createHash } from "node:crypto";
import type { LedgerRecord } from "./security-ledger.js";
import type { Checked } from "./security-review-check.js";
import { scanLines } from "./security-text.js";

export const severities = ["critical", "high", "medium", "low"] as const;

export const categories = [
  "A01 Access control", "A02 Cryptography", "A03 Injection", "A04 Design", "A05 Configuration",
  "A06 Components", "A07 Authentication", "A08 Integrity", "A09 Logging", "A10 Server-side requests",
  "Prompt injection", "Output handling", "Excessive authority", "Secrets in context", "Tool exposure", "Tool trust",
];

export function requireReport(ok: unknown): asserts ok {
  if (!ok) throw new Error("Invalid or unsafe private report");
}
export const digest = (text: string) => createHash("sha256").update(text).digest("hex");

function object(value: unknown, fields?: string[]) {
  requireReport(value && typeof value === "object" && !Array.isArray(value));
  if (fields) requireReport(Object.keys(value).every(key => fields.includes(key)));
  return value as Record<string, unknown>;
}

function list(value: unknown, max = 1000) {
  requireReport(Array.isArray(value) && value.length <= max);
  return value as unknown[];
}
function choice<T extends string>(value: unknown, values: readonly T[]): T {
  const match = values.find(v => v === value);
  requireReport(match);
  return match;
}

// Only accept concise, operator-supplied observations. Never copy a prompt, source or log.
function prose(value: unknown, max = 800): string {
  requireReport(typeof value === "string" && value.trim() && value.length <= max);
  const line = value.normalize("NFKC").trim();
  requireReport(!/[\p{Cc}\p{Cf}]|(?:^|[\s("'=])(?:\/|~\/|\.\.\/)|\\|:\/\/|[\w.+-]+@[\w.-]+|(?:bearer|password|secret|token|api[ _-]?key)\s*[:=]\s*\S|bearer\s+\S{6,}/iu.test(line));
  requireReport(!scanLines("note", line).length);
  return line;
}

export function auditInput(value: unknown) {
  const input = object(value, ["scope", "verdict", "findings", "checks", "boundary", "coverage", "dependencies", "secrets", "verification", "binding", "target"]);
  const scope = choice(input.scope, ["focused", "full"] as const);
  const stated = choice(input.verdict, ["pass", "fail", "incomplete"] as const);
  const counts = { critical: 0, high: 0, medium: 0, low: 0 };
  const findings = list(input.findings, 100).map(item => {
    const f = object(item, ["severity", "title", "impact", "evidence", "fix", "verification"]);
    const severity = choice(f.severity, severities);
    counts[severity]++;
    const title = prose(f.title, 160);
    const evidence = prose(f.evidence);
    return {
      id: "F-" + digest(JSON.stringify([title, evidence])).slice(0, 10), severity, title,
      impact: prose(f.impact), evidence, fix: prose(f.fix), verification: prose(f.verification),
    };
  });
  requireReport(new Set(findings.map(f => f.id)).size === findings.length);
  const checks = list(input.checks, categories.length).map(item => {
    const row = object(item, ["area", "status", "note"]);
    return { area: choice(row.area, categories), status: choice(row.status, ["pass", "fail", "incomplete", "n/a"] as const), note: prose(row.note) };
  });
  requireReport(new Set(checks.map(c => c.area)).size === checks.length);
  const gap = stated === "incomplete" || checks.length !== categories.length || checks.some(c => c.status === "incomplete")
    || (checks.some(c => c.status === "fail") && !findings.length);
  const verdict = counts.critical || counts.high || stated === "fail" ? "fail"
    : gap ? "incomplete" : "pass";
  return {
    scope, verdict, counts, findings, checks, gap, target: input.target === undefined ? undefined : prose(input.target, 120),
    boundary: prose(input.boundary), coverage: prose(input.coverage),
    dependencies: prose(input.dependencies), secrets: prose(input.secrets), verification: prose(input.verification),
  } as const;
}

/** Validate reviewer observations independently of the public findings. Never copy the raw answer. */
export function reviewEvidence(value: unknown, checked: Checked) {
  const { base, head, actions, ...notes } = object(value, [
    "base", "head", "boundary", "coverage", "dependencies", "secrets", "verification", "checks", "actions",
  ]);
  requireReport(typeof base === "string" && /^[a-f0-9]{40}$/.test(base));
  requireReport(typeof head === "string" && /^[a-f0-9]{40}$/.test(head));
  const steps = list(actions, 50);
  requireReport(steps.length === checked.findings.length);
  const findings = checked.findings.map(({ title, severity, path, line }, i) => ({
    ...object(steps[i], ["impact", "fix", "verification"]), title, severity, evidence: path + " line " + line,
  }));
  const input = { ...notes, scope: checked.scope, verdict: checked.verdict, findings };
  const audit = auditInput(input);
  requireReport(audit.checks.length === categories.length);
  requireReport(!audit.checks.some(c => c.status === "fail") || findings.length > 0);
  return { base, head, input, gap: audit.gap };
}

type Audit = ReturnType<typeof auditInput>;
export function matchingDetails(input: unknown, record: LedgerRecord) {
  requireReport(object(input).binding === record.binding);
  const review = auditInput(input);
  // A checked incomplete answer can also contain a blocking finding. Preserve both facts.
  const incomplete = record.verdict === "incomplete" && object(input).verdict === "incomplete" && review.gap;
  requireReport(review.scope === record.scope && (review.verdict === record.verdict || incomplete)
    && severities.every(s => review.counts[s] === record.counts[s]));
  return review;
}

function number(value: unknown) {
  requireReport(Number.isSafeInteger(value) && Number(value) >= 0);
  return Number(value);
}

/** Project only the evidence for this exact revision. Never embed checkout paths or source lines. */
export function scanEvidence(value: unknown, record: Pick<LedgerRecord, "binding" | "base" | "head" | "ci_definition">, repository: string) {
  const raw = object(value);
  const { checked_at, feed_at, roots, tools, blockers, changed, ...context } = raw;
  requireReport(digest(JSON.stringify(context)) === record.binding && context.repository === digest(JSON.stringify(repository))
    && context.base === record.base && context.head === record.head && typeof context.branch === "string");
  let withheld = 0;
  function safeDetail(item: unknown, limit: number) {
    try { return prose(item, limit); } catch {
      withheld++;
      return "Withheld";
    }
  }
  const flags = list(context.findings).map(item => {
    const f = object(item);
    return { kind: choice(f.kind, ["code", "secret"]), rule: safeDetail(f.id, 100), file: safeDetail(f.file, 400), line: number(f.line) };
  });
  const advisories = list(context.advisories).flatMap(item => list(object(item).hits).map(hit => {
    const h = object(hit);
    return {
      id: safeDetail(h.id, 100), name: safeDetail(h.name, 220), version: safeDetail(h.version, 100), severity: safeDetail(h.severity, 40),
      scope: safeDetail(h.scope, 80), fixed: h.fixed == null ? "Unknown" : safeDetail(h.fixed, 100),
    };
  }));
  return {
    branch: context.branch,
    scan: {
      checked: prose(checked_at, 32), feed: feed_at ? prose(feed_at, 32) : null,
      files: list(changed, 100000).length, tools: list(tools).length,
      ci: record.ci_definition,
      blockers: list(blockers).filter(b => b !== "review-required" && b !== "ci-approval-required")
        .map(b => prose(b, 100)).concat(record.ci_definition === "unapproved" ? ["ci-approval-required"] : []),
      roots: list(roots).map(item => {
        const root = object(item);
        return { status: prose(root.status, 64), packages: number(root.packages) };
      }),
      flags, advisories, withheld,
    },
  };
}

export interface Report {
  schema: 1;
  id: string;
  time: string;
  head: string;
  base?: string;
  pr?: number;
  binding?: string;
  scope: LedgerRecord["scope"];
  verdict: LedgerRecord["verdict"];
  reason?: LedgerRecord["override_reason"];
  counts: LedgerRecord["counts"];
  reviewer?: LedgerRecord["reviewer_tool"];
  model?: string;
  scan?: ReturnType<typeof scanEvidence>["scan"];
  audit?: Audit;
}
