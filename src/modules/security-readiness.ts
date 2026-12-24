import { launcherPaths, readMcpPolicy, type McpOptions } from "./security-mcp.js";
import type { PrivateOptions } from "./security-private.js";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, sep } from "node:path";
import { runGit } from "./git.js";
import { resolveRealPath } from "./real-path.js";
import { discover, locks, toolFiles } from "./security.js";
import { inspect, save, auditSnapshot } from "./security-check.js";
import { scanLines } from "./security-text.js";

const scanner = "pr-5";
const oid = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
const hash = (data: unknown) => createHash("sha256").update(JSON.stringify(data)).digest("hex");
type Scope = "none" | "focused" | "full";

export interface ReadinessOptions extends PrivateOptions, McpOptions {
  feedDigest?: string;
  base: string;
  head: string;
  branch?: string;
  mergeCheckout?: boolean;
  repository: string;
  store: string;
  feed: string;
  reviews?: string;
}

function external(root: string, path: string) {
  const real = resolveRealPath(path);
  if (!isAbsolute(path) || real === root || real.startsWith(root + sep)) throw new Error("External path required");
  return real;
}

async function revision(root: string, options: ReadinessOptions) {
  const { base, head, mergeCheckout, repository } = options;
  const git = async (...args: string[]) => (await runGit(root, ["--no-replace-objects", ...args], {
    localObjectsOnly: true,
  })).stdout;
  if (!repository?.trim() || !oid.test(base) || !oid.test(head) || base === head) throw new Error("Invalid revision");
  const local = (await git("branch", "--show-current")).trim();
  const branch = options.branch ?? local;
  const current = (await git("rev-parse", "HEAD")).trim();
  if (!branch.trim() || (local && local !== branch)) throw new Error("Branch mismatch");
  if (mergeCheckout) {
    const parents = (await git("show", "-s", "--format=%P", "--no-show-signature", "HEAD")).trim();
    if (parents !== base + " " + head) throw new Error("Unexpected merge parents");
  } else if (current !== head) throw new Error("Wrong head");
  await git("merge-base", "--is-ancestor", base, head);
  return { git, current, branch, repository: hash(repository), base, head };
}

function safePath(path: string) {
  return Boolean(path) && !path.includes("\\") && !path.includes("\uFFFD")
    && !path.split("/").some(p => !p || p === "." || p === ".." || p.toLowerCase() === ".git" || p.includes(":"));
}

// Read immutable objects, never a possibly dirty checkout or project-defined diff driver.
async function committedFiles(ref: Awaited<ReturnType<typeof revision>>) {
  const { git, base, head } = ref;
  const files = new Map<string, { mode: string; id: string }>();
  for (const row of (await git("ls-tree", "-rz", head)).split("\0").filter(Boolean)) {
    const tab = row.indexOf("\t");
    const [mode, , id] = row.slice(0, tab).split(" ");
    const file = row.slice(tab + 1);
    if (!safePath(file) || !oid.test(id)) throw new Error("Invalid tree");
    files.set(file, { mode, id });
  }
  const changed = (await git("diff", "--no-ext-diff", "--no-textconv", "--no-renames", "--name-only", "-z", base, head, "--"))
    .split("\0").filter(Boolean);
  async function read(path: string) {
    const entry = files.get(path);
    if (!entry || !/^100(644|755)$/.test(entry.mode)) throw new Error("Unsupported file");
    const value = await git("cat-file", "blob", entry.id);
    if (value.includes("\0") || value.includes("\uFFFD")) throw new Error("Unsupported encoding");
    return value;
  }
  // Removing an access check is sensitive even when no such code remains at head.
  const removed = (await git("diff", "--no-ext-diff", "--no-textconv", "--no-renames", "--unified=0",
    "--diff-filter=MD", base, head, "--")).split("\n").filter(line => line.startsWith("-")).join("\n");
  return { files, changed, read, removed };
}

async function threatModel(tree: Awaited<ReturnType<typeof committedFiles>>) {
  const config = tree.files.has(".arcane.json") ? JSON.parse(await tree.read(".arcane.json")) : {};
  if (!config || typeof config !== "object" || Array.isArray(config)) throw new Error("Invalid configuration");
  const configured = config.security?.threat_model ?? config.threat_model;
  const candidates = configured === undefined ? [] : [configured];
  candidates.push("security/threat-model.md", "docs/threat-model.md");
  for (const path of candidates) {
    if (typeof path !== "string" || !safePath(path)) throw new Error("Unsafe model path");
    if (tree.files.has(path) && (await tree.read(path)).trim()) {
      return { source: path === configured ? "configured" : path.startsWith("security/") ? "security" : "docs",
        path, missing: configured !== undefined && path !== configured };
    }
  }
  return { source: "generic", path: null, missing: true };
}

