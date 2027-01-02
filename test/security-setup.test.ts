import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { execFile } from "node:child_process";
import { dirname, join } from "node:path";
import { mkdir, writeFile } from "node:fs/promises";
import { createFixtureDir, removeFixtureDir } from "./helpers/fixture-dir.js";
import { HEAVY_TEST_TIMEOUT } from "./helpers/timeouts.js";
import { runGit } from "./helpers/git-fixture.js";
import { resolveBuiltCli } from "./helpers/resolve-cli.js";
import { InvalidFacts, parseFacts, report, setupVerify, supportRow, type Facts } from "../src/modules/security-setup.js";
import { feedTemplate, hostedGateTemplate } from "../src/modules/security-template-hosted.js";

let dir: string;
let root: string;
const git = (...args: string[]) => runGit(root, args[0] === "init" ? args
  : ["-c", "user.name=Test", "-c", "user.email=test@example.invalid", ...args]);

const complete: Record<string, string> = {
  ".arcane.json": JSON.stringify({ security: { readiness: "required", threat_model: "docs/threat-model.md", feed_catalog: "security/catalog.json" } }),
  "docs/threat-model.md": "Synthetic model",
  "security/catalog.json": '{"publicPackages":["sample"]}',
  ".github/workflows/security-gate.yml": hostedGateTemplate("claude", "1.2.3"),
  ".github/workflows/security-feed.yml": feedTemplate("security/catalog.json", "1.2.3"),
};
const everything: Facts = {
  visibility: "public", plan: "free", event_policy: true, environment: true, environment_branch_limit: true,
  token: "ok", required_check: true, feed_run_age_hours: 3,
};

async function commit(files: Record<string, string | null>) {
  for (const [file, data] of Object.entries(files)) {
    if (data === null) git("rm", "-q", file);
    else {
      await mkdir(dirname(join(root, file)), { recursive: true });
      await writeFile(join(root, file), data);
    }
  }
  git("add", "-A");
  git("commit", "-qm", "fixture", "--allow-empty");
}
const statuses = async (facts: Facts = everything) => {
  const result = await setupVerify(root, facts);
  return { ...result, by: Object.fromEntries(result.lines.map(line => [line.requirement, line])) };
};

beforeEach(async () => {
  dir = await createFixtureDir("setup-verify");
  root = join(dir, "repo");
  await mkdir(root, { recursive: true });
  git("init", "-qb", "main");
  await commit(complete);
});
afterEach(async () => { await removeFixtureDir(dir); });

it("passes with everything met, and names each missing step with its fix", async () => {
  const all = await statuses();
  expect(all.ok).toBe(true);
  expect(all.lines.map(line => line.requirement)).toEqual([
    "The check is declared", "The threat model is declared and present",
    "The gate workflow is on the default branch as printed", "The feed catalog is declared and present",
    "The feed workflow is on the default branch as printed", "The feed workflow succeeded in the last 24 hours",
    "The trusted event is allowed for the gate's workflow file", "The environment `security-review` exists",
    "The environment is limited to the default branch", "The model token is entered and well formed",
    "`Security review gate` is a required check",
  ]);
  expect(all.lines.every(line => line.status === "met" && line.next === "Nothing to do.")).toBe(true);
  expect(report(all)).toContain("Every requirement is met.");

  // One at a time: remove or break one committed requirement and only that line turns.
  const cases: [Record<string, string | null>, string, string][] = [
    [{ ".arcane.json": JSON.stringify({ security: { threat_model: "docs/threat-model.md", feed_catalog: "security/catalog.json" } }) },
      "The check is declared", '"readiness": "required"'],
    [{ "docs/threat-model.md": null }, "The threat model is declared and present", "security.threat_model"],
    [{ ".github/workflows/security-gate.yml": null }, "The gate workflow is on the default branch as printed", "spell security template github-pr-hosted"],
    [{ ".github/workflows/security-gate.yml": complete[".github/workflows/security-gate.yml"].replace("timeout-minutes: 30", "timeout-minutes: 31") },
      "The gate workflow is on the default branch as printed", "differs from what this version prints"],
    [{ "security/catalog.json": null }, "The feed catalog is declared and present", "security.feed_catalog"],
    [{ ".github/workflows/security-feed.yml": null }, "The feed workflow is on the default branch as printed", "spell security template github-feed --catalog"],
    [{ ".github/workflows/security-feed.yml": feedTemplate("other/catalog.json", "1.2.3") },
      "The feed workflow is on the default branch as printed", "differs from what this version prints"],
  ];
  for (const [change, requirement, fix] of cases) {
    await commit(change);
    const result = await statuses();
    expect(result.ok, requirement).toBe(false);
    expect(result.by[requirement], requirement).toMatchObject({ status: "not met" });
    expect(result.by[requirement].next).toContain(fix);
    expect(result.lines.filter(line => line.status === "not met").map(line => line.requirement)).toEqual([requirement]);
    expect(report(result)).toContain("1 not met. Do the first one, then run this command again.");
    await commit(Object.fromEntries(Object.keys(change).map(file => [file, complete[file]])));
  }
  // The codex variant, under another file name, is the gate too.
  await commit({ ".github/workflows/security-gate.yml": null, ".github/workflows/review.yaml": hostedGateTemplate("codex", "4.5.6") });
  expect((await statuses()).ok).toBe(true);
}, HEAVY_TEST_TIMEOUT);

