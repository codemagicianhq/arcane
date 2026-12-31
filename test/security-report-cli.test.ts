import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { chmod, mkdir, readFile, readdir, rename, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createFixtureDir, removeFixtureDir, runGit } from "./helpers/git-fixture.js";
import { resolveBuiltCli } from "./helpers/resolve-cli.js";
import { VERY_HEAVY_TEST_TIMEOUT } from "./helpers/timeouts.js";
import { afterRecording } from "../src/commands/security-report.js";
import { runCheck } from "../src/modules/security-review-check.js";
import { recordReview } from "../src/modules/security-review.js";
import type { LedgerRecord } from "../src/modules/security-ledger.js";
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

  it("keeps concurrent attempts from mixing public findings and private observations", async () => {
    const opts = { repository: "example", store, reviews, feed, base, head, branch: "topic" };
    const { binding } = await readiness(repo, opts);
    const reviewer = "concurrent-attempt";
    const sarifOut = join(temp, "out.sarif");
    const answers = await Promise.all(["First", "Second"].map(async label => {
      const answer = join(temp, label + ".json");
      await writeFile(answer, JSON.stringify({
        verdict: "fail", scope: "focused", counts: { critical: 0, high: 1, medium: 0, low: 0 },
        findings: [{ title: label, severity: "high", path: "reader.ts", line: 1, detail: "Missing size check." }],
        evidence: { base, head, boundary: label + " observation", verification: note, dependencies: note, secrets: note,
          coverage: note, checks: details.checks, actions: [{ impact: note, fix: note, verification: note }] },
      }), { mode: 0o600 });
      return { answer, reviewer, binding, sarifOut };
    }));
    vi.stubEnv("ARCANE_SECURITY_STORE", store);
    vi.stubEnv("ARCANE_SECURITY_REPOSITORY", opts.repository);
    vi.stubEnv("CI", "true");
    const cwd = vi.spyOn(process, "cwd").mockReturnValue(repo);
    try {
      const results = await Promise.allSettled(answers.map(input => runCheck(input)));
      expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
      expect(results.find(r => r.status === "rejected")?.reason.message).toContain("already in use");
      const winner = results[0].status === "fulfilled" ? "First" : "Second";
      const sarif = await readFile(sarifOut, "utf8");
      expect(sarif).toContain(winner);
      expect(sarif).not.toContain("observation");
      let decision: LedgerRecord | undefined;
      await recordReview(repo, { ...opts, pr: "12", reviewer, binding, scope: "focused", verdict: "fail",
        counts: "0,1,0,0", authorAccess: "write", tool: "other", place: "local", ledgerOut: join(temp, "ledger.json"),
      }, record => { decision = record; });
      await Promise.all([afterRecording(repo, decision), afterRecording(repo, decision)]);
      const { dir } = await location(repo, opts);
      const { records } = await history(dir);
      expect(records).toHaveLength(2);
      expect(records.flatMap(r => r.audit ? [r.audit.boundary] : [])).toEqual([winner + " observation"]);
      expect((await readdir(dir)).filter(name => name.startsWith(".audit-"))).toEqual([]);
    } finally {
      cwd.mockRestore();
      vi.unstubAllEnvs();
    }
  }, VERY_HEAVY_TEST_TIMEOUT);

  it("requires protected, bounded local answers and releases a reservation after output failure", async () => {
    const opts = { repository: "example", store, reviews, feed, base, head, branch: "topic" };
    const { binding } = await readiness(repo, opts);
    const answer = JSON.stringify({ verdict: "pass", scope: "focused", counts: { critical: 0, high: 0, medium: 0, low: 0 },
      findings: [], evidence: { base, head, boundary: note, verification: note, dependencies: note, secrets: note,
        coverage: note, checks: details.checks, actions: [] } });
    const input = join(temp, "answer.json"), sarif = join(temp, "safe.sarif");
    const check = (file: string, out = sarif) => run("review", "check", "--answer", file, "--sarif-out", out,
      "--binding", binding, "--reviewer", "protected-input");
    const refused = { code: 1, stdout: "", stderr: expect.stringContaining("protected answer") };
    const inside = join(repo, "answer.json");
    await writeFile(inside, answer, { mode: 0o600 });
    await expect(check(inside)).rejects.toMatchObject(refused);
    const legacy = { ...JSON.parse(answer), evidence: undefined };
    await writeFile(input, JSON.stringify(legacy), { mode: 0o600 });
    await expect(check(input)).rejects.toMatchObject({ code: 1, stdout: "", stderr: expect.stringContaining("requires evidence") });
    await writeFile(input, answer + " ".repeat(1_000_000));
    await expect(check(input)).rejects.toMatchObject(refused);
    await writeFile(input, answer);
    if (process.platform !== "win32") {
      const link = join(temp, "link");
      await symlink(input, link);
      await expect(check(link)).rejects.toMatchObject(refused);
      await chmod(input, 0o644);
      await expect(check(input)).rejects.toMatchObject(refused);
      await chmod(input, 0o600);
    }
    await expect(readFile(sarif)).rejects.toMatchObject({ code: "ENOENT" });
    await expect(check(input, temp)).rejects.toMatchObject({ code: 1, stdout: "" });
    expect((await check(input)).stdout).toContain("verdict=pass");
  }, VERY_HEAVY_TEST_TIMEOUT);

  it("automatically joins checked evidence to its local decision once, including a clean review", async () => {
    const opts = { repository: "example", store, reviews, feed, base, head, branch: "topic" };
    const { binding } = await readiness(repo, opts);
    const ledger = join(temp, "ledger.json"), sarif = join(temp, "out.sarif"), input = join(temp, "answer.json");
    const reviewer = "fixture-attempt-1", upload = join(temp, "upload.json");
    const evidence = { base, head, boundary: note, verification: note, dependencies: note, secrets: note,
      coverage: note, checks: details.checks, actions: [] };
    const answer = { verdict: "pass", scope: "focused", counts: { critical: 0, high: 0, medium: 0, low: 0 },
      findings: [], evidence };
    const check = () => run("review", "check", "--answer", input, "--sarif-out", sarif,
      "--binding", binding, "--reviewer", reviewer, "--commit", head, "--ref", "refs/pull/12/head", "--upload-out", upload);
    const record = (ref: string, verdict = "pass", counts = "0,0,0,0") => run("review", "record",
      "--base", base, "--head", head, "--pr", "12", "--scope", "focused", "--binding", binding,
      "--author-access", "write", "--reviewer", ref, "--tool", "other", "--place", "local",
      "--ledger-out", ledger, "--verdict", verdict, "--counts", counts);
    await writeFile(input, JSON.stringify({ ...answer, evidence: { ...evidence, head: base } }), { mode: 0o600 });
    await expect(check()).rejects.toMatchObject({ code: 1, stdout: "" });
    await expect(readFile(sarif)).rejects.toMatchObject({ code: "ENOENT" });
    await writeFile(input, JSON.stringify(answer));
    const checked = await check();
    expect(checked.stderr).toBe("");
    const original = await Promise.all([sarif, upload].map(path => readFile(path, "utf8")));
    const { impact, fix, verification, title } = details.findings[0];
    const failed = { ...answer, verdict: "fail",
      findings: [{ severity: "high", title, path: "reader.ts", line: 1, detail: "Missing size check." }],
      evidence: { ...evidence, actions: [{ impact, fix, verification }] } };
    await writeFile(input, JSON.stringify(failed));
    await expect(check()).rejects.toMatchObject({ code: 1, stdout: "", stderr: expect.stringContaining("already in use") });
    expect(await Promise.all([sarif, upload].map(path => readFile(path, "utf8")))).toEqual(original);
    expect(checked.stdout).toBe("verdict=pass\nscope=focused\ncritical=0\nhigh=0\nmedium=0\nlow=0\n");
    const { dir } = await location(repo, opts);
    expect((await history(dir)).records).toHaveLength(0);
    expect((await readiness(repo, opts)).ready).toBe(false);
    await record("other-attempt");
    expect((await history(dir)).records[0].audit).toBeUndefined();
    const recorded = await record(reviewer);
    const current = (await history(dir)).records[0];
    expect(current.audit?.checks).toHaveLength(categories.length);
    expect(current.audit?.boundary).toBe(note);
    for (const format of ["html", "md"]) {
      const report = await readFile(join(dir, current.id, "report." + format), "utf8");
      expect(report).toContain("Detailed audit");
      expect(report).toContain(categories.length + " passed");
      expect(report).toContain(note);
      expect(report).not.toContain("no result supplied");
    }
    for (const output of [recorded.stdout, recorded.stderr, await readFile(ledger, "utf8"), await readFile(sarif, "utf8")]) {
      expect(output).not.toContain(note);
    }
    await record(reviewer);
    const summary = (await history(dir)).records[0];
    expect(summary.audit).toBeUndefined();
    const sparse = await readFile(join(dir, summary.id, "report.html"), "utf8");
    expect(sparse).toContain("Summary only");
    expect(sparse).not.toContain("no result supplied");
    expect(sparse).not.toContain("OWASP Top 10");
    expect(sparse).toContain("MCP scan records");
    expect((await run("report", "--summary")).stdout).toBe("");
    expect((await check()).stdout).toContain("high=1");
    await record(reviewer, "fail", "0,1,0,0");
    expect((await history(dir)).records[0].audit?.findings[0]).toMatchObject({ impact, fix, verification, title });
    const gap = { ...failed, verdict: "incomplete", evidence: { ...failed.evidence,
      checks: details.checks.map((c, i) => i ? c : { ...c, status: "incomplete" }) } };
    await writeFile(input, JSON.stringify(gap));
    expect((await check()).stdout).toContain("verdict=incomplete");
    await record(reviewer, "incomplete", "0,1,0,0");
    const partial = (await history(dir)).records[0];
    expect(partial.audit?.gap).toBe(true);
    expect(partial.audit?.findings[0].title).toBe(title);
    const reminder = (await run("report", "--summary")).stdout;
    expect(reminder).toContain("High 1");
    expect(reminder).toContain("Coverage incomplete");
    expect(reminder).not.toContain("Fix all");
    await writeFile(input, JSON.stringify(answer));
    await check();
    await record(reviewer);
    expect((await run("report", "--summary")).stdout).toBe("");
    await writeFile(input, JSON.stringify(failed));
    await check();
    expect((await record(reviewer)).stderr).toContain("details refused");
    expect((await history(dir)).records[0].audit).toBeUndefined();
  }, VERY_HEAVY_TEST_TIMEOUT);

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
