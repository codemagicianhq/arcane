import { artifactKey, validAdvisory, privateCoverage, type PrivateCoverage, type PrivateOptions } from "./security-private.js";
import { createHash, randomUUID } from "node:crypto";
import { lstat, mkdir, readFile, readdir, rename, rmdir, unlink, writeFile } from "node:fs/promises";
import semver from "semver";
import { basename, dirname, isAbsolute, join, sep } from "node:path";
import { resolveRealPath } from "./real-path.js";
import { launcherPath, matchesLockedTool, readMcpPolicy, type McpOptions, type ToolEvidence } from "./security-mcp.js";
import { location, beginWeeklyAttempt, clearWeeklyAttempts, locks as lockNames, identity, markWeeklyFailure, readSecurity, refreshInventory, toolFiles, type Inventory } from "./security.js";
import { scanText } from "./security-text.js";

type Mode = "daily" | "weekly";
export class SecurityCheckBusyError extends Error {
  constructor() { super("Another security check holds the protected store lock."); this.name = "SecurityCheckBusyError"; }
}
type Advisory = { id: string; range: string; severity: string; fixed: string | null };
type Package = { versions: string[]; advisories: Advisory[] };
export type Feed = { generated_at: string; packages: Record<string, Package>; estimates?: Record<string, { name: string; version: string }[]> };
type Hit = Advisory & { name: string; version: string; root: string; scope: string };
type Upgrade = { root: string; name: string; current: string; compatible: string | null; major: string | null };

const digest = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");
function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export async function snapshot(path: string, requiredDigest?: string): Promise<Feed> {
  const bytes = await readFile(path);
  if (requiredDigest !== undefined && digest(bytes) !== requiredDigest) throw new Error("Unexpected feed");
  const feed = JSON.parse(bytes.toString("utf8"));
  if (typeof feed.generated_at !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(feed.generated_at)) throw new Error("Invalid feed timestamp");
  const age = Date.now() - Date.parse(feed.generated_at);
  if (!object(feed.packages) || !Number.isFinite(age) || age < 0 || age >= 86_400_000) {
    throw new Error("Missing or expired feed");
  }
  return feed;
}

export async function auditSnapshot(root: string, path: string, options: PrivateOptions & { feedDigest?: string }) {
  const feed = await snapshot(path, options.feedDigest);
  const coverage = await privateCoverage(root, options, feed);
  return { feed, coverage };
}

function lookup(feed: Feed, name: string, version: string, artifact?: Package): Package {
  const entry = artifact ?? (Object.hasOwn(feed.packages, name) && feed.packages[name]);
  if (!entry || !Array.isArray(entry.advisories) || !Array.isArray(entry.versions)
    || !entry.versions.includes(version) || !entry.versions.every(v => typeof v === "string" && semver.valid(v))) {
    throw new Error("Missing package coverage");
  }
  for (const a of entry.advisories) {
    if (!validAdvisory(a)) {
      throw new Error("Invalid advisory");
    }
  }
  return entry;
}

// Only the root manifest can override npm resolution. A selector on the
// requesting parent tests its locked version, one on the edge tests its spec.
function overrideFor(pkg: Record<string, unknown>, parent: string, version: string,
  name: string, requested: string): string {
  if (pkg.overrides === undefined) return requested;
  if (!object(pkg.overrides)) throw new Error("Invalid overrides");
  function match(rules: Record<string, unknown>, key: string, range: string, installed: boolean) {
    for (const [selector, rule] of Object.entries(rules)) {
      if (selector === key) return rule;
      if (!selector.startsWith(key + "@")) continue;
      const spec = selector.slice(key.length + 1);
      if (!spec || !semver.validRange(spec)) throw new Error("Unsupported selector");
      if (installed ? semver.satisfies(range, spec) : semver.intersects(range, spec)) return rule;
    }
  }
  const scoped = match(pkg.overrides, parent, version, true);
  const local = object(scoped) ? match(scoped, name, requested, false) : undefined;
  if (object(local) && Object.keys(local).some(key => key !== ".")) throw new Error("Unsupported nested override");
  const rule = local === undefined ? match(pkg.overrides, name, requested, false) : local;
  if (rule === undefined) return requested;
  const value = object(rule) ? rule["."] : rule;
  if (value === undefined && object(rule)) return requested;
  if (typeof value !== "string" || !value || !semver.validRange(value)) throw new Error("Unsupported override");
  return value;
}

