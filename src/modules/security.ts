import { createHash, randomUUID } from "node:crypto";
import { lstat, mkdir, readFile, readdir, rename, unlink, writeFile } from "node:fs/promises";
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
  weekly_pending?: boolean;
  source_inputs?: { file: string; stamp: string }[];
  source_directories?: { file: string; stamp: string }[];
  source_checked_at?: string;
  source_revision?: string;
  weekly_findings?: { advisories: number; code: number; secrets: number };
  partial_weekly_keys?: string[];
}

export interface SecuritySummary {
  mode?: "daily" | "weekly";
  audited?: number;
  advisories?: number;
  code?: number;
  secrets?: number;
  tool_gaps?: number;
  excluded?: number;
  weekly_pending?: boolean;
  weekly_findings?: { advisories: number; code: number; secrets: number };
  partial_weekly_observations?: { advisories: number; code: number; secrets: number };
  status: "checked" | "findings" | "missing" | "stale" | "failed" | "incomplete";
  checked_at: string | null;
  roots: number;
  skipped: number;
  unlocked: number;
  failed: number;
}

type RetainedAudit = Pick<AuditCounts, "mode" | "source_inputs" | "source_directories" | "source_checked_at" | "source_revision" | "weekly_findings" | "partial_weekly_keys">;

function retainedAudit(previous: unknown): RetainedAudit | undefined {
  if (!previous || typeof previous !== "object" || Array.isArray(previous)) return;
  const { checksum, ...payload } = previous as Record<string, unknown>;
  if (checksum !== hash(JSON.stringify(payload))) return;
  if (payload.audit && typeof payload.audit === "object" && !Array.isArray(payload.audit)) {
    const audit = payload.audit as Record<string, unknown>;
    const counts = { advisories: audit.advisories, code: audit.code, secrets: audit.secrets };
    // Older complete weekly audits predate the separate retained counts field.
    // Only migrate counts when the recorded coverage proves a complete scan.
    if (audit.weekly_findings === undefined && audit.mode === "weekly" && payload.failed === 0
      && typeof payload.roots === "number" && payload.roots > 0 && payload.unlocked === 0
      && audit.audited === payload.roots && audit.attempted === payload.roots
      && audit.failed === 0 && audit.tool_gaps === 0 && audit.excluded === 0
      && audit.weekly_pending !== true && typeof audit.feed_at === "string" && validWeeklyFindings(counts)) {
      return { ...audit, weekly_findings: counts } as RetainedAudit;
    }
    return audit as RetainedAudit;
  }
  if (payload.source_previous_mode || payload.source_inputs || payload.weekly_findings || payload.partial_weekly_keys) return {
    mode: payload.source_previous_mode as RetainedAudit["mode"], source_inputs: payload.source_inputs as RetainedAudit["source_inputs"],
    source_directories: payload.source_directories as RetainedAudit["source_directories"], source_checked_at: payload.source_checked_at as string,
    source_revision: payload.source_revision as string, weekly_findings: payload.weekly_findings as RetainedAudit["weekly_findings"],
    partial_weekly_keys: payload.partial_weekly_keys as string[],
  };
}

function validWeeklyFindings(value: unknown): value is NonNullable<SecuritySummary["weekly_findings"]> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const data = value as Record<string, unknown>;
  return Object.keys(data).sort().join(",") === "advisories,code,secrets"
    && [data.advisories, data.code, data.secrets].every(n => typeof n === "number" && Number.isSafeInteger(n) && n >= 0);
}

function partialCounts(keys: unknown): SecuritySummary["partial_weekly_observations"] {
  if (!Array.isArray(keys) || !keys.every(key => typeof key === "string" && /^(advisory|code|secret):[a-f0-9]{64}$/.test(key))
    || new Set(keys).size !== keys.length) return;
  if (!keys.length) return;
  return { advisories: keys.filter(key => key.startsWith("advisory:")).length,
    code: keys.filter(key => key.startsWith("code:")).length, secrets: keys.filter(key => key.startsWith("secret:")).length };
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

export function location(root: string, home = homedir()) {
  const dir = join(home, ".cache", "arcane", "security");
  return { dir, file: join(dir, hash(root) + ".json") };
}

export async function beginWeeklyAttempt(cwd: string, home = homedir(), marker = randomUUID()) {
  const { file } = location(resolveRealPath(cwd), home);
  const dir = file + ".weekly-pending";
  await mkdir(dir, { recursive: true, mode: 0o700 });
  if (!/^[0-9a-f-]{36}$/.test(marker)) throw new Error("Invalid weekly marker");
  await writeFile(join(dir, marker), "", { mode: 0o600, flag: "wx" });
  // A concurrent invocation may still be alive. Never clear its marker.
  return { dir, markers: [marker] };
}

export async function clearWeeklyAttempts(attempt: { dir: string; markers: string[] }) {
  for (const marker of attempt.markers) {
    if (!/^[0-9a-f-]{36}$/.test(marker)) continue;
    await unlink(join(attempt.dir, marker)).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error;
    });
  }
}

