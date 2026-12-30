import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { createFixtureDir, removeFixtureDir } from "./helpers/fixture-dir.js";
import { HEAVY_TEST_TIMEOUT, VERY_HEAVY_TEST_TIMEOUT } from "./helpers/timeouts.js";
import { runGit } from "./helpers/git-fixture.js";
import { resolveBuiltCli } from "./helpers/resolve-cli.js";
import { readiness } from "../src/modules/security-readiness.js";
import { recordReview, Refusal, type RecordOptions } from "../src/modules/security-review.js";
import { recordPath, validateRecord } from "../src/modules/security-ledger.js";

let dir: string;
let root: string;
let opts: RecordOptions;
const git = (...args: string[]) => runGit(root, args[0] === "init" ? args
  : ["-c", "user.name=Test", "-c", "user.email=test@example.invalid", ...args]);

/** Commits one file as the new head and returns what the evaluator says about the change. */
async function change(file: string, data: string) {
  await mkdir(join(root, file, ".."), { recursive: true });
  await writeFile(join(root, file), data);
  git("add", "-A");
  git("commit", "-qm", "fixture");
  opts.head = git("rev-parse", "HEAD");
  const result = await readiness(root, opts);
  opts.binding = result.binding;
  return result;
}
const written = async () => [...await readdir(opts.reviews!), ...await readdir(join(dir, "out"))];
async function refused(overrides: Partial<RecordOptions>) {
  const error = await recordReview(root, { ...opts, ...overrides }).then(() => null, (thrown: unknown) => thrown);
  expect(error).toBeInstanceOf(Refusal);
  expect(await written()).toEqual([]);
  const reason = (error as Refusal).message;
  expect(reason).not.toMatch(/\n/);
  return reason;
}

beforeEach(async () => {
  dir = await createFixtureDir("review-record");
  root = join(dir, "repo");
  await mkdir(join(root, "docs"), { recursive: true });
  await mkdir(join(dir, "reviews"));
  await mkdir(join(dir, "out"));
  git("init", "-qb", "main");
  await writeFile(join(root, "package.json"), '{"scripts":{"install":"exit 1"}}');
  await writeFile(join(root, "package-lock.json"), '{"lockfileVersion":3,"packages":{"":{}}}');
  await writeFile(join(root, "docs", "threat-model.md"), "Synthetic model");
  git("add", "-A");
  git("commit", "-qm", "base");
  const base = git("rev-parse", "HEAD");
  git("switch", "-qc", "topic");
  opts = {
    base, head: base, repository: "fixture", branch: "topic",
    store: join(dir, "store"), reviews: join(dir, "reviews"), feed: join(dir, "feed.json"),
    pr: "601", binding: "", scope: "focused", verdict: "pass", counts: "0,0,1,2",
    authorAccess: "write", tool: "claude", place: "ci", reviewer: "52412036260",
    ledgerOut: join(dir, "out", "record.json"),
  };
  await writeFile(opts.feed, JSON.stringify({ generated_at: new Date().toISOString(), packages: {} }));
});
afterEach(async () => { await removeFixtureDir(dir); });

it("records a pass that clears the review, and a ledger record the validator accepts", async () => {
  const before = await change("route.ts", "fetch(input)");
  expect(before).toMatchObject({ ready: false, scope: "focused", blockers: ["review-required"] });
  expect(await recordReview(root, opts)).toEqual({
    recorded: true, binding: before.binding, verdict: "pass", scope: "focused", ci_definition: "unchanged",
  });
  expect(await readiness(root, opts)).toMatchObject({ ready: true, binding: before.binding });

  const ledger = validateRecord(await readFile(opts.ledgerOut));
  expect(ledger).toMatchObject({ ok: true, record: {
    pr: 601, base: opts.base, head: opts.head, binding: before.binding, scope: "focused", verdict: "pass",
    override_reason: null, ci_definition: "unchanged", counts: { critical: 0, high: 0, medium: 1, low: 2 }, reviewer_tool: "claude",
    reviewer_place: "ci", reviewer_ref: "52412036260", author_access: "write", model_source: "docs",
    renewed_from: null, carried_from: null,
  } });
  if (ledger.ok) expect(recordPath(ledger.record)).toMatch(/^docs\/security\/reviews\/\d{4}\/pr-601-[0-9a-f]{8}\.json$/);
  // A wider review than demanded is accepted, and replaces the earlier record.
  await recordReview(root, { ...opts, scope: "full" });
  expect(await readiness(root, opts)).toMatchObject({ ready: true });
}, HEAVY_TEST_TIMEOUT);

