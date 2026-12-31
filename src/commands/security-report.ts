import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { LedgerRecord } from "../modules/security-ledger.js";
import { auditInput, categories, matchingDetails, requireReport, scanEvidence } from "../modules/security-report-model.js";
import { history, location, publishReport, readAudit, readPrivate, writeIndex, type StoreOptions } from "../modules/security-report-store.js";
import { securitySummary } from "../modules/security-report-summary.js";
import { comparison } from "../modules/security-report-view.js";

interface ReportOptions extends StoreOptions {
  template?: boolean;
  summary?: boolean;
  pr?: string;
  history?: boolean;
  compare?: boolean;
  open?: boolean;
  printPath?: boolean;
  save?: string;
}

const settings = () => ({
  repository: process.env.ARCANE_SECURITY_REPOSITORY,
  store: process.env.ARCANE_SECURITY_STORE,
});

export async function viewReport(cwd: string, options: ReportOptions) {
  const { dir, head } = await location(cwd, options);
  if (options.save !== undefined) {
    requireReport(!options.history && !options.compare && options.pr === undefined && !options.branch);
    const input: unknown = await readAudit(cwd, options.save);
    const audit = auditInput(input);
    requireReport(!Object.hasOwn(input as object, "binding"));
    const file = await publishReport(dir, {
      time: new Date().toISOString(), head, scope: audit.scope, verdict: audit.verdict, counts: audit.counts, audit,
    });
    return { file, message: "Review saved · " + audit.verdict };
  }
  if (options.history) {
    requireReport(options.pr === undefined && !options.compare);
    return { file: await writeIndex(dir), message: "Review history" };
  }
  if (options.pr !== undefined) requireReport(/^[1-9]\d{0,9}$/.test(options.pr));
  const { records, skipped } = await history(dir);
  const [latest, ...previous] = records.filter(r => !options.pr || r.pr === Number(options.pr));
  if (!latest) return { message: "No matching reviews in this repository and branch." };
  const file = join(dir, latest.id, "report.html");
  await readPrivate(file);
  return { file, message: options.compare ? comparison(latest, previous, skipped) : "Saved security review" };
}

export async function runReportCommand(opts: ReportOptions) {
  try {
    if (opts.summary) {
      requireReport(Object.keys(opts).length === 1);
      const line = await securitySummary(process.cwd(), settings());
      if (line) console.log(line);
      return;
    }
    if (opts.template) {
      requireReport(Object.keys(opts).length === 1);
      console.log(JSON.stringify({
        target: "", scope: "focused", verdict: "incomplete", boundary: "", coverage: "", dependencies: "",
        secrets: "", verification: "", checks: categories.map(area => ({ area, status: "incomplete", note: "" })), findings: [],
      }, null, 2));
      return;
    }
    const result = await viewReport(process.cwd(), { ...opts, ...settings() });
    console.log(result.message);
    if (!result.file) return;
    const url = pathToFileURL(result.file).href;
    if (!process.env.CI && (process.stdout.isTTY || opts.printPath)) console.log(url);
    if (opts.open) {
      const { openInDefaultBrowser } = await import("../modules/oidc.js");
      if (!await openInDefaultBrowser(url)) throw new Error("Browser unavailable");
    }
  } catch {
    console.error("Private report unavailable. Check the options, protected storage, input and browser. No review authority changed.");
    process.exitCode = 1;
  }
}

/** Runs only after the gate has finished. Neither report text nor a rendering error can change its decision. */
export async function afterRecording(cwd: string, r: LedgerRecord | undefined, inputPath?: string) {
  try {
    const options = settings();
    const { store, repository } = options;
    requireReport(store && repository && r);
    const evidence = JSON.parse(await readPrivate(join(store, "pr-" + r.binding + ".json"))) as unknown;
    const { branch, scan } = scanEvidence(evidence, r, repository);
    const { dir } = await location(cwd, { ...options, branch });
    let audit;
    if (inputPath !== undefined) {
      try {
        audit = matchingDetails(await readAudit(cwd, inputPath), r);
      } catch {
        console.error("Private audit details refused. Saving counts and scan evidence only.");
      }
    }
    const file = await publishReport(dir, {
      time: r.reviewed_at, head: r.head, base: r.base, binding: r.binding, pr: r.pr, reviewer: r.reviewer_tool,
      model: r.model_source, scope: r.scope, verdict: r.verdict, reason: r.override_reason, counts: r.counts, scan, audit,
    });
    if (process.stderr.isTTY && !process.env.CI) console.error("Private report · " + pathToFileURL(file).href);
  } catch {
    console.error("Review recorded. Private report or history unavailable. Check protected storage and evidence.");
  }
}
