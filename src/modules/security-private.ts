import { createHash } from "node:crypto";
import { lstat, readFile } from "node:fs/promises";
import { dirname, isAbsolute, join, sep } from "node:path";
import semver from "semver";
import { resolveRealPath } from "./real-path.js";
import type { Feed } from "./security-check.js";

export interface PrivateOptions {
  privateFeed?: string;
  privateDigest?: string;
}

type Entry = Feed["packages"][string];
export function validAdvisory(a: Entry["advisories"][number]) {
  return typeof a.id === "string" && !!a.id.trim()
    && typeof a.range === "string" && !!a.range.trim() && !!semver.validRange(a.range)
    && ["low", "moderate", "high", "critical"].includes(a.severity)
    && (a.fixed === null || (typeof a.fixed === "string" && !!semver.valid(a.fixed)));
}

export interface PrivateCoverage {
  digest: string;
  records: Map<string, Entry>;
}

export function artifactKey(name: string, version: string, resolved: unknown, integrity: unknown) {
  return JSON.stringify([name, version, resolved, integrity]);
}

function requireValid(condition: unknown): asserts condition {
  if (!condition) throw new Error("Invalid private advisory evidence");
}

function timestamp(value: unknown) {
  requireValid(typeof value === "string");
  const time = Date.parse(value);
  requireValid(Number.isFinite(time) && new Date(time).toISOString() === value
    && time <= Date.now() && Date.now() - time < 86_400_000);
  return time;
}

// The digest comes from a trusted runner, never from the evidence itself.
// Keep the index separate: an unlocked tool estimate cannot identify an artifact.
export async function privateCoverage(root: string, options: PrivateOptions, feed: Feed) {
  const { privateFeed: path, privateDigest } = options;
  if (path === undefined && privateDigest === undefined) return;
  requireValid(path && isAbsolute(path) && privateDigest && /^[a-f0-9]{64}$/.test(privateDigest));
  const real = resolveRealPath(path);
  requireValid(real !== root && !real.startsWith(root + sep) && (await lstat(path)).isFile());
  const bytes = await readFile(real);
  requireValid(createHash("sha256").update(bytes).digest("hex") === privateDigest);
  const data = JSON.parse(bytes.toString("utf8"));
  requireValid(data.schema === 1 && Array.isArray(data.records) && data.records.length);
  const records = new Map<string, Entry>();
  for (const row of data.records) {
    const { name, version, resolved, integrity, owner, reviewer, advisories } = row;
    requireValid(typeof name === "string" && /^(?:@[\w.-]+\/)?[\w.-]+$/.test(name)
      && !Object.hasOwn(feed.packages, name) && typeof version === "string" && semver.valid(version));
    requireValid(typeof resolved === "string" && typeof integrity === "string"
      && /^sha512-[A-Za-z0-9+/]{86}==$/.test(integrity));
    const url = new URL(resolved);
    requireValid(url.protocol === "https:" && !url.username && !url.password && !url.search && !url.hash
      && url.hostname !== "registry.npmjs.org");
    requireValid(row.complete === true && row.verdict === "approved"
      && [owner, reviewer, row.source].every(v => typeof v === "string" && v.trim())
      && owner.trim().toLowerCase() !== reviewer.trim().toLowerCase()
      && typeof row.evidence_sha256 === "string" && /^[a-f0-9]{64}$/.test(row.evidence_sha256));
    const proof = join(dirname(real), row.evidence_sha256 + ".evidence");
    requireValid((await lstat(proof)).isFile() && resolveRealPath(proof) === proof);
    const evidence = await readFile(proof);
    requireValid(evidence.length > 0 && createHash("sha256").update(evidence).digest("hex") === row.evidence_sha256);
    const checked = timestamp(row.checked_at);
    requireValid(timestamp(row.reviewed_at) >= checked && Array.isArray(advisories));
    // Each advisory describes this exact release, never a speculative upgrade.
    for (const a of advisories) {
      requireValid(validAdvisory(a)
        && semver.satisfies(version, a.range, { includePrerelease: true }));
    }
    const key = artifactKey(name, version, resolved, integrity);
    requireValid(!records.has(key));
    records.set(key, { versions: [version], advisories });
    if (checked < Date.parse(feed.generated_at)) feed.generated_at = row.checked_at;
  }
  return { digest: privateDigest, records };
}
