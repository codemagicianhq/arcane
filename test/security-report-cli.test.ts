import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdir, readFile, readdir, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createFixtureDir, removeFixtureDir, runGit } from "./helpers/git-fixture.js";
import { resolveBuiltCli } from "./helpers/resolve-cli.js";
import { VERY_HEAVY_TEST_TIMEOUT } from "./helpers/timeouts.js";
import { readiness } from "../src/modules/security-readiness.js";
import { categories } from "../src/modules/security-report-model.js";
import { history, location } from "../src/modules/security-report-store.js";

const cli = resolveBuiltCli();
const note = "Inspected the fixture.";
const details = {
  scope: "focused", target: "reader", verdict: "fail", boundary: note, verification: note,
  coverage: note, dependencies: note, secrets: note,
  checks: categories.map(area => ({ area, note, status: "pass" })),
  findings: [{ title: "Unbounded read", severity: "high", impact: "Memory pressure", evidence: "reader.ts line 1",
    fix: "Set a maximum.", verification: "Test a large input." }],
};

describe.skipIf(!cli)("security report CLI", () => {
  let temp: string, repo: string, store: string, feed: string, reviews: string, base: string, head: string;
  const git = (...args: string[]) => runGit(repo, ["-c", "user.name=Test", "-c", "user.email=test@example.invalid", ...args]);
  const run = (...args: string[]) => {
    const env = { ...process.env };
    for (const key of Object.keys(env)) if (/^(GIT|ARCANE_SECURITY)_/.test(key)) delete env[key];
    return promisify(execFile)(process.execPath, [cli!, "security", ...args], {
      cwd: repo, env: { ...env, CI: "true", ARCANE_SECURITY_REPOSITORY: "example", ARCANE_SECURITY_STORE: store,
        ARCANE_SECURITY_REVIEWS: reviews, ARCANE_SECURITY_FEED: feed },
    });
  };
  beforeEach(async () => {
    temp = await createFixtureDir("private-audit");
    repo = join(temp, "repo");
    store = join(temp, "store");
    reviews = join(temp, "reviews");
    feed = join(temp, "feed.json");
    await mkdir(repo);
    await mkdir(reviews);
    await writeFile(feed, JSON.stringify({ generated_at: new Date().toISOString(), packages: {} }));
    git("init", "-qb", "main");
    await writeFile(join(repo, "package.json"), "{}");
    await writeFile(join(repo, "package-lock.json"), '{"lockfileVersion":3,"packages":{"":{}}}');
    git("add", "-A");
    git("commit", "-qm", "base");
    base = git("rev-parse", "HEAD");
    git("switch", "-qc", "topic");
    await writeFile(join(repo, "reader.ts"), "export const size = 1;");
    git("add", "-A");
    git("commit", "-qm", "topic");
    head = git("rev-parse", "HEAD");
  });
  afterEach(async () => { await removeFixtureDir(temp); });

  it("automatically saves a failed decision with full detail, then a distinct override without changing public output", async () => {
    const options = { repository: "example", store, reviews, feed, base, head, branch: "topic" };
    const { binding } = await readiness(repo, options);
    const input = join(temp, "private.json"), ledger = join(temp, "record.json");
    await writeFile(input, JSON.stringify({ ...details, binding }), { mode: 0o600 });
    const args = ["review", "record", "--base", base, "--head", head, "--pr", "12", "--scope", "focused", "--binding", binding,
      "--author-access", "write", "--reviewer", "fixture-review", "--tool", "other", "--place", "local", "--ledger-out", ledger];
    const first = await run(...args, "--verdict", "fail", "--counts", "0,1,0,0", "--report-input", input);
    expect(first.stderr).toBe("");
    expect(JSON.parse(first.stdout)).toMatchObject({ recorded: true, binding, verdict: "fail" });
    const { dir } = await location(repo, options);
    const summary = await run("report", "--summary");
    expect(summary.stdout).toContain("High 1");
    expect(summary.stdout).toContain("Fix all high findings");
    expect(summary.stdout).not.toMatch(/Unbounded read|reader.ts|file:|example/);
    expect(summary.stderr).toBe("");
    const original = (await history(dir)).records[0];
    expect(original.audit?.findings[0].title).toBe("Unbounded read");
    for (const output of [first.stdout, await readFile(ledger, "utf8")]) {
      expect(output).not.toContain("Unbounded read");
      expect(output).not.toContain(temp);
    }
    expect((await readiness(repo, options)).ready).toBe(false);
    const second = await run(...args, "--verdict", "overridden", "--override-reason", "false-positive", "--counts", "0,1,0,0");
    expect(second.stderr).toBe("");
    const exception = await run("report", "--summary");
    expect(exception.stdout).toContain("Exception recorded");
    expect(exception.stdout).not.toContain("Fix all");
    expect((await history(dir)).records.map(r => r.verdict)).toEqual(["overridden", "fail"]);
    expect((await readiness(repo, options)).ready).toBe(true);
    const rejected = await run(...args, "--verdict", "incomplete", "--counts", "0,0,0,0", "--report-input", input);
    expect(rejected.stderr).toContain("details refused");
    expect((await history(dir)).records[0].audit).toBeUndefined();
    expect((await readiness(repo, options)).ready).toBe(false);
    await rename(join(store, "reports"), join(store, "old"));
    await writeFile(join(store, "reports"), "blocked");
    const broken = await run(...args, "--verdict", "pass", "--counts", "0,0,0,0");
    expect(broken.stderr).toContain("Private report or history unavailable");
    expect(broken.stderr).not.toContain(temp);
    expect(JSON.parse(broken.stdout)).toMatchObject({ recorded: true, verdict: "pass" });
    expect((await readiness(repo, options)).ready).toBe(true);

  }, VERY_HEAVY_TEST_TIMEOUT);

  it("only reads the current branch and never initializes, opens or rebuilds history", async () => {
    const summary = () => run("report", "--summary");
    expect((await summary()).stdout).toContain("unknown");
    for (const option of ["--open", "--print-path", "--history", "--compare", "--template"]) {
      await expect(run("report", "--summary", option)).rejects.toMatchObject({ code: 1 });
    }
    await expect(run("report", "--summary", "--save", feed)).rejects.toMatchObject({ code: 1 });
    await expect(readdir(store)).rejects.toMatchObject({ code: "ENOENT" });
    const input = join(temp, "audit.json");
    await writeFile(input, JSON.stringify(details), { mode: 0o600 });
    await run("report", "--save", input);
    const { dir } = await location(repo, { store, repository: "example" });
    await rename(join(dir, "index.html"), join(dir, "preserve"));
    expect((await summary()).stdout).toContain("High 1");
    expect(await readdir(dir)).not.toContain("index.html");
    git("switch", "-qc", "another");
    expect((await summary()).stdout).toContain("unknown");
    git("switch", "-q", "topic");
    git("commit", "--allow-empty", "-qm", "next");
    const stale = await summary();
    expect(stale.stdout).toContain("Different revision");
    expect(stale.stdout).not.toContain("Fix all");
    const [{ id }] = (await history(dir)).records;
    await writeFile(join(dir, id, "report.json"), "{}");
    expect((await summary()).stdout).toContain("unknown");
  }, VERY_HEAVY_TEST_TIMEOUT);

  it("keeps paths out of CI output and never grants readiness from a standalone review", async () => {
    const input = join(temp, "audit.json");
    const template = await run("report", "--template");
    expect(JSON.parse(template.stdout)).toMatchObject({ verdict: "incomplete" });
    await writeFile(input, JSON.stringify({ ...details, verdict: "pass", findings: [] }), { mode: 0o600 });
    const saved = await run("report", "--save", input, "--print-path");
    expect(saved.stdout.trim()).toBe("Review saved · pass");
    expect(saved.stderr).toBe("");
    expect((await run("report", "--summary")).stdout).toBe("");
    expect((await run("report", "--history")).stdout.trim()).toBe("Review history");
    const check = await readiness(repo, { repository: "example", store, reviews, feed, base, head });
    expect(check.blockers).toContain("review-required");
  }, VERY_HEAVY_TEST_TIMEOUT);
});