it("records a fail or an incomplete review without clearing anything", async () => {
  await change("route.ts", "fetch(input)");
  for (const verdict of ["fail", "incomplete"]) {
    await recordReview(root, { ...opts, verdict, counts: "1,0,0,0" });
    expect(await readiness(root, opts)).toMatchObject({ ready: false, blockers: ["review-required"] });
    expect(validateRecord(await readFile(opts.ledgerOut))).toMatchObject({ ok: true, record: { verdict } });
  }
}, HEAVY_TEST_TIMEOUT);

it("marks a review of a change with no threat model as made against the generic one", async () => {
  git("rm", "-q", "docs/threat-model.md");
  const before = await change("note.md", "Example");
  expect(before).toMatchObject({ missing_model: true, scope: "full" });
  await recordReview(root, { ...opts, scope: "full" });
  expect(await readiness(root, opts)).toMatchObject({ ready: true });
  expect(validateRecord(await readFile(opts.ledgerOut))).toMatchObject({ record: { model_source: "generic" } });
}, HEAVY_TEST_TIMEOUT);

it("refuses, writing nothing, when the binding, scope or any value is wrong", async () => {
  await change(".github/workflows/ci.yml", "name: ci");
  expect(await refused({ scope: "focused" })).toBe("the reviewed scope is smaller than the evaluator demands");
  expect(await refused({ scope: "full", binding: "0".repeat(64) }))
    .toBe("the binding is not the evaluator's binding for this change");
  opts.scope = "full";
  const values: [Partial<RecordOptions>, string][] = [
    [{ verdict: "approved" }, "invalid value: verdict"],
    [{ counts: "1,0,0" }, "invalid value: counts"],
    [{ counts: "1,0,0,-1" }, "invalid value: counts"],
    [{ counts: "1,0,0,1.5" }, "invalid value: counts"],
    [{ counts: "1,0,0,x" }, "invalid value: counts"],
    [{ pr: "0" }, "invalid value: pr"],
    [{ pr: "12 34" }, "invalid value: pr"],
    [{ scope: "none" }, "invalid value: scope"],
    [{ binding: "not a digest" }, "invalid value: binding"],
    [{ tool: "gemini" }, "invalid value: reviewer_tool"],
    [{ place: "laptop" }, "invalid value: reviewer_place"],
    [{ reviewer: "has a space" }, "invalid value: reviewer_ref"],
    [{ authorAccess: "admin" }, "invalid value: author_access"],
    [{ overrideReason: "false-positive" }, "an override reason is required for an overridden verdict and refused for any other"],
    [{ verdict: "overridden" }, "an override reason is required for an overridden verdict and refused for any other"],
    [{ verdict: "overridden", overrideReason: "because I said so" }, "invalid value: override_reason"],
  ];
  for (const [override, reason] of values) expect(await refused(override), JSON.stringify(override)).toBe(reason);
}, VERY_HEAVY_TEST_TIMEOUT);

it("refuses a reviews folder inside the checkout, and paths that are not usable", async () => {
  await change("route.ts", "fetch(input)");
  await mkdir(join(root, "reviews"));
  expect(await refused({ reviews: join(root, "reviews") })).toBe("the reviews folder must be outside the checkout");
  expect(await refused({ reviews: root })).toBe("the reviews folder must be outside the checkout");
  for (const reviews of [undefined, "reviews", join(dir, "absent")]) {
    expect(await refused({ reviews })).toBe("the reviews folder must be an existing absolute path");
  }
  for (const ledgerOut of ["record.json", join(dir, "absent", "record.json")]) {
    expect(await refused({ ledgerOut })).toBe("the ledger output must be an absolute path in an existing folder");
  }
  expect(await refused({ head: opts.base })).toBe("the evaluator could not assess this change");
  const error = await recordReview(dir, opts).then(() => null, (thrown: unknown) => thrown);
  expect(error).toMatchObject({ message: "not a Git checkout" });
}, HEAVY_TEST_TIMEOUT);