it("turns each provider fact that is false into its own step, and one it was not told into cannot check, never met", async () => {
  const facts: [Partial<Facts>, string, string][] = [
    [{ event_policy: false }, "The trusted event is allowed for the gate's workflow file", "pull_request_target"],
    [{ environment: false }, "The environment `security-review` exists", "Create the environment"],
    [{ environment_branch_limit: false }, "The environment is limited to the default branch", "allow the default branch only"],
    [{ required_check: false }, "`Security review gate` is a required check", "required checks"],
    [{ feed_run_age_hours: 24 }, "The feed workflow succeeded in the last 24 hours", "Start `security-feed.yml` by hand"],
  ];
  for (const [change, requirement, fix] of facts) {
    const result = await statuses({ ...everything, ...change });
    expect(result.ok).toBe(false);
    expect(result.by[requirement]).toMatchObject({ status: "not met" });
    expect(result.by[requirement].next).toContain(fix);
    // Left out, the same requirement is not checked. It is not met and it does not fail the command.
    const silent = { ...everything };
    delete silent[Object.keys(change)[0] as keyof Facts];
    const unknown = await statuses(silent);
    expect(unknown.by[requirement].status).toBe("cannot check from here");
    expect(unknown.ok).toBe(true);
    expect(report(unknown)).toContain("1 could not be checked from here, which is not a pass for them.");
    expect(report(unknown)).not.toContain("Every requirement is met.");
  }
  // With no facts at all, nothing the provider knows is reported as met.
  const bare = await statuses({});
  expect(bare.lines.filter(line => line.status === "cannot check from here")).toHaveLength(6);
  expect(bare.lines.filter(line => line.status === "met")).toHaveLength(5);
  expect(bare.by["The environment is limited to the default branch"].next).toContain("A session cannot read the environment's branch rule");
});

it("has its own message for each token shape", async () => {
  const requirement = "The model token is entered and well formed";
  const next = async (token: Facts["token"]) => (await statuses({ ...everything, token })).by[requirement];
  expect(await next("ok")).toMatchObject({ status: "met" });
  const absent = await next("absent");
  const prefix = await next("wrong-prefix");
  const space = await next("whitespace");
  for (const line of [absent, prefix, space]) expect(line.status).toBe("not met");
  expect(absent.next).toContain("The secret is absent");
  expect(prefix.next).toContain("does not look like the token");
  expect(space.next).toContain("contains a space or a line break");
  expect(new Set([absent.next, prefix.next, space.next]).size).toBe(3);
  // None of them asks for the value in a conversation.
  for (const line of [absent, prefix, space]) expect(line.next).toMatch(/yourself/);
  expect((await next(undefined)).status).toBe("cannot check from here");
});

