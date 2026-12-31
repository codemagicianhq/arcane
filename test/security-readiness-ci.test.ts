import { afterEach, beforeEach, expect, it } from "vitest";
import { dirname, join } from "node:path";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createFixtureDir, removeFixtureDir } from "./helpers/fixture-dir.js";
import { HEAVY_TEST_TIMEOUT, VERY_HEAVY_TEST_TIMEOUT } from "./helpers/timeouts.js";
import { runGit } from "./helpers/git-fixture.js";
import { readiness } from "../src/modules/security-readiness.js";
import { recordReview, Refusal, type RecordOptions } from "../src/modules/security-review.js";
import { validateRecord } from "../src/modules/security-ledger.js";

// The CI definition guard (ARC-071, architecture D14 of features/security-review-enforcement).
let dir: string;
let root: string;
let opts: RecordOptions;
const git = (...args: string[]) => runGit(root, args[0] === "init" ? args
  : ["-c", "user.name=Test", "-c", "user.email=test@example.invalid", ...args]);
const declared = [".github/**", "scripts/**", "package.json#scripts", "vitest.config.ts", "tsconfig*.json"];
const manifest = (security: unknown) => JSON.stringify({ security });
const lock = '{"lockfileVersion":3,"packages":{"":{}}}';

async function write(files: Record<string, string | null>) {
  for (const [file, data] of Object.entries(files)) {
    if (data === null) git("rm", "-q", file);
    else {
      await mkdir(dirname(join(root, file)), { recursive: true });
      await writeFile(join(root, file), data);
    }
  }
  git("add", "-A");
  git("commit", "-qm", "fixture");
}
/** Starts again from the base, commits the files as the head and evaluates the change. */
async function change(files: Record<string, string | null>) {
  git("reset", "-q", "--hard", opts.base);
  await write(files);
  opts.head = git("rev-parse", "HEAD");
  const result = await readiness(root, opts);
  opts.binding = result.binding;
  return result;
}
/** The paths the evaluator stored for the last evaluated change. */
const paths = async (binding: string) =>
  JSON.parse(await readFile(join(opts.store, "pr-" + binding + ".json"), "utf8")).ci_definition as string[] | undefined;

/** A repository whose target branch holds the given manifest text, with a topic branch on top of it. */
async function repository(config: string | null) {
  root = join(dir, "repo");
  await mkdir(join(root, "docs"), { recursive: true });
  git("init", "-qb", "main");
  await write({
    "package.json": JSON.stringify({ version: "1.0.0", scripts: { test: "vitest run" } }),
    "package-lock.json": lock, "docs/threat-model.md": "Synthetic model", "notes.md": "notes",
    "scripts/check.ts": "export const check = 1;", "tsconfig.json": "{}", "vitest.config.ts": "export default {};",
    ...(config === null ? {} : { ".arcane.json": config }),
  });
  const base = git("rev-parse", "HEAD");
  git("switch", "-qc", "topic");
  opts = { ...opts, base, head: base };
}

beforeEach(async () => {
  dir = await createFixtureDir("readiness-ci");
  await mkdir(join(dir, "reviews"));
  await mkdir(join(dir, "out"));
  opts = {
    base: "", head: "", repository: "fixture", branch: "topic",
    store: join(dir, "store"), reviews: join(dir, "reviews"), feed: join(dir, "feed.json"),
    pr: "612", binding: "", scope: "full", verdict: "pass", counts: "0,0,0,0",
    authorAccess: "write", tool: "claude", place: "ci", reviewer: "52412036260",
    ledgerOut: join(dir, "out", "record.json"),
  };
  await writeFile(opts.feed, JSON.stringify({ generated_at: new Date().toISOString(), packages: {} }));
});
afterEach(async () => { await removeFixtureDir(dir); });

