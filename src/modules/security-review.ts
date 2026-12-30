/**
 * `spell security review record`: turns a review's verdict into the two records that follow from it
 * (architecture D3 and D7 of features/security-review-enforcement). It takes enumerated values and
 * counts only. No text from a reviewer or a reviewed pull request can pass through it.
 */
import { randomUUID } from "node:crypto";
import { rename, stat, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, sep } from "node:path";
import { runGit } from "./git.js";
import { resolveRealPath } from "./real-path.js";
import { save } from "./security-check.js";
import { readiness, type ReadinessOptions } from "./security-readiness.js";
import { serialize, validateRecord, type LedgerRecord } from "./security-ledger.js";

export interface RecordOptions extends ReadinessOptions {
  pr: string;
  binding: string;
  scope: string;
  verdict: string;
  counts: string;
  overrideReason?: string;
  /** The maintainer approved this head commit's change to the CI definition (ARC-071). */
  ciApproved?: boolean;
  authorAccess: string;
  tool: string;
  place: string;
  reviewer: string;
  ledgerOut: string;
}

/** A refusal. Its message is one line and quotes no input. */
export class Refusal extends Error {}

const rank: Record<string, number> = { none: 0, focused: 1, full: 2 };

async function directory(path: string) {
  return (await stat(path).catch(() => null))?.isDirectory() === true;
}

/**
 * Checks every value, asks the evaluator for the binding and scope of this exact change, and only
 * then writes: the ledger record to `ledgerOut`, and `review-<binding>.json` to the reviews folder.
 * Throws a Refusal, having written neither, when anything does not hold.
 */
export async function recordReview(cwd: string, options: RecordOptions, capture?: (record: LedgerRecord) => void) {
  const refuse = (reason: string): never => { throw new Refusal(reason); };
  if (!/^[1-9]\d{0,9}$/.test(options.pr)) refuse("invalid value: pr");
  if (!/^\d{1,6}(?:,\d{1,6}){3}$/.test(options.counts)) refuse("invalid value: counts");
  const [critical, high, medium, low] = options.counts.split(",").map(Number);
  const overridden = options.verdict === "overridden";
  if (overridden !== (options.overrideReason !== undefined)) {
    refuse("an override reason is required for an overridden verdict and refused for any other");
  }

  // Every value is checked against the ledger's validator, the one definition of the patterns, before any work.
  const draft = (model_source: string, reviewed_at: string, ci_definition = "unchanged") => {
    const record = {
      pr: Number(options.pr), base: options.base, head: options.head, binding: options.binding,
      scope: options.scope, verdict: options.verdict, override_reason: options.overrideReason ?? null,
      ci_definition, counts: { critical, high, medium, low }, reviewed_at,
      reviewer_tool: options.tool, reviewer_place: options.place, reviewer_ref: options.reviewer,
      author_access: options.authorAccess, model_source, renewed_from: null, carried_from: null,
    } as LedgerRecord;
    const text = serialize(record);
    const checked = validateRecord(text);
    return checked.ok ? { record, text } : refuse(checked.reason);
  };
  draft("generic", new Date().toISOString());

  // The reviews folder holds what clears a pull request, so it must be a real folder outside the checkout.
  const reviews = options.reviews ?? "";
  if (!isAbsolute(reviews) || !await directory(reviews)) refuse("the reviews folder must be an existing absolute path");
  const top = await runGit(cwd, ["rev-parse", "--show-toplevel"]).catch(() => refuse("not a Git checkout"));
  const root = resolveRealPath(top.stdout.trim());
  const folder = resolveRealPath(reviews);
  if (folder === root || folder.startsWith(root + sep)) refuse("the reviews folder must be outside the checkout");
  if (!isAbsolute(options.ledgerOut) || !await directory(dirname(options.ledgerOut))) {
    refuse("the ledger output must be an absolute path in an existing folder");
  }

  const result = await readiness(cwd, { ...options, reviews: folder }).catch(() => refuse("the evaluator could not assess this change"));
  const reviewed_at = new Date().toISOString();
  const touched = (result.ci_definition_changed ?? 0) > 0;
  if (options.ciApproved && !touched) refuse("there is no change to the CI definition to approve");
  const ci = !touched ? "unchanged" : options.ciApproved ? "approved" : "unapproved";
  const { record, text: ledger } = draft(result.threat_model, reviewed_at, ci);

  if (result.binding !== options.binding) refuse("the binding is not the evaluator's binding for this change");
  if (rank[options.scope] < rank[result.scope]) refuse("the reviewed scope is smaller than the evaluator demands");
  // The approval of a CI definition change given in this same call is the one other blocker that may be pending.
  const clearable = ["review-required", ...(options.ciApproved ? ["ci-approval-required"] : [])];
  if (overridden && result.blockers.some(blocker => !clearable.includes(blocker))) {
    refuse("an override cannot clear a blocker other than the review");
  }

  const temp = options.ledgerOut + "." + randomUUID();
  await writeFile(temp, ledger, { mode: 0o600, flag: "wx" });
  await rename(temp, options.ledgerOut);
  await save(join(folder, "review-" + options.binding + ".json"), {
    binding: options.binding, verdict: options.verdict, override_reason: record.override_reason,
    ci_definition: ci,
    complete: options.verdict !== "incomplete", scope: options.scope, reviewer: options.reviewer, reviewed_at,
    // A review recorded for a change with no threat model of its own was made against the generic one.
    generic_reviewed: result.missing_model,
  });
  // Capture this exact validated decision before another review can replace the output file.
  capture?.(record);
  return { recorded: true, binding: options.binding, verdict: options.verdict, scope: options.scope, ci_definition: ci };
}