// A weekly attempt that cannot reach its protected store must survive the next
// local refresh. The cache contains no report details or protected paths.
export async function markWeeklyFailure(cwd: string, home = homedir(), unbound = false) {
  const { dir, file } = location(resolveRealPath(cwd), home);
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const temp = file + "." + randomUUID();
  const previous = await readFile(file, "utf8").then(text => JSON.parse(text)).catch(() => null);
  const prior = retainedAudit(previous);
  const payload = { failed: true, weekly_pending: true, unbound: unbound || previous?.unbound === true, ...(prior ? { audit: prior } : {}) };
  await writeFile(temp, JSON.stringify({ ...payload, checksum: hash(JSON.stringify(payload)) }), { mode: 0o600, flag: "wx" });
  await rename(temp, file);
}

export async function identity(root: string) {
  const { stdout } = await runGit(root, ["rev-parse", "HEAD", "--symbolic-full-name", "HEAD"], { localObjectsOnly: true });
  if (!/^[0-9a-f]{40,64}\r?\n.+/.test(stdout)) throw new Error("No revision");
  return hash(JSON.stringify([version, root, stdout]));
}

export async function refreshInventory(
  cwd: string,
  home = homedir(),
  check?: (inventory: Inventory, revision: string, previousAudit: RetainedAudit | undefined, retainPartial: (keys: string[]) => Promise<void>) => Promise<AuditCounts>,
  beforeDiscovery?: (weeklyPending: boolean) => Promise<void>,
  weeklyAttempt = false,
) {
  const root = resolveRealPath(cwd);
  const { dir, file } = location(root, home);
  await mkdir(dir, { recursive: true, mode: 0o700 });
  async function save(value: unknown) {
    const temp = file + "." + randomUUID();
    await writeFile(temp, JSON.stringify(value), { mode: 0o600, flag: "wx" });
    await rename(temp, file);
  }
  const previous = await readFile(file, "utf8").then(text => JSON.parse(text)).catch(() => null);
  // If the intent directory was unavailable, restore a marker before replacing
  // the only record of that failure. Never infer its scope from today's inputs.
  if (previous?.unbound === true) await beginWeeklyAttempt(root,home);
  const weeklyPending = previous?.weekly_pending === true || previous?.audit?.weekly_pending === true;
  const previousAudit = retainedAudit(previous);
  // Preserve a failed weekly attempt until a later scan can transfer it to the store.
  const failedPayload = { failed: true, ...(weeklyAttempt || weeklyPending ? { weekly_pending: true } : {}), ...(previousAudit ? { audit: previousAudit } : {}) };
  await save({ ...failedPayload, checksum: hash(JSON.stringify(failedPayload)) });
  await beforeDiscovery?.(weeklyPending);
  const revision = await identity(root);
  const inventory = await discover(root);
  const audit = await check?.(inventory, revision, previousAudit, async keys => {
    if (!Array.isArray(keys) || (keys.length > 0 && !partialCounts(keys))) throw new Error("Invalid partial observations");
    const retained = { ...failedPayload, weekly_pending: true, audit: { ...previousAudit, partial_weekly_keys: keys } };
    await save({ ...retained, checksum: hash(JSON.stringify(retained)) });
  });
  const payload = { revision, checked_at: audit?.checked_at ?? new Date().toISOString(), ...inventory, audit,
    ...(!check && weeklyPending ? { weekly_pending: true } : {}),
    ...(!check && previousAudit?.mode ? { source_previous_mode: previousAudit.mode } : {}),
    ...(!check && previousAudit?.source_inputs ? { source_inputs: previousAudit.source_inputs, source_directories: previousAudit.source_directories, source_checked_at: previousAudit.source_checked_at, source_revision: previousAudit.source_revision } : {}),
    ...(!check && previousAudit?.weekly_findings ? { weekly_findings: previousAudit.weekly_findings } : {}),
    ...(!check && previousAudit?.partial_weekly_keys ? { partial_weekly_keys: previousAudit.partial_weekly_keys } : {}) };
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
    if (payload.failed === true) {
      const weekly = payload.audit?.weekly_findings;
      const partial = partialCounts(payload.audit?.partial_weekly_keys);
      return { ...empty("failed"), ...(payload.weekly_pending === true ? { weekly_pending: true } : {}), ...(validWeeklyFindings(weekly) ? { weekly_findings: weekly } : {}),
        ...(partial ? { partial_weekly_observations: partial } : {}) };
    }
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
    if (audit?.source_inputs !== undefined) {
      if (!Array.isArray(audit.source_inputs) || !Array.isArray(audit.source_directories)
        || typeof audit.source_checked_at !== "string" || !Number.isFinite(Date.parse(audit.source_checked_at))
        || typeof audit.source_revision !== "string" || !/^[a-f0-9]{64}$/.test(audit.source_revision)) return empty("failed");
      const weeklyAge = now.getTime() - Date.parse(audit.source_checked_at);
      stale ||= weeklyAge < 0 || weeklyAge >= 7 * 86_400_000 || audit.source_revision !== revision;
      for (const input of audit.source_inputs) {
        if (stale) break;
        if (!input || typeof input.file !== "string" || typeof input.stamp !== "string") return empty("failed");
        const path = resolve(root, input.file);
        if (!path.startsWith(root + sep) || resolveRealPath(path) !== path) return empty("failed");
        if (!stale) stale = input.stamp !== await stamp(path).catch(() => null);
      }
    }
    if (audit?.source_directories !== undefined) {
      if (!Array.isArray(audit.source_directories)) return empty("failed");
      for (const entry of audit.source_directories) {
        if (stale) break;
        if (!entry || typeof entry.file !== "string" || typeof entry.stamp !== "string") return empty("failed");
        const path = resolve(root, entry.file);
        if (path !== root && (!path.startsWith(root + sep) || resolveRealPath(path) !== path)) return empty("failed");
        if (!stale) stale = entry.stamp !== await stamp(path, true).catch(() => null);
      }
    }
    if (expectedReportHash && audit?.report_hash !== expectedReportHash) return empty("failed");
    const markerPending = await readdir(location(root, home).file + ".weekly-pending").then(entries => entries.length > 0).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return false;
      if (!audit) return true;
      throw error;
    });
    if (!audit) {
      const partial = partialCounts(payload.partial_weekly_keys);
      return { status: stale ? "stale" : failed ? "failed" : "incomplete", checked_at, roots, skipped, unlocked, failed,
        ...(payload.weekly_pending === true || markerPending ? { weekly_pending: true } : {}),
        ...(validWeeklyFindings(payload.weekly_findings) ? { weekly_findings: payload.weekly_findings } : {}),
        ...(partial ? { partial_weekly_observations: partial } : {}) };
    }
    const { mode, audited, attempted, advisories, code, secrets, feed_at, tool_gaps, excluded, weekly_pending, weekly_findings } = audit;
    if (!["daily", "weekly"].includes(mode)
      || ![audited, attempted, advisories, code, secrets, tool_gaps, excluded, audit.failed].every(n => Number.isSafeInteger(n) && n >= 0)
      || audited > attempted || attempted > skipped || attempted - audited > audit.failed
      || (weekly_pending !== undefined && typeof weekly_pending !== "boolean")
      || (weekly_findings !== undefined && !validWeeklyFindings(weekly_findings))
      || (!feed_at && !audit.failed)) return empty("failed");
    const partial = partialCounts(audit.partial_weekly_keys);
    if (audit.partial_weekly_keys !== undefined && !partial && (!Array.isArray(audit.partial_weekly_keys) || audit.partial_weekly_keys.length !== 0)) return empty("failed");
    if (feed_at) {
      const feedAge = now.getTime() - Date.parse(feed_at);
      stale ||= !Number.isFinite(feedAge) || feedAge < 0 || feedAge >= 86_400_000;
    }
    const errors = failed + audit.failed;
    const status = stale ? "stale" : errors ? "failed" : !roots || audited !== roots || tool_gaps || excluded || weekly_pending || markerPending ? "incomplete"
      : advisories + code + secrets ? "findings" : "checked";
    return { status, checked_at, roots, skipped: skipped - attempted, unlocked, failed: errors,
      mode, audited, advisories, code, secrets, tool_gaps, excluded, ...(weekly_findings ? { weekly_findings } : {}), ...(partial ? { partial_weekly_observations: partial } : {}),
      ...(weekly_pending || markerPending ? { weekly_pending: true } : {}) };
  } catch {
    return empty("failed");
  }
}

export function securityLine(s: SecuritySummary): string {
  const audit = s.mode ? `, ${s.mode}: ${s.audited} audited, ${s.advisories} advisories, ${s.code} code flags, ${s.secrets} secret flags, ${s.tool_gaps} tool gaps, ${s.excluded} text exclusions` : "";
  const weekly = s.weekly_findings ? `, last weekly: ${s.weekly_findings.advisories} advisories, ${s.weekly_findings.code} code flags, ${s.weekly_findings.secrets} secret flags` : "";
  const partial = s.partial_weekly_observations ? `, retained partial weekly observations: ${s.partial_weekly_observations.advisories} advisories, ${s.partial_weekly_observations.code} code flags, ${s.partial_weekly_observations.secrets} secret flags` : "";
  return `Security: ${s.status} — ${s.checked_at ?? 'no inventory time'}, ${s.roots} Node roots, ${s.skipped} audits skipped, ${s.unlocked} unlocked, ${s.failed} failed${audit}${weekly}${partial}${s.weekly_pending ? ", weekly review pending; protected weekly.json may have older evidence" : ""}`;
}
