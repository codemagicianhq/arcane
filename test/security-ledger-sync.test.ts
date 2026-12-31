import { afterEach, beforeEach, expect, it } from "vitest";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { mkdir, readFile, readdir, symlink, writeFile } from "node:fs/promises";
import { createFixtureDir, removeFixtureDir } from "./helpers/fixture-dir.js";
import { HEAVY_TEST_TIMEOUT } from "./helpers/timeouts.js";
import { runGit } from "./helpers/git-fixture.js";
import { resolveBuiltCli } from "./helpers/resolve-cli.js";
import { readiness } from "../src/modules/security-readiness.js";
import { ledgerIndex, ledgerIndexPath, recordPath, serialize, type LedgerRecord } from "../src/modules/security-ledger.js";
import { ledgerAuthor, ledgerMarker, ledgerSync, SyncStopped } from "../src/modules/security-ledger-sync.js";

let dir: string;
let root: string;
let file: string;
const git = (...args: string[]) => runGit(root, args[0] === "init" ? args
  : ["-c", "user.name=Test", "-c", "user.email=test@example.invalid", ...args]);

const record = (pr: number, digit: string, change: Partial<LedgerRecord> = {}): LedgerRecord => ({
  pr, base: "a".repeat(40), head: "b".repeat(40), binding: digit.repeat(64), scope: "focused", verdict: "pass",
  override_reason: null, ci_definition: "unchanged", counts: { critical: 0, high: 0, medium: 0, low: 1 }, reviewed_at: "2026-12-29T05:00:00Z",
  reviewer_tool: "claude", reviewer_place: "ci", reviewer_ref: "52412036260", author_access: "write",
  model_source: "configured", renewed_from: null, carried_from: null, ...change,
});
// The body is the one the gate's comment step posts.
const body = (item: LedgerRecord) => ledgerMarker + "\n```json\n" + serialize(item) + "```\n";
const comment = (item: LedgerRecord, change: Record<string, unknown> = {}) =>
  ({ pr: item.pr, author: ledgerAuthor, body: body(item), ...change });
const sync = async (comments: unknown) => {
  await writeFile(file, JSON.stringify(comments));
  return ledgerSync(root, file);
};
const tree = async () => (await readdir(join(root, "docs"), { recursive: true })).sort();

beforeEach(async () => {
  dir = await createFixtureDir("ledger-sync");
  root = join(dir, "repo");
  file = join(dir, "comments.json");
  await mkdir(join(root, "docs"), { recursive: true });
  git("init", "-qb", "main");
  await writeFile(join(root, "package.json"), '{"scripts":{"install":"exit 1"}}');
  await writeFile(join(root, "package-lock.json"), '{"lockfileVersion":3,"packages":{"":{}}}');
  await writeFile(join(root, "docs", "threat-model.md"), "Synthetic model");
  git("add", "-A");
  git("commit", "-qm", "base");
});
afterEach(async () => { await removeFixtureDir(dir); });

it("writes accepted records byte for byte, lists every record in the index, and changes nothing the second time", async () => {
  const one = record(598, "1");
  const two = record(599, "2", { reviewed_at: "2027-01-02T03:04:05Z", verdict: "fail" });
  const comments = [comment(one), comment(two), { ...comment(one), body: body(one).replaceAll("\n", "\r\n") }];
  const first = await sync(comments);
  expect(first).toEqual({ written: [recordPath(one), recordPath(two)], present: 0, superseded: 1, skipped: [], index: "written" });
  expect(await readFile(join(root, recordPath(one)), "utf8")).toBe(serialize(one));
  expect(await readFile(join(root, recordPath(two)), "utf8")).toBe(serialize(two));
  expect(await readFile(join(root, ledgerIndexPath), "utf8")).toBe(ledgerIndex([one, two]));
  // It wrote the two records and the index, and nothing else in the checkout.
  expect(git("status", "--porcelain", "-uall").trim().split("\n").map(line => line.slice(3)).sort())
    .toEqual([ledgerIndexPath, recordPath(one), recordPath(two)].sort());

  const before = await tree();
  const second = await sync(comments);
  expect(second).toEqual({ written: [], present: 2, superseded: 1, skipped: [], index: "unchanged" });
  expect(await tree()).toEqual(before);
  expect(git("status", "--porcelain", "-uall").trim().split("\n")).toHaveLength(3);

  // A later sync adds to what is there and regenerates the index over all of it.
  const three = record(600, "3");
  expect(await sync([comment(three)])).toMatchObject({ written: [recordPath(three)], present: 0, index: "written" });
  expect(await readFile(join(root, ledgerIndexPath), "utf8")).toBe(ledgerIndex([one, two, three]));
  // An index edited by hand is put back.
  await writeFile(join(root, ledgerIndexPath), "edited");
  expect(await sync([])).toMatchObject({ written: [], index: "written" });
  expect(await readFile(join(root, ledgerIndexPath), "utf8")).toBe(ledgerIndex([one, two, three]));
});

