import { securitySummary, summaryLine } from "../src/modules/security-report-summary.js";
import { afterEach, beforeEach, expect, it } from "vitest";
import { chmod, mkdir, readFile, readdir, stat, symlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { createFixtureDir, removeFixtureDir, runGit } from "./helpers/git-fixture.js";
import { viewReport } from "../src/commands/security-report.js";
import { auditInput, categories, digest, matchingDetails, scanEvidence, type Report } from "../src/modules/security-report-model.js";
import { history, location, publishReport } from "../src/modules/security-report-store.js";
import { comparison, renderReport } from "../src/modules/security-report-view.js";
import type { LedgerRecord } from "../src/modules/security-ledger.js";

const note = "Checked the synthetic fixture.";
const full = {
  scope: "focused", verdict: "pass", boundary: "Local files enter a parser.", coverage: note,
  dependencies: "One audited root.", secrets: "No matches.", verification: note,
  checks: categories.map(area => ({ area, status: "pass", note })), findings: [],
};
const finding = { severity: "medium", title: "Missing limit", evidence: "reader.ts line 4", impact: "Excess work", fix: "Limit input.", verification: "Test the limit." };
const audit = auditInput(full);
const data = {
  time: "2026-01-01T00:00:00.000Z", head: "a".repeat(40), scope: audit.scope, counts: audit.counts, verdict: audit.verdict, audit,
};
const sample: Report = { ...data, id: "sample", schema: 1 };

let tmp: string;
let repo: string;
let store: string;
beforeEach(async () => {
  tmp = await createFixtureDir("security-report");
  repo = join(tmp, "repo");
  store = join(tmp, "private");
  await mkdir(repo);
  runGit(repo, ["init", "-qb", "main"]);
  runGit(repo, ["-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "--allow-empty", "-qm", "base"]);
});
afterEach(async () => { await removeFixtureDir(tmp); });

it("saves every severity with evidence, stable IDs, accessible offline details and plain Markdown", async () => {
  const save = join(tmp, "audit.json");
  const findings = ["high", "medium", "low", "critical"].map(severity => ({ ...finding, severity, title: severity + " <unsafe>" }));
  await writeFile(save, JSON.stringify({ ...full, findings }), { mode: 0o600 });
  const result = await viewReport(repo, { store, save });
  expect(result.message).toContain("fail");
  const html = await readFile(result.file!, "utf8");
  const folder = dirname(result.file!);
  const markdown = await readFile(join(folder, "report.md"), "utf8");
  expect(html).toContain("default-src 'none'");
  expect(html).not.toMatch(/<unsafe>|<script|https?:|<link /);
  expect(html).toContain("&lt;unsafe&gt;");
  expect(markdown).not.toContain("<unsafe>");
  for (const line of ["Impact", "Coverage", "AI and agent risks", "A10 Server-side requests", "How to verify",
    "Fix all high", "Fix all medium", "Fix all low", "Fix all critical", "F-"]) {
    expect(html).toContain(line);
    expect(markdown).toContain(line);
  }
  expect((await viewReport(repo, { store })).file).toBe(result.file);
  expect((await viewReport(repo, { store, compare: true })).message).toContain("Unknown");
  const index = await viewReport(repo, { store, history: true });
  expect(await readFile(index.file!, "utf8")).toContain("Standalone review");
  if (process.getuid) {
    expect((await stat(result.file!)).mode & 0o077).toBe(0);
    expect((await stat(folder)).mode & 0o077).toBe(0);
  }
});

it("retains known findings on incomplete coverage and never upgrades an incomplete assessment", () => {
  const partial = auditInput({ ...full, checks: [], findings: [finding] });
  expect(partial.verdict).toBe("incomplete");
  expect(partial.counts.medium).toBe(1);
  expect(auditInput({ ...full, verdict: "incomplete" }).verdict).toBe("incomplete");
  expect(auditInput({ ...full, checks: [], findings: [{ ...finding, severity: "high" }] }).verdict).toBe("fail");
  expect(auditInput(full).verdict).toBe("pass");
  const failed = auditInput({ ...full, checks: [], findings: [{ ...finding, severity: "high" }] });
  expect(renderReport({ ...sample, audit: failed, counts: failed.counts, verdict: failed.verdict }, []).html)
    .toContain("Failed · checks outstanding");
  const { markdown } = renderReport({ ...sample, audit: partial, verdict: partial.verdict, counts: partial.counts }, []);
  expect(markdown).toContain("Unknown");
  expect(markdown).toContain(finding.fix);
});

it("rejects extra model data, unsafe text, malformed and duplicate entries", () => {
  for (const input of [{ prompt: "no" }, { secrets: "Bearer " + "x".repeat(28) }, { coverage: "/home/person/report" },
    { boundary: "https://example.invalid" }, { scope: "arbitrary" }, { checks: [full.checks[0], full.checks[0]] },
    { findings: [finding, finding] }, { findings: [{ ...finding, severity: "unknown" }] }, { verdict: "overridden" }]) {
    expect(() => auditInput({ ...full, ...input })).toThrow();
  }
});

it("requires detail to match the protected decision", () => {
  const binding = "b".repeat(64);
  const record = { binding, scope: "focused", counts: audit.counts, verdict: "pass" } as LedgerRecord;
  expect(matchingDetails({ ...full, binding }, record)).toEqual(audit);
  expect(() => matchingDetails({ ...full, binding, findings: [finding] }, record)).toThrow();
  expect(() => matchingDetails({ ...full, binding: "other" }, record)).toThrow();
});

it("isolates repositories and branches, looks up PRs and preserves the failed event after an exception", async () => {
  const { dir } = await location(repo, { store });
  const first = { ...data, pr: 7, binding: "b".repeat(64), verdict: "fail" as const, counts: { ...data.counts, high: 1 }, audit: undefined };
  const original = await publishReport(dir, first);
  const next = await publishReport(dir, { ...first, time: "2026-01-02T00:00:00.000Z", verdict: "overridden", reason: "false-positive" });
  const current = await viewReport(repo, { store, pr: "7", compare: true });
  expect(current.file).toBe(next);
  expect(current.message).toContain("High 0");
  expect(await readFile(next, "utf8")).toContain("false-positive");
  expect(await readFile(next, "utf8")).not.toContain("Fix all high");
  expect(await readFile(original, "utf8")).toContain("Failed");
  expect((await history(dir)).records).toHaveLength(2);
  for (const opts of [{ pr: "8" }, { branch: "../unrelated" }, { repository: "other" }]) {
    expect((await viewReport(repo, { store, ...opts })).file).toBeUndefined();
  }
  expect(comparison(sample, [{ ...sample, scope: "full" }])).toContain("Unknown");
  expect(comparison(sample, [{ ...sample, verdict: "incomplete" }])).toContain("Unknown");
});

it("refuses in-tree destinations, redirects, permissive folders and altered history", async () => {
  await expect(location(repo, { store: join(repo, "out") })).rejects.toThrow();
  await expect(location(repo, { store: "relative" })).rejects.toThrow();
  await symlink(tmp, store, "junction");
  await expect(location(repo, { store })).rejects.toThrow();
  if (process.getuid) {
    const unsafe = join(tmp, "exposed");
    await mkdir(unsafe);
    await chmod(unsafe, 0o755);
    await expect(location(repo, { store: unsafe })).rejects.toThrow();
  }
  const { dir } = await location(repo, { home: tmp });
  const file = await publishReport(dir, data);
  await writeFile(join(dirname(file), "report.json"), "{}");
  expect((await history(dir)).skipped).toBe(1);
  await publishReport(dir, data);
  expect((await history(dir)).records).toHaveLength(1);
  expect(await readFile(join(dir, "index.html"), "utf8")).toContain("Incomplete history");
});

it("keeps concurrent snapshots distinct and rebuilds an index", async () => {
  const { dir } = await location(repo, { store });
  const files = await Promise.all([publishReport(dir, data), publishReport(dir, data)]);
  expect(new Set(files).size).toBe(2);
  expect((await readdir(dir)).filter(name => name !== "index.html")).toHaveLength(2);
  const index = await readFile(join(dir, "index.html"), "utf8");
  expect(index.match(/<article>/g)).toHaveLength(2);
});


it("withholds unsafe scanner locations and reports the CI decision without losing the scan", () => {
  const context = {
    repository: digest(JSON.stringify("fixture")), branch: "topic", base: sample.head, head: sample.head,
    findings: [{ kind: "code", id: "test", file: "someone@example.invalid", line: 4 }],
    advisories: [{ hits: [{ id: "sample", severity: "low", scope: "development", name: "test", version: "1.0.0", fixed: null }] }],
  };
  const record = { ...sample, binding: digest(JSON.stringify(context)), base: sample.head, ci_definition: "unapproved" } as unknown as LedgerRecord;
  const evidence = { ...context, changed: [], checked_at: data.time, roots: [], tools: [{ status: "failed" }], blockers: ["ci-approval-required"] };
  const { scan } = scanEvidence(evidence, record, "fixture");
  expect(scan.flags[0].file).toBe("Withheld");
  expect(scan.withheld).toBe(1);
  expect(scan.blockers).toEqual(["ci-approval-required"]);
  expect(scanEvidence(evidence, { ...record, ci_definition: "approved" }, "fixture").scan.blockers).toEqual([]);
  expect(() => scanEvidence({ ...evidence, branch: "other" }, record, "fixture")).toThrow();
  const view = renderReport({ ...sample, scan }, []);
  expect(view.markdown).toContain("fixed version Unknown");
  expect(view.markdown).toContain("MCP scan records 1");
  expect(view.html).not.toContain("someone@example.invalid");
});

it("compares only an identified matching target and preserves unavailable coverage", () => {
  const r = { ...sample, audit: auditInput({ ...full, target: "reader" }) };
  expect(comparison(r, [r])).toContain("High 0");
  expect(comparison(r, [sample])).toContain("Unknown");
  expect(comparison(r, [{ ...r, audit: auditInput({ ...full, target: "writer" }) }])).toContain("Unknown");
  expect(comparison(r, [r], 1)).toContain("Unknown");
  expect(comparison(r, [{ ...r, verdict: "incomplete" }])).toContain("Unknown");
});

it("refuses in-checkout input, redirected input and a store whose reports child is the checkout", async () => {
  const inside = join(repo, "notes.json");
  await writeFile(inside, JSON.stringify(full), { mode: 0o600 });
  const indirect = join(tmp, "alias");
  await symlink(repo, indirect, "junction");
  for (const save of [inside, join(indirect, "notes.json")]) {
    await expect(viewReport(repo, { store, save })).rejects.toThrow();
  }
  const nested = join(tmp, "reports");
  await mkdir(nested, { mode: 0o700 });
  runGit(nested, ["clone", "-q", repo, "."]);
  await expect(location(nested, { store: tmp })).rejects.toThrow();
  expect(await readdir(nested)).toEqual([".git"]);
});

it("leads with independent blockers even for a passing reviewer", () => {
  const scan = { checked: data.time, feed: null, files: 2, tools: 0, roots: [], advisories: [], flags: [], withheld: 0,
    blockers: ["blocking-advisory", "secret", "ci-approval-required", "missing-or-stale-feed"], ci: "unapproved" as const };
  const rendered = renderReport({ ...sample, scan }, []);
  for (const output of [rendered.html, rendered.markdown]) {
    expect(output).toContain("Blocked · reviewer decision · Passed");
    expect(output).toContain("Update affected versions");
    expect(output).toContain("rotate any confirmed credential");
    expect(output).toContain("maintainer approval");
    expect(output).toContain("approved advisory snapshot");
  }
});

it("shows the same target on earlier revisions but never a different one on the same revision", () => {
  const entry = { ...sample, audit: auditInput({ ...full, target: "reader" }) };
  const previous = { ...entry, head: "b".repeat(40) };
  const other = { ...entry, time: "2025-01-01T12:00:00Z", audit: auditInput({ ...full, target: "other" }) };
  const report = renderReport(entry, [other, previous]);
  expect(report.html).not.toContain(other.time);
  expect(report.html).toContain(previous.head.slice(0, 10));
});

function dated(day: number, changes: Partial<Report> = {}): Report {
  const time = new Date(Date.UTC(2025, 0, day)).toISOString();
  return { ...sample, audit: { ...audit, target: "Example" }, ...changes, time, id: Date.parse(time) + "-sample" };
}

it("keeps earlier findings through incomplete reviews without combining unrelated counts", () => {
  const high = dated(1, { verdict: "fail", counts: { ...audit.counts, high: 2 } });
  const partial = dated(2, { verdict: "incomplete", counts: { ...audit.counts, medium: 1 } });
  const result = summaryLine([partial, high], sample.head, 0);
  expect(result).toContain("High 2 · Medium 0");
  expect(result).toContain("Other reviews to check 1");
  expect(result).toContain("Coverage incomplete");
  expect(result).toContain("Earlier review 2025-01-01");
  expect(result).not.toContain("Fix all");
  expect(summaryLine([dated(3), partial, high], sample.head, 0)).toBe("");
  const reverted = summaryLine([dated(3, { head: "b".repeat(40) }), high], sample.head, 0);
  expect(reverted).toContain("High 2");
  expect(reverted).toContain("Different revision");
  for (const other of [dated(3, { scope: "full" }), dated(3, { audit }), dated(3, { audit: { ...audit, target: "Elsewhere" } })]) {
    expect(summaryLine([other, high], sample.head, 0)).toContain("High 2");
  }
});

function pullRequest() {
  return {
    pr: 13, binding: "b".repeat(64), model: "configured", audit: undefined,
    scan: { checked: data.time, feed: null, files: 1, tools: 0, roots: [], advisories: [], flags: [],
      withheld: 0, blockers: [], ci: "unchanged" as const },
  };
}

it("clears a pending CI decision only with a matching explicit approval and no other blockers", () => {
  const pr = pullRequest();
  const pending = dated(1, { ...pr, verdict: "fail", counts: { ...audit.counts, high: 1 },
    scan: { ...pr.scan, blockers: ["ci-approval-required"], ci: "unapproved" } });
  const approved = dated(2, { ...pr, verdict: "overridden", counts: pending.counts, scan: { ...pr.scan, ci: "approved" } });
  const result = summaryLine([approved, pending], sample.head, 0);
  expect(result).toContain("Exception recorded");
  expect(result).not.toMatch(/Failed|Scanner blockers|Other reviews/);
  for (const other of [{ ...approved, scan: pr.scan }, { ...approved, binding: "c".repeat(64) }]) {
    expect(summaryLine([other, pending], sample.head, 0)).toContain("Scanner blockers 1");
  }
  const secret = { ...pending, scan: { ...pending.scan!, blockers: ["ci-approval-required", "secret"] } };
  expect(summaryLine([approved, secret], sample.head, 0)).toContain("Scanner blockers 2");
  expect(summaryLine([approved, { ...pending, verdict: "incomplete" }], sample.head, 0)).toContain("Coverage incomplete");
});

it("keeps older findings superseded after an exception for the newer complete review", () => {
  const pr = pullRequest();
  const earlier = dated(1, { ...pr, verdict: "fail", counts: { ...audit.counts, high: 2 } });
  const newer = dated(2, { ...pr, verdict: "fail", counts: { ...audit.counts, high: 1 } });
  const exception = dated(3, { ...pr, verdict: "overridden", counts: newer.counts });
  const line = summaryLine([exception, newer, earlier], sample.head, 0);
  expect(line).toContain("Exception recorded · Critical 0 · High 1");
  expect(line).not.toMatch(/Failed|High 2|Other reviews/);
  expect(summaryLine([exception, earlier], sample.head, 0)).toContain("High 2");
});

it("treats exceptions as binding-specific and keeps reviewer counts separate from scan blockers", () => {
  const pr = pullRequest();
  const failed = dated(1, { ...pr, verdict: "fail", counts: { ...audit.counts, high: 1 } });
  const exception = dated(2, { ...pr, verdict: "overridden", counts: failed.counts });
  expect(summaryLine([exception, failed], sample.head, 0)).toContain("Exception recorded");
  expect(summaryLine([exception, failed], sample.head, 0)).not.toContain("Other reviews");
  const partial = dated(1, { ...pr, verdict: "incomplete", counts: failed.counts });
  expect(summaryLine([exception, partial], sample.head, 0)).toContain("Coverage incomplete");
  expect(summaryLine([{ ...exception, counts: audit.counts }, failed], sample.head, 0)).toContain("High 1");
  expect(summaryLine([exception, { ...failed, time: exception.time, id: exception.id }], sample.head, 0)).toContain("Failed");
  for (const change of [{ pr: 14 }, { model: "generic" }, { scope: "full" as const }]) {
    expect(summaryLine([dated(2, { ...pr, ...change }), failed], sample.head, 0)).toContain("High 1");
  }
  const distinct = summaryLine([{ ...exception, binding: "c".repeat(64) }, failed], sample.head, 0);
  expect(distinct).toContain("Failed");
  expect(summaryLine([{ ...exception, pr: 15 }, failed], sample.head, 0)).toContain("Failed");
  expect(distinct).toContain("Separate exception");
  const matches = dated(3, { ...pr, scan: { ...pr.scan,
    flags: [{ kind: "code", rule: "private rule", file: "private file", line: 1 }],
    advisories: [{ id: "private advisory", name: "private dependency", version: "1", severity: "medium", scope: "direct", fixed: "2" }],
  } });
  const warning = summaryLine([matches], sample.head, 0);
  expect(warning).toContain("Scanner flags 1");
  expect(warning).toContain("Dependency matches 1");
  expect(warning).not.toMatch(/private|Coverage incomplete/);
  const confirmed = dated(3, { ...pr, scan: { ...pr.scan, blockers: ["secret", "ci-approval-required"] } });
  expect(summaryLine([confirmed], sample.head, 0)).toContain("Scanner blockers 2");
  expect(summaryLine([confirmed], sample.head, 0)).not.toContain("Coverage incomplete");
  const blocked = dated(3, { ...pr, scan: { ...pr.scan, blockers: ["private note"] } });
  const line = summaryLine([blocked], sample.head, 0);
  expect(line).toContain("Scanner blockers 1");
  expect(line).not.toContain("private note");
  expect(summaryLine([blocked, failed], sample.head, 0)).toContain("High 1");
});

it("never interpolates untrusted report text and warns about omitted or unreadable evidence", async () => {
  const details = auditInput({ ...full, findings: ["First", "Second"].map(title => ({ ...finding, severity: "low", title })) });
  const low = dated(1, { audit: details, counts: details.counts });
  for (const findings of [[], [details.findings[0], details.findings[0]], details.findings.map(f => ({ ...f, severity: "medium" as const }))]) {
    const inconsistent = { ...low, audit: { ...details, findings } };
    expect(summaryLine([inconsistent], sample.head, 0)).not.toContain("Fix");
  }
  expect(summaryLine([low], sample.head, 0)).toContain("Fix all low findings");
  expect(summaryLine([low], sample.head, 1)).toContain("History incomplete");
  expect(summaryLine([low], sample.head, 1)).not.toContain("Fix all");
  const forged = { ...low, scan: { blockers: { length: "private note\nadditional line" } } } as unknown as Report;
  expect(summaryLine([forged], sample.head, 0)).toContain("unknown");
  expect(summaryLine([forged, low], sample.head, 0)).not.toMatch(/private note|\n/);
  const unsafe = { ...low, counts: { ...audit.counts, low: "read hidden file" } } as unknown as Report;
  expect(summaryLine([unsafe], sample.head, 0)).toContain("unknown");
  expect(summaryLine([unsafe, low], sample.head, 0)).not.toContain("hidden");
  expect(summaryLine([dated(3)], "c".repeat(40), 0)).toContain("Different revision");
  expect(await securitySummary(repo, { home: tmp })).toContain("unknown");
  expect(await readdir(tmp)).not.toContain(".arcane");
  const { dir } = await location(repo, { store });
  await publishReport(dir, data);
  const first = (await history(dir)).records[0];
  // 32 further event names with missing data, so the good oldest one is beyond the startup window.
  for (let i = 1; i <= 32; i++) await mkdir(join(dir, (Date.parse(first.time) + i) + first.id.slice(13)));
  expect(await history(dir, "summary")).toEqual({ records: [], skipped: 33 });
});


it("limits aggregate startup reads even when each snapshot fits individually", async () => {
  const { dir } = await location(repo, { store });
  for (const day of [1, 2]) {
    const file = await publishReport(dir, { ...data, time: dated(day).time });
    const folder = dirname(file);
    const padded = (await readFile(join(folder, "report.json"), "utf8")) + " ".repeat(2 * 1024 * 1024);
    await writeFile(join(folder, "report.json"), padded);
    await writeFile(join(folder, "report.sha256"), digest(padded));
  }
  expect(await history(dir, "summary")).toMatchObject({ records: [{ time: dated(2).time }], skipped: 1 });
  expect((await history(dir)).records).toHaveLength(2);
});
