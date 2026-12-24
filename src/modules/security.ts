import { createHash, randomUUID } from "node:crypto";
import { lstat, mkdir, readFile, readdir, rename, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join, relative, resolve, sep } from "node:path";
import { resolveRealPath } from "./real-path.js";
import { launcherPaths } from "./security-mcp.js";
import { runGit } from "./git.js";

export const locks = ["package-lock.json", "npm-shrinkwrap.json", "pnpm-lock.yaml", "yarn.lock", "bun.lock", "bun.lockb"];
export const toolFiles = [".mcp.json", "mcp.json"];
const manifest = "package.json";
const version = "node-inventory-5";
const hash = (data: string | Buffer) => createHash("sha256").update(data).digest("hex");

interface Input {
  file: string;
  digest: string;
  stamp: string;
}

export interface Inventory {
  roots: number;
  skipped: number;
  unlocked: number;
  failed: number;
  inputs: Input[];
  directories: { file: string; stamp: string }[];
  invalidRoots: string[];
}

interface AuditCounts {
  mode: "daily" | "weekly";
  audited: number;
  attempted: number;
  failed: number;
  advisories: number;
  code: number;
  secrets: number;
  checked_at: string;
  report_hash: string;
  feed_at: string | null;
  tool_gaps: number;
  excluded: number;
}

export interface SecuritySummary {
  mode?: "daily" | "weekly";
  audited?: number;
  advisories?: number;
  code?: number;
  secrets?: number;
  tool_gaps?: number;
  excluded?: number;
  status: "checked" | "findings" | "missing" | "stale" | "failed" | "incomplete";
  checked_at: string | null;
  roots: number;
  skipped: number;
  unlocked: number;
  failed: number;
}

async function stamp(file: string, directory = false): Promise<string> {
  const stat = await lstat(file, { bigint: true });
  if (directory ? !stat.isDirectory() : !stat.isFile()) throw new Error("Input type changed");
  return [stat.size, stat.mtimeNs, stat.ctimeNs, stat.ino].join("/");
}

// Only explicit inventory walks directories. Never resolve workspace scripts,
// invoke a package manager, or follow links into another project.
export async function discover(root: string): Promise<Inventory> {
  const result: Inventory = { roots: 0, skipped: 0, unlocked: 0, failed: 0, inputs: [], directories: [], invalidRoots: [] };
  const launchers = new Set<string>();
  async function visit(dir: string): Promise<void> {
    result.directories.push({ file: relative(root, dir), stamp: await stamp(dir, true) });
    const entries = await readdir(dir, { withFileTypes: true });
    const files = entries.filter(e => e.name === manifest || locks.includes(e.name));
    for (const entry of entries.filter(e => toolFiles.includes(e.name) || launchers.has(join(dir, e.name)))) {
      const path = join(dir, entry.name);
      try {
        const before = await stamp(path);
        const bytes = await readFile(path);
        if (before !== await stamp(path)) throw new Error("Changed during inventory");
        result.inputs.push({ file: relative(root, path), digest: hash(bytes), stamp: before });
        if (dir === root) {
          for (const file of launcherPaths(bytes.toString("utf8"))) launchers.add(join(root, file));
        }
      } catch {
        result.failed++;
      }
    }
    if (files.length) {
      const hasManifest = files.some(e => e.name === manifest);
      if (hasManifest) result.roots++;
      let failed = !hasManifest;
      for (const entry of files) {
        const path = join(dir, entry.name);
        try {
          const before = await stamp(path);
          const bytes = await readFile(path);
          if (before !== await stamp(path)) throw new Error("Changed during inventory");
          result.inputs.push({ file: relative(root, path), digest: hash(bytes), stamp: before });
          if (entry.name.endsWith(".json")) {
            const value = JSON.parse(bytes.toString("utf8"));
            if (!value || typeof value !== "object" || Array.isArray(value)) failed = true;
          }
        } catch {
          failed = true;
        }
      }
      if (failed) {
        result.failed++;
        if (hasManifest) result.invalidRoots.push(relative(root, dir) || ".");
      } else if (files.length === 1) result.unlocked++;
      else result.skipped++; // An explicit audit accounts for attempted roots later.
    }
    for (const entry of entries) {
      if (!entry.isDirectory() || [".git", "node_modules"].includes(entry.name)) continue;
      await visit(join(dir, entry.name)).catch(() => result.failed++);
    }
  }
  await visit(root).catch(() => result.failed++);
  return result;
}

function location(root: string, home: string) {
  const dir = join(home, ".cache", "arcane", "security");
  return { dir, file: join(dir, hash(root) + ".json") };
}

export async function identity(root: string) {
  const { stdout } = await runGit(root, ["rev-parse", "HEAD", "--symbolic-full-name", "HEAD"], { localObjectsOnly: true });
  if (!/^[0-9a-f]{40,64}\r?\n.+/.test(stdout)) throw new Error("No revision");
  return hash(JSON.stringify([version, root, stdout]));
}

