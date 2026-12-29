/**
 * Capture and scan a snapshot under a trusted, quiescent runner. These helpers
 * do not establish trusted caller identity, prevent all hostile path races,
 * acquire a store lock, or clear recovery intents. The coordinator owns publication.
 */
import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { lstat, mkdir, mkdtemp, open, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, sep } from "node:path";
import { resolveRealPath } from "./real-path.js";
import { discover } from "./security.js";
import { auditSnapshot, inspect } from "./security-check.js";
import { readMcpPolicy, type McpOptions } from "./security-mcp.js";
import { scanText } from "./security-text.js";
import { runGit } from "./git.js";
import type { PrivateOptions } from "./security-private.js";
import { readSnapshotBytes } from "./security-file.js";
export { readSnapshotBytes } from "./security-file.js";

const sha = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");
const HASH = /^[a-f0-9]{64}$/;
const identity = (value: string) => sha(value);
type Entry = { file: string; digest: string };

// A trusted runner must keep this directory immutable for the duration of the
// call. O_NOFOLLOW and repeated walks detect common errors, not an adversary
// with authority to mutate directories concurrently.
async function manifest(root: string, stamps?: { file: string; stamp: string }[]): Promise<Entry[]> {
  if (typeof constants.O_NOFOLLOW !== "number" || typeof constants.O_NONBLOCK !== "number") throw new Error("Safe snapshot reads unavailable");
  const result: Entry[] = [];
  async function walk(dir: string): Promise<void> {
    const entries = await readdir(dir, { withFileTypes: true });
    for (const item of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (item.name === ".git" || item.name === "node_modules") continue;
      const path = join(dir, item.name);
      const name = relative(root, path).split(sep).join("/");
      if (!name || name.split("/").some(part => !part || part === "." || part === "..") || name.includes("\\")) throw new Error("Unsupported snapshot path");
      const stat = await lstat(path);
      if (stat.isSymbolicLink()) throw new Error("Snapshot contains a link");
      if (resolveRealPath(path) !== path) throw new Error("Snapshot path changed");
      if (stat.isDirectory()) { await walk(path); continue; }
      if (!stat.isFile() || stat.size > 5_000_000) throw new Error("Incomplete snapshot coverage");
      const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
      try {
        const before = await handle.stat({ bigint: true });
        if (!before.isFile() || before.size > 5_000_000n) throw new Error("Snapshot changed");
        const bytes = await readSnapshotBytes(handle, before.size);
        const after = await handle.stat({ bigint: true });
        if (before.ino !== after.ino || before.size !== after.size || before.mtimeNs !== after.mtimeNs || before.ctimeNs !== after.ctimeNs) throw new Error("Snapshot changed");
        result.push({ file: name, digest: sha(bytes) });
        stamps?.push({ file: name, stamp: [after.size, after.mtimeNs, after.ctimeNs, after.ino].join("/") });
      } finally { await handle.close(); }
    }
  }
  await walk(root);
  return result.sort((a, b) => a.file < b.file ? -1 : a.file > b.file ? 1 : 0);
}

async function sourceRevision(root: string, {branch, revision, ciRef, ciRevision}: SnapshotScanOptions) {
  const [top, head, name] = await Promise.all([
    runGit(root, ["rev-parse", "--show-toplevel"], { localObjectsOnly: true }),
    runGit(root, ["rev-parse", "--verify", "HEAD"], { localObjectsOnly: true }),
    runGit(root, ["rev-parse", "--symbolic-full-name", "HEAD"], { localObjectsOnly: true }),
  ]);
  const pinned = ciRevision === revision && ciRef === "refs/heads/" + branch;
  const ref = name.stdout.trim();
  if (resolveRealPath(top.stdout.trim()) !== root || head.stdout.trim() !== revision
    || ((ciRevision !== undefined || ciRef !== undefined) && !pinned)
    || (ref !== "refs/heads/" + branch && !(ref === "HEAD" && pinned))) {
    throw new Error("Source identity does not match trusted inputs");
  }
}

