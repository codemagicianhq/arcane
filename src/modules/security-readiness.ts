import { launcherPaths, readMcpPolicy, type McpOptions } from "./security-mcp.js";
import type { PrivateOptions } from "./security-private.js";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, resolve, sep } from "node:path";
import { runGit } from "./git.js";
import { resolveRealPath } from "./real-path.js";
import { discover, locks, toolFiles } from "./security.js";
import { inspect, save, auditSnapshot } from "./security-check.js";
import { scanLines } from "./security-text.js";
import { ledgerDir, ledgerIndex, ledgerIndexPath, recordPath, validateRecord, type LedgerRecord } from "./security-ledger.js";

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

type Git = (...args: string[]) => Promise<string>;
const reader = (root: string): Git => async (...args) => (await runGit(root, ["--no-replace-objects", ...args], {
  localObjectsOnly: true,
})).stdout;

type Tree = Map<string, { mode: string; id: string }>;

async function listTree(git: Git, commit: string): Promise<Tree> {
  const files: Tree = new Map();
  for (const row of (await git("ls-tree", "-rz", "--full-tree", commit)).split("\0").filter(Boolean)) {
    const tab = row.indexOf("\t");
    const [mode, , id] = row.slice(0, tab).split(" ");
    files.set(row.slice(tab + 1), { mode, id });
  }
  return files;
}

// Arcane's own source checkout has no root manifest. Its marker sits with the assets.
const manifests = [".arcane.json", "src/assets/.arcane.json"];

/** The committed `security` settings, or null when the commit has none. Throws when they cannot be read. */
async function declaration(git: Git, files: Tree): Promise<Record<string, unknown> | null> {
  const path = manifests.find(file => files.has(file));
  if (!path) return null;
  const config = JSON.parse(await git("cat-file", "blob", files.get(path)!.id));
  if (!config || typeof config !== "object" || Array.isArray(config)) throw new Error("Invalid configuration");
  if (path !== manifests[0] && (config.selfHosted !== true || config.tracking_mode !== "internal")) return null;
  const security = config.security ?? null;
  if (typeof security !== "object" || Array.isArray(security)) throw new Error("Invalid security settings");
  return security;
}

/** The committed files and `security` settings of one revision, for `spell security setup verify`. */
export async function committedSetup(cwd: string, revision: string) {
  const git = reader(cwd);
  const commit = (await git("rev-parse", "--verify", revision + "^{commit}")).trim();
  const files = await listTree(git, commit);
  return {
    commit,
    manifest: manifests.find(file => files.has(file)) ?? null,
    // An unreadable declaration declares nothing here: every requirement that needs it reads as not met.
    security: await declaration(git, files).catch(() => null),
    paths: [...files.keys()],
    read: (path: string) => git("cat-file", "blob", files.get(path)!.id),
  };
}

const pipelineFile = /\.ya?ml$|(?:^|\/)jenkinsfile[^/]*$/i;
// Words of one command may be split by quotes, commas, list dashes, line continuations or a bare "--".
const gap = "(?:[\\s\"'`,\\[\\]\\\\^]|--?\\s)+";
const pipelineUse = new RegExp([
  "ARCANE_SECURITY_",
  "\\bsecurity" + gap + "(?:readiness|check" + gap + "(?:daily|weekly))\\b",
  "(?<![\\w-])(?:spell|arcane(?:-cli)?)(?:@[\\w.^~-]+)?(?:\\.(?:cmd|ps1|exe))?" + gap
    + "security" + gap + "(?:readiness|check|evidence|refresh-feed|prepare-export|import-feed)\\b",
].join("|"));

/**
 * True only when nothing shows that this project configured the check. Any setting, pipeline, committed
 * declaration or unreadable input counts as configured, so readiness() still decides and blocks.
 */
