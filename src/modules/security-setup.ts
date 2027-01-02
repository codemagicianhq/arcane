/**
 * `spell security setup verify` (architecture D11 of features/security-review-enforcement): one line per
 * requirement of the hosted pull request gate, with what to do next. It reads committed files only and makes
 * no network request. What only the provider knows arrives as a facts file the caller filled in, and a
 * requirement nobody stated is "cannot check from here", never "met".
 */
import { readFile } from "node:fs/promises";
import { committedSetup } from "./security-readiness.js";
import {
  feedArtifact, feedTemplate, feedWorkflow, gateCheckName, hostedGateTemplate, reviewEnvironment,
} from "./security-template-hosted.js";

export type Status = "met" | "not met" | "cannot check from here";
export interface Line { requirement: string; status: Status; next: string }

const visibilities = ["public", "private"] as const;
const plans = ["free", "pro", "team", "enterprise"] as const;
const tokens = ["ok", "absent", "wrong-prefix", "whitespace"] as const;

/** What the caller read from the provider. Every key is optional: a missing one is not checked. */
export interface Facts {
  visibility?: typeof visibilities[number];
  plan?: typeof plans[number];
  event_policy?: boolean;
  environment?: boolean;
  environment_branch_limit?: boolean;
  token?: typeof tokens[number];
  required_check?: boolean;
  feed_run_age_hours?: number;
}

export class InvalidFacts extends Error {}

const factChecks: Record<keyof Facts, (value: unknown) => boolean> = {
  visibility: value => visibilities.includes(value as never),
  plan: value => plans.includes(value as never),
  event_policy: value => typeof value === "boolean",
  environment: value => typeof value === "boolean",
  environment_branch_limit: value => typeof value === "boolean",
  token: value => tokens.includes(value as never),
  required_check: value => typeof value === "boolean",
  feed_run_age_hours: value => typeof value === "number" && Number.isFinite(value) && value >= 0,
};

export function parseFacts(text: string): Facts {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new InvalidFacts("The facts file is not JSON");
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new InvalidFacts("The facts file is not a JSON object");
  for (const [key, item] of Object.entries(value)) {
    if (!Object.hasOwn(factChecks, key)) throw new InvalidFacts("The facts file has a key this command does not know");
    if (!factChecks[key as keyof Facts](item)) throw new InvalidFacts("The facts file has a value this command does not accept: " + key);
  }
  return value as Facts;
}

/** The row of the support matrix (D11) for a repository. Only the public row was observed, on GitHub Free. */
export function supportRow(facts: Facts): string {
  const common = " Reviewing provider: Claude on a subscription. Codex needs an API key, which is billed. "
    + "Copilot as the reviewing provider is not built. Dependabot pull requests are refused until observed.";
  if (!facts.visibility) {
    return "Support: cannot tell from here. Pass the repository's visibility and plan in the facts file." + common;
  }
  if (facts.visibility === "public") {
    return "Support: a public repository can enforce the gate on any plan, with an Actions policy, a ruleset and an environment. "
      + "Observed on GitHub Free." + common;
  }
  if (!facts.plan) return "Support: for a private repository it depends on the plan. Pass the plan in the facts file." + common;
  if (facts.plan === "free") {
    return "Support: enforcement is not available for a private repository on GitHub Free. The review can run; nothing can require it."
      + common;
  }
  return "Support: a private repository on " + facts.plan[0].toUpperCase() + facts.plan.slice(1)
    + " can enforce the gate (inferred from the plan pages, not observed). Findings need a store unless code scanning is licensed." + common;
}

const stated = (value: boolean | undefined, met: string, missing: string, unknown: string): Pick<Line, "status" | "next"> =>
  value === undefined ? { status: "cannot check from here", next: unknown }
    : value ? { status: "met", next: met } : { status: "not met", next: missing };

const tokenLine: Record<typeof tokens[number], Pick<Line, "status" | "next">> = {
  ok: { status: "met", next: "Nothing to do." },
  absent: { status: "not met",
    next: "The secret is absent. Enter the model token yourself as a secret of the environment `" + reviewEnvironment + "`. Never paste it into a conversation." },
  "wrong-prefix": { status: "not met",
    next: "The secret does not look like the token this reviewer needs. For Claude, create one with `claude setup-token` and enter it again yourself." },
  whitespace: { status: "not met",
    next: "The secret contains a space or a line break. Enter it again yourself as one line with nothing before or after it." },
};