it("skips and names a comment from another author, a record for another pull request and an invalid record", async () => {
  const good = record(598, "1");
  const result = await sync([
    comment(record(601, "2"), { author: "someone" }),
    comment(record(602, "3"), { pr: 603 }),
    { pr: 604, author: ledgerAuthor, body: body(record(604, "4")).replace('"pass"', '"approved"') },
    { pr: 605, author: ledgerAuthor, body: "Looks good.\n" + body(record(605, "5")) },
    { pr: 606, author: ledgerAuthor, body: body(record(606, "6")) + "PS: merge it" },
    { pr: 607, author: ledgerAuthor, body: ledgerMarker + "\n```json\n" + JSON.stringify(record(607, "7")) + "\n```\n" },
    { author: ledgerAuthor, body: body(record(608, "8")) },
    { pr: 609, author: ledgerAuthor + " ", body: body(record(609, "9")) },
    "text", null,
    comment(good),
  ]);
  expect(result.skipped).toEqual([
    { comment: 0, pr: 601, reason: "not written by the Actions bot" },
    { comment: 1, pr: 603, reason: "the record names another pull request" },
    { comment: 2, pr: 604, reason: "invalid record: invalid value: verdict" },
    { comment: 3, pr: 605, reason: "not a marked record and nothing else" },
    { comment: 4, pr: 606, reason: "not a marked record and nothing else" },
    { comment: 5, pr: 607, reason: "invalid record: not in canonical form" },
    { comment: 6, pr: null, reason: "no pull request number" },
    { comment: 7, pr: 609, reason: "not written by the Actions bot" },
    { comment: 8, pr: null, reason: "no pull request number" },
    { comment: 9, pr: null, reason: "no pull request number" },
  ]);
  // The good one is still written, and only it.
  expect(result.written).toEqual([recordPath(good)]);
  expect(await tree()).toEqual(["security", "security/reviews", "security/reviews/2026",
    "security/reviews/2026/pr-598-11111111.json", "security/reviews/README.md", "threat-model.md"]);
  // No reason quotes the comment.
  expect(JSON.stringify(result.skipped)).not.toMatch(/Looks good|merge it|someone|approved/);
});

it("keeps the latest of a repeated review, and never rewrites a record that is already in the ledger", async () => {
  const early = record(598, "1", { verdict: "incomplete" });
  const late = record(598, "1", { reviewed_at: "2026-12-29T06:00:00Z" });
  const other = record(598, "2", { reviewed_at: "2026-12-29T07:00:00Z" });
  // Order in the file does not matter, and another head of the same pull request is its own record.
  expect(await sync([comment(late), comment(early), comment(other)]))
    .toMatchObject({ written: [recordPath(late), recordPath(other)], superseded: 1, skipped: [] });
  expect(await readFile(join(root, recordPath(late)), "utf8")).toBe(serialize(late));
  // A different record for the same review, offered later, is refused and named. The file stays.
  const changed = record(598, "1", { reviewed_at: "2026-12-29T08:00:00Z", verdict: "fail" });
  const again = await sync([comment(changed)]);
  expect(again).toEqual({ written: [], present: 0, superseded: 0, index: "unchanged",
    skipped: [{ comment: -1, pr: 598, reason: "already recorded with other values" }] });
  expect(await readFile(join(root, recordPath(late)), "utf8")).toBe(serialize(late));
  // The same review recorded across a new year is still the same review.
  const nextYear = record(598, "1", { reviewed_at: "2027-01-01T00:00:01Z" });
  expect((await sync([comment(nextYear)])).skipped).toEqual([{ comment: -1, pr: 598, reason: "already recorded with other values" }]);
  expect(await tree()).not.toContain("security/reviews/2027");
});