export async function notSetUp(
  cwd: string,
  { base, head, mergeCheckout }: Pick<ReadinessOptions, "base" | "head" | "mergeCheckout">,
  env: NodeJS.ProcessEnv = process.env,
): Promise<boolean> {
  // A setting that is defined but empty is a broken setup, not a missing one.
  if (mergeCheckout || Object.keys(env).some(key => key.toUpperCase().startsWith("ARCANE_SECURITY_"))) return false;
  if (!oid.test(base) || !oid.test(head)) return false;
  const git = reader(cwd);
  try {
    const pipelines = new Set<string>();
    // Both sides count: a PR cannot drop the declaration or the pipeline to skip the check.
    // The checkout counts too, in case the caller passed outdated commits.
    for (const revision of [base, head, "HEAD"]) {
      const commit = (await git("rev-parse", "--verify", revision + "^{commit}")).trim();
      const files = await listTree(git, commit);
      const security = await declaration(git, files);
      if (security && ("readiness" in security || "packages" in security)) return false;
      for (const [path, entry] of files) if (entry.mode !== "160000" && pipelineFile.test(path)) pipelines.add(entry.id);
    }
    const ids = [...pipelines];
    for (let i = 0; i < ids.length; i += 16) {
      // Read every blob: git grep reports a missing one as "no match".
      const texts = await Promise.all(ids.slice(i, i + 16).map(id => git("cat-file", "blob", id)));
      if (texts.some(text => pipelineUse.test(text))) return false;
    }
    return true;
  } catch {
    return false;
  }
}