it("lets a reasoned override clear the review for its own binding and for no other", async () => {
  const first = await change("route.ts", "fetch(input)");
  await recordReview(root, { ...opts, verdict: "fail", counts: "0,1,0,0" });
  expect((await readiness(root, opts)).ready).toBe(false);
  await recordReview(root, { ...opts, verdict: "overridden", overrideReason: "false-positive", counts: "0,1,0,0" });
  expect(await readiness(root, opts)).toMatchObject({ ready: true, binding: first.binding });
  expect(validateRecord(await readFile(opts.ledgerOut)))
    .toMatchObject({ ok: true, record: { verdict: "overridden", override_reason: "false-positive" } });
  const next = await change("route.ts", "fetch(other)");
  expect(next.binding).not.toBe(first.binding);
  expect(next).toMatchObject({ ready: false, blockers: ["review-required"] });
}, HEAVY_TEST_TIMEOUT);

it("refuses an override while a secret, an advisory or a coverage gap blocks", async () => {
  const reason = "an override cannot clear a blocker other than the review";
  const override = { verdict: "overridden", overrideReason: "accepted-risk" };
  const secret = await change("route.ts", 'const token = "ghp_' + "A1b2".repeat(9) + '";');
  expect(secret.blockers).toContain("secret");
  expect(await refused(override)).toBe(reason);

  git("reset", "-q", "--hard", opts.base);
  await writeFile(opts.feed, JSON.stringify({ generated_at: new Date().toISOString(), packages: { sample: {
    versions: ["1.0.0"], advisories: [{ id: "TEST-02", severity: "high", range: "<2", fixed: null }] } } }));
  const advisory = await change("package-lock.json", JSON.stringify({
    lockfileVersion: 3, packages: { "": {}, "node_modules/sample": { version: "1.0.0" } },
  }));
  expect(advisory.blockers).toContain("blocking-advisory");
  expect(await refused(override)).toBe(reason);

  git("reset", "-q", "--hard", opts.base);
  await writeFile(opts.feed, JSON.stringify({ generated_at: "2000-01-01T00:00:00Z", packages: {} }));
  const stale = await change("route.ts", "fetch(input)");
  expect(stale.blockers).toContain("missing-or-stale-feed");
  expect(await refused(override)).toBe(reason);
  // A pass may still be recorded beside another blocker: it clears the review and nothing else.
  await recordReview(root, opts);
  const after = await readiness(root, opts);
  expect(after.ready).toBe(false);
  expect(after.blockers).toContain("missing-or-stale-feed");
  expect(after.blockers).not.toContain("review-required");
}, VERY_HEAVY_TEST_TIMEOUT);

const CLI = resolveBuiltCli();
describe.skipIf(!CLI)("spell security review record", () => {
  function run(values: Record<string, string>) {
    const env: NodeJS.ProcessEnv = { ...process.env };
    for (const key of Object.keys(env)) if (/^(GIT|ARCANE_SECURITY)_/.test(key)) delete env[key];
    const flags = { base: opts.base, head: opts.head, branch: "topic", pr: opts.pr, binding: opts.binding, scope: opts.scope,
      verdict: opts.verdict, counts: opts.counts, "author-access": opts.authorAccess, tool: opts.tool, place: opts.place,
      reviewer: opts.reviewer, "ledger-out": opts.ledgerOut, ...values };
    const settings = { ARCANE_SECURITY_REPOSITORY: "fixture", ARCANE_SECURITY_STORE: opts.store,
      ARCANE_SECURITY_FEED: opts.feed, ARCANE_SECURITY_REVIEWS: opts.reviews };
    return new Promise<{ code: number; lines: string[] }>((resolve) => {
      execFile(process.execPath, [CLI!, "security", "review", "record", ...Object.entries(flags).flatMap(([k, v]) => ["--" + k, v])],
        { cwd: root, env: { ...env, ...settings } }, (error, stdout) => {
          resolve({ code: error ? Number(error.code) : 0, lines: stdout.trim().split("\n") });
        });
    });
  }

  it("prints one JSON line, exits 1 on a refusal and 0 after recording", async () => {
    const before = await change("route.ts", "fetch(input)");
    const refusal = await run({ verdict: "looks fine to me" });
    expect(refusal).toEqual({ code: 1, lines: [JSON.stringify({ recorded: false, reason: "invalid value: verdict" })] });
    expect(await written()).toEqual([]);
    const recorded = await run({});
    expect(recorded).toEqual({ code: 0, lines: [JSON.stringify({ recorded: true, binding: before.binding, verdict: "pass", scope: "focused", ci_definition: "unchanged" })] });
    expect(await readiness(root, opts)).toMatchObject({ ready: true });
  }, VERY_HEAVY_TEST_TIMEOUT);
});
