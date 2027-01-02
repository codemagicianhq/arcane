import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import { parse } from "yaml";
import { categories } from "../src/modules/security-report-model.js";
import { createFixtureDir, removeFixtureDir } from "./helpers/fixture-dir.js";
import { TIMING_TEST_TIMEOUT } from "./helpers/timeouts.js";
import { fixtureGitEnv, runGit } from "./helpers/git-fixture.js";
import { resolveBuiltCli } from "./helpers/resolve-cli.js";
import {
  actions, allowedTools, approvalEnvironment, deniedTools, feedArtifact, feedTemplate, gateCheckName, hostedGateTemplate, reviewEnvironment,
} from "../src/modules/security-template-hosted.js";

interface Step { id?: string; name?: string; uses?: string; run?: string; if?: string; env?: Record<string, string>; with?: Record<string, unknown> }
interface Job { name: string; steps: Step[]; environment?: string; permissions: Record<string, string>; if?: string; needs?: unknown }
interface Workflow { on: Record<string, unknown>; permissions: unknown; env: Record<string, string>; jobs: Record<"evaluate" | "review" | "approve" | "gate", Job> }

const render = (reviewer: "claude" | "codex") => {
  const text = hostedGateTemplate(reviewer, "1.2.3");
  return { text, flow: parse(text) as Workflow };
};
const step = (job: Job, name: string) => {
  const found = job.steps.find(item => item.id === name || item.name === name);
  if (!found) throw new Error("No step " + name);
  return found;
};

