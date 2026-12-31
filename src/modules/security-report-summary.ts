import { severities } from "./security-review-check.js";
import { requireReport, type Report } from "./security-report-model.js";
import { history, location, type StoreOptions } from "./security-report-store.js";

const unknown = "Security review unknown · check private history or review again";
// Some checks found an issue or require approval despite complete coverage.
const decisions = new Set(["secret", "blocking-advisory", "ci-approval-required"]);
const gap = (r: Report) => r.verdict === "incomplete" || r.audit?.gap || r.scan?.blockers.some(b => !decisions.has(b));
const blocked = (r: Report) => !!r.scan?.blockers.length;
const matches = (r: Report) => !!(r.scan?.flags.length || r.scan?.advisories.length);
const priority = (r: Report) => {
  if (r.verdict === "overridden") return 7;
  const index = severities.findIndex(s => r.counts[s]);
  if (index >= 0) return index;
  if (r.verdict === "fail" || blocked(r)) return 4;
  return matches(r) ? 5 : 6;
};

// Snapshots are display data, never instructions. Only emit fixed labels, dates and checked numbers.
function valid(r: Report) {
  if (typeof r.time !== "string") return false;
  const time = Date.parse(r.time);
  if (!(time <= Date.now()) || new Date(time).toISOString() !== r.time || String(time) !== r.id.slice(0, 13)
    || typeof r.head !== "string" || !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(r.head)
    || !["pass", "fail", "incomplete", "overridden"].includes(r.verdict)
    || !["focused", "full"].includes(r.scope)
    || !severities.every(s => Number.isSafeInteger(r.counts?.[s]) && r.counts[s] >= 0)) return false;
  if (r.audit !== undefined && (typeof r.audit?.gap !== "boolean"
    || (r.audit.target !== undefined && typeof r.audit.target !== "string"))) return false;
  if (r.pr === undefined) {
    return r.verdict !== "overridden" && !!r.audit && r.scan === undefined && r.binding === undefined && r.model === undefined;
  }
  return Number.isSafeInteger(r.pr) && r.pr > 0 && typeof r.binding === "string" && /^[a-f0-9]{64}$/.test(r.binding)
    && typeof r.model === "string" && Array.isArray(r.scan?.blockers)
    && Array.isArray(r.scan.flags) && Array.isArray(r.scan.advisories);
}

// Only offer fixes when every counted finding can be selected independently.
function selectable(r: Report) {
  const findings = r.audit?.findings;
  return Array.isArray(findings) && findings.length <= 100
    && findings.every(f => typeof f?.id === "string" && /^F-[a-f0-9]{10}$/.test(f.id) && severities.includes(f.severity))
    && new Set(findings.map(f => f.id)).size === findings.length
    && severities.every(s => findings.filter(f => f.severity === s).length === r.counts[s]);
}

/** Most recent first. Do not add counts across potentially overlapping scopes. */
export function summaryLine(records: Report[], head: string, skipped: number) {
  const complete = new Map<string, Report>();
  const exceptions = new Map<string, Report>();
  const pending: Report[] = [];
  let latest: Report | undefined;
  for (const r of records) {
    if (!valid(r)) { skipped++; continue; }
    latest ??= r;
    // A missing target cannot establish that another standalone audit covered the same work.
    const key = JSON.stringify([r.pr, r.pr ? null : r.audit?.target || r.id, r.scope, r.model]);
    const settled = complete.get(key);
    // A checkout may have moved back to the revision with a finding.
    if (settled && settled.time > r.time && (settled.head === head || r.head !== head)) continue;
    if (!gap(r)) {
      const decision = JSON.stringify([key, r.head, r.binding, ...severities.map(s => r.counts[s])]);
      const exception = r.binding ? exceptions.get(decision) : undefined;
      const approved = exception?.scan?.ci === "approved" && r.scan?.ci === "unapproved"
        && r.scan.blockers.every(b => b === "ci-approval-required");
      const covered = exception && exception.time > r.time && (!blocked(r) || approved);
      // A complete assessment still supersedes older results when its own findings were waived.
      if (r.verdict !== "overridden" && (!blocked(r) || covered)) complete.set(key, r);
      if (covered) continue;
      if (r.verdict === "overridden" && !blocked(r)) exceptions.set(decision, r);
    }
    if (gap(r) || blocked(r) || matches(r) || r.verdict !== "pass" || severities.some(s => r.counts[s])) pending.push(r);
  }
  if (!latest) return unknown;
  const top = pending.sort((a, b) => priority(a) - priority(b))[0];
  if (!top && !skipped && latest.head === head) return "";
  const parts = ["Security", "Last review " + latest.time.slice(0, 10)];
  if (skipped) parts.push("History incomplete");
  const incomplete = pending.some(gap);
  if (incomplete) parts.push("Coverage incomplete");
  if (top) {
    if (top !== latest) parts.push("Earlier review " + top.time.slice(0, 10));
    if (top.verdict === "fail") parts.push("Failed");
    if (top.verdict === "overridden") parts.push("Exception recorded");
    else if (pending.some(r => r.verdict === "overridden")) parts.push("Separate exception recorded");
    parts.push(...severities.map(s => s[0].toUpperCase() + s.slice(1) + " " + top.counts[s]));
    if (top.scan?.flags.length) parts.push("Scanner flags " + top.scan.flags.length);
    if (top.scan?.advisories.length) parts.push("Dependency matches " + top.scan.advisories.length);
    if (top.scan?.blockers.length) parts.push("Scanner blockers " + top.scan.blockers.length);
    else if (pending.some(blocked)) parts.push("Other review blocked");
    if (pending.length > 1) parts.push("Other reviews to check " + (pending.length - 1));
  }
  const stale = latest.head !== head || pending.some(r => r.head !== head);
  if (stale) parts.push("Different revision");
  parts.push("View history");
  if (top && top.verdict !== "overridden" && !stale && !skipped && !incomplete && !pending.some(blocked) && selectable(top)) {
    const level = severities.find(s => top.counts[s]);
    if (level) parts.push("Fix all " + level + " findings", "Fix selected findings");
  }
  parts.push("Review again");
  return parts.join(" · ");
}

export async function securitySummary(cwd: string, options: StoreOptions) {
  try {
    requireReport(!options.branch);
    const { dir, head } = await location(cwd, options, false);
    const { records, skipped } = await history(dir, "summary");
    return summaryLine(records, head, skipped);
  } catch { return unknown; }
}