it("reports each declared path form that changed, and nothing else", async () => {
  await repository(manifest({ ci_definition: declared }));
  const held = { ready: false, scope: "full", ci_definition_changed: 1 };
  const cases: [Record<string, string | null>, string][] = [
    [{ ".github/workflows/ci.yml": "on: push" }, ".github/workflows/ci.yml"],
    [{ "scripts/lib/deep.ts": "export {};" }, "scripts/lib/deep.ts"],
    [{ "scripts/check.ts": null }, "scripts/check.ts"],
    [{ "vitest.config.ts": "export default { coverage: {} };" }, "vitest.config.ts"],
    [{ "tsconfig.all.json": "{}" }, "tsconfig.all.json"],
    [{ "package.json": JSON.stringify({ version: "1.0.0", scripts: { test: "true" } }) }, "package.json"],
    [{ "package.json": "{ not json" }, "package.json"],
    [{ "package.json": "[]" }, "package.json"],
    [{ "package.json": null }, "package.json"],
  ];
  for (const [files, path] of cases) {
    const result = await change(files);
    expect(result, path).toMatchObject(held);
    expect(result.blockers, path).toEqual(expect.arrayContaining(["review-required", "ci-approval-required"]));
    expect(await paths(result.binding), path).toEqual([path]);
  }

  // A file renamed out of a declared folder counts, on the side that was declared.
  git("reset", "-q", "--hard", opts.base);
  git("mv", "scripts/check.ts", "moved.ts");
  git("commit", "-qm", "rename");
  opts.head = git("rev-parse", "HEAD");
  const renamed = await readiness(root, opts);
  expect(renamed.blockers).toContain("ci-approval-required");
  expect(await paths(renamed.binding)).toEqual(["scripts/check.ts"]);

  // Not declared: the version line of package.json, a name that only resembles a pattern, a folder's namesake.
  const untouched: Record<string, string>[] = [
    { "package.json": JSON.stringify({ version: "1.0.1", scripts: { test: "vitest run" } }) },
    { "sub/tsconfig.json": "{}" }, { "tsconfig/x.json": "{}" }, { "scripts.md": "text" }, { "notes.md": "more" },
  ];
  for (const files of untouched) {
    const result = await change(files);
    expect(result, Object.keys(files)[0]).toMatchObject({ ci_definition_changed: 0 });
    expect(result.blockers).not.toContain("ci-approval-required");
    expect(await paths(result.binding)).toBeUndefined();
  }
}, VERY_HEAVY_TEST_TIMEOUT);

it("takes the list from the target, so a pull request cannot shorten it for itself", async () => {
  await repository(manifest({ ci_definition: declared }));
  // Dropping the list, and editing a workflow in the same change, is still held for both files.
  const dropped = await change({ ".arcane.json": manifest({}), ".github/workflows/ci.yml": "on: push" });
  expect(dropped.blockers).toContain("ci-approval-required");
  expect(await paths(dropped.binding)).toEqual([".arcane.json", ".github/workflows/ci.yml"]);
  // So is adding the other manifest name, which the evaluator would otherwise never read here.
  const other = await change({ "src/assets/.arcane.json": "{}" });
  expect(await paths(other.binding)).toEqual(["src/assets/.arcane.json"]);
}, HEAVY_TEST_TIMEOUT);

it("changes nothing where the target declares no list", async () => {
  await repository(manifest({ readiness: "required" }));
  const workflow = await change({ ".github/workflows/ci.yml": "on: push", "scripts/check.ts": "export const check = 2;" });
  expect(workflow).not.toHaveProperty("ci_definition_changed");
  expect(workflow.blockers).toEqual(["review-required"]);
  expect(await paths(workflow.binding)).toBeUndefined();
  // A list the pull request itself introduces does not apply to that pull request.
  const introduced = await change({ ".arcane.json": manifest({ ci_definition: declared }), "scripts/check.ts": "export {};" });
  expect(introduced).not.toHaveProperty("ci_definition_changed");
  // An approval with nothing to approve is refused.
  const error = await recordReview(root, { ...opts, ciApproved: true }).then(() => null, (thrown: unknown) => thrown);
  expect(error).toBeInstanceOf(Refusal);
  expect((error as Refusal).message).toBe("there is no change to the CI definition to approve");
}, HEAVY_TEST_TIMEOUT);

