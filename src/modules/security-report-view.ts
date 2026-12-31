/** Offline security layout. Shared sections keep the brief and the complete Markdown audit in sync. */
import { categories, severities, type Report } from "./security-report-model.js";

const html = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
const md = (text: string) => text.replace(/[\\`*_[\]<>|~!#]/g, "\\$&");
const names = { critical: "Critical", high: "High", medium: "Medium", low: "Low" };
const labels = { pass: "Passed", fail: "Failed", incomplete: "Incomplete", overridden: "Exception recorded" };
const subject = (r: Report) => r.pr ? "PR #" + r.pr : "Standalone review";
const title = (r: Report) => r.audit?.target ?? subject(r) + " · " + r.head.slice(0, 10);
const counts = (r: Report) => severities.map(s => names[s] + " " + r.counts[s]).join(" · ");
const decision = (r: Report) => labels[r.verdict] + (r.reason ? " · " + r.reason : "");
const gaps = (r: Report) => r.scan?.blockers.length || r.audit?.gap || r.verdict === "incomplete";
function evidenceLabel(r: Report) {
  if (!r.audit) return "Summary only";
  const checks = r.audit.checks;
  const count = (status: string) => checks.filter(c => c.status === status).length;
  return (r.audit.gap ? "Partial audit" : "Detailed audit") + " · " + count("pass") + " passed · "
    + count("fail") + " failed · " + count("n/a") + " excluded · "
    + (count("incomplete") + categories.length - checks.length) + " incomplete";
}
function summary(r: Report) {
  if (r.scan?.blockers.length) return "Blocked · reviewer decision · " + decision(r);
  if (gaps(r) && r.verdict !== "incomplete") return decision(r) + " · checks outstanding";
  if (r.verdict === "pass" && severities.some(s => r.counts[s])) return "Passed with findings";
  return decision(r);
}
function sameSubject(r: Report, p: Report) {
  if (r.pr) return r.pr === p.pr;
  return !p.pr && !!r.audit?.target && r.audit.target === p.audit?.target;
}
function takeaway(r: Report) {
  const top = severities.find(s => r.counts[s]);
  if (r.scan?.blockers.length) return "Resolve the independent blockers below and rerun readiness. A review decision cannot clear them.";
  if (r.verdict === "overridden") return "The operator recorded an exception for this review. The original finding counts are preserved.";
  if (gaps(r)) return "Recheck the coverage gaps below." + (top ? " Findings remain open." : " A clean result cannot be confirmed.");
  if (top && !r.audit) return "Request the original finding details before choosing fixes.";
  if (top) return "Start with " + r.counts[top] + " " + top + " finding" + (r.counts[top] === 1 ? "" : "s")
    + ". Expand each finding for the evidence, fix and verification steps.";
  return r.verdict === "fail" ? "Review the failure before continuing." : "No reviewer findings in the checked scope.";
}
type Row = [string, string];
interface Section { name: string; rows: Row[]; open?: boolean }

export function comparison(r: Report, prior: Report[], skipped = 0) {
  if (skipped) return "Unknown. Some saved reviews could not be read.";
  if (!r.pr && !r.audit?.target) return "Unknown. No stable review target was supplied.";
  const prev = prior.find(p => sameSubject(r, p) && p.scope === r.scope && p.model === r.model);
  if (!prev) return "Unknown. No earlier review with the same subject, scope and model.";
  if (gaps(r) || gaps(prev)) return "Unknown. One review has incomplete coverage or outstanding checks.";
  const changes = severities.map(s => {
    const delta = r.counts[s] - prev.counts[s];
    return names[s] + " " + (delta > 0 ? "+" : "") + delta;
  });
  return "Since " + prev.time + " (" + prev.head.slice(0, 10) + ") · " + changes.join(" · ")
    + ". Counts compare reviewer findings only. A change in counts does not prove a fix.";
}

function sections(r: Report, prior: Report[], skipped: number): Section[] {
  const { audit, scan } = r;
  const sections: Section[] = [];
  const actions: Row[] = [];
  const resolutions: Record<string, string> = {
    "secret": "Inspect the protected secret match. Remove and rotate any confirmed credential, then rescan.",
    "blocking-advisory": "Review the high or critical dependency matches below. Update affected versions and repeat the audit.",
    "ci-approval-required": "Request independent maintainer approval for this exact CI definition change.",
    "missing-or-stale-feed": "Obtain a current approved advisory snapshot and repeat the audit.",
  };
  for (const blocker of scan?.blockers ?? []) {
    actions.push([blocker, resolutions[blocker] ?? "Resolve this check and rerun readiness for the same scope."]);
  }
  if (r.audit?.gap || r.verdict === "incomplete") {
    actions.push(["Coverage", "Resolve the missing checks and repeat the review. Keep known findings open."]);
  }
  if (r.verdict === "overridden") {
    actions.push(["Operator decision", "This exception applies only to this review. Open History for the original review and evidence. No fix is implied."]);
  } else {
    for (const s of severities) {
      if (!r.counts[s]) continue;
      const ids = audit?.findings.filter(f => f.severity === s).map(f => f.id).join(", ");
      actions.push([names[s] + " · " + r.counts[s], ids
        ? "Fix all " + s + " findings (" + ids + ") in this review, then rerun the review and verify each fix."
        : "Request the missing " + s + " finding details before choosing fixes."]);
    }
  }
  if (!actions.length && r.verdict === "fail") actions.push(["Next step", "Inspect the reason for the failed review before proceeding."]);
  if (actions.length) sections.push({ name: "What to fix", rows: actions, open: true });
  if (audit) {
    for (const severity of severities) {
      for (const f of audit.findings.filter(item => item.severity === severity)) {
        sections.push({ name: names[severity] + " · " + f.id + " · " + f.title, rows: [
          ["Impact", f.impact], ["Evidence", f.evidence], ["Recommended fix", f.fix], ["How to verify", f.verification],
        ] });
      }
    }
  } else {
    sections.push({ name: "Evidence available", open: true, rows: [["Summary only",
      r.verdict === "overridden" ? "This entry records an exception. Open the original review in History for the evidence."
        : "This decision has no per-check notes. The saved counts cannot tell you which checks passed. Run a detailed review to collect them."]] });
  }
  const coverage: Row[] = [
    ["Scope", r.model ? r.scope + " · " + r.model + " threat model" : r.scope],
    ["Target", audit?.target ?? subject(r)],
  ];
  if (audit) coverage.push(["Trust boundaries", audit.boundary], ["Coverage and gaps", audit.coverage],
    ["Verification", audit.verification]);
  if (scan) {
    if (scan.withheld) coverage.push(["Privacy", scan.withheld + " scanner details withheld. Consult protected evidence."]);
    coverage.push(["Evidence at review", scan.checked + " · " + scan.files + " changed files · MCP scan records " + scan.tools],
      ["Advisory data", scan.feed ?? "Unavailable"],
      ["CI definition", scan.ci],
      ["Other blockers", scan.blockers.join(", ") || "None reported"]);
    scan.roots.forEach((root, i) => coverage.push(["Root " + (i + 1), root.status + " · " + root.packages + " packages"]));
  }
  sections.push({ name: "Coverage and verification", rows: coverage, open: true });
  const dependencies: Row[] = audit ? [["Dependency audit", audit.dependencies]] : [];
  if (scan) {
    dependencies.push(["Advisory matches", String(scan.advisories.length) + " in checked inputs"]);
    for (const hit of scan.advisories) dependencies.push([hit.severity + " · " + hit.id,
      hit.name + " " + hit.version + " · " + hit.scope + " · fixed version " + hit.fixed]);
  }
  if (dependencies.length) sections.push({ name: "Dependencies", rows: dependencies, open: !!scan?.advisories.length });
  const flags: Row[] = audit ? [["Secret checks", audit.secrets]] : [];
  if (scan) {
    flags.push(["Scanner matches", scan.flags.filter(f => f.kind === "secret").length + " secret · "
      + scan.flags.filter(f => f.kind === "code").length + " code. Review each flag separately."]);
    for (const flag of scan.flags) flags.push([flag.kind + " · " + flag.rule, flag.file + " · line " + flag.line]);
  }
  if (flags.length) sections.push({ name: "Secrets and code flags", rows: flags });
  if (audit) {
    const areas = categories.map((name): Row => {
      const check = audit.checks.find(c => c.area === name);
      return [name, check ? check.status.toUpperCase() + " · " + check.note : "INCOMPLETE · no observation recorded"];
    });
    sections.push({ name: "OWASP Top 10", rows: areas.slice(0, 10) }, { name: "AI and agent risks", rows: areas.slice(10) });
  }
  const history = [r, ...prior.filter(p => sameSubject(r, p) && (r.pr || (p.scope === r.scope && p.model === r.model)))];
  sections.push({ name: "Decision history", rows: history.map(p =>
    [p.time, decision(p) + " · " + p.head.slice(0, 10) + " · " + counts(p)]) });
  sections.push({ name: "Comparison", rows: [["Previous review", comparison(r, prior, skipped)]] });
  const refs: Row[] = [["Head", r.head], ["Reviewer tool", r.reviewer ?? "Unknown"], ["Report", r.id]];
  if (r.base) refs.push(["Base", r.base]);
  if (r.binding) refs.push(["Review identifier", r.binding]);
  sections.push({ name: "Review details", rows: refs });
  return sections;
}


function page(heading: string, content: string) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="no-referrer"><title>${html(heading)} · Private security review</title>
<style>
:root{color-scheme:dark light;--bg:#06090e;--paper:#101721;--ink:#e4eaf0;--dim:#aac0d6;--line:#2a3e58;--blue:#7fdfff;--ok:#5cf2a4;--warn:#ffb547;--red:#ff897b}
@media(prefers-color-scheme:light),print{:root{--bg:#f0f4f8;--paper:#fff;--ink:#141e2e;--dim:#3d5578;--line:#b7c8d9;--blue:#006181;--ok:#086736;--warn:#824d00;--red:#b70000}}
*{box-sizing:border-box}body{background:var(--bg);color:var(--ink);font:16px/1.55 system-ui,sans-serif;margin:0;overflow-wrap:anywhere}
main{max-width:1000px;padding:28px clamp(16px,5vw,52px);margin:auto}
header,footer,.links{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px}
header,small,footer,.links{font:600 12px/1.6 ui-monospace,monospace;color:var(--dim);letter-spacing:.04em}
header{border-bottom:1px solid var(--line);padding-bottom:16px;text-transform:uppercase;letter-spacing:.14em}
header b{color:var(--ink);font-size:15px}a{color:var(--blue);text-underline-offset:4px}
h1{font-size:clamp(26px,4vw,40px);letter-spacing:-.035em;line-height:1.15;margin:28px 0 8px}
p{color:var(--dim);margin:6px 0 14px}aside{background:var(--paper);border-left:4px solid currentColor;padding:14px 18px;margin:20px 0 12px}
aside b{font-size:21px}aside p{margin:3px 0} .pass{color:var(--ok)}.fail,.critical,.high{color:var(--red)}
.incomplete,.medium,.overridden{color:var(--warn)}.low{color:var(--blue)}
.stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-bottom:22px}
.stats div{background:var(--paper);padding:11px 16px;border:1px solid var(--line)}.stats b{display:block;font-size:26px}
details,article{border-top:1px solid var(--line);padding:14px 0}summary{cursor:pointer;font-weight:650}
summary::marker{color:var(--blue)}:focus-visible{outline:3px solid var(--blue);outline-offset:4px}
dl{display:grid;grid-template-columns:minmax(128px,24%) 1fr;gap:12px 16px;margin:16px 0 4px}
dt{font-weight:600;font-size:14px}dd{margin:0;color:var(--dim)}.links{justify-content:start;gap:24px;margin:18px 0}
footer{border-top:1px solid var(--line);padding:18px 0}article b{display:block}
@media(max-width:620px){dl{display:block}dd{margin-bottom:14px}.stats{grid-template-columns:1fr 1fr}}
</style></head><body><main><header><b>Arcane</b><span>Private · Security review</span></header>
<h1>${html(heading)}</h1>${content}
<footer>Historical evidence only · Recheck readiness before any action</footer></main></body></html>`;
}

export function renderReport(r: Report, prior: Report[], skipped = 0) {
  const blocks = sections(r, prior, skipped);
  const text = [subject(r), summary(r), r.time, counts(r), evidenceLabel(r), takeaway(r)];
  const markdown = "# " + text.join("\n\n") + "\n\nHistorical evidence only. Recheck readiness before any action.\n\n"
    + blocks.map(section => "## " + md(section.name) + "\n\n"
      + section.rows.map(([key, value]) => "- **" + md(key) + "** — " + md(value)).join("\n")).join("\n\n") + "\n";
  const status = r.scan?.blockers.length ? "fail" : gaps(r) && r.verdict === "pass" ? "incomplete" : r.verdict;
  const content = `<p>${html(subject(r))} · ${html(r.time)} · ${html(r.scope)} · Reviewer findings</p>
<aside class="${html(status)}"><b>${html(summary(r))}</b><p>${html(takeaway(r))}</p></aside>
<p>${html(evidenceLabel(r))}</p>
<div class="stats">${severities.map(s => `<div><small>${names[s]}</small><b class="${r.counts[s] ? s : ""}">${r.counts[s]}</b></div>`).join("")}</div>
<nav class="links"><a href="../index.html">History</a><a href="report.md">Full Markdown</a><a href="report.json">JSON</a></nav>`
    + blocks.map(section => `<details${section.open ? " open" : ""}><summary>${html(section.name)}</summary><dl>`
      + section.rows.map(([key, value]) => `<dt>${html(key)}</dt><dd>${html(value)}</dd>`).join("") + "</dl></details>").join("");
  return { html: page(title(r), content), markdown };
}

export function renderIndex(records: Report[], skipped = 0) {
  const warning = skipped ? "<p>Incomplete history · unreadable reviews omitted.</p>" : "";
  return page("Review history", warning + (records.length ? "<p>Newest first · One entry per decision</p>" + records.map(r =>
    `<article><small>${html(r.time)} · ${html(subject(r))} · ${html(r.scope)}</small><b><a href="${html(r.id)}/report.html">${html(title(r))}</a></b>
    ${html(summary(r))} · ${html(counts(r))}<p>${html(evidenceLabel(r))}</p></article>`).join("") : "<p>No saved reviews for this repository and branch.</p>"));
}
