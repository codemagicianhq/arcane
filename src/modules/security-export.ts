import { createHash, randomUUID } from "node:crypto";
import { link, lstat, open, readFile, unlink } from "node:fs/promises";
import semver from "semver";
import { checkoutRoot, convert, externalFile } from "./security-import.js";

const github = "https://api.github.com/graphql";
const npm = "https://registry.npmjs.org/";
const query = `query AdvisoryExport($after: String) {
  securityVulnerabilities(ecosystem: NPM, first: 100, after: $after,
    orderBy: {field: UPDATED_AT, direction: DESC}) {
    totalCount
    pageInfo { endCursor hasNextPage }
    edges {
      cursor
      node {
        package { name ecosystem }
        advisory { ghsaId githubReviewedAt withdrawnAt }
        severity vulnerableVersionRange firstPatchedVersion { identifier }
        updatedAt
      }
    }
  }
}`;

type Settings = { catalog: string; digest: string; destination: string; token: string };
type Row = Record<string, unknown>;
const sha = (bytes: Buffer | string) => createHash("sha256").update(bytes).digest("hex");

function check(ok: unknown): asserts ok {
  if (!ok) throw new Error("Unverified export input");
}

function object(value: unknown): Row {
  check(value && typeof value === "object" && !Array.isArray(value));
  return value as Row;
}

async function request(url: string, init: RequestInit) {
  const response = await fetch(url, {
    ...init, redirect: "error", credentials: "omit", cache: "no-store", signal: AbortSignal.timeout(30_000),
  });
  check(response.status === 200 && !response.redirected && response.body);
  const time = Date.parse(response.headers.get("date") ?? "");
  const age = Date.now() - time;
  check(age >= 0 && age < 86_400_000);
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      check(size <= 32 * 1024 * 1024);
      chunks.push(part.value);
    }
  } finally {
    await reader.cancel();
  }
  const bytes = Buffer.concat(chunks);
  return { time, data: object(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes))) };
}

async function registryRecords(names: string[]) {
  const records = [];
  let time = Date.now();
  for (const name of names) {
    const result = await request(npm + name.replace("/", "%2f"), {
      headers: { Accept: "application/vnd.npm.install-v1+json" },
    });
    time = Math.min(time, result.time);
    const doc = result.data;
    check(doc.name === name);
    const versions = object(doc.versions);
    const keys = Object.keys(versions);
    check(keys.length && keys.includes(String(object(doc["dist-tags"]).latest)));
    for (const key of keys) {
      const entry = object(versions[key]);
      check(semver.valid(key) && entry.version === key && (!Object.hasOwn(entry, "name") || entry.name === name));
    }
    // Never retain installation instructions, tarball URLs, scripts or descriptions.
    records.push({ name, versions: Object.fromEntries(keys.sort().map(key => [key, {}])) });
  }
  return { time, records };
}

async function githubPage(token: string, after: string | null) {
  const { data, time } = await request(github, {
    method: "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables: { after } }),
  });
  check(!data.errors);
  const page = object(object(data.data).securityVulnerabilities);
  const { totalCount, edges } = page;
  const { hasNextPage, endCursor } = object(page.pageInfo);
  check(typeof totalCount === "number" && Number.isSafeInteger(totalCount) && totalCount > 0 && totalCount <= 500_000);
  check(Array.isArray(edges) && edges.length && edges.length <= 100 && typeof hasNextPage === "boolean");
  check(typeof endCursor === "string" && endCursor && endCursor === object(edges.at(-1)).cursor);
  return { time, totalCount, edges: edges as unknown[], next: hasNextPage ? endCursor : null };
}

// Preserve simple intervals with known fixes. For more complex npm expressions
// enumerate affected versions from the same registry snapshot without guessing a fix.
function affected(name: string, versions: string[], node: Row) {
  const raw = node.vulnerableVersionRange;
  check(typeof raw === "string" && raw.trim() && !/(^|,)\s*(,|$)|\|\|\s*(\||$)|^\s*\|/.test(raw));
  const range = raw.replace(/,/g, " ");
  check(semver.validRange(range));
  const fix = node.firstPatchedVersion === null ? null : object(node.firstPatchedVersion).identifier;
  check(fix === null || (typeof fix === "string" && semver.valid(fix) && !semver.satisfies(fix, range, { includePrerelease: true })));
  const target = { package: { ecosystem: "npm", name } };
  const simple = /^(?:>=\s*(\S+)\s+)?<\s*(\S+)$/.exec(range.trim());
  if (simple && fix && fix === simple[2] && (!simple[1] || semver.valid(simple[1]))) {
    return { ...target, ranges: [{ type: "SEMVER", events: [{ introduced: simple[1] ?? "0" }, { fixed: fix }] }] };
  }
  const matched = versions.filter(v => semver.satisfies(v, range, { includePrerelease: true }));
  return matched.length ? { ...target, versions: matched } : undefined;
}