it("treats a manifest it cannot read on the target as declaring nothing", async () => {
  await repository("{ not json");
  const result = await change({ ".arcane.json": manifest({}), "scripts/check.ts": "export const check = 2;" });
  expect(result).not.toHaveProperty("ci_definition_changed");
  expect(result.blockers).not.toContain("ci-approval-required");
}, HEAVY_TEST_TIMEOUT);

it("refuses a list it cannot read as paths", async () => {
  for (const bad of ["scripts/**", [7], ["../up"], ["a/**/b"], ["dir*/**"], ["package.json#"], ["scripts/**#key"], ["*.json#key"], [""]]) {
    await repository(manifest({ ci_definition: bad }));
    await expect(change({ "notes.md": "more" }), JSON.stringify(bad)).rejects.toThrow("Invalid CI definition");
    await removeFixtureDir(root);
  }
}, VERY_HEAVY_TEST_TIMEOUT);

it("clears the approval blocker only for an approved record of the same binding, and nothing else with it", async () => {
  await repository(manifest({ ci_definition: declared }));
  const first = await change({ "scripts/check.ts": "export const check = 2;" });

  // A passing review without the approval clears the review and leaves the approval pending.
  expect(await recordReview(root, opts)).toMatchObject({ ci_definition: "unapproved" });
  expect(await readiness(root, opts)).toMatchObject({ ready: false, blockers: ["ci-approval-required"] });
  expect(validateRecord(await readFile(opts.ledgerOut))).toMatchObject({ ok: true, record: { ci_definition: "unapproved" } });

  // An override is refused while the approval is pending and not given with it.
  const override = { verdict: "overridden", overrideReason: "false-positive", counts: "0,1,0,0" };
  await expect(recordReview(root, { ...opts, ...override })).rejects.toThrow("an override cannot clear a blocker other than the review");

  // The approval does not stand in for the review: a failed review stays a blocker.
  await recordReview(root, { ...opts, verdict: "fail", counts: "0,1,0,0", ciApproved: true });
  expect(await readiness(root, opts)).toMatchObject({ ready: false, blockers: ["review-required"] });

  // An override may be recorded together with the approval.
  await recordReview(root, { ...opts, ...override, ciApproved: true });
  expect(await readiness(root, opts)).toMatchObject({ ready: true });

  await recordReview(root, { ...opts, ciApproved: true });
  expect(await readiness(root, opts)).toMatchObject({ ready: true, binding: first.binding });
  expect(validateRecord(await readFile(opts.ledgerOut))).toMatchObject({ ok: true, record: { ci_definition: "approved" } });

  // A new commit is a new binding: the approval does not carry over.
  const next = await change({ "scripts/check.ts": "export const check = 3;" });
  expect(next.binding).not.toBe(first.binding);
  expect(next.blockers).toEqual(expect.arrayContaining(["review-required", "ci-approval-required"]));

  // A secret is not cleared by the approval.
  const secret = await change({ "scripts/check.ts": 'const token = "ghp_' + "A1b2".repeat(9) + '";' });
  await recordReview(root, { ...opts, ciApproved: true });
  expect((await readiness(root, opts)).blockers).toEqual(["secret"]);
  expect(secret.blockers).toContain("secret");
}, VERY_HEAVY_TEST_TIMEOUT);

it("reviews a change to the declared feed catalog in full, whichever side declares it", async () => {
  await repository(manifest({ feed_catalog: "security/catalog.json" }));
  const changed = await change({ "security/catalog.json": '{"publicPackages":["sample"]}' });
  expect(changed).toMatchObject({ scope: "full", blockers: ["review-required"] });
  // The same file under a name nobody declared is not a catalog.
  expect(await change({ "security/other.json": '{"publicPackages":["sample"]}' })).toMatchObject({ scope: "none", ready: true });
  // A pull request that moves the declaration cannot make the old path ordinary, and the new one counts at once.
  const moved = await change({ ".arcane.json": manifest({ feed_catalog: "other/catalog.json" }), "other/catalog.json": "{}" });
  expect(moved.scope).toBe("full");
}, HEAVY_TEST_TIMEOUT);
