import { agreeFeed, AGREE_TOLERANCE_MS, Disagreement, refreshFeed } from "../src/modules/security-refresh.js";
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { mkdir, readFile, readdir, stat, symlink, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createFixtureDir, removeFixtureDir } from "./helpers/fixture-dir.js";
import { resolveBuiltCli } from "./helpers/resolve-cli.js";
import { prepareExport } from "../src/modules/security-export.js";
import { importFeed } from "../src/modules/security-import.js";
import { snapshot } from "../src/modules/security-check.js";
import { feedTemplate } from "../src/modules/security-template-hosted.js";
import { parse } from "yaml";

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

it("lets two collections that differ only in collection time agree, and refuses every other difference", async () => {
  const inbox = join(home, "inbox");
  const feed = join(home, "active.json");
  await mkdir(inbox);
  const options = { ...settings(), inbox, feed, approved: "" };
  const prepare = async (age: number) => {
    const record = edge();
    request.mockResolvedValueOnce(response(metadata(), age)).mockResolvedValueOnce(page(record)).mockResolvedValueOnce(page(record));
    const result = await refreshFeed(root, "prepare", options);
    if (!("sha256" in result)) throw new Error("Expected candidate");
    return join(inbox, result.sha256 + ".json");
  };
  const a = await prepare(90000);
  const b = await prepare(30000);
  expect(await readFile(a, "utf8")).not.toBe(await readFile(b, "utf8"));

  const agreed = await agreeFeed(root, a, b);
  expect(agreed).toMatchObject({ status: "agreed", packages: 1 });
  expect(a.endsWith(agreed.approved_sha256 + ".json")).toBe(true);
  // The printed digest is the one promote accepts.
  const promoted = await refreshFeed(root, "promote", { ...options, approved: agreed.approved_sha256, token: "" });
  expect(promoted).toMatchObject({ status: "promoted", packages: 1 });

  // Each variant is candidate B with one thing changed, stored under the digest of its own bytes.
  type Source = { generated_at: string; complete: boolean; count: number };
  type Bundle = {
    registry: Source & { records: { name: string; versions: Record<string, unknown> }[] };
    advisories: Source & { records: { database_specific: { severity: string } }[] };
    provenance?: { catalog_sha256: string };
    note?: string;
  };
  const variant = async (change: (bundle: Bundle) => void, name?: string) => {
    const bundle = JSON.parse(await readFile(b, "utf8")) as Bundle;
    change(bundle);
    const text = JSON.stringify(bundle);
    const path = join(inbox, (name ?? hash(text)) + ".json");
    await writeFile(path, text);
    return path;
  };
  const refusal = async (path: string, first = a) => {
    const error = await agreeFeed(root, first, path).then(() => null, (thrown: unknown) => thrown);
    expect(error).toBeInstanceOf(Disagreement);
    const { category, counts, message } = error as Disagreement;
    // Nothing a refusal carries names a package, a version or a file.
    expect(JSON.stringify([category, counts, message])).not.toMatch(/sample|widget|other|GHSA|\d+\.\d+\.\d+|inbox/);
    return { category, counts };
  };
  const old = ago(25 * 3_600_000).toISOString();
  const apart = ago(AGREE_TOLERANCE_MS + 600_000).toISOString();
  const cases: [string, Record<string, number>, string][] = [
    ["versions", { packages: 1 }, await variant(bundle => { bundle.registry.records[0].versions["3.0.0"] = {}; })],
    ["advisories", { packages: 1 }, await variant(bundle => { bundle.advisories.records[0].database_specific.severity = "LOW"; })],
    ["advisories", { packages: 1 }, await variant(bundle => { bundle.advisories.records = []; bundle.advisories.count = 0; })],
    ["catalog", {}, await variant(bundle => { bundle.provenance!.catalog_sha256 = hash("another catalog"); })],
    ["packages", { only_in_a: 0, only_in_b: 1 }, await variant(bundle => {
      bundle.registry.records.push({ name: "other", versions: { "1.0.0": {} } });
      bundle.registry.count += 1;
    })],
    ["digest", {}, await variant(bundle => { bundle.note = "changed after naming"; }, hash("something else"))],
    ["stale", {}, await variant(bundle => { bundle.registry.generated_at = old; })],
    ["times-apart", {}, await variant(bundle => { bundle.registry.generated_at = apart; bundle.advisories.generated_at = apart; })],
    ["invalid", {}, await variant(bundle => { delete bundle.provenance; })],
    ["invalid", {}, await variant(bundle => { bundle.registry.complete = false; })],
    ["filename", {}, await variant(() => {}, "candidate")],
    ["unreadable", {}, join(inbox, hash("absent") + ".json")],
    ["unreadable", {}, join(root, hash("inside the checkout") + ".json")],
    ["same-candidate", {}, a],
  ];
  for (const [category, counts, path] of cases) expect(await refusal(path), category).toEqual({ category, counts });
  // The difference is reported from whichever side it is on, and a copy of A is not a second collection.
  const wider = cases[4][2];
  expect(await refusal(b, wider)).toEqual({ category: "packages", counts: { only_in_a: 1, only_in_b: 0 } });
  const copy = join(home, "copy");
  await mkdir(copy);
  await writeFile(join(copy, agreed.approved_sha256 + ".json"), await readFile(a));
  expect(await refusal(join(copy, agreed.approved_sha256 + ".json"))).toEqual({ category: "same-candidate", counts: {} });

  // The command prints one JSON line either way, exits 1 on a disagreement, and names no package.
  const cli = resolveBuiltCli();
  if (!cli) return;
  const run = (...args: string[]) => new Promise<{ code: number; stdout: string }>((resolve) => {
    execFile(process.execPath, [cli, "security", "refresh-feed", "agree", ...args], { cwd: root }, (error, stdout) => {
      resolve({ code: error ? Number(error.code) : 0, stdout });
    });
  });
  expect(await run("--a", a, "--b", b)).toEqual({ code: 0, stdout: JSON.stringify(agreed) + "\n" });
  expect(await run("--a", a, "--b", wider))
    .toEqual({ code: 1, stdout: JSON.stringify({ status: "disagreed", category: "packages", only_in_a: 0, only_in_b: 1 }) + "\n" });
  expect(await run("--a", a)).toEqual({ code: 1, stdout: JSON.stringify({ status: "disagreed", category: "filename" }) + "\n" });

  // The feed workflow's own step (SR-10), run as written on these two candidates: it publishes what `agree` approved.
  if (process.platform === "win32") return;
  const temp = join(home, "runner");
  const bin = join(home, "bin");
  for (const path of [join(temp, "a"), join(temp, "b"), bin]) await mkdir(path, { recursive: true });
  await writeFile(join(temp, "a", basename(a)), await readFile(a));
  await writeFile(join(temp, "b", basename(b)), await readFile(b));
  await writeFile(join(root, "catalog.json"), await readFile(catalog));
  await writeFile(join(bin, "spell"), '#!/bin/sh\nexec "' + process.execPath + '" "' + cli + '" "$@"\n', { mode: 0o755 });
  const flow = parse(feedTemplate("catalog.json", "1.2.3")) as { jobs: { agree: { steps: { id?: string; run?: string }[] } } };
  const text = flow.jobs.agree.steps.find(item => item.id === "agree")!.run!;
  const step = (A: string, B: string) => new Promise<{ code: number; stdout: string }>((resolve) => {
    execFile("bash", ["-c", text], { cwd: root, env: { PATH: bin + ":" + process.env.PATH, RUNNER_TEMP: temp, CATALOG_PATH: "catalog.json", A, B } },
      (error, stdout) => resolve({ code: error ? Number(error.code) : 0, stdout }));
  });
  const digestOf = (path: string) => basename(path, ".json");
  const published = await step(digestOf(a), digestOf(b));
  const written = await readFile(join(temp, "feed", "feed.json"), "utf8");
  expect(published).toEqual({ code: 0, stdout: "feed_sha256=" + hash(written) + "\n" });
  expect(JSON.parse(written)).toMatchObject({ source_sha256: agreed.approved_sha256 });
});