type RecordEntry = {
  id: string;
  database_specific: { github_reviewed: true; severity: string };
  affected: NonNullable<ReturnType<typeof affected>>[];
};

async function advisoryRecords(token: string, registry: Awaited<ReturnType<typeof registryRecords>>) {
  const versions = new Map(registry.records.map(item => [item.name, Object.keys(item.versions)]));
  const entries = new Map<string, RecordEntry>();
  const seen = new Set<string>();
  const fingerprints = new Set<string>();
  const first = await githubPage(token, null);
  let page = first;
  let time = first.time;
  for (;;) {
    check(page.totalCount === first.totalCount);
    time = Math.min(time, page.time);
    for (const edge of page.edges) {
      const { cursor, node } = object(edge);
      check(typeof cursor === "string" && cursor && !seen.has(cursor));
      seen.add(cursor);
      const item = object(node);
      const { name, ecosystem } = object(item.package);
      const { ghsaId, githubReviewedAt, withdrawnAt } = object(item.advisory);
      check(typeof name === "string" && name && ecosystem === "NPM" && typeof ghsaId === "string");
      check(typeof item.updatedAt === "string" && Date.parse(item.updatedAt) <= Date.now());
      const fingerprint = sha(JSON.stringify([ghsaId, name, item.vulnerableVersionRange]));
      check(!fingerprints.has(fingerprint));
      fingerprints.add(fingerprint);
      const list = versions.get(name);
      if (!list) continue;
      if (withdrawnAt !== null) {
        check(typeof withdrawnAt === "string" && Date.parse(withdrawnAt) <= page.time);
        continue;
      }
      check(typeof githubReviewedAt === "string" && Date.parse(githubReviewedAt) <= page.time);
      const severity = item.severity;
      check(typeof severity === "string" && ["LOW", "MODERATE", "HIGH", "CRITICAL"].includes(severity));
      const match = affected(name, list, item);
      if (!match) continue;
      const record: RecordEntry = entries.get(ghsaId) ?? {
        id: ghsaId, database_specific: { github_reviewed: true, severity }, affected: [],
      };
      check(record.database_specific.severity === severity);
      record.affected.push(match);
      entries.set(ghsaId, record);
    }
    if (!page.next) break;
    check(seen.size < first.totalCount);
    page = await githubPage(token, page.next);
  }
  check(seen.size === first.totalCount);
  // New or edited records move to the top in UPDATED_AT order.
  const last = await githubPage(token, null);
  check(last.totalCount === first.totalCount && last.next === first.next &&
    JSON.stringify(last.edges) === JSON.stringify(first.edges));
  return { time, records: [...entries.values()], checked: seen.size };
}

function batch(source: { time: number; records: unknown[] }) {
  return { generated_at: new Date(source.time).toISOString(), complete: true,
    count: source.records.length, records: source.records };
}

export async function publicCatalog(input: string, digest: string): Promise<string[]> {
  const bytes = await readFile(input);
  check(sha(bytes) === digest);
  const catalog = object(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)));
  const names = catalog.publicPackages;
  check(Array.isArray(names) && names.length && names.length <= 10000 && names.length === new Set(names).size);
  check(names.every(name => typeof name === "string" && name.length <= 214 &&
    /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/.test(name)));
  return names;
}

// Only a catalog explicitly approved for public lookup may drive HTTP requests.
// No project manifest, registry configuration or provider URL is consulted.
export async function prepareExport(cwd: string, options: Settings) {
  check(/^[a-f0-9]{64}$/.test(options.digest) && /^\S+$/.test(options.token));
  const root = await checkoutRoot(cwd);
  const input = await externalFile(options.catalog, root);
  const dest = await externalFile(options.destination, root, true);
  await lstat(dest).then(() => { throw new Error("Destination exists"); }, (err: NodeJS.ErrnoException) => {
    if (err.code !== "ENOENT") throw err;
  });
  const names = await publicCatalog(input, options.digest);
  const registry = await registryRecords(names);
  const advisories = await advisoryRecords(options.token, registry);
  const bundle = {
    registry: batch(registry), advisories: batch(advisories),
    provenance: { source: "github-graphql-npm-v1", catalog_sha256: options.digest, checked: advisories.checked },
  };
  const feed = convert(bundle);
  const payload = JSON.stringify(bundle);
  const temp = dest + "." + randomUUID();
  const handle = await open(temp, "wx", 0o600);
  try {
    try {
      await handle.writeFile(payload);
      await handle.sync();
    } finally {
      await handle.close();
    }
    // Publish a complete new file only. A concurrent writer must never be overwritten.
    await link(temp, dest);
  } finally {
    await unlink(temp);
  }
  return { status: "awaiting-approval", packages: registry.records.length, advisories: advisories.records.length,
    checked: advisories.checked, generated_at: feed.generated_at, sha256: sha(payload) };
}