// Walk npm's nested resolution order, including hoisted dependencies.
function dependenciesPresent(packages: Record<string, unknown>, path: string, deps: unknown,
  pkg: Record<string, unknown>, peerMeta?: unknown): boolean {
  if (deps === undefined) return true;
  if (!object(deps)) return false;
  const owner = packages[path];
  if (!object(owner)) return false;
  return Object.entries(deps).every(([name, range]) => {
    if (typeof range !== "string") return false;
    // npm aliases identify the advisory target separately from the install path.
    // Validate the spec even when an optional peer is absent.
    const alias = /^npm:((?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*)@([^@]+)$/.exec(range);
    const requested = alias ? alias[2] : range;
    if (!requested.trim() || !semver.validRange(requested)) return false;
    const expected = path ? overrideFor(pkg, path.split("node_modules/").pop()!,
      String(owner.version), name, requested) : requested;
    let parent = path;
    for (;;) {
      const child = packages[(parent ? parent + "/" : "") + "node_modules/" + name];
      if (child !== undefined) {
        return object(child) && (!alias || child.name === alias[1])
          && typeof child.version === "string" && semver.satisfies(child.version, expected);
      }
      if (!parent) {
        const meta = object(peerMeta) && peerMeta[name];
        return object(meta) && meta.optional === true;
      }
      const index = parent.lastIndexOf("/node_modules/");
      parent = index < 0 ? "" : parent.slice(0, index);
    }
  });
}

const packageName = /^(?:@[A-Za-z0-9~-][A-Za-z0-9._~-]*\/)?[A-Za-z0-9~-][A-Za-z0-9._~-]*$/;

/** The one address the public npm registry serves `name@version` from, or null for a name it cannot hold. */
function registryTarball(name: string, version: string) {
  if (!packageName.test(name)) return null;
  return "https://registry.npmjs.org/" + name + "/-/" + name.slice(name.indexOf("/") + 1) + "-" + version + ".tgz";
}

export async function inspect(root: string, inventory: Inventory, feed: Feed | null, mode: Mode, coverage?: PrivateCoverage, rules: unknown[] = []) {
  const groups = new Map<string, Hit[]>();
  const upgrades: Upgrade[] = [];
  const roots: { root: string; status: string; packages: number }[] = [];
  let audited = 0;
  let failed = 0;
  const gaps = new Set<string>();
  async function verifiedBytes(input: Inventory["inputs"][number]) {
    const path = join(root, input.file);
    if (resolveRealPath(path) !== path || !(await lstat(path)).isFile()) throw new Error("Changed input");
    const bytes = await readFile(path);
    if (digest(bytes) !== input.digest) throw new Error("Changed input");
    return bytes;
  }
  async function load(input: Inventory["inputs"][number]) {
    return JSON.parse((await verifiedBytes(input)).toString("utf8"));
  }
  function record(name: string, version: string, dir: string, scope: string, artifact?: Package) {
    if (!feed) throw new Error("No feed");
    const entry = lookup(feed, name, version, artifact);
    for (const advisory of entry.advisories) {
      if (!semver.satisfies(version, advisory.range, { includePrerelease: true })) continue;
      const hits = groups.get(advisory.id) ?? [];
      hits.push({ id: advisory.id, range: advisory.range, severity: advisory.severity,
        fixed: advisory.fixed, name, version, root: dir, scope });
      groups.set(advisory.id, hits);
    }
    return entry;
  }
  // Even pinned npx commands lack a locked transitive graph. Treat an
  // approved resolution as an estimate, never as audited checkout evidence.
  const tools: ToolEvidence[] = [];
  for (const input of inventory.inputs.filter(i => toolFiles.includes(basename(i.file)))) {
    try {
      const config = await load(input);
      const servers = config.mcpServers ?? config.servers;
      if (!object(servers) || (Object.hasOwn(config, "mcpServers") && Object.hasOwn(config, "servers"))) {
        throw new Error("Invalid tool configuration");
      }
      for (const [id, server] of Object.entries(servers)) {
        const tool: ToolEvidence = { file: input.file, status: "unresolved" };
        tools.push(tool);
        const launcher = launcherPath(server);
        if (launcher && dirname(input.file) === "." && rules.length) {
          const file = launcher.split("/").join(sep);
          const dir = dirname(file);
          const find = (path: string) => inventory.inputs.find(i => i.file === path);
          const script = find(file);
          const manifest = find(join(dir, "package.json"));
          const lock = find(join(dir, "package-lock.json"));
          if (!script || !manifest || !lock || inventory.invalidRoots.includes(dir)) continue;
          await verifiedBytes(script);
          if (matchesLockedTool(rules, {
            config: input.file, server: id, launcher, launcherSha256: script.digest, configSha256: input.digest,
            manifestSha256: manifest.digest, lockSha256: lock.digest,
          }, await load(manifest), await load(lock))) {
            tool.status = "locked";
            tool.pinned = true;
            tool.root = dir;
          }
          continue;
        }
        if (!object(server) || server.command !== "npx" || !Array.isArray(server.args)) continue;
        const spec = server.args.find(arg => arg !== "-y" && arg !== "--yes");
        if (typeof spec !== "string" || spec.startsWith("-")) continue;
        const at = spec.lastIndexOf("@");
        tool.pinned = at > 0 && !!semver.valid(spec.slice(at + 1));
        if (!feed?.estimates
          || !Object.hasOwn(feed.estimates, spec)) continue;
        const estimate = feed.estimates[spec];
        if (!Array.isArray(estimate) || !estimate.length) continue;
        for (const item of estimate) record(item.name, item.version, input.file, "tool-estimate");
        tool.status = "estimated";
      }
    } catch {
      tools.push({ file: input.file, status: "failed" });
    }
  }
  for (const dir of inventory.invalidRoots) roots.push({ root: dir, status: "failed", packages: 0 });
  for (const manifest of inventory.inputs.filter(i => basename(i.file) === "package.json")) {
    const dir = dirname(manifest.file);
    if (inventory.invalidRoots.includes(dir)) continue;
    const locks = inventory.inputs.filter(i => dirname(i.file) === dir && lockNames.includes(basename(i.file)));
    const result = { root: dir, status: "skipped", packages: 0 };
    roots.push(result);
    if (!locks.length) { result.status = "unlocked"; continue; }
    if (locks.length !== 1 || !["package-lock.json", "npm-shrinkwrap.json"].includes(basename(locks[0].file))) continue;
    try {
      const pkg = await load(manifest);
      const lock = await load(locks[0]);
      if (!feed || !object(pkg) || !object(lock) || (lock.lockfileVersion !== 2 && lock.lockfileVersion !== 3) || !object(lock.packages)
        || !object(lock.packages[""])) throw new Error("Unsupported lock or feed");
      // A missing dependency cannot be inferred safe from an empty lock.
      if (!dependenciesPresent(lock.packages, "", pkg.peerDependencies, pkg, pkg.peerDependenciesMeta)) gaps.add(dir);
      const direct = new Map<string, string>();
      for (const field of ["dependencies", "devDependencies", "optionalDependencies"]) {
        const deps = pkg[field] ?? {};
        if (!object(deps)) throw new Error("Invalid dependencies");
        for (const [name, range] of Object.entries(deps)) {
          const locked = lock.packages["node_modules/" + name];
          if (typeof range !== "string" || !semver.validRange(range) || !object(locked)
            || typeof locked.version !== "string" || !semver.satisfies(locked.version, range)) {
            gaps.add(dir);
          } else direct.set(name, range);
        }
      }
      for (const [path, item] of Object.entries(lock.packages)) {
        if (!path) continue;
        try {
          if (!object(item) || item.link || typeof item.version !== "string" || !semver.valid(item.version)
            || !/(^|\/)node_modules\//.test(path)) throw new Error("Unsupported entry");
          if (!dependenciesPresent(lock.packages, path, item.dependencies, pkg)
            || !dependenciesPresent(lock.packages, path, item.optionalDependencies, pkg)
            || !dependenciesPresent(lock.packages, path, item.peerDependencies, pkg, item.peerDependenciesMeta)) gaps.add(dir);
          const name = typeof item.name === "string" ? item.name : path.split("node_modules/").pop()!;
          const version = item.version;
          const artifact = coverage?.records.get(artifactKey(name, version, item.resolved, item.integrity));
          // Legacy locks can omit resolved. An explicit non-npm source must
          // never inherit coverage from a public name/version match.
          // The public feed is keyed by name and version, so a public entry
          // is covered only when its download is exactly that package's
          // registry tarball. A registry prefix alone let an entry named for
          // one package install another package's (or version's) tarball.
          if (!artifact && item.resolved !== undefined && item.resolved !== registryTarball(name, version)) {
            throw new Error("Uncovered package source");
          }
          const entry = record(name, version, dir, item.dev ? "development" : "production", artifact);
          const range = direct.get(name);
          if (mode === "weekly" && range && path === "node_modules/" + name) {
            const newer = entry.versions.filter(v => semver.gt(v, version));
            const compatible = semver.maxSatisfying(newer.filter(v => semver.major(v) === semver.major(version)), range);
            const major = semver.maxSatisfying(newer.filter(v => semver.major(v) > semver.major(version)), "*");
            if (compatible || major) upgrades.push({ root: dir, name, current: version, compatible, major });
          }
          result.packages++;
        } catch {
          gaps.add(dir);
        }
      }
      if (gaps.has(dir)) throw new Error("Partial coverage");
      result.status = "audited";
      audited++;
    } catch {
      result.status = "failed";
      failed++;
    }
  }
  for (const tool of tools) {
    if (tool.status === "locked" && roots.some(r => r.root === tool.root && r.status === "audited")) {
      tool.status = "audited";
    }
  }
  const toolGaps = tools.filter(t => t.status !== "audited").length;
  const advisories = Array.from(groups, ([id, hits]) => ({
    id, hits: hits.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
  }));
  return { roots, tools, toolGaps, audited, failed, advisories, upgrades };
}

export async function save(path: string, data: unknown) {
  const temp = path + "." + randomUUID();
  await writeFile(temp, JSON.stringify(data), { mode: 0o600, flag: "wx" });
  await rename(temp, path);
}

// The runner supplies a protected repository-specific store and a fresh,
// approved offline mirror. No repo-controlled registry or scanning commands.
export type CheckOptions = PrivateOptions & McpOptions & {
  recovery?: string; ciRef?: string; ciRevision?: string;
  feed: string; store: string; home?: string; feedDigest?: string;
  review?: string; reviewDigest?: string;
};
export async function checkSecurity(cwd: string, mode: Mode, options: CheckOptions,
  replacement?: import("./security-coordinated-check.js").Replacement) {
  if (replacement && (mode !== "weekly" || !options.recovery)) throw new Error("Invalid replacement");
  const root = resolveRealPath(cwd);
  const store = resolveRealPath(options.store);
  const feedPath = resolveRealPath(options.feed);
  const evidence = join(store, mode + ".json");
  const baseline = join(store, "notifications.json");
  const lock = join(store, ".security-check.lock");
  const pendingPrefix = ".weekly-pending-";
  let attempt: Awaited<ReturnType<typeof beginWeeklyAttempt>> | undefined;
  const dir = location(root, options.home).file + ".weekly-pending";
  if (replacement) {
    // The coordinator already knows this ID. Persist that exact binding before
    // either marker can outlive a crash, lock failure or changed checkout.
    const { recordRecoveryIntent } = await import("./security-recovery.js");
    const bindings = dir + ".bindings";
    await mkdir(bindings, { recursive: true, mode: 0o700 });
    await recordRecoveryIntent({ root, store: bindings }, {
      version: 1, id: replacement.id, binding: replacement.ticket.binding,
    });
  }
  if (mode === "weekly") {
    try { attempt = await beginWeeklyAttempt(root, options.home, replacement?.id); }
    catch (error) {
      if (replacement) throw error;
      // The marker directory can fail while its parent cache is still writable.
      await markWeeklyFailure(root, options.home, true).catch(() => undefined);
      // If the local cache is unavailable, retain the failure in the store if possible.
      if (isAbsolute(options.store) && store !== root && !store.startsWith(root + sep)) {
        await mkdir(store, { recursive: true, mode: 0o700 })
          .then(() => writeFile(join(store, pendingPrefix + randomUUID()), "", { mode: 0o600, flag: "wx" }))
          .catch(() => undefined);
      }
      throw error;
    }
  }
  const storeMarkers: string[] = [];
  let guard: import("node:sqlite").DatabaseSync | undefined;
  const localLock = join(store, ".recovery-lock.sqlite");
  try {
    if (!isAbsolute(options.store) || store === root || store.startsWith(root + sep)) throw new Error("External absolute paths required");
    await mkdir(store, { recursive: true, mode: 0o700 });
    if (mode === "weekly") {
      if (!attempt || attempt.markers.length !== 1) throw new Error("Missing local weekly intent");
      const marker = pendingPrefix + attempt.markers[0];
      await writeFile(join(store, marker), "", { mode: 0o600, flag: "wx" });
      storeMarkers.push(marker);
    }
  } catch (error) {
    if (mode === "weekly") await markWeeklyFailure(root, options.home);
    throw error;
  }
  try {
    if (options.recovery) {
      const { openDatabase } = await import("./security-coordinator.js");
      if ((await readdir(store)).includes(".security-check.lock")) throw new SecurityCheckBusyError();
      guard = openDatabase(localLock);
      guard.exec("BEGIN EXCLUSIVE");
    } else {
      if ((await readdir(store)).includes(".recovery-lock.sqlite")) throw new Error("Recovery configuration required");
      await mkdir(lock, { mode: 0o700 });
    }
  } catch (error) {
    guard?.close();
    if (guard || (options.recovery && error instanceof SecurityCheckBusyError)) {
      if (attempt && !replacement) {
        const { prepareCoordinatedCheck } = await import("./security-coordinated-check.js");
        await prepareCoordinatedCheck(root, store, dir, options, attempt.markers[0], true);
      }
      throw new SecurityCheckBusyError();
    }
    if ((error as NodeJS.ErrnoException).code === "EEXIST") {
      // The holder may have snapshotted our original marker before winning the
      // lock. A new marker records the refusal after that snapshot.
      if (mode === "weekly") {
        let recordedLocally = false;
        let marker = randomUUID();
        try { const failed = await beginWeeklyAttempt(root, options.home); marker = failed.markers[0]; recordedLocally = true; } catch { /* Try the protected store. */ }
        try { await writeFile(join(store, pendingPrefix + marker), "", { mode: 0o600, flag: "wx" }); }
        catch (writeError) { if (!recordedLocally) throw writeError; }
      }
      throw new SecurityCheckBusyError();
    }
    if (mode === "weekly") await markWeeklyFailure(root, options.home);
    throw error;
  }
  const lifetime = new AbortController();
  try {
  let covered: string[] = [];
  let reconcile: Awaited<ReturnType<typeof import("./security-coordinated-check.js").prepareCoordinatedCheck>> | undefined;
  let changed = 0;
  let compatible = 0;
  let major = 0;
  let reviewed = 0;
  let reviewedAssets = 0;
  let textSkipped = 0;
  let textChecked = 0;
  let previous = new Set<string>();
  let summary = await refreshInventory(root, options.home, async (inventory, revision, previousAudit, retainPartial) => {
    if (!isAbsolute(options.feed) || feedPath === root || feedPath.startsWith(root + sep)) throw new Error("External absolute paths required");
    await save(evidence, { status: "failed" });
    const snapshot = await auditSnapshot(root, feedPath, options).catch(() => null);
    const feed = snapshot?.feed ?? null;
    const rules = await readMcpPolicy(root, options);
    const audit = await inspect(root, inventory, feed, mode, snapshot?.coverage, rules);
    const text = mode === "weekly" ? await scanText(root, options.review, options.reviewDigest) : null;
    reviewed = text?.reviewed.length ?? 0;
    reviewedAssets = text?.assets.filter(item => item.reviewed).length ?? 0;
    textSkipped = text?.skipped ?? 0;
    textChecked = text?.checked ?? 0;
    compatible = audit.upgrades.filter(u => u.compatible).length;
    major = audit.upgrades.filter(u => u.major).length;
    const failed = audit.failed + audit.tools.filter(t => t.status === "failed").length + (text?.failed ?? 0) + Number(!feed && !audit.failed);
    const fingerprints = [
      ...audit.advisories.map(item => "dependency:" + digest(JSON.stringify(item))),
      ...(text?.findings ?? []).map(item => "text:" + digest(JSON.stringify(item))),
    ];
    const changes = fingerprints.filter(key => !previous.has(key));
    changed = changes.length;
    const incomplete = audit.toolGaps || textSkipped || failed || inventory.failed || inventory.unlocked || inventory.skipped !== audit.audited || !inventory.roots;
    const observed = text ? [
      ...audit.advisories.map(item => "advisory:" + digest(JSON.stringify(item))),
      ...text.findings.map(item => item.kind + ":" + item.fingerprint),
    ] : [];
    const partialKeys = [...new Set([...(previousAudit?.partial_weekly_keys ?? []), ...observed])];
    // Save observations in the failure state before report, baseline or marker writes.
    if (text && partialKeys.length) await retainPartial(partialKeys);
    const resolution = await reconcile?.(text && !incomplete ? fingerprints : undefined, observed);
    const proof = resolution?.proof;
    covered = resolution?.covered ?? [];
    if (resolution?.bundle) await save(join(store, "weekly-receipt.json"), resolution.bundle);
    // Retain earlier alerts through partial outages so recovery does not resend them.
    const retained = [...previous].filter(key => incomplete || (mode === "daily" && key.startsWith("text:")));
    const baselineNext = new Set([...retained, ...fingerprints]);
    if (proof && !resolution?.pending) {
      for (const key of baselineNext) if (key.startsWith("text:")) baselineNext.delete(key);
      for (const key of proof.keys) if (key.startsWith("text:")) baselineNext.add(key);
    }
    if (mode === "weekly" && incomplete) baselineNext.add("text:incomplete");
    const pendingMarker = (await readdir(store)).some(name => /^\.weekly-pending-[0-9a-f-]{36}$/.test(name)
      && !covered.includes(name.slice(pendingPrefix.length)) && (mode === "daily" || !storeMarkers.includes(name)));
    const missingSource = previousAudit?.mode === "weekly" && (!previousAudit.source_inputs ||
      !previousAudit.source_directories || !previousAudit.source_checked_at || !previousAudit.source_revision);
    // Notification suppression can disappear independently of the audit cache.
    const weeklyCounts = proof?.counts ?? previousAudit?.weekly_findings;
    const weeklyPending = !!resolution?.pending || pendingMarker || (mode === "daily" && (
      (!proof && missingSource) || !!weeklyCounts?.code || !!weeklyCounts?.secrets ||
      [...baselineNext].some(key => key.startsWith("text:"))));
    const checked_at = new Date().toISOString();
    const report = {
      mode, revision, checked_at, mcp_digest: options.mcpDigest, private_digest: snapshot?.coverage?.digest, feed_at: feed?.generated_at ?? null,
      status: incomplete || weeklyPending ? "incomplete" : fingerprints.length ? "findings" : "checked",
      ...(weeklyPending ? { weekly_pending: true } : {}),
      inputs: inventory.inputs.map(({ file, digest }) => ({ file, digest })),
      ...audit, failed: failed + inventory.failed, unlocked: inventory.unlocked, text, changes,
    };
    await save(evidence, report);
    await save(baseline, [...baselineNext]);
    if (!options.recovery && mode === "weekly" && !incomplete) {
      for (const marker of storeMarkers) await unlink(join(store, marker)).catch((error: NodeJS.ErrnoException) => { if (error.code !== "ENOENT") throw error; });
      if (attempt) await clearWeeklyAttempts(attempt);
    }
    return {
      mode, checked_at, tool_gaps: audit.toolGaps, excluded: textSkipped, audited: audit.audited,
      weekly_pending: weeklyPending,
      source_inputs: resolution?.stamps ?? (text && !incomplete ? text.sourceInputs : previousAudit?.source_inputs),
      source_directories: proof || (text && !incomplete) ? inventory.directories : previousAudit?.source_directories,
      source_checked_at: proof?.checkedAt ?? (text && !incomplete ? checked_at : previousAudit?.source_checked_at),
      source_revision: proof || (text && !incomplete) ? revision : previousAudit?.source_revision,
      partial_weekly_keys: (proof || (text && !incomplete)) && !resolution?.pending ? undefined : [...new Set([...partialKeys, ...(resolution?.observations ?? [])])],
      weekly_findings: proof?.counts ?? (text && !incomplete ? { advisories: audit.advisories.length, code: text.findings.filter(f => f.kind === "code").length,
        secrets: text.findings.filter(f => f.kind === "secret").length } : previousAudit?.weekly_findings),
      failed, attempted: audit.audited + audit.failed, report_hash: digest(JSON.stringify(report)),
      advisories: audit.advisories.length,
      code: text?.findings.filter(f => f.kind === "code").length ?? 0,
      secrets: text?.findings.filter(f => f.kind === "secret").length ?? 0,
      feed_at: feed?.generated_at ?? null,
    };
  }, async (weeklyPending) => {
    previous = await readFile(baseline, "utf8").then(value => {
      const data = JSON.parse(value);
      if (!Array.isArray(data) || !data.every(x => typeof x === "string")) throw new Error("Invalid baseline");
      return new Set<string>(data);
    }).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error;
      return new Set<string>();
    });
    if (weeklyPending) previous.add("text:incomplete");
    // Persist the pending marker before Git and inventory operations can fail.
    if (mode === "weekly") await save(baseline, [...new Set([...previous, "text:incomplete"])]);
    if (!isAbsolute(options.feed) || feedPath === root || feedPath.startsWith(root + sep)) throw new Error("External absolute paths required");
    if (options.recovery) {
      const { prepareCoordinatedCheck } = await import("./security-coordinated-check.js");
      reconcile = await prepareCoordinatedCheck(root, store, dir, options, attempt?.markers[0], false, lifetime.signal, replacement);
    }
  }, mode === "weekly");
  // The local cache now contains the verified result. Interrupted cleanup is replayable.
  if (covered.length && summary.mode && summary.status !== "stale" && summary.status !== "failed") {
    for (const id of covered) await unlink(join(store, pendingPrefix + id)).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error;
    });
    await clearWeeklyAttempts({dir, markers: covered});
    summary = await readSecurity(root, options.home);
  }
  return { summary, changed, compatible, major, textSkipped, textChecked, reviewed, reviewedAssets };
  } finally {
    lifetime.abort();
    if (guard) guard.close(); else await rmdir(lock);
  }
}