describe("the rendered workflow", () => {
  for (const reviewer of ["claude", "codex"] as const) {
    it("is valid YAML with four jobs and the secret only in review (" + reviewer + ")", () => {
      const { text, flow } = render(reviewer);
      expect(Object.keys(flow.jobs)).toEqual(["evaluate", "review", "approve", "gate"]);
      expect(Object.keys(flow.on)).toEqual(["pull_request_target"]);
      expect(flow.permissions).toEqual({});
      expect(flow.jobs.gate.name).toBe(gateCheckName);
      // No YAML anchors or aliases: every job reads on its own.
      expect(text).not.toMatch(/^\s*- [&*]\w+$|: [&*]a\d+$/m);

      for (const name of ["evaluate", "gate"] as const) {
        const job = JSON.stringify(flow.jobs[name]);
        expect(job, name).not.toContain("secrets.");
        expect(flow.jobs[name], name).not.toHaveProperty("environment");
      }
      expect(flow.jobs.review.environment).toBe(reviewEnvironment);
      expect(JSON.stringify(flow.jobs.approve)).not.toContain("secrets.");
      const secret = reviewer === "claude" ? "secrets.CLAUDE_CODE_OAUTH_TOKEN" : "secrets.OPENAI_API_KEY";
      expect(JSON.stringify(flow.jobs.review)).toContain(secret);
      expect(text.split(secret).length - 1).toBe(2);

      // Every action is pinned to a full commit, and the CLI to one version.
      const used = Object.values(flow.jobs).flatMap(job => job.steps.map(item => item.uses)).filter(Boolean) as string[];
      expect(used.length).toBeGreaterThan(2);
      for (const action of used) expect(action).toMatch(/^[\w.-]+\/[\w.-]+@[0-9a-f]{40}$/);
      expect(flow.env.ARCANE_CLI).toBe("arcane-cli@1.2.3");
      expect(text).not.toMatch(/npx|@latest|npm (?:ci|run|test)/);
      expect(text).not.toContain("author_association");
    });

    it("keeps the pull request as data and prints nothing of the answer (" + reviewer + ")", () => {
      const { flow } = render(reviewer);
      // The pull request's files exist only in review, under pr-head. No step runs, sources or installs from there.
      for (const name of ["evaluate", "gate"] as const) {
        expect(flow.jobs[name].steps.some(item => item.uses), name).toBe(false);
      }
      const checkouts = flow.jobs.review.steps.filter(item => item.uses === actions.checkout);
      expect(checkouts.map(item => item.with?.path)).toEqual([undefined, "pr-head"]);
      expect(checkouts.every(item => item.with?.["persist-credentials"] === false)).toBe(true);
      for (const job of Object.values(flow.jobs)) {
        for (const item of job.steps) {
          expect(item["working-directory" as keyof Step] ?? "", item.name).not.toContain("pr-head");
          for (const line of (item.run ?? "").split("\n")) {
            if (!line.includes("pr-head")) continue;
            // The two allowed mentions: the reviewer's prompt, and the prefix removed from finding paths.
            expect(line, item.name).toMatch(/pull_request_dir|--root pr-head/);
          }
        }
      }
      // A runner may log a step environment before any shell code executes.
      const all = Object.values(flow.jobs).flatMap(job => job.steps);
      expect(all.some(item => (item.uses ?? "").includes("upload-artifact"))).toBe(false);
      expect(JSON.stringify(all)).not.toMatch(/structured_output\b.*outputs\.answer|outputs\.(structured_output|final-message|answer)|"ANSWER":|local-review-/);
      const checker = step(flow.jobs.review, "check");
      expect(checker.run).not.toMatch(/GITHUB_STEP_SUMMARY|cat [^\n]*answer/);
      expect(JSON.stringify(flow)).not.toContain("claude-execution-output.json");
      if (reviewer === "claude") {
        expect(step(flow.jobs.review, "model").uses).toBe(actions.claude);
        expect(checker.env?.CLAUDE_EXECUTION_FILE).toBe("${{ steps.model.outputs.execution_file }}");
      } else {
        expect(checker.env).not.toHaveProperty("CLAUDE_EXECUTION_FILE");
        expect(step(flow.jobs.review, "model").with?.["output-file"]).toBe("${{ runner.temp }}/answer.json");
      }
    });
  }

  it("asks for approval of a CI definition change only after a passing review, in a job that runs nothing of the pull request", () => {
    const { text, flow } = render("claude");
    const job = flow.jobs.approve;
    expect(job.environment).toBe(approvalEnvironment);
    expect(job.needs).toEqual(["evaluate", "review"]);
    // No declared path changed, or the review did not pass: the job is skipped and nobody is asked.
    expect(job.if).toBe("needs.evaluate.outputs.ci_changed != '0' && needs.review.outputs.verdict == 'pass'");
    expect(job.if).not.toContain("always()");
    expect(job.permissions).toEqual({ actions: "read" });
    // One step, no action, no checkout, no install: nothing from the pull request or from npm runs here.
    expect(job.steps.map(item => [item.uses, item.name])).toEqual([[undefined, "Confirm that the maintainer approved this run"]]);
    expect(job.steps[0].run).not.toMatch(/git |npm |spell |pr-head|HEAD_SHA/);
    // The check waits for the approval job, and still runs when that job was skipped or rejected.
    expect(flow.jobs.gate.needs).toEqual(["evaluate", "review", "approve"]);
    expect(flow.jobs.gate.if).toBe("always()");
    // A label is not an approval: the workflow never reads one and is not started by one.
    expect(text).not.toMatch(/label/i);
    expect(text).toContain("#   6. Only if the project declares a CI definition: an environment named `" + approvalEnvironment + "`");
  });

  it("confines the claude reviewer: named tools, every other tool denied, no project settings, no full output", () => {
    const model = step(render("claude").flow.jobs.review, "model");
    expect(model.uses).toBe(actions.claude);
    const args = String(model.with?.claude_args);
    expect(args).toContain('--allowedTools "Read,Grep,Glob"');
    const denied = /--disallowedTools "([^"]+)"/.exec(args)?.[1].split(",") ?? [];
    expect(denied).toEqual([...deniedTools]);
    // Every tool the spike's session offered beyond the three, and the ones known to run or write.
    const offered = ["CronCreate", "CronDelete", "CronList", "EnterWorktree", "ExitWorktree", "ListAgents", "ReportFindings",
      "ScheduleWakeup", "SendMessage", "Skill", "TaskStop", "ToolSearch", "Workflow", "Bash", "Edit", "Write", "WebFetch"];
    for (const tool of offered) expect(denied, tool).toContain(tool);
    expect(denied.filter(tool => (allowedTools as readonly string[]).includes(tool))).toEqual([]);
    expect(args).toContain("--permission-mode default");
    expect(args).toContain("--setting-sources user");
    expect(model.with?.show_full_output).toBe("false");
    expect(model.with).not.toHaveProperty("allowed_non_write_users");
    expect(model.with).not.toHaveProperty("allowed_bots");
  });

  it("says in the codex variant that it needs a billed API key and has not been run", () => {
    const { text, flow } = render("codex");
    expect(text).toMatch(/^# The codex reviewer needs an OpenAI API key, which is billed per use\./m);
    expect(text).toMatch(/^# Arcane has not run this variant\./m);
    expect(step(flow.jobs.review, "model")).toMatchObject({ uses: actions.codex, with: { "safety-strategy": "read-only" } });
    expect(render("claude").text).not.toContain("OPENAI");
  });

  it("refuses a version that is not three numbers", () => {
    expect(() => hostedGateTemplate("claude", "1.2.3 && echo")).toThrow("Invalid version");
  });
});