export async function refreshInventory(
  cwd: string,
  home = homedir(),
  check?: (inventory: Inventory, revision: string) => Promise<AuditCounts>,
) {
  const root = resolveRealPath(cwd);
  const { dir, file } = location(root, home);
  await mkdir(dir, { recursive: true, mode: 0o700 });
  async function save(value: unknown) {
    const temp = file + "." + randomUUID();
    await writeFile(temp, JSON.stringify(value), { mode: 0o600, flag: "wx" });
    await rename(temp, file);
  }
  // A failed/interrupted refresh must invalidate the previous snapshot.
  await save({ failed: true });
  const revision = await identity(root);
  const inventory = await discover(root);
  const audit = await check?.(inventory, revision);
  const payload = { revision, checked_at: audit?.checked_at ?? new Date().toISOString(), ...inventory, audit };
  await save({ ...payload, checksum: hash(JSON.stringify(payload)) });
  return readSecurity(root, home);
}

function empty(status: "missing" | "failed"): SecuritySummary {
  return { status, checked_at: null, roots: 0, skipped: 0, unlocked: 0, failed: Number(status === "failed") };
}

// The private index contains relative filenames. Only allowlisted counts and
// a canonical timestamp cross the CLI boundary. No discovery on this path.
export async function readSecurity(cwd: string, home = homedir(), now = new Date(), expectedReportHash?: string): Promise<SecuritySummary> {
  const root = resolveRealPath(cwd);
  let text: string;
  try {
    text = await readFile(location(root, home).file, "utf8");
  } catch (error) {
    return empty((error as NodeJS.ErrnoException).code === "ENOENT" ? "missing" : "failed");
  }
  try {
    const { checksum, ...payload } = JSON.parse(text);
    if (checksum !== hash(JSON.stringify(payload))) return empty("failed");
    const { revision, checked_at, roots, skipped, unlocked, failed, inputs, directories, audit } = payload;
    if (![roots, skipped, unlocked, failed].every(n => Number.isSafeInteger(n) && n >= 0)
      || skipped + unlocked > roots || skipped + unlocked + failed < roots
      || !Array.isArray(inputs) || !Array.isArray(directories) || typeof revision !== "string"
      || new Date(checked_at).toISOString() !== checked_at) return empty("failed");
    const age = now.getTime() - Date.parse(checked_at);
    let stale = age < 0 || age >= 86_400_000 || revision !== await identity(root);
    // Only cached paths are statted. A directory change can hide a newly
    // added root or lock. Mark stale without enumerating it on startup.
    for (let i = 0; !stale && i < directories.length; i += 32) {
      const checks = await Promise.all(directories.slice(i, i + 32).map(async (entry: { file: string; stamp: string }) => {
        const path = resolve(root, entry.file);
        if (path !== root && !path.startsWith(root + sep)) return false;
        return entry.stamp === await stamp(path, true).catch(() => null);
      }));
      stale = checks.includes(false);
    }
    for (const input of inputs) {
      if (stale) break;
      const path = resolve(root, input.file);
      if (resolveRealPath(path) !== path || !path.startsWith(root + sep) || !/^[a-f0-9]{64}$/.test(input.digest)) return empty("failed");
      stale = input.stamp !== await stamp(path).catch(() => null);
    }
    if (expectedReportHash && audit?.report_hash !== expectedReportHash) return empty("failed");
    if (!audit) return { status: stale ? "stale" : failed ? "failed" : "incomplete", checked_at, roots, skipped, unlocked, failed };
    const { mode, audited, attempted, advisories, code, secrets, feed_at, tool_gaps, excluded } = audit;
    if (!["daily", "weekly"].includes(mode)
      || ![audited, attempted, advisories, code, secrets, tool_gaps, excluded, audit.failed].every(n => Number.isSafeInteger(n) && n >= 0)
      || audited > attempted || attempted > skipped || attempted - audited > audit.failed
      || (!feed_at && !audit.failed)) return empty("failed");
    if (feed_at) {
      const feedAge = now.getTime() - Date.parse(feed_at);
      stale ||= !Number.isFinite(feedAge) || feedAge < 0 || feedAge >= 86_400_000;
    }
    const errors = failed + audit.failed;
    const status = stale ? "stale" : errors ? "failed" : !roots || audited !== roots || tool_gaps || excluded ? "incomplete"
      : advisories + code + secrets ? "findings" : "checked";
    return { status, checked_at, roots, skipped: skipped - attempted, unlocked, failed: errors,
      mode, audited, advisories, code, secrets, tool_gaps, excluded };
  } catch {
    return empty("failed");
  }
}

export function securityLine(s: SecuritySummary): string {
  const audit = s.mode ? `, ${s.mode}: ${s.audited} audited, ${s.advisories} advisories, ${s.code} code flags, ${s.secrets} secret flags, ${s.tool_gaps} tool gaps, ${s.excluded} text exclusions` : "";
  return `Security: ${s.status} — ${s.checked_at ?? 'no inventory time'}, ${s.roots} Node roots, ${s.skipped} audits skipped, ${s.unlocked} unlocked, ${s.failed} failed${audit}`;
}
