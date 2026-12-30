import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import { parse } from "yaml";
import { createFixtureDir, removeFixtureDir } from "./helpers/fixture-dir.js";
import { TIMING_TEST_TIMEOUT } from "./helpers/timeouts.js";
import { fixtureGitEnv, runGit } from "./helpers/git-fixture.js";
import { resolveBuiltCli } from "./helpers/resolve-cli.js";
import {
  actions, allowedTools, deniedTools, gateCheckName, hostedGateTemplate, reviewEnvironment,
} from "../src/modules/security-template-hosted.js";

interface Step { id?: string; name?: string; uses?: string; run?: string; if?: string; env?: Record<string, string>; with?: Record<string, unknown> }
interface Job { name: string; steps: Step[]; environment?: string; permissions: Record<string, string>; if?: string; needs?: unknown }
interface Workflow { on: Record<string, unknown>; permissions: unknown; env: Record<string, string>; jobs: Record<"evaluate" | "review" | "gate", Job> }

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
    it("is valid YAML with three jobs and the secret only in review (" + reviewer + ")", () => {
      const { text, flow } = render(reviewer);
      expect(Object.keys(flow.jobs)).toEqual(["evaluate", "review", "gate"]);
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
      // The answer is never echoed, summarised or uploaded as an artifact.
      const all = Object.values(flow.jobs).flatMap(job => job.steps);
      expect(all.some(item => (item.uses ?? "").includes("upload-artifact"))).toBe(false);
      for (const item of all) {
        const run = item.run ?? "";
        if (!Object.values(item.env ?? {}).some(value => value.includes("structured_output") || value.includes("final-message")
          || value.includes("outputs.answer"))) continue;
        expect(run, item.name).not.toMatch(/echo[^;\n]*\$ANSWER|GITHUB_STEP_SUMMARY|cat [^\n]*answer/);
        expect(run.match(/\$ANSWER/g)?.length, item.name).toBe(1);
      }
    });
  }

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
    await writeFile(join(bin, "gh"), '#!/bin/sh\ncase "$*" in *collaborators*) cat "$GH_PERMISSION" ;; */files*) echo route.ts ;; esac\n');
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

  it("turns an empty, missing or refused answer into incomplete, and passes on a checked one", async () => {
    const check = step(flow.jobs.review, "check").run!;
    const run = async (answer: string) => {
      await writeFile(join(dir, "output"), "");
      const result = await bash(check, { ANSWER: answer, DEMANDED: "full", HEAD_SHA: "a".repeat(40), PR: "7",
        GH_TOKEN: "x", REPO: "o/r" });
      return { ...result, values: await outputs() };
    };
    const incomplete = { verdict: "incomplete", scope: "full", critical: "0", high: "0", medium: "0", low: "0" };
    for (const answer of ["", "\n", "not json", '{"verdict":"pass"}']) {
      const result = await run(answer);
      expect(result, answer).toMatchObject({ code: 0, values: incomplete });
    }
    const finding = { severity: "high", path: "pr-head/route.ts", line: 1, title: "SECRET-MARKER input reaches fetch", detail: "x" };
    const good = await run(JSON.stringify({ verdict: "pass", scope: "focused",
      counts: { critical: 0, high: 0, medium: 0, low: 0 }, findings: [finding] }));
    // The stated pass with a high finding is passed on as a fail with the counts recomputed, and nothing of it is printed.
    expect(good).toMatchObject({ code: 0, values: { verdict: "fail", scope: "focused", high: "1" } });
    expect(good.out).not.toContain("SECRET-MARKER");
    expect(JSON.parse(await readFile(join(dir, "upload.json"), "utf8"))).toMatchObject({ commit_sha: "a".repeat(40), ref: "refs/pull/7/head" });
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
    // The schema is passed inside single quotes on the reviewer's command line.
    expect(schema).not.toContain("'");
  }, TIMING_TEST_TIMEOUT);
});