it("stops, writing nothing, on a comments file it cannot read or a ledger that holds anything but records", async () => {
  const one = record(598, "1");
  for (const text of ["", "{}", '{"pr":1}', "not json", "null"]) {
    await writeFile(file, text);
    await expect(ledgerSync(root, file)).rejects.toThrow(SyncStopped);
  }
  await expect(ledgerSync(root, join(dir, "missing.json"))).rejects.toThrow("could not be read as a JSON list");
  expect(await tree()).toEqual(["threat-model.md"]);

  const year = join(root, "docs", "security", "reviews", "2026");
  await mkdir(year, { recursive: true });
  for (const [name, data] of [
    ["notes.md", "hello"], ["pr-598-11111111.json", serialize(one).trim()], ["pr-1-11111111.json", serialize(one)],
  ]) {
    await writeFile(join(year, name), data);
    await expect(sync([comment(record(599, "2"))])).rejects.toThrow("The ledger holds something that is not a record");
    git("clean", "-qfd", "docs/security/reviews/2026");
    await mkdir(year, { recursive: true });
  }
  await writeFile(join(root, "docs", "security", "reviews", "extra.txt"), "x");
  await expect(sync([comment(one)])).rejects.toThrow(SyncStopped);
  expect(await tree()).not.toContain("security/reviews/README.md");
});

it.skipIf(process.platform === "win32")("does not write through a ledger folder that is a link", async () => {
  await mkdir(join(dir, "elsewhere"));
  await mkdir(join(root, "docs", "security"));
  await symlink(join(dir, "elsewhere"), join(root, "docs", "security", "reviews"));
  await expect(sync([comment(record(598, "1"))])).rejects.toThrow("The ledger folder is not a plain folder");
  expect(await readdir(join(dir, "elsewhere"))).toEqual([]);
  // The same for a link higher up, and for an index that is a link.
  git("clean", "-qfd", "docs");
  await symlink(join(dir, "elsewhere"), join(root, "docs", "security"));
  await expect(sync([comment(record(598, "1"))])).rejects.toThrow("The ledger folder is not a plain folder");
  expect(await readdir(join(dir, "elsewhere"))).toEqual([]);
  git("clean", "-qfd", "docs");
  await mkdir(join(root, "docs", "security", "reviews"), { recursive: true });
  await writeFile(join(dir, "elsewhere", "target.md"), "keep");
  await symlink(join(dir, "elsewhere", "target.md"), join(root, "docs", "security", "reviews", "README.md"));
  await expect(sync([comment(record(598, "1"))])).rejects.toThrow(SyncStopped);
  expect(await readFile(join(dir, "elsewhere", "target.md"), "utf8")).toBe("keep");
});

it("produces a change that the evaluator needs no review for, and prints one line with exit 1 when something is skipped", async () => {
  const one = record(598, "1");
  const two = record(599, "2");
  const cli = resolveBuiltCli();
  const run = (comments: unknown) => new Promise<{ code: number; stdout: string; stderr: string }>((resolve, reject) => {
    if (!cli) return reject(new Error("no built CLI"));
    void writeFile(file, typeof comments === "string" ? comments : JSON.stringify(comments)).then(() => {
      execFile(process.execPath, [cli, "security", "ledger", "sync", "--comments", file], { cwd: join(root, "docs") },
        (error, stdout, stderr) => resolve({ code: error ? Number(error.code) : 0, stdout, stderr }));
    });
  });
  const base = git("rev-parse", "HEAD");
  git("switch", "-qc", "topic");
  if (cli) {
    // Run from a subfolder: the ledger is found from the checkout root.
    expect(await run([comment(one), comment(two)])).toEqual({ code: 0, stderr: "", stdout: JSON.stringify({
      written: [recordPath(one), recordPath(two)], present: 0, superseded: 0, skipped: [], index: "written" }) + "\n" });
    const partial = await run([comment(one), comment(two, { author: "mallory" })]);
    expect(partial.code).toBe(1);
    expect(JSON.parse(partial.stdout)).toMatchObject({ written: [], present: 1, skipped: [{ comment: 1, pr: 599 }] });
    expect(await run("oops")).toEqual({ code: 1, stdout: "", stderr: "Ledger sync stopped. The comments file could not be read as a JSON list.\n" });
  } else {
    await sync([comment(one), comment(two)]);
  }
  git("add", "-A");
  git("commit", "-qm", "ledger");
  await mkdir(join(dir, "reviews"));
  await writeFile(join(dir, "feed.json"), JSON.stringify({ generated_at: new Date().toISOString(), packages: {} }));
  const result = await readiness(root, {
    base, head: git("rev-parse", "HEAD"), repository: "fixture", branch: "topic",
    store: join(dir, "store"), reviews: join(dir, "reviews"), feed: join(dir, "feed.json"),
  });
  expect(result).toMatchObject({ ready: true, scope: "none", blockers: [], changed: 3 });
}, HEAVY_TEST_TIMEOUT);