async function revision(root: string, options: ReadinessOptions) {
  const { base, head, mergeCheckout, repository } = options;
  const git = reader(root);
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
  const files = await listTree(git, head);
  if ([...files].some(([file, { id }]) => !safePath(file) || !oid.test(id))) throw new Error("Invalid tree");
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
  // The same manifest rule as declaration(): the root one, else Arcane's own self-hosted marker.
  const manifest = manifests.find(file => tree.files.has(file));
  let config = manifest ? JSON.parse(await tree.read(manifest)) : {};
  if (!config || typeof config !== "object" || Array.isArray(config)) throw new Error("Invalid configuration");
  if (manifest && manifest !== manifests[0] && (config.selfHosted !== true || config.tracking_mode !== "internal")) config = {};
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

// The inventory only understands Node. Any of these files voids a "no packages" declaration.
// Keep the list in docs/plans/security-coverage/PLAN.md in step.
const packageFile = new RegExp("(?:^|/)(?:" + [
  "[^/]+\\.lock", "[^/]*[.-]lock\\.(?:json|ya?ml)", // Lockfiles of most ecosystems.
  "package\\.(?:json5?|ya?ml)", "deno\\.jsonc?", "bower\\.json",
  "[^/]*requirements[^/]*\\.(?:txt|in)", "requirements/.*\\.(?:txt|in)", "pyproject\\.toml", "setup\\.(?:py|cfg)",
  "pipfile", "(?:environment|conda)[^/]*\\.ya?ml", "go\\.(?:mod|sum|work)", "cargo\\.toml", "gemfile", "[^/]+\\.gemspec",
  "composer\\.json", "pom\\.xml", "[^/]+\\.gradle(?:\\.kts)?", "[^/]+\\.versions\\.toml", "build\\.sbt",
  "[^/]+\\.(?:cs|fs|vb)proj", "packages\\.config", "directory\\.(?:packages|build)\\.(?:props|targets)",
  "package\\.(?:swift|resolved)", "podfile", "cartfile", "pubspec\\.ya?ml", "mix\\.exs", "rebar\\.config",
  "vcpkg\\.json", "conanfile\\.(?:txt|py)", "cpanfile", "(?:project|manifest)\\.toml", "deps\\.edn", "project\\.clj",
  "stack\\.ya?ml", "[^/]+\\.cabal", "(?:docker|container)file(?:\\.(?!mdx?$)[^/]+)?", "[^/]+\\.dockerfile",
].join("|") + ")$", "i");

/** A PR cannot declare its own exemption, so only the target commit counts. Unreadable means undeclared. */
async function declaresNoPackages(git: Git, base: string, files: Tree) {
  // A submodule's contents are never inspected.
  if ([...files].some(([file, { mode }]) => mode === "160000" || packageFile.test(file))) return false;
  const security = await listTree(git, base).then(tree => declaration(git, tree)).catch(() => null);
  return security?.packages === "none";
}

/**
 * Which changed ledger files are acceptable as they stand (ARC-068): a record that is new, valid and at its
 * own path, and the index when it equals the one generated from every record at head. Any other change
 * under the ledger folder is `invalid`, which takes a full review.
 */
async function ledgerChange(ref: Awaited<ReturnType<typeof revision>>, tree: Awaited<ReturnType<typeof committedFiles>>) {
  const valid = new Set<string>();
  const touched = tree.changed.filter(file => file.startsWith(ledgerDir));
  if (!touched.length) return { valid, invalid: false };
  const before = await listTree(ref.git, ref.base);
  const record = async (file: string): Promise<LedgerRecord | null> => {
    const result = validateRecord(await tree.read(file).catch(() => ""));
    return result.ok && recordPath(result.record) === file ? result.record : null;
  };
  for (const file of touched) {
    if (file === ledgerIndexPath) {
      if (!tree.files.has(file)) continue;
      const stored = [...tree.files.keys()].filter(path => path.startsWith(ledgerDir) && path !== ledgerIndexPath);
      const records = (await Promise.all(stored.map(record))).filter(item => item !== null);
      if (records.length === stored.length
        && await tree.read(file).catch(() => null) === ledgerIndex(records)) valid.add(file);
    } else if (!before.has(file) && tree.files.has(file) && await record(file)) valid.add(file);
  }
  return { valid, invalid: touched.some(file => !valid.has(file)) };
}

/** One declared path of the CI definition (ARC-071), as a test of a file name and, for `file#key`, the key. */
function ciPattern(entry: unknown) {
  if (typeof entry !== "string") throw new Error("Invalid CI definition");
  const mark = entry.indexOf("#");
  const path = mark < 0 ? entry : entry.slice(0, mark);
  const key = mark < 0 ? null : entry.slice(mark + 1);
  const folder = path.endsWith("/**") ? path.slice(0, -3) : null;
  const plain = folder ?? path;
  if (!safePath(plain.replaceAll("*", "x")) || plain.includes("**") || (folder !== null && plain.includes("*")) || key === ""
    || (key !== null && (folder !== null || plain.includes("*")))) throw new Error("Invalid CI definition");
  if (folder !== null) return { key, match: (file: string) => file.startsWith(folder + "/") };
  const exact = new RegExp("^" + plain.split("*").map(part => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join("[^/]*") + "$");
  return { key, match: (file: string) => exact.test(file) };
}

/**
 * The declared CI definition paths this change touches (architecture D14). The list is the target
 * commit's: a pull request cannot shorten it for itself, and the manifest that holds it is always on it.
 * Returns null when the target declares none.
 */
async function ciDefinition(ref: Awaited<ReturnType<typeof revision>>, tree: Awaited<ReturnType<typeof committedFiles>>) {
  const before = await listTree(ref.git, ref.base);
  // As for packages: a declaration that cannot be read on the target declares nothing.
  const declared = (await declaration(ref.git, before).catch(() => null))?.ci_definition;
  if (declared === undefined) return null;
  if (!Array.isArray(declared)) throw new Error("Invalid CI definition");
  const patterns = [...declared, ...manifests].map(ciPattern);
  const value = async (files: Tree, file: string, key: string) => {
    const entry = files.get(file);
    if (!entry) return undefined;
    const parsed = JSON.parse(await ref.git("cat-file", "blob", entry.id));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Not an object");
    return JSON.stringify(parsed[key]);
  };
  const changed: string[] = [];
  for (const file of tree.changed) {
    let hit = false;
    for (const { key, match } of patterns) {
      if (hit || !match(file)) continue;
      // A file that cannot be read as an object on either side counts as changed.
      hit = key === null
        || await Promise.all([value(before, file, key), value(tree.files, file, key)]).then(([a, b]) => a !== b, () => true);
    }
    if (hit) changed.push(file);
  }
  return changed;
}

/**
 * The declared catalog of the advisory feed (architecture D8), on the target and on the head. A change to it
 * decides which packages the feed covers, so it is reviewed in full.
 */
async function feedCatalogs(ref: Awaited<ReturnType<typeof revision>>, tree: Awaited<ReturnType<typeof committedFiles>>) {
  const paths = new Set<string>();
  for (const files of [await listTree(ref.git, ref.base), tree.files]) {
    const path = (await declaration(ref.git, files).catch(() => null))?.feed_catalog;
    if (typeof path === "string") paths.add(path);
  }
  return paths;
}

/** The stored record for this binding, when it is a real file, names the binding and is under a day old. */
async function stored(path: string, binding: string) {
  try {
    if (resolveRealPath(path) !== path) return null;
    const record = JSON.parse(await readFile(path, "utf8"));
    const age = Date.now() - Date.parse(record.reviewed_at);
    return record.binding === binding && typeof record.reviewed_at === "string" && age >= 0 && age < 86_400_000
      ? record : null;
  } catch {
    return null;
  }
}

function reviewed(record: Record<string, unknown>, scope: Scope, missing: boolean) {
  // An override stands in for a pass only with one of the two recorded reasons (architecture D7).
  const cleared = record.verdict === "pass"
    || (record.verdict === "overridden" && ["false-positive", "accepted-risk"].includes(record.override_reason as string));
  return cleared && record.complete === true
    && typeof record.reviewer === "string" && !!record.reviewer.trim()
    && (record.scope === "full" || (scope === "focused" && record.scope === "focused"))
    && (!missing || record.generic_reviewed === true);
}

export async function readiness(cwd: string, options: ReadinessOptions) {
  // Git lists a tree relative to the current folder but changes from the top. Always evaluate the whole repository.
  const root = resolveRealPath(resolve(resolveRealPath(cwd), (await reader(cwd)("rev-parse", "--show-cdup")).trim()));
  const store = external(root, options.store);
  const ref = await revision(root, options);
  const tree = await committedFiles(ref);
  const model = await threatModel(tree);
  const blockers = new Set<string>();
  if (!tree.changed.length) blockers.add("empty-change");
  const findings: ReturnType<typeof scanLines> = [];
  const ledger = await ledgerChange(ref, tree);
  // A change made only of acceptable ledger files has nothing for a reviewer to read: every value in them was checked.
  const ledgerOnly = tree.changed.length > 0 && tree.changed.every(file => ledger.valid.has(file));
  const ci = await ciDefinition(ref, tree);
  // A change to what CI runs is a change to a trust boundary: it is read in full, and so always has a record.
  let full = broad.test(tree.removed) || ledger.invalid || Boolean(ci?.length);
  let focused = model.missing || sensitive.test(tree.removed);
  const catalogs = await feedCatalogs(ref, tree);
  for (const file of tree.changed) {
    full ||= trust.test(file) || file === model.path || catalogs.has(file);
    focused ||= !ledgerOnly && sensitive.test(file);
    if (!tree.files.has(file)) continue;
    try {
      const content = await tree.read(file);
      findings.push(...scanLines(file, content));
      // Still scanned for secrets above: a record's reviewer reference could be shaped like a token.
      if (ledgerOnly) continue;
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
    const noPackages = !inventory.roots && await declaresNoPackages(ref.git, ref.base, tree.files);
    if (!inventory.roots && !noPackages) blockers.add("missing-root-coverage");
    if (audit.advisories.some(a => a.hits.some(h => ["high", "critical"].includes(h.severity)))) blockers.add("blocking-advisory");
    if (findings.some(f => f.kind === "secret")) blockers.add("secret");
    const scope: Scope = full ? "full" : focused || findings.length || audit.advisories.length ? "focused" : "none";
    const inputs = inventory.inputs.map(i => [i.file.split(sep).join("/"), i.digest]).sort();
    const context = { scanner, mcp_digest: options.mcpDigest, private_digest: snapshot?.coverage?.digest, repository: ref.repository, branch: ref.branch, base: ref.base, head: ref.head,
      inputs, scope, model, findings, advisories: audit.advisories, coverage: [...blockers].sort(),
      ...(noPackages ? { packages: "none-declared" } : {}),
      ...(ci?.length ? { ci_definition: ci } : {}) };
    const binding = hash(context);
    if (scope !== "none") {
      const reviews = options.reviews && external(root, options.reviews);
      const record = reviews ? await stored(join(reviews, "review-" + binding + ".json"), binding) : null;
      if (!record || !reviewed(record, scope, model.missing)) blockers.add("review-required");
      // The maintainer's approval of this binding's CI definition change (ARC-071). It clears nothing else.
      if (ci?.length && record?.ci_definition !== "approved") blockers.add("ci-approval-required");
    }
    if (feed && Date.now() - Date.parse(feed.generated_at) >= 86_400_000) blockers.add("missing-or-stale-feed");
    const after = await revision(root, options);
    if (after.branch !== ref.branch || after.current !== ref.current) blockers.add("revision-changed");
    const checked_at = new Date().toISOString();
    const evidence = "pr-" + binding + ".json";
    const summary = {
      ready: blockers.size === 0, binding, checked_at, scope, threat_model: model.source, missing_model: model.missing,
      ...(noPackages ? { packages: "none-declared" } : {}),
      // A count only: a path is text the author chose. The paths are in the evidence file.
      ...(ci ? { ci_definition_changed: ci.length } : {}),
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
