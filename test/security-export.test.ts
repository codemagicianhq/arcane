import { refreshFeed } from "../src/modules/security-refresh.js";
import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, stat, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createFixtureDir, removeFixtureDir } from "./helpers/fixture-dir.js";
import { prepareExport } from "../src/modules/security-export.js";
import { importFeed } from "../src/modules/security-import.js";
import { snapshot } from "../src/modules/security-check.js";

const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const ago = (ms: number) => new Date(Date.now() - ms);
const packageName = "@sample/widget";
const request = vi.fn<typeof fetch>();
let root: string, home: string, destination: string, catalog: string, digest: string;
const settings = () => ({ destination, catalog, digest, token: "fixture" });
const run = () => prepareExport(root, settings());

function response(data: unknown, age = 10000) {
  return new Response(JSON.stringify(data), { headers: { Date: ago(age).toUTCString() } });
}

function metadata(name = packageName) {
  return { name, "dist-tags": { latest: "2.0.0" }, versions: {
    "1.0.0": { version: "1.0.0", scripts: { install: "exit 1" } },
    "2.0.0": { version: "2.0.0" },
  } };
}

function edge(cursor = "a", name = packageName) {
  return { cursor, node: {
    package: { name, ecosystem: "NPM" },
    advisory: { ghsaId: "GHSA-test-test-test", githubReviewedAt: ago(60000).toISOString(), withdrawnAt: null as string | null },
    updatedAt: ago(60000).toISOString(), severity: "HIGH",
    vulnerableVersionRange: ">= 1.0.0, < 2.0.0", firstPatchedVersion: { identifier: "2.0.0" } as { identifier: string } | null,
  } };
}

function page(item = edge(), totalCount = 1, hasNextPage = false) {
  return response({ data: { securityVulnerabilities: {
    totalCount, edges: [item], pageInfo: { endCursor: item.cursor, hasNextPage },
  } } });
}

async function allow(names: string[]) {
  const json = JSON.stringify({ publicPackages: names });
  await writeFile(catalog, json);
  digest = hash(json);
}

beforeEach(async () => {
  home = await createFixtureDir("export");
  root = join(home, "checkout");
  await mkdir(join(root, ".git"), { recursive: true });
  await writeFile(join(root, "package.json"), JSON.stringify({ dependencies: { unrelated: "*" } }));
  catalog = join(home, "catalog.json");
  destination = join(home, "export.json");
  await allow([packageName]);
  request.mockReset().mockRejectedValue(new Error("Unexpected request"));
  vi.stubGlobal("fetch", request);
});

afterEach(async () => {
  vi.unstubAllGlobals();
  await removeFixtureDir(home);
});

it("prepares a minimal offline export and requires separate digest approval before import", async () => {
  const first = edge();
  const second = edge("b", "sample");
  second.node.firstPatchedVersion = null;
  second.node.vulnerableVersionRange = "<= 1.0.0";
  await allow([packageName, "sample"]);
  const oldest = response(metadata(), 120000);
  const timestamp = new Date(oldest.headers.get("date")!).toISOString();
  request.mockResolvedValueOnce(oldest).mockResolvedValueOnce(response(metadata("sample")))
    .mockResolvedValueOnce(page(first, 2, true)).mockResolvedValueOnce(page(second, 2))
    .mockResolvedValueOnce(page(first, 2, true));
  const result = await run();
  const raw = await readFile(destination, "utf8");
  expect(result).toEqual({ status: "awaiting-approval", packages: 2, advisories: 1,
    checked: 2, generated_at: timestamp, sha256: hash(raw) });
  expect(raw).not.toMatch(/unrelated|fixture|scripts|install|tarball/);
  expect(JSON.stringify(result)).not.toContain("sample");
  if (process.platform !== "win32") expect((await stat(destination)).mode & 0o777).toBe(0o600);
  expect(request.mock.calls.map(([url]) => url)).toEqual([
    "https://registry.npmjs.org/@sample%2fwidget", "https://registry.npmjs.org/sample",
    ...Array<string>(3).fill("https://api.github.com/graphql"),
  ]);
  for (const [url, init] of request.mock.calls) {
    expect(init).toMatchObject({ redirect: "error", credentials: "omit" });
    expect(JSON.stringify(init)).not.toMatch(/sample|unrelated/);
    expect(new Headers(init?.headers).has("Authorization")).toBe(String(url).startsWith("https://api.github.com/"));
  }
  expect(JSON.parse(String(request.mock.calls[3][1]?.body))).toMatchObject({ variables: { after: "a" } });
  const feed = join(home, "feed.json");
  await expect(stat(feed)).rejects.toMatchObject({ code: "ENOENT" });
  await expect(importFeed(root, destination, feed, digest)).rejects.toThrow();
  await importFeed(root, destination, feed, hash(raw));
  const loaded = await snapshot(feed);
  expect(loaded.packages[packageName].advisories).toMatchObject([{ fixed: "2.0.0", severity: "high" }]);
  expect(loaded.packages.sample.advisories).toMatchObject([{ range: "=1.0.0", fixed: null }]);
});