describe("the feed workflow", () => {
  const text = feedTemplate("security/catalog.json", "1.2.3");
  const flow = parse(text) as unknown as { on: Record<string, unknown>; permissions: unknown; jobs: Record<string, Job> };

  it("is valid YAML that runs on a schedule or by hand, holds no secret and writes nowhere", () => {
    expect(Object.keys(flow.on)).toEqual(["schedule", "workflow_dispatch"]);
    expect(Object.keys(flow.jobs)).toEqual(["collect-a", "collect-b", "agree"]);
    expect(flow.permissions).toEqual({});
    expect(text).not.toMatch(/secrets\.|environment:|git push|gh api|contents: write|pull-requests|id-token/);
    for (const job of Object.values(flow.jobs)) expect(job.permissions).toEqual({ contents: "read" });
    const used = Object.values(flow.jobs).flatMap(job => job.steps.map(item => item.uses)).filter(Boolean) as string[];
    expect(used.length).toBe(8);
    for (const action of used) expect(action).toMatch(/^[\w.-]+\/[\w.-]+@[0-9a-f]{40}$/);
    expect(text).toContain("ARCANE_CLI: arcane-cli@1.2.3");
    // The two collections are separate jobs with the same steps.
    expect(JSON.stringify(flow.jobs["collect-a"]).replaceAll("candidate-a", "").replace("collect a", ""))
      .toBe(JSON.stringify(flow.jobs["collect-b"]).replaceAll("candidate-b", "").replace("collect b", ""));
  });

  it("publishes only after the comparison step, with nothing that runs on failure", () => {
    const steps = flow.jobs.agree.steps;
    const compare = steps.findIndex(item => item.id === "agree");
    const publish = steps.findIndex(item => item.uses === actions.upload);
    expect(compare).toBeGreaterThan(-1);
    expect(publish).toBe(compare + 1);
    expect(steps[publish].with).toMatchObject({ name: feedArtifact, "if-no-files-found": "error" });
    expect(steps.every(item => item.if === undefined)).toBe(true);
    expect(flow.jobs.agree).not.toHaveProperty("if");
    expect(flow.jobs.agree.needs).toEqual(["collect-a", "collect-b"]);
  });

  it("refuses a catalog that is not a plain path inside the repository", () => {
    for (const bad of ["", "/etc/passwd", "../catalog.json", "a/../b.json", "a b.json", "a//b", "$(x).json", "a/./b"]) {
      expect(() => feedTemplate(bad, "1.2.3"), bad).toThrow("Invalid catalog path");
    }
    expect(() => feedTemplate("catalog.json", "latest")).toThrow("Invalid version");
  });
});

