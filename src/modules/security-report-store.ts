import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { lstat, mkdir, open, opendir, readdir, rename, rm } from "node:fs/promises";
import { restrictToCurrentUser } from "./session-store.js";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, sep } from "node:path";
import { runGit } from "./git.js";
import { resolveRealPath } from "./real-path.js";
import { readSnapshotBytes } from "./security-file.js";
import { digest, requireReport, type Report } from "./security-report-model.js";
import { renderIndex, renderReport } from "./security-report-view.js";

export interface StoreOptions {
  store?: string;
  repository?: string;
  branch?: string;
  home?: string;
}

async function stat(path: string) {
  return lstat(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
    return undefined;
  });
}

function privateMode(mode: number, uid: number) {
  // Windows uses the per-file ACL in writePrivate before writing any content.
  if (process.getuid) requireReport(uid === process.getuid() && !(mode & 0o077));
}

export async function readPrivate(path: string, budget?: { remaining: number }) {
  requireReport(isAbsolute(path));
  const file = await lstat(path);
  requireReport(file.isFile() && file.nlink === 1);
  privateMode(file.mode, file.uid);
  const handle = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    const info = await handle.stat();
    requireReport(info.dev === file.dev && info.ino === file.ino && info.isFile());
    if (budget) {
      requireReport(info.size <= budget.remaining);
      budget.remaining -= info.size;
    }
    return (await readSnapshotBytes(handle, BigInt(info.size))).toString("utf8");
  } finally {
    await handle.close();
  }
}

async function ensureFolder(path: string, create: boolean) {
  if (create && !await stat(path)) {
    await mkdir(path, { mode: 0o700 }).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "EEXIST") throw error;
    });
  }
  const meta = await lstat(path);
  requireReport(meta.isDirectory() && resolveRealPath(path) === path);
  privateMode(meta.mode, meta.uid);
}

function outside(root: string, path: string) {
  const delta = relative(root, resolveRealPath(path));
  requireReport(isAbsolute(delta) || delta === ".." || delta.startsWith(".." + sep));
}

export async function readProtectedText(cwd: string, path: string, limit?: number) {
  const root = (await runGit(cwd, ["rev-parse", "--show-toplevel"], { localObjectsOnly: true })).stdout.trim();
  outside(resolveRealPath(root), path);
  return readPrivate(path, limit === undefined ? undefined : { remaining: limit });
}

export async function readAudit(cwd: string, path: string): Promise<unknown> {
  return JSON.parse(await readProtectedText(cwd, path));
}

export async function location(cwd: string, options: StoreOptions, create = true) {
  const git = async (...args: string[]) => (await runGit(cwd, args, { localObjectsOnly: true })).stdout.trim();
  const root = resolveRealPath(await git("rev-parse", "--show-toplevel"));
  const head = await git("rev-parse", "--verify", "HEAD");
  requireReport(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(head));
  const branch = options.branch || await git("branch", "--show-current") || "detached-" + head;
  const identity = options.repository || (await git("remote", "get-url", "origin").catch(() => ""))
    || resolveRealPath(await git("rev-parse", "--path-format=absolute", "--git-common-dir"));
  const repoKey = digest(identity);
  const branchKey = digest(branch);
  const home = resolveRealPath(options.home ?? homedir());
  const base = options.store || join(home, ".arcane", "security");
  requireReport(isAbsolute(base) && !base.split(/[\\/]/).includes(".."));
  // Resolve an OS alias such as /var, but never follow a redirected store or report tree.
  const canonical = join(resolveRealPath(dirname(base)), basename(base));
  outside(root, canonical);
  const parts = options.store ? ["reports", repoKey, branchKey] : [repoKey, branchKey, "reports"];
  let dir = canonical;
  if (!options.store) {
    const arcane = join(home, ".arcane");
    const existing = await stat(arcane);
    if (!existing) await ensureFolder(arcane, create);
    else requireReport(existing.isDirectory() && resolveRealPath(arcane) === arcane);
  }
  await ensureFolder(dir, create);
  for (const part of parts) {
    dir = join(dir, part);
    outside(root, dir);
    await ensureFolder(dir, create);
  }
  return { dir, head };
}

const eventName = /^\d{13}-[0-9a-f-]{36}$/;
export async function writePrivate(path: string, text: string) {
  const handle = await open(path, "wx", 0o600);
  try {
    restrictToCurrentUser(path);
    await handle.writeFile(text);
  } finally {
    await handle.close();
  }
}

export async function history(dir: string, mode: "full" | "summary" = "full") {
  const records: Report[] = [];
  const summary = mode === "summary";
  const budget = summary ? { remaining: 4 * 1024 * 1024 } : undefined;
  const limit = summary ? 32 : Infinity;
  const ids: string[] = [];
  let seen = 0;
  for await (const entry of await opendir(dir)) {
    // Directory order is arbitrary. A partial listing cannot establish which reports are recent.
    if (summary && ++seen > 4096) return { records, skipped: 1 };
    if (eventName.test(entry.name)) ids.push(entry.name);
  }
  ids.sort().reverse();
  let skipped = Math.max(0, ids.length - limit);
  for (const id of ids.slice(0, limit)) {
    try {
      const folder = join(dir, id);
      const meta = await lstat(folder);
      requireReport(meta.isDirectory());
      privateMode(meta.mode, meta.uid);
      const bytes = await readPrivate(join(folder, "report.json"), budget);
      requireReport(digest(bytes) === await readPrivate(join(folder, "report.sha256"), budget));
      const report = JSON.parse(bytes) as Report;
      requireReport(report.schema === 1 && report.id === id);
      const rendered = await lstat(join(folder, "report.html"));
      requireReport(rendered.isFile() && rendered.nlink === 1);
      privateMode(rendered.mode, rendered.uid);
      records.push(report);
    } catch {
      skipped++;
    }
  }
  if (skipped && !summary) console.error("Private history is incomplete. Unreadable snapshots were skipped.");
  return { records, skipped };
}

export async function writeIndex(dir: string) {
  const index = join(dir, "index.html");
  // Concurrent writers publish different events. Reconcile if another appeared during rendering.
  for (let round = 0; round < 3; round++) {
    const all = await history(dir);
    const temp = join(dir, "." + randomUUID());
    await writePrivate(temp, renderIndex(all.records, all.skipped));
    await rename(temp, index);
    if ((await readdir(dir)).filter(name => eventName.test(name)).length === all.records.length + all.skipped) return index;
  }
  throw new Error("History changed during indexing");
}

export async function publishReport(dir: string, data: Omit<Report, "schema" | "id">) {
  const id = Date.parse(data.time) + "-" + randomUUID();
  requireReport(eventName.test(id));
  const event: Report = { schema: 1, id, ...data };
  const snapshot = JSON.stringify(event, null, 2) + "\n";
  requireReport(Buffer.byteLength(snapshot) <= 5_000_000);
  const prior = await history(dir);
  const { html, markdown } = renderReport(event, prior.records, prior.skipped);
  const temp = join(dir, "." + id);
  const folder = join(dir, id);
  await mkdir(temp, { mode: 0o700 });
  try {
    for (const [name, contents] of Object.entries({
      "report.json": snapshot, "report.sha256": digest(snapshot), "report.md": markdown, "report.html": html,
    })) await writePrivate(join(temp, name), contents);
    await rename(temp, folder);
  } catch (error) {
    await rm(temp, { force: true, recursive: true });
    throw error;
  }
  await writeIndex(dir);
  return join(folder, "report.html");
}