export async function setupVerify(cwd: string, facts: Facts = {}, revision = "HEAD"): Promise<{ lines: Line[]; support: string; ok: boolean }> {
  const tree = await committedSetup(cwd, revision);
  const security = tree.security;
  const manifest = tree.manifest ?? ".arcane.json";
  const lines: Line[] = [];
  const add = (requirement: string, result: Pick<Line, "status" | "next">) => { lines.push({ requirement, ...result }); };
  const has = (path: unknown): path is string => typeof path === "string" && tree.paths.includes(path);

  add("The check is declared", security && "readiness" in security
    ? { status: "met", next: "Nothing to do." }
    : { status: "not met", next: 'Add `"security": { "readiness": "required" }` to `' + manifest + "` on the default branch." });

  add("The threat model is declared and present", has(security?.threat_model)
    ? { status: "met", next: "Nothing to do." }
    : { status: "not met", next: "Write the project's threat model and name its path as `security.threat_model` in `" + manifest + "`." });

  const workflows = tree.paths.filter(path => /^\.github\/workflows\/[^/]+\.ya?ml$/.test(path));
  const texts = new Map<string, string>();
  for (const path of workflows) texts.set(path, await tree.read(path));
  const version = (text: string) => /^ {2}ARCANE_CLI: arcane-cli@(\d+\.\d+\.\d+)$/m.exec(text)?.[1];
  const rendered = (text: string, render: (version: string) => string) => {
    const found = version(text);
    return found !== undefined && render(found) === text;
  };

  const gates = [...texts].filter(([, text]) => text.includes("name: " + gateCheckName));
  const gate = gates.some(([, text]) => (["claude", "codex"] as const)
    .some(reviewer => rendered(text, found => hostedGateTemplate(reviewer, found))));
  add("The gate workflow is on the default branch as printed", gate
    ? { status: "met", next: "Nothing to do." }
    : { status: "not met", next: gates.length
      ? "The gate workflow differs from what this version prints for the CLI version it names. Print it again with `spell security template github-pr-hosted` and commit it unchanged."
      : "Save the output of `spell security template github-pr-hosted` as `.github/workflows/security-gate.yml` on the default branch." });

  const catalog = security?.feed_catalog;
  add("The feed catalog is declared and present", has(catalog)
    ? { status: "met", next: "Nothing to do." }
    : { status: "not met", next: "Commit the catalog of public package names and name its path as `security.feed_catalog` in `" + manifest + "`." });

  const feedPath = ".github/workflows/" + feedWorkflow;
  const feedText = texts.get(feedPath);
  const feed = typeof catalog === "string" && feedText !== undefined && rendered(feedText, found => {
    try {
      return feedTemplate(catalog, found);
    } catch {
      return "";
    }
  });
  add("The feed workflow is on the default branch as printed", feed
    ? { status: "met", next: "Nothing to do." }
    : { status: "not met", next: feedText === undefined
      ? "Save the output of `spell security template github-feed --catalog <path>` as `" + feedPath + "` on the default branch."
      : "The feed workflow differs from what this version prints for the declared catalog. Print it again and commit it unchanged." });

  const age = facts.feed_run_age_hours;
  add("The feed workflow succeeded in the last 24 hours", age === undefined
    ? { status: "cannot check from here", next: "Look at the last run of `" + feedWorkflow + "` on the default branch, or pass `feed_run_age_hours` in the facts file." }
    : age < 24 ? { status: "met", next: "Nothing to do." }
      : { status: "not met", next: "Start `" + feedWorkflow + "` by hand and wait for it to succeed. The gate refuses a feed (`" + feedArtifact + "`) older than 24 hours." });

  add("The trusted event is allowed for the gate's workflow file", stated(facts.event_policy, "Nothing to do.",
    "In the repository's Actions policies, add a policy that allows `pull_request_target` for the gate's workflow file only.",
    "A session cannot read Actions policies. Look at Settings, Actions, Policies, or pass `event_policy` in the facts file."));

  add("The environment `" + reviewEnvironment + "` exists", stated(facts.environment, "Nothing to do.",
    "Create the environment `" + reviewEnvironment + "` in the repository's settings.",
    "Look at Settings, Environments, or pass `environment` in the facts file."));

  add("The environment is limited to the default branch", stated(facts.environment_branch_limit, "Nothing to do.",
    "In the environment's deployment branches, allow the default branch only. Without it a pull request's own workflow can ask for the secret.",
    "A session cannot read the environment's branch rule. Look at the environment's deployment branches yourself, or pass `environment_branch_limit` in the facts file."));

  add("The model token is entered and well formed", facts.token === undefined
    ? { status: "cannot check from here", next: "The gate's review job reports the secret's shape in a step of its own, before the review, without printing it. Read that step, or pass `token` in the facts file." }
    : tokenLine[facts.token]);

  add("`" + gateCheckName + "` is a required check", stated(facts.required_check, "Nothing to do.",
    "After you have seen the gate work, add `" + gateCheckName + "` to the required checks of the default branch's ruleset, with GitHub Actions as its source.",
    "Look at the ruleset of the default branch, or pass `required_check` in the facts file."));

  return { lines, support: supportRow(facts), ok: lines.every(line => line.status !== "not met") };
}

/** The text the command prints. */
export function report(result: Awaited<ReturnType<typeof setupVerify>>): string {
  const unchecked = result.lines.filter(line => line.status === "cannot check from here").length;
  const missing = result.lines.filter(line => line.status === "not met").length;
  return [
    result.support,
    "",
    ...result.lines.map(line => "[" + line.status + "] " + line.requirement + ". " + line.next),
    "",
    missing ? missing + " not met. Do the first one, then run this command again."
      : unchecked ? "Nothing checked here is missing. " + unchecked + " could not be checked from here, which is not a pass for them."
        : "Every requirement is met.",
    "",
  ].join("\n");
}

/** True when the committed project declares the check. Used to point a blocked readiness at this command. */
export async function declaresCheck(cwd: string): Promise<boolean> {
  try {
    const { security } = await committedSetup(cwd, "HEAD");
    return Boolean(security && "readiness" in security);
  } catch {
    return false;
  }
}

export async function readFacts(path: string | undefined): Promise<Facts> {
  if (!path) return {};
  let text: string;
  try {
    text = await readFile(path, "utf8");
  } catch {
    throw new InvalidFacts("The facts file could not be read");
  }
  return parseFacts(text);
}
