import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { constants } from "node:fs";
import { createHash } from "node:crypto";
import { chmod, mkdir, open, readFile, readdir, symlink, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createFixtureDir, removeFixtureDir } from "./helpers/fixture-dir.js";
import { captureRecoverySnapshot, prepareRecoveryScope, readSnapshotBytes, scanRecoverySnapshot, type SnapshotScanOptions } from "../src/modules/security-snapshot.js";
import { scanText } from "../src/modules/security-text.js";
import { readRecoveryReceipt, recordRecoveryIntent, recordRecoveryReceipt } from "../src/modules/security-recovery.js";
import { runGit } from "./helpers/git-fixture.js";

const hash = (value: Buffer | string) => createHash("sha256").update(value).digest("hex");
const id = "01234567-89ab-4cde-8f01-23456789abcd";
let fixture: string;
let source: string;
let snapshot: string;
let store: string;
let feed: string;
let options: SnapshotScanOptions;

describe.skipIf(process.platform === "win32" || typeof constants.O_NOFOLLOW !== "number")("trusted snapshot scanner", () => {
  beforeEach(async () => {
    fixture = await createFixtureDir("snapshot-scanner");
    source = join(fixture, "source"); snapshot = join(fixture, "snapshot"); store = join(fixture, "store"); feed = join(fixture, "feed.json");
    for (const dir of [source, snapshot, store]) await mkdir(dir);
    const pkg = { dependencies: { sample: "1.0.0" } };
    for (const dir of [source, snapshot]) {
      await writeFile(join(dir, "package.json"), JSON.stringify(pkg));
      await writeFile(join(dir, "package-lock.json"), JSON.stringify({ lockfileVersion: 3,
        packages: { "": pkg, "node_modules/sample": { version: "1.0.0" } } }));
    }
    runGit(source, ["init", "-b", "main"]);
    runGit(source, ["-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "--allow-empty", "-m", "fixture"]);
    const revision = runGit(source, ["rev-parse", "HEAD"]);
    const bytes = JSON.stringify({ generated_at: new Date().toISOString(), packages: { sample: { versions: ["1.0.0"], advisories: [] } } });
    await writeFile(feed, bytes);
    options = { sourceRoot: source, snapshotRoot: snapshot, repository: "example-provider-id", branch: "main",
      revision, scannerVersion: "test-v1", feed, feedDigest: hash(bytes) };
    vi.stubGlobal("fetch", vi.fn(() => { throw new Error("No network"); }));
  });
  afterEach(async () => { vi.unstubAllGlobals(); await removeFixtureDir(fixture); });

  it("derives a finding from captured source rather than accepting a clean assertion", async () => {
    for (const dir of [source, snapshot]) await writeFile(join(dir, "app.js"), "eval(input)");
    const result = await scanRecoverySnapshot(options);
    expect(result.outcome).toBe("findings");
    const parsed = JSON.parse(result.report.toString());
    expect(parsed.report.text.findings).toHaveLength(1);
    const location = { root: source, store };
    await recordRecoveryIntent(location, { version: 1, id, binding: result.binding });
    const ref = await recordRecoveryReceipt(location, { ...result, ids: [id] });
    expect(await readRecoveryReceipt(location, ref)).toMatchObject({ outcome: "findings", counts: { code: 1 } });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("binds an intent to validated snapshot and pinned inputs before scanning", async () => {
    const prepared = await prepareRecoveryScope(options);
    const location = { root: source, store };
    await recordRecoveryIntent(location, { version: 1, id, binding: prepared.binding });
    const scan = await scanRecoverySnapshot(options);
    expect(scan.binding).toBe(prepared.binding);
    const receipt = await recordRecoveryReceipt(location, { ...scan, ids: [id] });
    expect((await readRecoveryReceipt(location, receipt)).binding).toBe(prepared.binding);
    for (const changed of [{ ...options, repository: "other" }, { ...options, scannerVersion: "other" }]) {
      expect((await prepareRecoveryScope(changed)).binding).not.toBe(prepared.binding);
    }
    const originalFeed = await readFile(feed);
    await writeFile(feed, "{}");
    await expect(prepareRecoveryScope(options)).rejects.toThrow();
    await writeFile(feed, originalFeed);
    await writeFile(join(source, "late.js"), "eval(input)");
    await expect(prepareRecoveryScope(options)).rejects.toThrow("does not cover source");
    await writeFile(join(snapshot, "late.js"), "eval(input)");
    const later = await scanRecoverySnapshot(options);
    expect(later.binding).not.toBe(prepared.binding);
    await expect(recordRecoveryReceipt(location, { ...later, ids: [id] })).rejects.toThrow("Unmatched recovery intent");
  });

  it("includes an untracked-style nested package and ignored-style source in the snapshot", async () => {
    await mkdir(join(snapshot, "nested"));
    await mkdir(join(source, "nested"));
    const pkg = await readFile(join(snapshot, "package.json"));
    const lock = await readFile(join(snapshot, "package-lock.json"));
    await writeFile(join(snapshot, "nested", "package.json"), pkg);
    await writeFile(join(snapshot, "nested", "package-lock.json"), lock);
    await writeFile(join(snapshot, ".ignored.js"), "eval(input)");
    await writeFile(join(source, "nested", "package.json"), pkg);
    await writeFile(join(source, "nested", "package-lock.json"), lock);
    await writeFile(join(source, ".ignored.js"), "eval(input)");
    await writeFile(join(source, ".gitignore"), ".ignored.js\n");
    await writeFile(join(snapshot, ".gitignore"), ".ignored.js\n");
    const result = await scanRecoverySnapshot(options);
    const parsed = JSON.parse(result.report.toString());
    expect(parsed.report.roots).toHaveLength(2);
    expect(parsed.snapshot_manifest.map((item: { file: string }) => item.file)).toContain(".ignored.js");
    expect(result.outcome).toBe("findings");
  });

  it("refuses links, uncovered packages and changed feed bytes", async () => {
    await symlink(join(snapshot, "package.json"), join(snapshot, "link.json"));
    await expect(scanRecoverySnapshot(options)).rejects.toThrow("link");
    await unlink(join(snapshot, "link.json"));
    const broken = { ...options, feedDigest: "0".repeat(64) };
    await expect(scanRecoverySnapshot(broken)).rejects.toThrow();
  });

  it("refuses a snapshot that omits a source finding or uses a different revision", async () => {
    await writeFile(join(source, "app.js"), "eval(input)");
    await expect(scanRecoverySnapshot(options)).rejects.toThrow("does not cover source");
    await expect(scanRecoverySnapshot({ ...options, revision: "1".repeat(40) })).rejects.toThrow("identity");
  });

  it("marks a scan incomplete when bytes differ from or omit the captured manifest", async () => {
    const expected = new Map([["package.json", "0".repeat(64)], ["missing.js", hash("eval(input)")]]);
    const result = await scanText(snapshot, undefined, undefined, expected);
    expect(result.failed).toBeGreaterThan(0);
  });

  it("captures ignored and untracked source bytes into a disposable private snapshot", async () => {
    await writeFile(join(source, ".gitignore"), "ignored.js\n");
    await writeFile(join(source, "ignored.js"), "eval(input)");
    const captured = await captureRecoverySnapshot(source, fixture);
    try {
      const result = await scanRecoverySnapshot({ ...options, snapshotRoot: captured.root });
      expect(result.outcome).toBe("findings");
      const names = JSON.parse(result.report.toString()).snapshot_manifest.map((item: { file: string }) => item.file);
      expect(names).toContain("ignored.js");
    } finally { await captured.cleanup(); }
    expect((await readdir(fixture)).some(name => name.startsWith("arcane-security-snapshot-"))).toBe(false);
  });

  it("refuses a source link and removes the partial snapshot", async () => {
    await symlink(join(source, "package.json"), join(source, "link.json"));
    await expect(captureRecoverySnapshot(source, fixture)).rejects.toThrow("link");
    expect((await readdir(fixture)).some(name => name.startsWith("arcane-security-snapshot-"))).toBe(false);
  });

  it("rejects wrong CI metadata, incomplete identities, and unsafe paths", async () => {
    const ciRef = "refs/heads/main", ciRevision = options.revision;
    await expect(prepareRecoveryScope({...options, ciRef, ciRevision})).resolves.toHaveProperty("binding");
    for (const overrides of [
      {ciRef}, {ciRevision}, {ciRef:"refs/heads/other", ciRevision}, {ciRef, ciRevision: "1".repeat(40)},
      {repository:" "}, {branch:" "}, {scannerVersion:" "}, {revision:"invalid"}, {feedDigest:"invalid"},
      {feed:"relative"}, {snapshotRoot:source}, {snapshotRoot:fixture}, {review:join(source,"package.json")},
      {reviewDigest:hash("[]")}, {review:feed,reviewDigest:hash("[]")},
    ]) await expect(prepareRecoveryScope({...options,...overrides})).rejects.toThrow();
    await expect(captureRecoverySnapshot(source,"relative")).rejects.toThrow("absolute");
    await writeFile(join(source,"oversize"),Buffer.alloc(5_000_001));
    await expect(captureRecoverySnapshot(source,store)).rejects.toThrow("Incomplete snapshot");
    expect(await readdir(store)).toEqual([]);
  });

  it("verifies exact reviewed image content during signed evidence validation", async () => {
    const image = Buffer.from("89504e470d0a1a0a00","hex");
    for (const dir of [source,snapshot]) await writeFile(join(dir,"logo.png"),image);
    const review = join(fixture,"review.json");
    const bytes = JSON.stringify([hash(JSON.stringify(["png","logo.png",hash(image)]))]);
    await writeFile(review,bytes);
    const result = await scanRecoverySnapshot({...options,review,reviewDigest:hash(bytes)});
    const location = {root:source,store};
    await recordRecoveryIntent(location,{version:1,id,binding:result.binding});
    const ref = await recordRecoveryReceipt(location,{...result,ids:[id]});
    expect((await readRecoveryReceipt(location,ref)).outcome).toBe("checked");
    await expect(scanRecoverySnapshot(options)).rejects.toThrow("Incomplete snapshot coverage");
    for (const dir of [source,snapshot]) await writeFile(join(dir,"logo.png"),Buffer.concat([image,Buffer.alloc(1)]));
    await expect(scanRecoverySnapshot({...options,review,reviewDigest:hash(bytes)})).rejects.toThrow("Incomplete snapshot coverage");
  });

  it("bounds a read if a file grows after its size was inspected", async () => {
    const file = join(source, "growth.js");
    await writeFile(file, "ok");
    const handle = await open(file, "r");
    try {
      const size = (await handle.stat({ bigint: true })).size;
      await expect(readSnapshotBytes(handle, -1n)).rejects.toThrow("Incomplete snapshot coverage");
      await expect(readSnapshotBytes(handle, 5_000_001n)).rejects.toThrow("Incomplete snapshot coverage");
      await writeFile(file, "x".repeat(6_000_000));
      await expect(readSnapshotBytes(handle, size)).rejects.toThrow("changed");
    } finally { await handle.close(); }
  });

  it("refuses a scratch parent writable by other users", async () => {
    await chmod(fixture, 0o777);
    try { await expect(captureRecoverySnapshot(source, fixture)).rejects.toThrow("private"); }
    finally { await chmod(fixture, 0o700); }
  });

  it("refuses a scratch parent beneath an untrusted writable ancestor", async () => {
    const ancestor = join(fixture, "shared");
    const child = join(ancestor, "private");
    await mkdir(ancestor); await mkdir(child);
    await chmod(ancestor, 0o777);
    try { await expect(captureRecoverySnapshot(source, child)).rejects.toThrow("ancestors"); }
    finally { await chmod(ancestor, 0o700); }
  });
});