// Private reports are untrusted input. Never forward paths, package names,
// scanner output or arbitrary strings to the CLI.
export async function inspectEvidence(cwd: string, store: string, home?: string) {
  const root = resolveRealPath(cwd);
  const summary = await readSecurity(root, home);
  const dir = resolveRealPath(store);
  if (!summary.mode || !isAbsolute(store) || dir === root || dir.startsWith(root + sep)) {
    throw new Error("No protected report");
  }
  const file = summary.mode + ".json";
  const path = join(dir, file);
  if (resolveRealPath(path) !== path || !(await lstat(path)).isFile()) throw new Error("Invalid evidence location");
  const bytes = await readFile(path);
  const verified = await readSecurity(root, home, new Date(), digest(bytes));
  if (!verified.mode || verified.checked_at !== summary.checked_at) throw new Error("Evidence changed");
  const report = JSON.parse(bytes.toString("utf8"));
  if (report.revision !== await identity(root) || report.mode !== summary.mode
    || report.checked_at !== summary.checked_at || !Array.isArray(report.roots)
    || report.roots.length !== summary.roots) throw new Error("Report mismatch");
  const roots: { index: number; status: string; packages: number; reference: string }[] = report.roots.map((item: { status: string; packages: number }, index: number) => {
    if (!["audited", "failed", "unlocked", "skipped"].includes(item.status)
      || !Number.isSafeInteger(item.packages) || item.packages < 0) throw new Error("Malformed report");
    return { index, status: item.status, packages: item.packages, reference: file + "#/roots/" + index };
  });
  return { summary: verified, roots };
}
