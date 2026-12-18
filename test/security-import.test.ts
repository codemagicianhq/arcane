import { createHash } from "node:crypto";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createFixtureDir, removeFixtureDir } from "./helpers/fixture-dir.js";
import { importFeed } from "../src/modules/security-import.js";
import { inspect, snapshot } from "../src/modules/security-check.js";
import { discover } from "../src/modules/security.js";

let home: string, root: string, input: string, output: string;
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
const digest = (text: string) => createHash("sha256").update(text).digest("hex");
function example() {
  return {
    registry: { generated_at: ago(10000), complete: true, count: 2, records: [
      { name: "@sample/widget", versions: { "1.2.0": {}, "1.1.0": {}, "2.0.0": {}, "3.0.0": {} } },
      { name: "sample", versions: { "1.0.0": {} } },
    ] },
    advisories: { generated_at: ago(5000), complete: true, count: 1, records: [{
      id: "GHSA-test-test-test",
      database_specific: { github_reviewed: true, severity: "HIGH" },
      affected: [{ package: { ecosystem: "npm", name: "@sample/widget" },
        ranges: [{ type: "SEMVER", events: [
          { introduced: "0" }, { fixed: "1.2.0" }, { introduced: "2.0.0" }, { last_affected: "2.0.0" },
        ] }], versions: ["3.0.0"] }],
    }] },
  };
}

async function prepare(data: unknown) {
  const bytes = JSON.stringify(data);
  await writeFile(input, bytes);
  return digest(bytes);
}

beforeEach(async () => {
  home = await createFixtureDir("import");
  root = join(home, "project");
  await mkdir(join(root, ".git"), { recursive: true });
  input = join(home, "source.json");
  output = join(home, "feed.json");
  await writeFile(output, "previous");
  vi.stubGlobal("fetch", vi.fn(() => { throw new Error("Offline only"); }));
});
afterEach(async () => {
  vi.unstubAllGlobals();
  await removeFixtureDir(home);
});

it("imports offline, preserves the oldest source date and checks exact installed versions", async () => {
  const data = example();
  const hash = await prepare(data);
  expect(await importFeed(root, input, output, hash)).toEqual({ packages: 2, generated_at: data.registry.generated_at });
  const feed = await snapshot(output);
  if (process.platform !== "win32") expect((await stat(output)).mode & 0o777).toBe(0o600);
  expect(feed).toMatchObject({ source_sha256: hash });
  expect(feed.packages.sample.advisories).toEqual([]);
  expect(feed.packages["@sample/widget"].advisories).toMatchObject([
    { severity: "high", fixed: "1.2.0" }, { fixed: null }, { fixed: null },
  ]);
  await writeFile(join(root, "package.json"), "{}");
  for (const version of ["1.1.0", "1.2.0", "2.0.0", "3.0.0", "4.0.0"]) {
    await writeFile(join(root, "package-lock.json"), JSON.stringify({
      lockfileVersion: 3, packages: { "": {}, "node_modules/@sample/widget": { version } },
    }));
    const result = await inspect(root, await discover(root), feed, "daily");
    expect(result.failed).toBe(Number(version === "4.0.0"));
    expect(result.advisories.length).toBe(Number(["1.1.0", "2.0.0", "3.0.0"].includes(version)));
  }
  expect(fetch).not.toHaveBeenCalled();
});

it("excludes withdrawn records and supports open-ended ranges", async () => {
  const data = example();
  const first = data.advisories.records[0];
  first.affected[0].ranges[0].events = [{ introduced: "2.0.0" }];
  data.advisories.records.push(Object.assign({}, first, { id: "GHSA-demo-demo-demo", withdrawn: ago(6000) }));
  data.advisories.count++;
  await importFeed(root, input, output, await prepare(data));
  expect((await snapshot(output)).packages["@sample/widget"].advisories).toEqual([
    { id: first.id, range: ">=2.0.0", severity: "high", fixed: null },
  ]);
});

it("rejects unapproved bytes and paths inside the checkout even from a subdirectory", async () => {
  const hash = await prepare(example());
  const nested = join(root, "subdir");
  await mkdir(nested);
  await expect(importFeed(nested, input, join(root, "unsafe"), hash)).rejects.toThrow();
  await expect(importFeed(root, input, input, hash)).rejects.toThrow();
  await expect(importFeed(root, input, output, "0".repeat(64))).rejects.toThrow();
  expect(await readFile(output, "utf8")).toBe("previous");
});

const invalid: Record<string, (data: ReturnType<typeof example>) => void> = {
  expired: d => { d.registry.generated_at = ago(86400000); },
  future: d => { d.advisories.generated_at = ago(-60000); },
  partial: d => { d.registry.complete = false; },
  truncated: d => { d.advisories.count++; },
  duplicate: d => { d.registry.records[1].name = "@sample/widget"; },
  missing: d => { d.registry.records[0].name = "unrelated"; },
  unreviewed: d => { d.advisories.records[0].database_specific.github_reviewed = false; },
  unknown: d => { d.advisories.records[0].database_specific.severity = "unknown"; },
  unsupported: d => { d.advisories.records[0].affected[0].ranges[0].type = "GIT"; },
  malformed: d => { d.advisories.records[0].affected[0].ranges[0].events.shift(); },
  invalidVersion: d => { d.advisories.records[0].affected[0].versions = ["invalid"]; },
};
it.each(Object.keys(invalid))("keeps prior feed on %s input", async name => {
  const data = example();
  invalid[name](data);
  await expect(importFeed(root, input, output, await prepare(data))).rejects.toThrow();
  expect(await readFile(output, "utf8")).toBe("previous");
});