describe("the support matrix row", () => {
  it("matches the visibility and plan passed in, for each row", () => {
    const row = (visibility?: Facts["visibility"], plan?: Facts["plan"]) => supportRow({ visibility, plan });
    for (const plan of ["free", "pro", "team", "enterprise", undefined] as const) {
      expect(row("public", plan)).toContain("a public repository can enforce the gate on any plan");
    }
    expect(row("public")).toContain("Observed on GitHub Free.");
    expect(row("private", "free")).toContain("enforcement is not available for a private repository on GitHub Free");
    for (const [plan, name] of [["pro", "Pro"], ["team", "Team"], ["enterprise", "Enterprise"]] as const) {
      expect(row("private", plan)).toContain("a private repository on " + name + " can enforce the gate (inferred");
    }
    expect(row("private")).toContain("depends on the plan");
    expect(row()).toContain("cannot tell from here");
    for (const text of [row(), row("public"), row("private", "free"), row("private", "team")]) {
      expect(text).toContain("Copilot as the reviewing provider is not built.");
      expect(text).toContain("Dependabot pull requests are refused until observed.");
      expect(text).toContain("Codex needs an API key, which is billed.");
    }
  });

  it("refuses facts it does not know rather than guessing", () => {
    expect(parseFacts('{"visibility":"private","plan":"team","feed_run_age_hours":0}')).toEqual({ visibility: "private", plan: "team", feed_run_age_hours: 0 });
    for (const text of ["", "[]", "null", '{"visibility":"internal"}', '{"plan":"Free"}', '{"token":"sk-ant-oat01-x"}',
      '{"required_check":"yes"}', '{"feed_run_age_hours":-1}', '{"environment":1}', '{"met":true}']) {
      expect(() => parseFacts(text), text).toThrow(InvalidFacts);
    }
    // A refusal never repeats a value: a token pasted by mistake is not echoed.
    expect(() => parseFacts('{"token":"sk-ant-oat01-secret"}')).toThrow(/^The facts file has a value this command does not accept: token$/);
  });
});

it("prints the report with the right exit code, and a blocked readiness names the command", async () => {
  const cli = resolveBuiltCli();
  if (!cli) return;
  const run = (args: string[], env: NodeJS.ProcessEnv = {}) => new Promise<{ code: number; stdout: string; stderr: string }>((resolve) => {
    const clean = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.toUpperCase().startsWith("ARCANE_SECURITY_")));
    execFile(process.execPath, [cli, "security", ...args], { cwd: root, env: { ...clean, ...env } },
      (error, stdout, stderr) => resolve({ code: error ? Number(error.code) : 0, stdout, stderr }));
  });
  const facts = join(dir, "facts.json");
  await writeFile(facts, JSON.stringify(everything));
  const good = await run(["setup", "verify", "--facts", facts]);
  expect(good.code).toBe(0);
  expect(good.stdout).toContain("Every requirement is met.");
  expect(good.stdout.split("\n")[0]).toContain("a public repository can enforce the gate on any plan");
  expect((await run(["setup", "verify"])).code).toBe(0);

  await writeFile(facts, JSON.stringify({ ...everything, token: "whitespace" }));
  const bad = await run(["setup", "verify", "--facts", facts]);
  expect(bad.code).toBe(1);
  expect(bad.stdout).toContain("[not met] The model token is entered and well formed. The secret contains a space or a line break.");
  await writeFile(facts, '{"token":"oops"}');
  expect(await run(["setup", "verify", "--facts", facts]))
    .toEqual({ code: 2, stdout: "", stderr: "The facts file has a value this command does not accept: token.\n" });
  expect((await run(["setup", "verify", "--ref", "missing"])).code).toBe(2);

  // Readiness in a project that declares the check, with no feed configured.
  const base = git("rev-parse", "HEAD");
  await commit({ "note.md": "x" });
  const head = git("rev-parse", "HEAD");
  const blocked = await run(["readiness", "--base", base, "--head", head], { ARCANE_SECURITY_REPOSITORY: "fixture" });
  expect(blocked.code).toBe(1);
  expect(JSON.parse(blocked.stdout)).toEqual({
    ready: false, blockers: ["invalid-revision-or-unavailable-evidence"],
    message: "This project declares the check but no feed is configured. Run `spell security setup verify` to see what is missing.",
  });
  // With a feed configured, the same failure does not point at the setup.
  const other = await run(["readiness", "--base", base, "--head", "0".repeat(40)], { ARCANE_SECURITY_REPOSITORY: "fixture", ARCANE_SECURITY_FEED: join(dir, "feed.json") });
  expect(JSON.parse(other.stdout)).toEqual({ ready: false, blockers: ["invalid-revision-or-unavailable-evidence"] });
}, HEAVY_TEST_TIMEOUT);