it("allows zero matches only after complete upstream coverage and skips withdrawn records", async () => {
  const item = edge();
  item.node.advisory.withdrawnAt = ago(30000).toISOString();
  const unrelated = edge("b", "other");
  request.mockResolvedValueOnce(response(metadata())).mockResolvedValueOnce(page(item, 2, true))
    .mockResolvedValueOnce(page(unrelated, 2)).mockResolvedValueOnce(page(item, 2, true));
  expect(await run()).toMatchObject({ advisories: 0, checked: 2 });
  const raw = await readFile(destination, "utf8");
  const feed = join(home, "feed.json");
  await importFeed(root, destination, feed, hash(raw));
  expect((await snapshot(feed)).packages[packageName].advisories).toEqual([]);
  const incomplete = JSON.parse(raw);
  delete incomplete.provenance;
  await writeFile(destination, JSON.stringify(incomplete));
  await expect(importFeed(root, destination, feed, hash(JSON.stringify(incomplete)))).rejects.toThrow();
});

it.each([[], ["sample", "sample"], ["../other"], ["sample?x"], ["@sample/../other"], ["https://example.invalid"]])(
  "rejects unsafe public catalogs before any lookup (%#)", async (...names) => {
    await allow(names as string[]);
    await expect(run()).rejects.toThrow();
    expect(request).not.toHaveBeenCalled();
  });

it("does not consult local manifests or overwrite a prior export", async () => {
  await expect(prepareExport(root, { ...settings(), token: "" })).rejects.toThrow();
  await expect(prepareExport(root, { ...settings(), digest: "0".repeat(64) })).rejects.toThrow();
  await expect(prepareExport(root, { ...settings(), destination: join(root, "export") })).rejects.toThrow();
  await writeFile(destination, "prior");
  await expect(run()).rejects.toThrow();
  expect(await readFile(destination, "utf8")).toBe("prior");
  expect(request).not.toHaveBeenCalled();
});

it.skipIf(process.platform === "win32")("rejects a destination under a link to the checkout", async () => {
  await symlink(root, join(home, "alias"));
  await expect(prepareExport(root, { ...settings(), destination: join(home, "alias", "result") })).rejects.toThrow();
  expect(request).not.toHaveBeenCalled();
});

it.each(["redirect", "rate limit", "stale", "future", "bad JSON", "mismatch", "bad version", "missing latest"])(
  "rejects invalid registry responses (%s)", async kind => {
    const doc = metadata();
    const responses: Record<string, Response> = {
      redirect: Response.redirect("https://example.invalid/"), "rate limit": new Response(null, { status: 429 }),
      stale: response(doc, 86400000), future: response(doc, -60000), "bad JSON": new Response("{"),
      mismatch: response(metadata("other")), "bad version": response({ ...doc, versions: { bad: {} } }),
      "missing latest": response({ ...doc, "dist-tags": {} }),
    };
    request.mockResolvedValueOnce(responses[kind]);
    await expect(run()).rejects.toThrow();
    expect(request).toHaveBeenCalledTimes(1);
    await expect(stat(destination)).rejects.toMatchObject({ code: "ENOENT" });
  });

