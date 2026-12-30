import { afterEach, beforeEach, expect, it } from "vitest";
import { dirname, join } from "node:path";
import { mkdir, writeFile } from "node:fs/promises";
import { createFixtureDir, removeFixtureDir } from "./helpers/fixture-dir.js";
import { HEAVY_TEST_TIMEOUT } from "./helpers/timeouts.js";
import { runGit } from "./helpers/git-fixture.js";
import { readiness, type ReadinessOptions } from "../src/modules/security-readiness.js";
import { ledgerIndex, ledgerIndexPath, recordPath, serialize, type LedgerRecord } from "../src/modules/security-ledger.js";

let dir: string;
let root: string;
let opts: ReadinessOptions;
const git = (...args: string[]) => runGit(root, args[0] === "init" ? args
  : ["-c", "user.name=Test", "-c", "user.email=test@example.invalid", ...args]);
const commitAll = (message: string) => { git("add", "-A"); git("commit", "-qm", message); };

/** Commits the given files (null deletes one) and moves the checked range forward: the old head becomes the base. */
async function change(files: Record<string, string | null>, advance = true) {
  for (const [file, data] of Object.entries(files)) {
    if (data === null) git("rm", "-q", file);
    else {
      await mkdir(dirname(join(root, file)), { recursive: true });
      await writeFile(join(root, file), data);
    }
  }
  commitAll("fixture");
  if (advance) opts.base = opts.head;
  opts.head = git("rev-parse", "HEAD");
  return readiness(root, opts);
}

const record = (pr: number, digit: string): LedgerRecord => ({
  pr, base: "a".repeat(40), head: "b".repeat(40), binding: digit.repeat(64), scope: "focused", verdict: "pass",
  override_reason: null, ci_definition: "unchanged", counts: { critical: 0, high: 0, medium: 0, low: 1 }, reviewed_at: "2026-12-29T05:00:00Z",
  reviewer_tool: "claude", reviewer_place: "ci", reviewer_ref: "52412036260", author_access: "write",
  model_source: "configured", renewed_from: null, carried_from: null,
});
const one = record(598, "1");
const two = record(599, "2");
const three = record(600, "3");
const file = (item: LedgerRecord) => ({ [recordPath(item)]: serialize(item) });

beforeEach(async () => {
  dir = await createFixtureDir("readiness-ledger");
  root = join(dir, "repo");
  await mkdir(join(root, "docs"), { recursive: true });
  await mkdir(join(dir, "reviews"));
  git("init", "-qb", "main");
  await writeFile(join(root, "package.json"), '{"scripts":{"install":"exit 1"}}');
  await writeFile(join(root, "package-lock.json"), '{"lockfileVersion":3,"packages":{"":{}}}');
  await writeFile(join(root, "docs", "threat-model.md"), "Synthetic model");
  commitAll("base");
  const base = git("rev-parse", "HEAD");
  git("switch", "-qc", "topic");
  opts = {
    base, head: base, repository: "fixture", branch: "topic",
    store: join(dir, "store"), reviews: join(dir, "reviews"), feed: join(dir, "feed.json"),
  };
  await writeFile(opts.feed, JSON.stringify({ generated_at: new Date().toISOString(), packages: {} }));
});
afterEach(async () => { await removeFixtureDir(dir); });

it("needs no review for a change made only of new valid records and the matching index", async () => {
  const first = await change({ ...file(one), ...file(two), [ledgerIndexPath]: ledgerIndex([one, two]) });
  expect(first).toMatchObject({ ready: true, scope: "none", blockers: [], changed: 3, findings: 0 });
  // A later change adds one record and regenerates the index that already exists.
  const second = await change({ ...file(three), [ledgerIndexPath]: ledgerIndex([one, two, three]) });
  expect(second).toMatchObject({ ready: true, scope: "none", blockers: [], changed: 2 });
  // A record on its own, with the index left behind, is still only a record.
  expect(await change(file(record(601, "4")))).toMatchObject({ ready: true, scope: "none" });
  // The secret scan still reads a record: a reviewer reference shaped like a token blocks.
  const leaking = { ...record(602, "5"), reviewer_ref: "ghp_" + "A1b2".repeat(9) };
  const leaked = await change(file(leaking));
  expect(leaked).toMatchObject({ ready: false, scope: "focused" });
  expect(leaked.blockers).toEqual(expect.arrayContaining(["secret", "review-required"]));
}, HEAVY_TEST_TIMEOUT);

it("applies the usual rules, to the record too, when anything else changes with it", async () => {
  const alone = await change({ "note.md": "Example" });
  expect(alone.scope).toBe("none");
  // The record's own text is read like any file: its field names include a word the content rule looks for.
  const withNote = await change({ ...file(one), "note.md": "Another" });
  expect(withNote).toMatchObject({ scope: "focused", blockers: ["review-required"] });
  const withWorkflow = await change({ ...file(two), ".github/workflows/ci.yml": "name: ci" });
  expect(withWorkflow.scope).toBe("full");
}, HEAVY_TEST_TIMEOUT);

it("takes a full review when an existing record is modified or deleted", async () => {
  await change({ ...file(one), ...file(two) });
  const modified = await change({ [recordPath(one)]: serialize({ ...one, verdict: "fail" }) });
  expect(modified).toMatchObject({ ready: false, scope: "full", blockers: ["review-required"] });
  const deleted = await change({ [recordPath(two)]: null });
  expect(deleted).toMatchObject({ ready: false, scope: "full", blockers: ["review-required"] });
}, HEAVY_TEST_TIMEOUT);

it("takes a full review for a ledger file that is not a valid record at its own path", async () => {
  const path = recordPath(one);
  const cases: Record<string, string>[] = [
    { [path]: JSON.stringify(one) },
    { [path]: JSON.stringify({ ...one, note: "free text" }, null, 2) + "\n" },
    { [path.replace("pr-598", "pr-5980")]: serialize(one) },
    { [path.replace("/2026/", "/2025/")]: serialize(one) },
    { "docs/security/reviews/notes.md": "Example" },
    { ...file(two), "docs/security/reviews/2026/extra.json": "{}" },
  ];
  for (const files of cases) {
    const result = await change(files, false);
    expect(result, cases.indexOf(files) + " " + Object.keys(files).join()).toMatchObject({ ready: false, scope: "full" });
    git("reset", "-q", "--hard", opts.base);
  }
}, HEAVY_TEST_TIMEOUT);

it("takes a full review when the index does not match the records at head", async () => {
  const stale = await change({ ...file(one), ...file(two), [ledgerIndexPath]: ledgerIndex([one]) });
  expect(stale).toMatchObject({ ready: false, scope: "full" });
  // Correcting the index alone matches again.
  expect(await change({ [ledgerIndexPath]: ledgerIndex([one, two]) })).toMatchObject({ ready: true, scope: "none" });
  const edited = await change({ [ledgerIndexPath]: ledgerIndex([one, two]) + "\nSee also another page.\n" });
  expect(edited).toMatchObject({ ready: false, scope: "full" });
  // An index cannot match while a file that is not a record sits beside the records.
  await change({ "docs/security/reviews/2026/extra.json": "{}" });
  const beside = await change({ ...file(three), [ledgerIndexPath]: ledgerIndex([one, two, three]) });
  expect(beside).toMatchObject({ ready: false, scope: "full" });
  expect(await change({ [ledgerIndexPath]: null })).toMatchObject({ ready: false, scope: "full" });
}, HEAVY_TEST_TIMEOUT);
