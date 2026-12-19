import { createHash } from "node:crypto";
import { lstat, readFile } from "node:fs/promises";
import { dirname, isAbsolute, join, sep } from "node:path";
import semver from "semver";
import { resolveRealPath } from "./real-path.js";
import { save, type Feed } from "./security-check.js";

type Row = Record<string, unknown>;
type Advisory = Feed["packages"][string]["advisories"][number];

function requireValid(ok: unknown): asserts ok {
  if (!ok) throw new Error("Invalid or incomplete advisory export");
}

function row(value: unknown): Row {
  requireValid(value && typeof value === "object" && !Array.isArray(value));
  return value as Row;
}

function version(value: unknown) {
  requireValid(typeof value === "string" && semver.valid(value));
  return value;
}

function source(value: unknown, allowEmpty = false) {
  const { generated_at, complete, count, records } = row(value);
  requireValid(typeof generated_at === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(generated_at));
  const time = Date.parse(generated_at);
  requireValid(Number.isFinite(time) && new Date(time).toISOString() === (generated_at.includes(".") ? generated_at : generated_at.replace("Z", ".000Z")));
  requireValid(time <= Date.now() && Date.now() - time < 86_400_000);
  requireValid(complete === true && Array.isArray(records) && records.length === count && (allowEmpty || count > 0));
  return { time, records: records as unknown[] };
}

// Preserve disjoint OSV intervals and their own fix versions. An inclusive
// last_affected endpoint does not establish a first safe release.
function intervals(value: unknown) {
  const { type, events } = row(value);
  requireValid(type === "SEMVER" && Array.isArray(events) && events.length);
  const ranges: Pick<Advisory, "range" | "fixed">[] = [];
  let start: string | undefined;
  let previous: string | undefined;
  for (const event of events) {
    const fields = Object.entries(row(event));
    requireValid(fields.length === 1);
    const [key, raw] = fields[0];
    if (key === "introduced") {
      requireValid(start === undefined);
      start = raw === "0" ? "0.0.0-0" : version(raw);
      requireValid(!previous || semver.gte(start, previous));
    } else {
      requireValid(start && (key === "fixed" || key === "last_affected" || key === "limit"));
      const end = version(raw);
      const inclusive = key === "last_affected";
      requireValid(inclusive ? semver.gte(end, start) : semver.gt(end, start));
      ranges.push({ range: ">=" + start + (inclusive ? " <=" : " <") + end, fixed: key === "fixed" ? end : null });
      previous = end;
      start = undefined;
    }
  }
  if (start) ranges.push({ range: ">=" + start, fixed: null });
  return ranges;
}

export function convert(input: unknown) {
  const bundle = row(input);
  const registry = source(bundle.registry);
  // Only the scoped collector can report zero matches after a nonempty upstream scan.
  const proof = bundle.provenance === undefined ? {} : row(bundle.provenance);
  const scoped = proof.source === "github-graphql-npm-v1" && typeof proof.checked === "number"
    && Number.isSafeInteger(proof.checked) && proof.checked > 0
    && typeof proof.catalog_sha256 === "string" && /^[a-f0-9]{64}$/.test(proof.catalog_sha256);
  const database = source(bundle.advisories, scoped);
  const packages: Feed["packages"] = Object.create(null);
  for (const record of registry.records) {
    const { name, versions } = row(record);
    requireValid(typeof name === "string" && /^(?:@[\w.-]+\/)?[\w.-]+$/.test(name) && !Object.hasOwn(packages, name));
    const list = Object.keys(row(versions)).map(version);
    requireValid(list.length);
    packages[name] = { versions: list.sort((a, b) => semver.compare(a, b)), advisories: [] };
  }
  const seen = new Set<string>();
  for (const record of database.records) {
    const { id, withdrawn, affected, database_specific } = row(record);
    requireValid(typeof id === "string" && /^GHSA-[a-z0-9]{4}(-[a-z0-9]{4}){2}$/i.test(id) && !seen.has(id));
    seen.add(id);
    if (withdrawn != null) {
      requireValid(typeof withdrawn === "string" && Date.parse(withdrawn) <= database.time);
      continue;
    }
    const details = row(database_specific);
    requireValid(details.github_reviewed === true && typeof details.severity === "string");
    const severity = details.severity.toLowerCase();
    requireValid(["low", "moderate", "high", "critical"].includes(severity));
    requireValid(Array.isArray(affected) && affected.length);
    for (const item of affected) {
      const { package: target, ranges = [], versions = [] } = row(item);
      const { ecosystem, name } = row(target);
      requireValid(ecosystem === "npm" && typeof name === "string" && Object.hasOwn(packages, name));
      requireValid(Array.isArray(ranges) && Array.isArray(versions) && (ranges.length || versions.length));
      const entries = ranges.flatMap(intervals);
      for (const v of versions.map(version)) {
        if (!entries.some(e => semver.satisfies(v, e.range, { includePrerelease: true }))) {
          entries.push({ range: "=" + v, fixed: null });
        }
      }
      for (const entry of entries) packages[name].advisories.push({ id, severity, ...entry });
    }
  }
  return { generated_at: new Date(Math.min(registry.time, database.time)).toISOString(), packages };
}

export async function externalFile(path: string, root: string, allowMissing = false) {
  requireValid(isAbsolute(path));
  const resolved = resolveRealPath(path);
  requireValid(resolved !== root && !resolved.startsWith(root + sep));
  const stat = await lstat(path).catch((error: NodeJS.ErrnoException) => {
    if (!allowMissing || error.code !== "ENOENT") throw error;
  });
  requireValid(!stat || stat.isFile());
  return resolved;
}

export async function checkoutRoot(cwd: string) {
  let root = resolveRealPath(cwd);
  for (let dir = root; ; dir = dirname(dir)) {
    const git = await lstat(join(dir, ".git")).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error;
    });
    if (git) { root = dir; break; }
    if (dir === dirname(dir)) break;
  }
  return root;
}

// The digest must arrive through an independent trusted channel. The export
// has no authority to choose the destination, approval or refresh time.
export async function importFeed(cwd: string, input: string, output: string, approved: string,
  refresh?: { digest: string; names: string[]; previous?: string; previousHash?: string }) {
  requireValid(/^[a-f0-9]{64}$/.test(approved));
  const root = await checkoutRoot(cwd);
  const src = await externalFile(input, root);
  const dest = await externalFile(output, root, true);
  requireValid(src !== dest);
  const bytes = await readFile(src);
  requireValid(createHash("sha256").update(bytes).digest("hex") === approved);
  const bundle = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  const feed = convert(bundle);
  if (refresh) {
    requireValid(bundle.provenance?.source === "github-graphql-npm-v1"
      && bundle.provenance.catalog_sha256 === refresh.digest
      && Number.isSafeInteger(bundle.provenance.checked) && bundle.provenance.checked > 0);
    requireValid(refresh.names.length === Object.keys(feed.packages).length
      && refresh.names.every(name => Object.hasOwn(feed.packages, name)));
    if (refresh.previous) {
      const delta = Date.parse(feed.generated_at) - Date.parse(refresh.previous);
      requireValid(delta > 0 || (delta === 0 && approved === refresh.previousHash));
    }
  }
  requireValid(Date.now() - Date.parse(feed.generated_at) < 86_400_000);
  await save(dest, { ...feed, source_sha256: approved });
  return { packages: Object.keys(feed.packages).length, generated_at: feed.generated_at };
}
