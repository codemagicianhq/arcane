import { lstat, link, mkdir, readFile, rmdir, unlink } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import { basename, isAbsolute, join, sep } from "node:path";
import { resolveRealPath } from "./real-path.js";
import { prepareExport, publicCatalog } from "./security-export.js";
import { checkoutRoot, convert, externalFile, importFeed } from "./security-import.js";

interface Refresh {
  inbox: string;
  digest: string;
  catalog: string;
  token: string;
  approved: string;
  feed: string;
}

// The collector and promoter run separately. Never turn collector output
// into approval or let a directory listing choose the candidate.
export async function refreshFeed(cwd: string, stage: string, options: Refresh) {
  const { inbox, digest, catalog, token, approved, feed } = options;
  const root = await checkoutRoot(cwd);
  if (!isAbsolute(inbox) || !(await lstat(inbox)).isDirectory() || !/^[a-f0-9]{64}$/.test(digest)) {
    throw new Error("Invalid refresh configuration");
  }
  if (stage === "prepare") {
    const destination = join(inbox, randomUUID());
    const result = await prepareExport(cwd, { catalog, digest, token, destination });
    try {
      const path = await externalFile(join(inbox, result.sha256 + ".json"), root, true);
      await link(destination, path);
    } finally {
      await unlink(destination);
    }
    return result;
  }
  if (stage !== "promote" || !/^[a-f0-9]{64}$/.test(approved)) throw new Error("Approval required");
  const input = await externalFile(catalog, root);
  const names = await publicCatalog(input, digest);
  const source = join(inbox, approved + ".json");
  const target = await externalFile(feed, root, true);
  if (target === input || target.startsWith(resolveRealPath(inbox) + sep)) throw new Error("Separate feed directory required");
  const lock = target + ".refresh-lock";
  await mkdir(lock, { mode: 0o700 });
  try {
    const current = await readFile(target, "utf8").catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error;
    });
    const previous = current === undefined ? undefined : JSON.parse(current);
    if (current !== undefined && !Number.isFinite(Date.parse(previous?.generated_at))) throw new Error("Invalid feed");
    const result = await importFeed(cwd, source, target, approved, {
      digest, names, previous: previous?.generated_at, previousHash: previous?.source_sha256,
    });
    const feed_sha256 = createHash("sha256").update(await readFile(target)).digest("hex");
    return { status: "promoted", ...result, feed_sha256 };
  } finally {
    await rmdir(lock);
  }
}

/** Two collections may differ in source time by at most this much and still agree. */
export const AGREE_TOLERANCE_MS = 3_600_000;

/** Why two candidates do not agree: a category and counts. Never a package name, a version or a path. */
export class Disagreement extends Error {
  constructor(readonly category: string, readonly counts: Record<string, number> = {}) {
    super("Candidates disagree: " + category);
  }
}

async function candidate(path: string, root: string) {
  const digest = /^([a-f0-9]{64})\.json$/.exec(basename(path))?.[1];
  if (!digest) throw new Disagreement("filename");
  const { real, bytes } = await externalFile(path, root)
    .then(async real => ({ real, bytes: await readFile(real) }))
    .catch(() => { throw new Disagreement("unreadable"); });
  if (createHash("sha256").update(bytes).digest("hex") !== digest) throw new Disagreement("digest");
  let stale = false;
  try {
    const bundle = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    // Named apart from "invalid", so an old collection is not mistaken for a malformed one.
    stale = [bundle.registry?.generated_at, bundle.advisories?.generated_at]
      .some(time => Date.now() - Date.parse(time) >= 86_400_000);
    const feed = convert(bundle);
    const catalog: unknown = bundle.provenance?.catalog_sha256;
    if (bundle.provenance?.source !== "github-graphql-npm-v1" || typeof catalog !== "string" || !/^[a-f0-9]{64}$/.test(catalog)) {
      throw new Error("Unscoped candidate");
    }
    return { real, digest, catalog, feed };
  } catch {
    throw new Disagreement(stale ? "stale" : "invalid");
  }
}

/**
 * Compares two independently collected candidates (ARC-069). They agree when they name the same catalog,
 * the same packages, the same versions of each and the same advisories, both are under 24 hours old, and
 * their source times are within the tolerance. Only collection times may differ. On agreement the digest
 * of the first is returned as the one to promote. What agreement proves is narrow: see ARC-069.
 */
export async function agreeFeed(cwd: string, a: string, b: string) {
  const root = await checkoutRoot(cwd);
  const first = await candidate(a, root);
  const second = await candidate(b, root);
  // One file offered twice, or two copies of it, is one collection, not two.
  if (first.real === second.real || first.digest === second.digest) throw new Disagreement("same-candidate");
  if (first.catalog !== second.catalog) throw new Disagreement("catalog");
  const names = Object.keys(first.feed.packages);
  const others = Object.keys(second.feed.packages);
  const missing = names.filter(name => !Object.hasOwn(second.feed.packages, name)).length;
  const extra = others.filter(name => !Object.hasOwn(first.feed.packages, name)).length;
  if (missing || extra) throw new Disagreement("packages", { only_in_a: missing, only_in_b: extra });
  const key = (item: { id: string; range: string; severity: string; fixed: string | null }) =>
    JSON.stringify([item.id, item.range, item.severity, item.fixed]);
  let versions = 0;
  let advisories = 0;
  for (const name of names) {
    const mine = first.feed.packages[name];
    const theirs = second.feed.packages[name];
    if (JSON.stringify(mine.versions) !== JSON.stringify(theirs.versions)) versions += 1;
    if (JSON.stringify(mine.advisories.map(key).sort()) !== JSON.stringify(theirs.advisories.map(key).sort())) advisories += 1;
  }
  if (versions) throw new Disagreement("versions", { packages: versions });
  if (advisories) throw new Disagreement("advisories", { packages: advisories });
  const times = [first, second].map(item => Date.parse(item.feed.generated_at));
  if (Math.abs(times[0] - times[1]) > AGREE_TOLERANCE_MS) throw new Disagreement("times-apart");
  return { status: "agreed", approved_sha256: first.digest, packages: names.length, generated_at: first.feed.generated_at };
}