it.each(["partial", "truncated", "count change", "cursor loop", "duplicate", "head change", "invalid range",
  "invalid severity", "unreviewed", "bad fix", "network failure"])("blocks incomplete GitHub exports (%s)", async kind => {
  const item = edge();
  const second = edge("b", "other");
  request.mockResolvedValueOnce(response(metadata()));
  if (kind === "invalid range") item.node.vulnerableVersionRange = "bad";
  if (kind === "invalid severity") item.node.severity = "unknown";
  if (kind === "unreviewed") item.node.advisory.githubReviewedAt = "";
  if (kind === "bad fix") item.node.firstPatchedVersion = { identifier: "1.0.0" };
  if (kind === "partial") request.mockResolvedValueOnce(response({ errors: [{}], data: {} }));
  if (kind === "truncated") request.mockResolvedValueOnce(page(item, 2));
  if (kind === "count change") request.mockResolvedValueOnce(page(item, 2, true)).mockResolvedValueOnce(page(second, 3));
  if (kind === "cursor loop") request.mockResolvedValueOnce(page(item, 2, true)).mockResolvedValueOnce(page(item, 2));
  if (kind === "duplicate") request.mockResolvedValueOnce(page(item, 2, true)).mockResolvedValueOnce(page({ ...item, cursor: "b" }, 2));
  if (kind === "head change") request.mockResolvedValueOnce(page(item)).mockResolvedValueOnce(page(second));
  if (kind !== "network failure") request.mockResolvedValueOnce(page(item)).mockResolvedValueOnce(page(item));
  await expect(run()).rejects.toThrow();
  expect(await readdir(home)).toEqual(expect.arrayContaining(["checkout", "catalog.json"]));
  expect((await readdir(home)).length).toBe(2);
});

it("stages by digest, promotes offline and rejects rollback or changed approval", async () => {
  const inbox = join(home, "inbox");
  const feed = join(home, "active.json");
  await mkdir(inbox);
  const options = { ...settings(), inbox, feed, approved: "" };
  const prepare = async (age: number) => {
    const record = edge();
    request.mockResolvedValueOnce(response(metadata(), age)).mockResolvedValueOnce(page(record)).mockResolvedValueOnce(page(record));
    const result = await refreshFeed(root, "prepare", options);
    if (!("sha256" in result)) throw new Error("Expected candidate");
    expect(result.status).toBe("awaiting-approval");
    return result.sha256;
  };
  const older = await prepare(90000);
  const approved = await prepare(30000);
  expect(await readdir(inbox)).toEqual(expect.arrayContaining([older + ".json", approved + ".json"]));
  await expect(stat(feed)).rejects.toMatchObject({ code: "ENOENT" });
  request.mockClear();
  const promote = (value: string, pin = digest) =>
    refreshFeed(root, "promote", { ...options, approved: value, digest: pin, token: "" });
  await expect(promote("")).rejects.toThrow();
  await expect(promote(approved, hash("different"))).rejects.toThrow();
  const published = await promote(approved);
  expect(published).toMatchObject({ status: "promoted", packages: 1 });
  const before = await readFile(feed, "utf8");
  expect(published).toMatchObject({ feed_sha256: hash(before) });
  expect(JSON.parse(before).source_sha256).toBe(approved);
  await expect(promote(approved)).resolves.toMatchObject({ status: "promoted" });
  await expect(promote(older)).rejects.toThrow();
  const path = join(inbox, approved + ".json");
  const bundle = JSON.parse(await readFile(path, "utf8"));
  bundle.registry.records.push({ name: "other", versions: { "1.0.0": {} } });
  const expanded = JSON.stringify(bundle);
  await writeFile(join(inbox, hash(expanded) + ".json"), expanded);
  await expect(promote(hash(expanded))).rejects.toThrow();
  vi.useFakeTimers();
  try {
    vi.advanceTimersByTime(86_400_000);
    await expect(promote(approved)).rejects.toThrow();
  } finally {
    vi.useRealTimers();
  }
  await writeFile(path, "{}");
  await expect(promote(approved)).rejects.toThrow();
  expect(await readFile(feed, "utf8")).toBe(before);
  expect(request).not.toHaveBeenCalled();
});

it("rejects checkout staging and concurrent promotion without changing live files", async () => {
  const feed = join(home, "active.json");
  const options = { ...settings(), feed, approved: hash("fixture"), inbox: root };
  await expect(refreshFeed(root, "prepare", options)).rejects.toThrow();
  expect(request).not.toHaveBeenCalled();
  const inbox = join(home, "inbox");
  await mkdir(inbox);
  await mkdir(feed + ".refresh-lock");
  await expect(refreshFeed(root, "promote", { ...options, inbox })).rejects.toThrow();
  expect((await stat(feed + ".refresh-lock")).isDirectory()).toBe(true);
});