/** Capture into a trusted, single-writer scratch parent outside the source. */
export async function captureRecoverySnapshot(sourceRoot: string, scratchBase: string) {
  if (!isAbsolute(sourceRoot) || !isAbsolute(scratchBase)) throw new Error("Snapshot paths must be absolute");
  const source = resolveRealPath(sourceRoot);
  const base = resolveRealPath(scratchBase);
  const baseStat = await lstat(base);
  if (base === source || base.startsWith(source + sep) || !baseStat.isDirectory() || typeof process.getuid !== "function"
    || baseStat.uid !== process.getuid() || (baseStat.mode & 0o022) !== 0) throw new Error("Scratch location must be private and outside source");
  // POSIX mode bits are only a preliminary guard. The runner must also trust
  // ACLs and same-user processes for every ancestor and the scratch tree.
  for (let parent = dirname(base); ; parent = dirname(parent)) {
    const stat = await lstat(parent);
    if (!stat.isDirectory() || (stat.uid !== process.getuid() && stat.uid !== 0)
      || ((stat.mode & 0o022) !== 0 && (stat.mode & 0o1000) === 0)) throw new Error("Scratch ancestors must be trusted");
    if (dirname(parent) === parent) break;
  }
  const root = await mkdtemp(join(base, "arcane-security-snapshot-"));
  try {
    const before = await manifest(source);
    for (const item of before) {
      const input = join(source, ...item.file.split("/"));
      const output = join(root, ...item.file.split("/"));
      if (resolveRealPath(input) !== input) throw new Error("Source path changed");
      const handle = await open(input, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
      let bytes: Buffer;
      try {
        const first = await handle.stat({ bigint: true });
        if (!first.isFile() || first.size > 5_000_000n) throw new Error("Incomplete snapshot coverage");
        bytes = await readSnapshotBytes(handle, first.size);
        const last = await handle.stat({ bigint: true });
        if (first.ino !== last.ino || first.size !== last.size || first.mtimeNs !== last.mtimeNs
          || first.ctimeNs !== last.ctimeNs || sha(bytes) !== item.digest || resolveRealPath(input) !== input) throw new Error("Source changed during capture");
      } finally { await handle.close(); }
      await mkdir(dirname(output), { recursive: true, mode: 0o700 });
      await writeFile(output, bytes, { mode: 0o600, flag: "wx" });
    }
    if (JSON.stringify(before) !== JSON.stringify(await manifest(source)) || JSON.stringify(before) !== JSON.stringify(await manifest(root))) {
      throw new Error("Source changed during capture");
    }
    return { root, cleanup: () => rm(root, { recursive: true, force: true }) };
  } catch (error) {
    await rm(root, { recursive: true, force: true });
    throw error;
  }
}

export interface SnapshotScanOptions extends PrivateOptions, McpOptions {
  sourceRoot: string;
  snapshotRoot: string;
  repository: string;
  branch: string;
  revision: string;
  scannerVersion: string;
  ciRevision?: string;
  ciRef?: string;
  feed: string;
  feedDigest: string;
  review?: string;
  reviewDigest?: string;
}

// This validates bytes and derives an exact scope; it does not authenticate the
// runner or scanner identity. The caller must establish those separately.
async function prepareSnapshotScope(options: SnapshotScanOptions, sourceOnly = false) {
  if (![options.sourceRoot, options.snapshotRoot, options.feed].every(isAbsolute)
    || !options.repository.trim() || !options.branch.trim() || !options.scannerVersion.trim()
    || !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(options.revision) || !HASH.test(options.feedDigest)) throw new Error("Missing trusted snapshot inputs");
  const source = resolveRealPath(options.sourceRoot);
  const root = resolveRealPath(options.snapshotRoot);
  if ((!sourceOnly && root === source) || root.startsWith(source + sep) || source.startsWith(root + sep)
    || !(await lstat(root)).isDirectory() || !(await lstat(source)).isDirectory()) throw new Error("Snapshot must be separate from checkout");
  // Validate protected locations against the original checkout, not its copy.
  for (const path of [options.feed, options.privateFeed, options.mcpPolicy, options.review]) {
    if (!path) continue;
    const resolved = resolveRealPath(path);
    if (!isAbsolute(path) || resolved === source || resolved.startsWith(source + sep)
      || resolved === root || resolved.startsWith(root + sep) || !(await lstat(path)).isFile()) throw new Error("Invalid protected input");
  }
  await sourceRevision(source, options);
  const stamps: { file: string; stamp: string }[] = [];
  const before = await manifest(root, stamps);
  if (!sourceOnly && JSON.stringify(await manifest(source)) !== JSON.stringify(before)) throw new Error("Snapshot does not cover source");
  const auditData = await auditSnapshot(source, options.feed, options);
  const rules = await readMcpPolicy(source, options);
  if (!!options.review !== !!options.reviewDigest) throw new Error("Missing review digest");
  const review = options.review ? await readFile(options.review) : null;
  if (review && sha(review) !== options.reviewDigest) throw new Error("Review changed");
  if (JSON.stringify(before) !== JSON.stringify(await manifest(source)) || (!sourceOnly && JSON.stringify(before) !== JSON.stringify(await manifest(root)))) {
    throw new Error("Snapshot or source changed while preparing scope");
  }
  await sourceRevision(source, options);
  const scope = {
    repository: identity(options.repository), branch: identity(options.branch), revision: identity(options.revision),
    snapshot: sha(JSON.stringify(before)), scanner: identity(options.scannerVersion), feed: options.feedDigest,
    private: options.privateDigest ?? null, mcp: options.mcpDigest ?? null, review: options.reviewDigest ?? null,
  };
  return { source, root, before, stamps, auditData, rules, review, scope, binding: sha(JSON.stringify(scope)) };
}

/** Prepare an exact binding before scanning. This alone is not trusted attestation. */
export async function prepareRecoveryScope(options: SnapshotScanOptions) {
  const { scope, binding } = await prepareSnapshotScope(options);
  return { scope, binding };
}

/** The caller supplies identities from trusted runner configuration, never checkout files. */
export async function scanRecoverySnapshot(options: SnapshotScanOptions) {
  const { source, root, before, auditData, rules, review, scope, binding } = await prepareSnapshotScope(options);
  const inventory = await discover(root);
  const expected = new Map(before.map(item => [item.file, item.digest]));
  if (inventory.inputs.some(item => expected.get(item.file.split(sep).join("/")) !== item.digest)) throw new Error("Snapshot inventory changed");
  const audit = await inspect(root, inventory, auditData.feed, "weekly", auditData.coverage, rules);
  const text = await scanText(root, options.review, options.reviewDigest, expected);
  const after = await manifest(root);
  if (JSON.stringify(before) !== JSON.stringify(after) || JSON.stringify(before) !== JSON.stringify(await manifest(source))) throw new Error("Snapshot or source changed during scan");
  await sourceRevision(source, options);
  const incomplete = !inventory.roots || inventory.failed || inventory.unlocked || inventory.skipped !== audit.audited
    || audit.failed || audit.toolGaps || text.failed || text.skipped || text.assets.some(asset => !asset.reviewed);
  if (incomplete) throw new Error("Incomplete snapshot coverage");
  const checkedAt = new Date().toISOString();
  if ((await prepareSnapshotScope(options)).binding !== binding) throw new Error("Snapshot scope changed during scan");
  const findings = [...audit.advisories.map(item => "dependency:" + sha(JSON.stringify(item))),
    ...text.findings.map(item => "text:" + sha(JSON.stringify(item)))];
  const outcome = findings.length ? "findings" as const : "checked" as const;
  const report = {
    mode: "weekly", status: outcome, revision: identity(root), git_revision: scope.revision, checked_at: checkedAt,
    feed_at: auditData.feed.generated_at, feed_digest: options.feedDigest, private_digest: options.privateDigest,
    mcp_digest: options.mcpDigest, review_digest: options.reviewDigest,
    inputs: inventory.inputs.map(({ file, digest }) => ({ file: file.split(sep).join("/"), digest })),
    ...audit, failed: audit.failed + inventory.failed, unlocked: inventory.unlocked, text,
  };
  const envelope = { version: 1, binding, scope, snapshot_manifest: before, review_bytes: review?.toString("base64") ?? null, report };
  return { binding, outcome, report: Buffer.from(JSON.stringify(envelope)), baseline: Buffer.from(JSON.stringify([...new Set(findings)])) };
}

/** Verify a reader's checkout without scanning it for findings or copying source. */
export async function currentRecoveryScope(options: Omit<SnapshotScanOptions, "snapshotRoot">) {
  const { binding, stamps, scope } = await prepareSnapshotScope({ ...options, snapshotRoot: options.sourceRoot }, true);
  return { binding, stamps, scope };
}