const trust = /(?:^|\/)(?:\.github\/workflows|\.arcane\/governance|\.agents|\.claude|\.arcane\.json|agents\.md|azure-pipelines|permissions?|policies|iam|rbac|trust[-_]model|threat[-_]model)(?:[./_-]|$)/i;
const broad = /\b(?:allowAll|trustProxy|bypassAuth|dangerouslySkipPermissions)\b|permissions:\s*write-all/i;
const sensitive = /routes?|auth|login|session|permission|child_process|subprocess|exec(?:File)?\s*\(|spawn\s*\(|fetch\s*\(|axios|https?:\/\/|\b(?:readFile|writeFile|open|unlink|createReadStream|createWriteStream|fs\.|requests\.|agent[s]?\b)/i;

async function reviewed(path: string, binding: string, scope: Scope, missing: boolean) {
  try {
    if (resolveRealPath(path) !== path) return false;
    const record = JSON.parse(await readFile(path, "utf8"));
    const age = Date.now() - Date.parse(record.reviewed_at);
    return record.binding === binding && record.verdict === "pass" && record.complete === true
      && typeof record.reviewer === "string" && !!record.reviewer.trim()
      && (record.scope === "full" || (scope === "focused" && record.scope === "focused"))
      && (!missing || record.generic_reviewed === true)
      && typeof record.reviewed_at === "string" && age >= 0 && age < 86_400_000;
  } catch {
    return false;
  }
}

export async function readiness(cwd: string, options: ReadinessOptions) {
  const root = resolveRealPath(cwd);
  const store = external(root, options.store);
  const ref = await revision(root, options);
  const tree = await committedFiles(ref);
  const model = await threatModel(tree);
  const blockers = new Set<string>();
  if (!tree.changed.length) blockers.add("empty-change");
  const findings: ReturnType<typeof scanLines> = [];
  let full = broad.test(tree.removed);
  let focused = model.missing || sensitive.test(tree.removed);
  for (const file of tree.changed) {
    full ||= trust.test(file) || file === model.path;
    focused ||= sensitive.test(file);
    if (!tree.files.has(file)) continue;
    try {
      const content = await tree.read(file);
      findings.push(...scanLines(file, content));
      focused ||= sensitive.test(content);
      full ||= broad.test(content);
    } catch {
      blockers.add("unscanned-change");
    }
  }
  await mkdir(store, { recursive: true, mode: 0o700 });
  const temp = await mkdtemp(join(store, "inventory-"));
  try {
    const launchers = new Set<string>();
    for (const file of toolFiles) {
      if (tree.files.has(file)) {
        try {
          for (const path of launcherPaths(await tree.read(file))) launchers.add(path);
        } catch {
          blockers.add("unreadable-input");
        }
      }
    }
    for (const file of tree.files.keys()) {
      if (file.split("/").includes("node_modules")) continue;
      if (!launchers.has(file) && !["package.json", ...locks, ...toolFiles].includes(basename(file))) continue;
      try {
        const dest = join(temp, file);
        await mkdir(dirname(dest), { recursive: true, mode: 0o700 });
        await writeFile(dest, await tree.read(file), { flag: "wx", mode: 0o600 });
      } catch {
        blockers.add("unreadable-input");
      }
    }
    const inventory = await discover(temp);
    const snapshot = await auditSnapshot(root, external(root, options.feed), options).catch(() => null);
    const feed = snapshot?.feed ?? null;
    const rules = await readMcpPolicy(root, options);
    const audit = await inspect(temp, inventory, feed, "daily", snapshot?.coverage, rules);
    if (!feed) blockers.add("missing-or-stale-feed");
    if (inventory.failed || audit.failed) blockers.add("failed-audit");
    if (inventory.unlocked) blockers.add("unlocked");
    if (inventory.skipped > audit.audited + audit.failed) blockers.add("skipped");
    if (audit.toolGaps) blockers.add("tool-coverage");
    if (!inventory.roots) blockers.add("missing-root-coverage");
    if (audit.advisories.some(a => a.hits.some(h => ["high", "critical"].includes(h.severity)))) blockers.add("blocking-advisory");
    if (findings.some(f => f.kind === "secret")) blockers.add("secret");
    const scope: Scope = full ? "full" : focused || findings.length || audit.advisories.length ? "focused" : "none";
    const inputs = inventory.inputs.map(i => [i.file.split(sep).join("/"), i.digest]).sort();
    const context = { scanner, mcp_digest: options.mcpDigest, private_digest: snapshot?.coverage?.digest, repository: ref.repository, branch: ref.branch, base: ref.base, head: ref.head,
      inputs, scope, model, findings, advisories: audit.advisories, coverage: [...blockers].sort() };
    const binding = hash(context);
    if (scope !== "none") {
      const reviews = options.reviews && external(root, options.reviews);
      if (!reviews || !await reviewed(join(reviews, "review-" + binding + ".json"), binding, scope, model.missing)) {
        blockers.add("review-required");
      }
    }
    if (feed && Date.now() - Date.parse(feed.generated_at) >= 86_400_000) blockers.add("missing-or-stale-feed");
    const after = await revision(root, options);
    if (after.branch !== ref.branch || after.current !== ref.current) blockers.add("revision-changed");
    const checked_at = new Date().toISOString();
    const evidence = "pr-" + binding + ".json";
    const summary = {
      ready: blockers.size === 0, binding, checked_at, scope, threat_model: model.source, missing_model: model.missing,
      blockers: [...blockers], changed: tree.changed.length, findings: findings.length, advisories: audit.advisories.length,
      roots: audit.roots.map((item, index) => ({ index, status: item.status, packages: item.packages,
        scope: "production-development-transitive", checked_at,
        blockers: [
          ...(item.status === "audited" ? [] : [item.status]),
          ...(!feed ? ["missing-or-stale-feed"] : []),
          ...(audit.advisories.some(a => a.hits.some(hit => hit.root === item.root
            && ["high", "critical"].includes(hit.severity))) ? ["blocking-advisory"] : []),
        ],
        advisories: audit.advisories.filter(a => a.hits.some(hit => hit.root === item.root)).length,
        reference: evidence + "#/roots/" + index })),
    };
    // Only this invocation can return success. A stored report never grants readiness.
    await save(join(store, evidence), { ...context, checked_at, feed_at: feed?.generated_at, roots: audit.roots,
      tools: audit.tools, blockers: summary.blockers, changed: tree.changed });
    return summary;
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}