// The steps are run as written, with the built CLI standing in for the installed one and a stub for `gh`.
describe.skipIf(process.platform === "win32")("the workflow's steps, run against a fixture", () => {
  let dir: string;
  let env: NodeJS.ProcessEnv;
  let base: string;
  const flow = render("claude").flow;
  const git = (cwd: string, ...args: string[]) => runGit(cwd, args[0] === "init" ? args
    : ["-c", "user.name=Test", "-c", "user.email=test@example.invalid", ...args]);

  function bash(script: string, extra: Record<string, string>, cwd = dir) {
    return new Promise<{ code: number; out: string }>(resolve => {
      execFile("bash", ["-c", script], { cwd, env: { ...env, ...extra } }, (error, stdout, stderr) => {
        resolve({ code: error ? (typeof error.code === "number" ? error.code : 1) : 0, out: stdout + stderr });
      });
    });
  }
  const outputs = async () => Object.fromEntries((await readFile(join(dir, "output"), "utf8")).split("\n")
    .filter(line => /^[a-z_]+=/.test(line)).map(line => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)]));
  /** Commits a file on a topic branch of the origin and fetches the pull request the way the workflow does. */
  async function pullRequest(file: string, data: string) {
    const work = join(dir, "work");
    git(work, "switch", "-qC", "topic", base);
    await mkdir(join(work, file, ".."), { recursive: true });
    await writeFile(join(work, file), data);
    git(work, "add", "-A");
    git(work, "commit", "-qm", "change");
    git(work, "push", "-qf", "origin", "topic");
    const head = git(work, "rev-parse", "HEAD");
    await removeFixtureDir(join(dir, "pr"));
    await writeFile(join(dir, "output"), "");
    const shas = { BASE_SHA: base, HEAD_SHA: head, PR: "7" };
    const fetched = await bash(step(flow.jobs.evaluate, "Fetch the pull request as Git objects, with no checkout").run!,
      { ...shas, GH_TOKEN: "x", SERVER: "file://" + dir, REPO: "origin" });
    expect(fetched, fetched.out).toMatchObject({ code: 0 });
    return shas;
  }
  const decide = (shas: Record<string, string>, access: string) =>
    bash(step(flow.jobs.evaluate, "decide").run!, { ...shas, ACCESS: access }, join(dir, "pr"));

  beforeEach(async () => {
    dir = await createFixtureDir("hosted-gate");
    const bin = join(dir, "bin");
    await mkdir(bin);
    await writeFile(join(bin, "spell"), '#!/bin/sh\nexec node "' + resolveBuiltCli() + '" "$@"\n');
    // The stub answers the permission lookup from a file and accepts the findings upload.
    await writeFile(join(bin, "gh"), '#!/bin/sh\ncase "$*" in *collaborators*) cat "$GH_PERMISSION" ;; */files*) echo route.ts ;;\n'
      + '  */zip) printf zip ;; *.digest) echo "$GH_DIGEST" ;; */artifacts) cat "$GH_ARTIFACTS" ;; */runs\\?*) cat "$GH_RUNS" ;;\n'
      + '  */approvals) [ -n "$GH_APPROVALS" ] || exit 1; cat "$GH_APPROVALS" ;; esac\n');
    await chmod(join(bin, "spell"), 0o755);
    await chmod(join(bin, "gh"), 0o755);
    for (const name of ["feed", "store", "reviews"]) await mkdir(join(dir, name));
    await writeFile(join(dir, "feed", "feed.json"), JSON.stringify({ generated_at: new Date().toISOString(), packages: {} }));
    env = {
      ...fixtureGitEnv(), PATH: bin + ":" + process.env.PATH, RUNNER_TEMP: dir,
      GITHUB_OUTPUT: join(dir, "output"), GITHUB_STEP_SUMMARY: join(dir, "summary"),
      ARCANE_SECURITY_REPOSITORY: "1", ARCANE_SECURITY_FEED: join(dir, "feed", "feed.json"),
      ARCANE_SECURITY_STORE: join(dir, "store"), ARCANE_SECURITY_REVIEWS: join(dir, "reviews"),
    };
    const work = join(dir, "work");
    await mkdir(join(work, "docs"), { recursive: true });
    git(work, "init", "-qb", "main");
    await writeFile(join(work, ".arcane.json"), JSON.stringify({ security: { ci_definition: ["scripts/**"] } }));
    await writeFile(join(work, "package.json"), '{"scripts":{"install":"exit 1"}}');
    await writeFile(join(work, "package-lock.json"), '{"lockfileVersion":3,"packages":{"":{}}}');
    await writeFile(join(work, "docs", "threat-model.md"), "Synthetic model");
    git(work, "add", "-A");
    git(work, "commit", "-qm", "base");
    base = git(work, "rev-parse", "HEAD");
    await mkdir(join(dir, "origin.git"));
    git(join(dir, "origin.git"), "init", "-q", "--bare");
    git(join(dir, "origin.git"), "config", "uploadpack.allowAnySHA1InWant", "true");
    git(work, "remote", "add", "origin", join(dir, "origin.git"));
    git(work, "push", "-q", "origin", "main");
  });
  afterEach(async () => { await removeFixtureDir(dir); });

  it("evaluates from Git objects alone, reviews for a write author and records what the review said", async () => {
    const shas = await pullRequest("route.ts", "fetch(input)");
    // Nothing of the pull request is on disk beside the object store.
    expect(await readFile(join(dir, "pr", "route.ts"), "utf8").catch(() => null)).toBeNull();
    expect(await decide(shas, "write")).toMatchObject({ code: 0 });
    const first = await outputs();
    expect(first).toMatchObject({ scope: "focused", blockers: "review-required", review: "true",
      threat_model: "docs/threat-model.md", ci_changed: "0" });
    expect(first.binding).toMatch(/^[0-9a-f]{64}$/);

    const record = step(flow.jobs.gate, "record").run!;
    const final = step(flow.jobs.gate, "Decide").run!;
    const values = { ...shas, BINDING: first.binding, DEMANDED: "focused", ACCESS: "write", RUN: "52412036260",
      SCOPE: "focused", CRITICAL: "0", HIGH: "0", MEDIUM: "0", LOW: "1" };
    // A review job that failed is recorded as incomplete, whatever it claimed, and the check stays red.
    await bash(record, { ...values, RESULT: "failure", VERDICT: "pass" }, join(dir, "pr"));
    expect(JSON.parse(await readFile(join(dir, "ledger.json"), "utf8"))).toMatchObject({ verdict: "incomplete", counts: { low: 0 } });
    expect(await bash(final, { ...shas, ACCESS: "write" }, join(dir, "pr"))).toMatchObject({ code: 1 });
    // So is a missing verdict.
    await bash(record, { ...values, RESULT: "success", VERDICT: "" }, join(dir, "pr"));
    expect(JSON.parse(await readFile(join(dir, "ledger.json"), "utf8"))).toMatchObject({ verdict: "incomplete" });
    // A fail is red, a pass is green.
    await bash(record, { ...values, RESULT: "success", VERDICT: "fail", HIGH: "1" }, join(dir, "pr"));
    expect(await bash(final, { ...shas, ACCESS: "write" }, join(dir, "pr"))).toMatchObject({ code: 1 });
    await bash(record, { ...values, RESULT: "success", VERDICT: "pass" }, join(dir, "pr"));
    const green = await bash(final, { ...shas, ACCESS: "write" }, join(dir, "pr"));
    expect(green).toMatchObject({ code: 0 });
    expect(green.out).toContain("ready=true scope=focused blockers=");
    expect(JSON.parse(await readFile(join(dir, "ledger.json"), "utf8"))).toMatchObject({
      pr: 7, verdict: "pass", reviewer_tool: "claude", reviewer_place: "ci", author_access: "write", ci_definition: "unchanged",
    });
  }, TIMING_TEST_TIMEOUT);

  it("gives an author without write access the deterministic result and says the review needs the maintainer", async () => {
    const access = step(flow.jobs.evaluate, "access").run!;
    const lookup = async (permission: string, extra: Record<string, string> = {}) => {
      await writeFile(join(dir, "output"), "");
      await writeFile(join(dir, "permission"), permission);
      await bash(access, { GH_TOKEN: "x", REPO: "o/r", AUTHOR: "someone", AUTHOR_TYPE: "User",
        GH_PERMISSION: join(dir, "permission"), ...extra });
      return (await outputs()).access;
    };
    expect(await lookup("admin")).toBe("write");
    expect(await lookup("maintain")).toBe("write");
    expect(await lookup("write")).toBe("write");
    expect(await lookup("read")).toBe("outside");
    expect(await lookup("")).toBe("outside");
    // A bot, and a login that is not a plain name, are never looked up.
    expect(await lookup("admin", { AUTHOR_TYPE: "Bot", AUTHOR: "dependabot[bot]" })).toBe("outside");
    expect(await lookup("admin", { AUTHOR: "a/../b" })).toBe("outside");

    const shas = await pullRequest("route.ts", "fetch(input)");
    const decided = await decide(shas, "outside");
    expect(decided).toMatchObject({ code: 0 });
    expect(decided.out).toContain("The security review of this pull request needs the maintainer.");
    expect(await outputs()).toMatchObject({ blockers: "review-required", review: "false" });
    const final = await bash(step(flow.jobs.gate, "Decide").run!, { ...shas, ACCESS: "outside" }, join(dir, "pr"));
    expect(final.code).toBe(1);
    expect(final.out).toContain("needs the maintainer");
  }, TIMING_TEST_TIMEOUT);

  it("does not start the review while another blocker stands, and holds a CI definition change", async () => {
    const secret = await pullRequest("route.ts", 'const token = "ghp_' + "A1b2".repeat(9) + '";');
    await decide(secret, "write");
    expect(await outputs()).toMatchObject({ review: "false" });
    expect((await outputs()).blockers.split(",")).toEqual(expect.arrayContaining(["secret", "review-required"]));

    const shas = await pullRequest("scripts/`evil`<b>.ts", "export {};");
    await decide(shas, "write");
    const held = await outputs();
    expect(held).toMatchObject({ scope: "full", review: "true", ci_changed: "1" });
    expect(held.blockers.split(",").sort()).toEqual(["ci-approval-required", "review-required"]);
    // The path is shown as plain characters only.
    const summary = await readFile(join(dir, "summary"), "utf8");
    expect(summary).toContain("- `scripts/?evil??b?.ts`");
    // A passing review does not turn the check green: the approval is still missing.
    await bash(step(flow.jobs.gate, "record").run!, { ...shas, BINDING: held.binding, DEMANDED: "full", ACCESS: "write",
      RUN: "52412036260", RESULT: "success", VERDICT: "pass", SCOPE: "full", CRITICAL: "0", HIGH: "0", MEDIUM: "0", LOW: "0" },
    join(dir, "pr"));
    const final = await bash(step(flow.jobs.gate, "Decide").run!, { ...shas, ACCESS: "write" }, join(dir, "pr"));
    expect(final.code).toBe(1);
    expect(final.out).toContain("blockers=ci-approval-required");
  }, TIMING_TEST_TIMEOUT);

  it("passes a CI definition change only on the approval job's success, and records it as approved", async () => {
    const shas = await pullRequest("scripts/build.ts", "export {};");
    await decide(shas, "write");
    const held = await outputs();
    expect(held).toMatchObject({ review: "true", ci_changed: "1" });
    const values = { ...shas, BINDING: held.binding, DEMANDED: "full", ACCESS: "write", RUN: "52412036260",
      RESULT: "success", VERDICT: "pass", SCOPE: "full", CRITICAL: "0", HIGH: "0", MEDIUM: "0", LOW: "0", CI_CHANGED: "1" };
    const record = step(flow.jobs.gate, "record").run!;
    const final = () => bash(step(flow.jobs.gate, "Decide").run!, { ...shas, ACCESS: "write" }, join(dir, "pr"));
    const ledger = async () => (JSON.parse(await readFile(join(dir, "ledger.json"), "utf8")) as { ci_definition: string }).ci_definition;

    // Rejected, skipped or absent (a cancelled job reads the same way): the review is recorded, the change stays unapproved, the check is red.
    for (const result of ["failure", "skipped", ""]) {
      await bash(record, { ...values, APPROVAL: result }, join(dir, "pr"));
      expect(await ledger(), result).toBe("unapproved");
      expect((await final()).code, result).toBe(1);
    }
    // An approval cannot lift a review that did not pass.
    await bash(record, { ...values, APPROVAL: "success", VERDICT: "fail", HIGH: "1" }, join(dir, "pr"));
    expect(await ledger()).toBe("unapproved");
    expect((await final()).code).toBe(1);
    // Approved after a passing review: recorded as approved, and the check is green.
    await bash(record, { ...values, APPROVAL: "success" }, join(dir, "pr"));
    expect(await ledger()).toBe("approved");
    const green = await final();
    expect(green, green.out).toMatchObject({ code: 0 });
    expect(green.out).toContain("ready=true scope=full blockers=");
  }, TIMING_TEST_TIMEOUT);

  it("fails the approval job unless GitHub shows an approval of this run for the approval environment", async () => {
    const confirm = step(flow.jobs.approve, "Confirm that the maintainer approved this run").run!;
    const ask = async (approvals: unknown) => {
      const file = join(dir, "approvals.json");
      await writeFile(file, typeof approvals === "string" ? approvals : JSON.stringify(approvals));
      return (await bash(confirm, { GH_TOKEN: "x", REPO: "o/r", RUN: "1", ENVIRONMENT: approvalEnvironment, GH_APPROVALS: file })).code;
    };
    const review = (state: string, name: string) => ({ state, comment: "", environments: [{ name }], user: { login: "maintainer" } });
    expect(await ask([review("approved", approvalEnvironment)])).toBe(0);
    // An environment nobody protects starts the job with no approval on record: that is not an approval.
    expect(await ask([])).toBe(1);
    expect(await ask([review("rejected", approvalEnvironment)])).toBe(1);
    expect(await ask([review("approved", reviewEnvironment)])).toBe(1);
    expect(await ask({ message: "Not Found" })).toBe(1);
    expect(await ask("not json")).toBe(1);
    // The lookup itself failing is a failure too.
    expect((await bash(confirm, { GH_TOKEN: "x", REPO: "o/r", RUN: "1", ENVIRONMENT: approvalEnvironment, GH_APPROVALS: "" })).code).toBe(1);
  }, TIMING_TEST_TIMEOUT);

  it("records incomplete for a missing or invalid Claude execution file even with a stale pass", async () => {
    const check = step(flow.jobs.review, "check").run!;
    const checks = Object.fromEntries(categories.map(area => [area, "pass"]));
    const coverage = { base: "b".repeat(40), head: "a".repeat(40), checks };
    const pass = { verdict: "pass", scope: "full", counts: { critical: 0, high: 0, medium: 0, low: 0 }, findings: [], coverage };
    const result = { type: "result", subtype: "success", is_error: false, structured_output: pass };
    const file = join(dir, "reported path.json");
    // Neither the former default nor a previous extraction may substitute for this run.
    await writeFile(join(dir, "claude-execution-output.json"), JSON.stringify([result]));
    for (const content of [undefined, null, "", "PRIVATE-MARKER", JSON.stringify([result]) + " trailing text",
      JSON.stringify([result]) + "\n" + JSON.stringify([result]),
      "[]", JSON.stringify([{ type: "result", subtype: "success", is_error: false }]),
      JSON.stringify([{ ...result, is_error: true }]), JSON.stringify([{ ...result, subtype: "error" }])]) {
      await writeFile(join(dir, "output"), "");
      await writeFile(join(dir, "answer.json"), JSON.stringify(pass));
      if (typeof content === "string") await writeFile(file, content);
      const response = await bash(check, {
        CLAUDE_EXECUTION_FILE: content === null ? "" : file, DEMANDED: "full", BASE_SHA: coverage.base,
        HEAD_SHA: coverage.head, PR: "7", GH_TOKEN: "x", REPO: "o/r",
      });
      expect(response.code).toBe(0);
      expect(response.out).not.toContain("PRIVATE-MARKER");
      expect(await outputs()).toEqual({ verdict: "incomplete", scope: "full", critical: "0", high: "0", medium: "0", low: "0" });
    }
    await expect(readFile(join(dir, "upload.json"))).rejects.toMatchObject({ code: "ENOENT" });
  }, TIMING_TEST_TIMEOUT);

  it.each(["claude", "codex"] as const)("checks hosted coverage and reads %s answers only from files", async reviewer => {
    const check = step(render(reviewer).flow.jobs.review, "check").run!;
    const executionFile = join(dir, "custom execution log.json");
    const run = async (answer?: unknown) => {
      await writeFile(join(dir, "output"), "");
      if (answer !== undefined) {
        if (reviewer === "claude") {
          await writeFile(executionFile, JSON.stringify([
            { type: "system", subtype: "init" },
            { type: "result", subtype: "success", is_error: false, structured_output: answer },
          ]));
        } else await writeFile(join(dir, "answer.json"), JSON.stringify(answer));
      }
      const result = await bash(check, { ...(reviewer === "claude" ? { CLAUDE_EXECUTION_FILE: executionFile } : {}),
        DEMANDED: "full", BASE_SHA: "b".repeat(40), HEAD_SHA: "a".repeat(40), PR: "7",
        GH_TOKEN: "x", REPO: "o/r" });
      return { ...result, values: await outputs() };
    };
    const incomplete = { verdict: "incomplete", scope: "full", critical: "0", high: "0", medium: "0", low: "0" };
    const clean = { verdict: "pass", scope: "full", counts: { critical: 0, high: 0, medium: 0, low: 0 }, findings: [] };
    const checks = Object.fromEntries(categories.map(area => [area, "pass"]));
    const coverage = { base: "b".repeat(40), head: "a".repeat(40), checks };
    for (const invalid of [undefined, "", "not json", clean, { ...clean, coverage: { ...coverage, base: coverage.head } },
      { ...clean, coverage: { ...coverage, head: coverage.base } }, { ...clean, coverage: { ...coverage, checks: {} } },
      ...["incomplete", "fail", "PRIVATE-MARKER"].map(status => ({ ...clean,
        coverage: { ...coverage, checks: { ...checks, [categories[0]]: status } } }))]) {
      const result = await run(invalid);
      expect(result).toMatchObject({ code: 0, values: incomplete });
      expect(result.out).not.toContain("PRIVATE-MARKER");
    }
    const reviewed = await run({ ...clean, coverage });
    expect(reviewed.values).toEqual({ ...incomplete, verdict: "pass" });
    const finding = { severity: "high", path: "pr-head/route.ts", line: 1, title: "SECRET-MARKER input reaches fetch", detail: "x" };
    const good = await run({ ...clean, scope: "focused", findings: [finding], coverage });
    expect(good).toMatchObject({ code: 0, values: { verdict: "fail", scope: "focused", high: "1" } });
    expect(good.out).not.toContain("SECRET-MARKER");
    expect(JSON.parse(await readFile(join(dir, "upload.json"), "utf8"))).toMatchObject({ commit_sha: "a".repeat(40), ref: "refs/pull/7/head" });
  }, TIMING_TEST_TIMEOUT);

  it("takes the feed only from a successful scheduled or manual run on this repository's default branch", async () => {
    const feedStep = step(flow.jobs.evaluate, "feed").run!;
    const good = { id: 41, event: "schedule", conclusion: "success", head_branch: "main", head_repository: { full_name: "o/r" } };
    const attempt = async (runs: unknown[], artifacts: unknown[] = [{ id: 9, name: feedArtifact, expired: false }]) => {
      await writeFile(join(dir, "runs.json"), JSON.stringify({ workflow_runs: runs }));
      await writeFile(join(dir, "artifacts.json"), JSON.stringify({ artifacts }));
      return bash(feedStep, { GH_TOKEN: "x", REPO: "o/r", DEFAULT_BRANCH: "main", FEED_WORKFLOW: "security-feed.yml",
        FEED_ARTIFACT: "", GH_RUNS: join(dir, "runs.json"), GH_ARTIFACTS: join(dir, "artifacts.json"), GH_DIGEST: "sha256:0" });
    };
    const none = "No successful scheduled or manual run of the feed workflow on the default branch of this repository.";
    // Another repository (a fork whose branch is also called main), another branch, another event, a failed run.
    for (const change of [
      { head_repository: { full_name: "fork/r" } }, { head_branch: "topic" }, { event: "pull_request" },
      { event: "push" }, { conclusion: "failure" },
    ]) {
      const refused = await attempt([{ ...good, ...change }]);
      expect(refused, JSON.stringify(change)).toMatchObject({ code: 1 });
      expect(refused.out).toContain(none);
    }
    expect((await attempt([])).out).toContain(none);
    // An acceptable run is chosen past the others, and its artifact must be the named, unexpired one.
    for (const artifacts of [[], [{ id: 9, name: "other", expired: false }], [{ id: 9, name: feedArtifact, expired: true }]]) {
      const missing = await attempt([{ ...good, event: "push" }, good], artifacts);
      expect(missing).toMatchObject({ code: 1 });
      expect(missing.out).toContain("No feed artifact.");
    }
    // Then the download must match the digest GitHub reports for the artifact.
    const mismatch = await attempt([{ ...good, event: "workflow_dispatch" }]);
    expect(mismatch).toMatchObject({ code: 1 });
    expect(mismatch.out).toContain("The feed artifact does not match its digest.");
    expect(await readFile(join(dir, "output"), "utf8").catch(() => "")).not.toContain("artifact=");
  }, TIMING_TEST_TIMEOUT);

  it("stops the feed workflow at a disagreement, before anything is published", async () => {
    const feed = parse(feedTemplate("catalog.json", "1.2.3")) as unknown as { jobs: Record<string, Job> };
    const agree = step(feed.jobs.agree, "agree").run!;
    const work = join(dir, "work");
    await writeFile(join(work, "catalog.json"), '{"publicPackages":["sample"]}');
    const a = "a".repeat(64);
    const b = "b".repeat(64);
    for (const [side, sha] of [["a", a], ["b", b]]) {
      await mkdir(join(dir, side));
      await writeFile(join(dir, side, sha + ".json"), JSON.stringify({ side }));
    }
    const before = await readFile(join(dir, "feed", "feed.json"), "utf8");
    const disagreed = await bash(agree, { A: a, B: b, CATALOG_PATH: "catalog.json" }, work);
    expect(disagreed).toMatchObject({ code: 1 });
    expect(disagreed.out).toContain('"status":"disagreed"');
    expect(disagreed.out).toContain("The two collections do not agree. Nothing is published.");
    // The feed in place is the fixture's own: the step did not write one.
    expect(await readFile(join(dir, "feed", "feed.json"), "utf8")).toBe(before);
    // A missing digest from either collection stops it too.
    expect((await bash(agree, { A: a, B: "", CATALOG_PATH: "catalog.json" }, work)).out).toContain("A candidate digest is missing.");
    // The same bytes from both jobs are one collection, as the comparison command holds, and are refused.
    await writeFile(join(dir, "b", a + ".json"), JSON.stringify({ side: "a" }));
    const same = await bash(agree, { A: a, B: a, CATALOG_PATH: "catalog.json" }, work);
    expect(same).toMatchObject({ code: 1 });
    expect(same.out).toContain("Nothing is published.");
    expect(await readFile(join(dir, "feed", "feed.json"), "utf8")).toBe(before);
  }, TIMING_TEST_TIMEOUT);

  it("fills every placeholder of the reviewer's prompt", async () => {
    const work = join(dir, "work");
    await mkdir(join(work, ".arcane", "security"), { recursive: true });
    for (const name of ["review-prompt.md", "review-answer.schema.json"]) {
      await writeFile(join(work, ".arcane", "security", name), await readFile(new URL("../.arcane/security/" + name, import.meta.url)));
    }
    const result = await bash(step(flow.jobs.review, "contract").run!, { GH_TOKEN: "x", REPO: "o/r", PR: "7",
      BASE_SHA: "a".repeat(40), HEAD_SHA: "b".repeat(40), DEMANDED: "full", MODEL: "docs/threat-model.md" }, work);
    expect(result, result.out).toMatchObject({ code: 0 });
    const prompt = await readFile(join(dir, "prompt.md"), "utf8");
    expect(prompt).not.toMatch(/\{\{|\}\}/);
    expect(await readFile(join(work, "review-input", "changed-files.txt"), "utf8")).toBe("route.ts\n");
    for (const text of ["`pr-head`", "a".repeat(40), "b".repeat(40), "`review-input/changed-files.txt`", "`full`", "`docs/threat-model.md`"]) {
      expect(prompt).toContain(text);
    }
    const written = await readFile(join(dir, "output"), "utf8");
    expect(written).toMatch(/^prompt<<ARCANE_[0-9a-f]{32}\n/);
    const schema = /^schema=(.*)$/m.exec(written)?.[1] ?? "";
    expect(JSON.parse(schema)).toHaveProperty("properties.verdict");
    expect(JSON.parse(schema).properties.coverage.properties.checks.required).toEqual(categories);
    expect(JSON.parse(schema).required).toContain("coverage");
    expect(JSON.parse(schema).properties).not.toHaveProperty("evidence");
    expect(JSON.parse(await readFile(join(dir, "review-schema.json"), "utf8"))).toEqual(JSON.parse(schema));
    expect(prompt).toContain("Include coverage even for a clean review");
    // The schema is passed inside single quotes on the reviewer's command line.
    expect(schema).not.toContain("'");
  }, TIMING_TEST_TIMEOUT);
});
