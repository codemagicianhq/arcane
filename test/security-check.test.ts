import { VERY_HEAVY_TEST_TIMEOUT } from "./helpers/timeouts.js";
import { createHash } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parse } from "yaml";
import { createFixtureDir, removeFixtureDir } from "./helpers/fixture-dir.js";
import { compileStateSchema, minimalDocument } from "./helpers/state-schema.js";
import { runStatus } from '../src/commands/status.js';
import { checkSecurity, inspectEvidence } from "../src/modules/security-check.js";
import { localSchedule, securityTemplate } from "../src/modules/security-template.js";
import { readSecurity, securityLine } from "../src/modules/security.js";
import { runGit } from "./helpers/git-fixture.js";

let home: string;
let root: string;
let feed: string;
let store: string;
const advisory = { id: "TEST-01", severity: "high", range: "<1.0.1", fixed: "1.0.1" };
const versions = ["1.0.0", "1.0.1", "2.0.0"];
const run = (mode: "daily" | "weekly" = "daily") => checkSecurity(root, mode, { home, feed, store });
const evidence = async (mode = "daily") => JSON.parse(await readFile(join(store, mode + ".json"), "utf8"));
async function publishFixture(advisories: typeof advisory[] = [], age = 0) {
  await writeFile(feed, JSON.stringify({
    generated_at: new Date(Date.now() - age).toISOString(),
    packages: { sample: { versions, advisories: [] }, indirect: { versions, advisories } },
  }));
}

beforeEach(async () => {
  home = await createFixtureDir("security-check");
  root = join(home, "app");
  feed = join(home, "mirror.json");
  store = join(home, "protected");
  for (const dir of [root, join(root, "nested")]) {
    await mkdir(dir);
    const pkg = { dependencies: { sample: "^1.0.0" }, scripts: { install: "exit 1" } };
    await writeFile(join(dir, "package.json"), JSON.stringify(pkg));
    await writeFile(join(dir, "package-lock.json"), JSON.stringify({
      lockfileVersion: 3,
      packages: {
        "": pkg,
        "node_modules/sample": { version: "1.0.0" },
        "node_modules/sample/node_modules/indirect": { version: "1.0.0", dev: dir !== root },
      },
    }));
  }
  runGit(root, ["init", "-b", "main"]);
  runGit(root, ["-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "--allow-empty", "-m", "fixture"]);
  await publishFixture();
  vi.stubGlobal("fetch", vi.fn(() => { throw new Error("No network"); }));
});
afterEach(async () => {
  vi.unstubAllGlobals();
  await removeFixtureDir(home);
});

it("refreshes unchanged locks, groups scopes, suppresses repeats and detects a severity change", async () => {
  expect((await run()).summary).toMatchObject({ status: "checked", audited: 2, skipped: 0 });
  await publishFixture([advisory]);
  const result = await run();
  expect(result.changed).toBe(1);
  expect(result.summary).toMatchObject({ status: "findings", advisories: 1 });
  const report = await evidence();
  expect(report.advisories).toHaveLength(1);
  expect(report.advisories[0].hits.map((h: { scope: string }) => h.scope).sort()).toEqual(["development", "production"]);
  expect(report.advisories[0].hits[0]).toMatchObject({ fixed: "1.0.1", version: "1.0.0" });
  expect((await run()).changed).toBe(0);
  await publishFixture([{ ...advisory, severity: "critical" }]);
  expect((await run()).changed).toBe(1);
  expect(await readSecurity(root, home)).toMatchObject({ status: "findings", advisories: 1 });
  const validate = await compileStateSchema();
  expect(validate({ ...minimalDocument(), security: result.summary })).toEqual([]);
  expect(securityLine(result.summary)).not.toMatch(/nested|sample|indirect|TEST-01/);
  expect(fetch).not.toHaveBeenCalled();
});

it("reports missing private coverage, expired feeds and changed nested input", async () => {
  await run();
  await writeFile(join(root, "nested", "package-lock.json"), JSON.stringify({
    lockfileVersion: 2, packages: { "": {}, "node_modules/sample": { version: "1.0.0" }, "node_modules/unknown": { version: "1.0.0" } },
  }));
  expect((await readSecurity(root, home)).status).toBe("stale");
  expect((await run()).summary).toMatchObject({ status: "failed", audited: 1, failed: 1 });
  await publishFixture([], 86_400_000);
  expect((await run()).summary).toMatchObject({ status: "failed", failed: 2 });
  await writeFile(feed, "{");
  expect((await run()).summary.status).toBe("failed");
  await expect(checkSecurity(root, "daily", { home, feed, store: root })).rejects.toThrow();
});

it("does not count unlocked and unsupported roots as audited", async () => {
  for (const dir of ["tool", "other"]) {
    await mkdir(join(root, dir));
    await writeFile(join(root, dir, "package.json"), "{}");
  }
  await writeFile(join(root, "other", "yarn.lock"), "");
  expect((await run()).summary).toMatchObject({ status: "incomplete", audited: 2, unlocked: 1, skipped: 1 });
});

it("separates weekly upgrades and scans text without retaining secret values or executing code", async () => {
  const dummy = "synthetic-value-only";
  await writeFile(join(root, "nested", "demo.js"), 'eval(input)\nconst password = "' + dummy + '"');
  expect((await run()).summary.code).toBe(0);
  const weekly = await run("weekly");
  expect(weekly).toMatchObject({ changed: 2, compatible: 2, major: 2, summary: { code: 1, secrets: 1, status: "findings" } });
  const report = await evidence("weekly");
  expect(report.upgrades[0]).toMatchObject({ compatible: "1.0.1", major: "2.0.0" });
  expect(JSON.stringify(report)).not.toContain(dummy);
  expect(JSON.stringify(weekly)).not.toContain("demo.js");
  expect((await run("weekly")).changed).toBe(0);
  expect(fetch).not.toHaveBeenCalled();
});

it("renders equivalent read-only provider schedules and dependency path triggers", () => {
  const github = parse(securityTemplate("github"));
  const azure = parse(securityTemplate("azure"));
  expect(github.permissions).toEqual({ contents: "read" });
  expect(azure.schedules).toEqual(github.on.schedule.map(({ cron }: { cron: string }, i: number) =>
    ({ cron, branches: { include: ["main"] }, displayName: i ? "Weekly" : "Daily", always: true })));
  expect(github.on.push.paths).toEqual(azure.trigger.paths.include);
  expect(github.on.push.paths).toContain("**/package-lock.json");
  const gh = github.jobs.coverage.steps;
  const az = azure.jobs[0].steps;
  expect(gh[0].with["persist-credentials"]).toBe(false);
  expect(az[0].persistCredentials).toBe(false);
  for (const [index, mode] of ["daily", "weekly"].entries()) {
    expect(gh[index + 1].run).toBe("spell security check " + mode);
    expect(az[index + 1].bash).toBe(gh[index + 1].run);
    expect(gh[index + 1].if).toContain((index ? "==" : "!=") + " '" + github.on.schedule[1].cron + "'");
    expect(az[index + 1].condition).toContain((index ? "eq" : "ne") + "(variables['Build.CronSchedule.DisplayName'], 'Weekly')");
  }
});

it("reports an advisory inherited through an estimated MCP tool without executing the command", async () => {
  await writeFile(join(root, ".mcp.json"), JSON.stringify({
    mcpServers: { example: { command: "npx", args: ["-y", "sample"] } },
  }));
  await publishFixture([advisory]);
  const data = JSON.parse(await readFile(feed, "utf8"));
  data.estimates = { sample: [{ name: "sample", version: "1.0.0" }, { name: "indirect", version: "1.0.0" }] };
  await writeFile(feed, JSON.stringify(data));
  expect((await run()).summary).toMatchObject({ status: "incomplete", audited: 2, tool_gaps: 1, advisories: 1 });
  const report = await evidence();
  expect(report.tools[0].status).toBe("estimated");
  expect(report.advisories[0].hits).toContainEqual(expect.objectContaining({ scope: "tool-estimate", name: "indirect" }));
  expect(fetch).not.toHaveBeenCalled();
});

it("invalidates the cache on failed refresh and treats excluded text as a gap", async () => {
  await run();
  await expect(checkSecurity(root, "daily", { home, store, feed: "" })).rejects.toThrow();
  expect((await readSecurity(root, home)).status).toBe("failed");
  await writeFile(join(root, "large.js"), " ".repeat(5_000_001));
  expect((await run("weekly")).summary).toMatchObject({ status: "incomplete", excluded: 1 });
});

it("flags missing transitive lock entries even with full feed coverage", async () => {
  const path = join(root, "package-lock.json");
  const lock = JSON.parse(await readFile(path, "utf8"));
  lock.packages["node_modules/sample"].dependencies = { absent: "^1.0.0" };
  await writeFile(path, JSON.stringify(lock));
  expect((await run()).summary).toMatchObject({ status: "failed", failed: 1, audited: 1 });
});

it("only renders the local schedule and protects its default branch", () => {
  const template = localSchedule();
  expect(template).toContain("17 4 * * * ");
  expect(template).toContain("47 5 * * 1 ");
  expect(template.match(/git symbolic-ref/g)).toHaveLength(2);
  expect(template).toContain("ARCANE_SECURITY_BRANCH:-main");
  expect(template).not.toMatch(/git (push|switch)|crontab|npm install/);
});

it("shares alert suppression across daily and weekly and protects evidence", async () => {
  await publishFixture([advisory]);
  expect((await run()).changed).toBe(1);
  expect((await run("weekly")).changed).toBe(0);
  const inspected = await inspectEvidence(root, store, home);
  expect(inspected.roots).toHaveLength(2);
  expect(inspected.roots[0].reference).toBe("weekly.json#/roots/0");
  expect(JSON.stringify(inspected)).not.toMatch(/sample|nested|indirect|TEST-01/);
  const report = await evidence("weekly");
  report.roots[0].status = "skipped";
  await writeFile(join(store, "weekly.json"), JSON.stringify(report));
  await expect(inspectEvidence(root, store, home)).rejects.toThrow();
});

it("preserves healthy root counts alongside malformed input, and blocks an uncovered peer", async () => {
  await writeFile(join(root, "nested", "package-lock.json"), "{");
  expect((await run()).summary).toMatchObject({ roots: 2, audited: 1, failed: 1 });
  expect((await inspectEvidence(root, store, home)).roots.map(item => item.status).sort()).toEqual(["audited", "failed"]);
  await writeFile(join(root, "package.json"), '{"peerDependencies":{"other":"^1"}}');
  expect((await run()).summary).toMatchObject({ status: "failed", failed: 2 });
});

it("keeps healthy startup silent and flags a newly added competing lock without discovery", async () => {
  vi.stubEnv(process.platform === "win32" ? "USERPROFILE" : "HOME", home);
  await writeFile(join(root, ".arcane.json"), JSON.stringify({
    version: "1.0.0", profile: "full", installedAt: "2026-01-01T00:00:00Z", components: [],
  }));
  expect((await run()).summary.status).toBe("checked");
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  try {
    await runStatus(root, "1.0.0");
    expect(log).not.toHaveBeenCalledWith(expect.stringMatching(/^Security:/));
    await writeFile(join(root, "nested", "yarn.lock"), "");
    await runStatus(root, "1.0.0");
    expect(log).toHaveBeenCalledWith(expect.stringMatching(/^Security: stale/));
    expect(fetch).not.toHaveBeenCalled();
  } finally {
    log.mockRestore();
  }
});

it("keeps an unpinned or pinned launcher distinct from locked checkout evidence", async () => {
  await writeFile(join(root, "mcp.json"), JSON.stringify({
    servers: { a: { command: "npx", args: ["-y", "@sample/tool"] }, b: { command: "npx", args: ["tool@1.0.0"] } },
  }));
  expect((await run()).summary).toMatchObject({ status: "incomplete", tool_gaps: 2 });
  expect((await evidence()).tools.map((t: { pinned: boolean }) => t.pinned)).toEqual([false, true]);
});

it.each([
  ["optional absent", true, undefined, {}, true],
  ["optional present incompatible", true, "2.0.0", {}, false],
  ["required absent", false, undefined, {}, false],
  ["global override", false, "2.0.0", { indirect: "^2" }, true],
  ["scoped override", false, "2.0.0", { "sample@^1": { "indirect@^1": "^2" } }, true],
  ["unrelated parent", false, "2.0.0", { "sample@^2": { indirect: "^2" } }, false],
  ["nested ancestry", false, "1.0.0", { sample: { indirect: { deeper: "^2" } } }, false],
  ["wrong selector", false, "2.0.0", { sample: { "indirect@^3": "^2" } }, false],
  ["unsatisfied override", false, "1.0.0", { indirect: "^2" }, false],
  ["unsupported override", false, "1.0.0", { indirect: "file:other" }, false],
] as const)("validates npm graph edges: %s", async (_, optional, version, overrides, ok) => {
  const manifest = { dependencies: { sample: "^1" }, overrides };
  const edge = optional
    ? { peerDependencies: { indirect: "^1" }, peerDependenciesMeta: { indirect: { optional: true } } }
    : { dependencies: { indirect: "^1" } };
  await writeFile(join(root, "package.json"), JSON.stringify(manifest));
  await writeFile(join(root, "package-lock.json"), JSON.stringify({ lockfileVersion: 3, packages: {
    "": manifest, "node_modules/sample": { version: "1.0.0", ...edge },
    ...(version ? { "node_modules/indirect": { version } } : {}),
  } }));
  expect((await run()).summary.audited).toBe(ok ? 2 : 1);
  expect(fetch).not.toHaveBeenCalled();
});

it.each([
  ["absent optional", "npm:typescript@>=7.1.0-dev.20261009.1 || >=7.1.0-beta <7.1.0-dev", true, undefined, true],
  ["absent required", "npm:indirect@^1", false, undefined, false],
  ["invalid range", "npm:indirect@bad", true, undefined, false],
  ["empty range", "npm:indirect@", true, undefined, false],
  ["invalid target", "npm:../indirect@^1", true, undefined, false],
  ["scoped target", "npm:@scope/indirect@^1", true, undefined, true],
  ["compatible", "npm:indirect@^1", true, { name: "indirect", version: "1.0.1" }, true],
  ["wrong target", "npm:indirect@^1", true, { name: "sample", version: "1.0.1" }, false],
  ["wrong version", "npm:indirect@^1", true, { name: "indirect", version: "2.0.0" }, false],
] as const)("validates aliased peers: %s", async (_, range, optional, child, ok) => {
  const lock = JSON.parse(await readFile(join(root, "package-lock.json"), "utf8"));
  Object.assign(lock.packages["node_modules/sample"], {
    peerDependencies: { "@typescript/native": range },
    peerDependenciesMeta: { "@typescript/native": { optional } },
  });
  if (child) lock.packages["node_modules/@typescript/native"] = child;
  await writeFile(join(root, "package-lock.json"), JSON.stringify(lock));
  expect((await run()).summary.audited).toBe(ok ? 2 : 1);
  expect(fetch).not.toHaveBeenCalled();
});

it("reports advisories against the installed alias target", async () => {
  const path = join(root, "package-lock.json");
  const lock = JSON.parse(await readFile(path, "utf8"));
  const owner = lock.packages["node_modules/sample"];
  owner.peerDependencies = { alias: "npm:indirect@^1" };
  owner.peerDependenciesMeta = { alias: { optional: true } };
  delete lock.packages["node_modules/sample/node_modules/indirect"];
  lock.packages["node_modules/alias"] = { name: "indirect", version: "1.0.0" };
  await writeFile(path, JSON.stringify(lock));
  await publishFixture([advisory]);
  expect((await run()).summary).toMatchObject({ audited: 2, advisories: 1 });
  expect((await evidence()).advisories[0].hits).toContainEqual(
    expect.objectContaining({ scope: "production", version: "1.0.0" }),
  );
  expect(fetch).not.toHaveBeenCalled();
});

// Encoded 1x1 black pixels, independent of the scanner implementation.
const lossy = "52494646240000005745425056503820180000003001009d012a0100010001402625a400037000fefd366800";
const lossless = "524946461a000000574542505650384c0e0000002f00000000071011fd0f4444ff03";

// A 2x1 VP8L image with a 17-byte payload and one RIFF padding byte.
const padded = "524946461e000000574542505650384c110000002f010000000750950a14a3ff8188e87f0000";

it("keeps malformed, extended and mislabeled WebP files out of the review list", async () => {
  const invalid = [
    padded.slice(0, -2).replace("1e000000", "1d000000"), padded.slice(0, -2) + "01",
    lossy.slice(0, 32), lossy + "00", lossy.replace("18000000", "16000000"),
    lossy.replace("9d012a", "000000"), lossy.replace("56503820", "56503858"),
    lossless.replace("2f00", "0000"), lossless.replace("52494646", "52494658"),
  ];
  for (const [i, hex] of invalid.entries()) {
    await writeFile(join(root, i + ".webp"), Buffer.from(hex, "hex"));
  }
  await writeFile(join(root, "wrong.jpg"), Buffer.from(lossy, "hex"));
  expect((await run("weekly")).summary.excluded).toBe(invalid.length + 1);
  expect((await evidence("weekly")).text.assets).toEqual([]);
});

it.each([
  ["webp", lossy],
  ["WEBP", lossless],
  ["webp", padded],
  ["jpg", "ffd8ffe000104a46494600ffd9"],
  ["gif", "47494638396101000100003b"],
  ["ico", "000001000100" + "00".repeat(16)],
])("requires a pinned path and bytes for each %s candidate", async (ext, hex) => {
  const bytes = Buffer.from(hex, "hex");
  const path = join(root, "asset." + ext);
  await writeFile(path, bytes);
  expect((await run("weekly")).summary.excluded).toBe(1);
  const [asset] = (await evidence("weekly")).text.assets;
  const keys = JSON.stringify([asset.fingerprint]);
  const review = join(home, "review.json");
  await writeFile(review, keys);
  const reviewDigest = createHash("sha256").update(keys).digest("hex");
  const check = () => checkSecurity(root, "weekly", { home, feed, store, review, reviewDigest });
  expect((await check()).summary.excluded).toBe(0);
  if (ext.toLowerCase() === "webp") {
    // A different valid WebP at the same path needs its own review.
    await writeFile(path, Buffer.from(hex === lossy ? lossless : lossy, "hex"));
    expect((await check()).summary.excluded).toBe(1);
    expect((await evidence("weekly")).text.assets).toMatchObject([{ reviewed: false }]);
    await writeFile(path, bytes);
  }
  await writeFile(join(root, "copy." + ext), bytes);
  expect((await check()).summary.excluded).toBe(1);
  await writeFile(path, Buffer.concat([bytes.subarray(0, -1), Buffer.of(0), bytes.subarray(-1)]));
  expect((await check()).summary.excluded).toBe(2);
  await writeFile(path, Buffer.alloc(32));
  await check();
  expect((await evidence("weekly")).text.assets).toHaveLength(1);
});

it("only clears reviewed exact content, keeps an audit trail and reopens edits", async () => {
  const review = join(home, "decisions.json");
  const demo = join(root, "nested", "example.js");
  const image = join(root, "logo.png");
  const bytes = Buffer.from("89504e470d0a1a0a00000000", "hex");
  const example = "ev" + "al(data)";
  await writeFile(demo, example);
  await writeFile(image, bytes);
  expect((await run("weekly")).summary).toMatchObject({ status: "incomplete", code: 1, excluded: 1 });
  const text = (await evidence("weekly")).text;
  const keys = JSON.stringify([text.findings[0].fingerprint, text.assets[0].fingerprint]);
  const reviewDigest = createHash("sha256").update(keys).digest("hex");
  await writeFile(review, keys);
  const rerun = () => checkSecurity(root, "weekly", { home, feed, store, review, reviewDigest });
  expect(await rerun()).toMatchObject({ reviewed: 1, reviewedAssets: 1,
    summary: { status: "checked", code: 0, excluded: 0 } });
  expect((await evidence("weekly")).text.reviewed).toEqual(text.findings);
  expect((await inspectEvidence(root, store, home)).summary.status).toBe("checked");
  await writeFile(demo, example + " ");
  expect(await rerun()).toMatchObject({ changed: 1, summary: { status: "findings", code: 1 } });
  await writeFile(image, Buffer.concat([bytes, Buffer.from("change")]));
  await writeFile(join(root, "other.png"), bytes);
  expect((await rerun()).summary).toMatchObject({ status: "incomplete", excluded: 2 });
  await writeFile(review, "[]");
  await expect(rerun()).rejects.toThrow();
  await expect(inspectEvidence(root, store, home)).rejects.toThrow();
  await writeFile(join(root, "review.json"), keys);
  await expect(checkSecurity(root, "weekly", { home, feed, store,
    review: join(root, "review.json"), reviewDigest })).rejects.toThrow();
});

it("rejects substitution of a still-fresh feed after promotion", async () => {
  const feedDigest = createHash("sha256").update(await readFile(feed)).digest("hex");
  const check = (mode: "daily" | "weekly") => checkSecurity(root, mode, { home, feed, store, feedDigest });
  expect((await check("daily")).summary.status).toBe("checked");
  await publishFixture([], 10000);
  for (const mode of ["daily", "weekly"] as const) {
    expect((await check(mode)).summary.status).toBe("failed");
  }
});

it("audits a public lock entry only when its download is the registry tarball of that name and version", async () => {
  const path = join(root, "package-lock.json");
  const original = await readFile(path, "utf8");
  const withSample = async (entry: object) => {
    const lock = JSON.parse(original);
    lock.packages["node_modules/sample"] = entry;
    await writeFile(path, JSON.stringify(lock));
    // The untouched nested root always audits: 2 means this root did too.
    return (await run()).summary.audited === 2 ? "audited" : "failed";
  };
  const registry = "https://registry.npmjs.org/";
  // The honest shapes: the canonical tarball, and a legacy entry with no source.
  expect(await withSample({ version: "1.0.0", resolved: registry + "sample/-/sample-1.0.0.tgz" })).toBe("audited");
  expect(await withSample({ version: "1.0.0" })).toBe("audited");
  // Another package's tarball, another version's tarball, and near-miss addresses.
  for (const resolved of [
    registry + "indirect/-/indirect-1.0.0.tgz",
    registry + "sample/-/sample-1.0.1.tgz",
    registry + "sample/-/sample-1.0.0.tgz?x=1",
    registry + "sample/-/sample-1.0.0.tgz#x",
    registry + "sample/../indirect/-/sample-1.0.0.tgz",
    registry + "@scope/sample/-/sample-1.0.0.tgz",
    "https://registry.npmjs.org.example.invalid/sample/-/sample-1.0.0.tgz",
  ]) {
    expect(await withSample({ version: "1.0.0", resolved }), resolved).toBe("failed");
  }
  // An entry that names another package is audited as that package, so its
  // download must be that package's tarball, not the folder's.
  expect(await withSample({ name: "indirect", version: "1.0.0", resolved: registry + "indirect/-/indirect-1.0.0.tgz" }))
    .toBe("audited");
  expect(await withSample({ name: "indirect", version: "1.0.0", resolved: registry + "sample/-/sample-1.0.0.tgz" }))
    .toBe("failed");
  expect(await withSample({ name: "../indirect", version: "1.0.0", resolved: registry + "../indirect/-/../indirect-1.0.0.tgz" }))
    .toBe("failed");
}, VERY_HEAVY_TEST_TIMEOUT);

it("accepts the registry tarball of a scoped package and rejects its unscoped twin", async () => {
  const pkg = { dependencies: { "@scope/sample": "^1.0.0" } };
  const registry = "https://registry.npmjs.org/";
  await writeFile(feed, JSON.stringify({ generated_at: new Date().toISOString(),
    packages: { "@scope/sample": { versions, advisories: [] } } }));
  const status = async (resolved: string) => {
    for (const dir of [root, join(root, "nested")]) {
      await writeFile(join(dir, "package.json"), JSON.stringify(pkg));
      await writeFile(join(dir, "package-lock.json"), JSON.stringify({ lockfileVersion: 3,
        packages: { "": pkg, "node_modules/@scope/sample": { version: "1.0.0", resolved } } }));
    }
    return (await run()).summary.audited === 2 ? "audited" : "failed";
  };
  expect(await status(registry + "@scope/sample/-/sample-1.0.0.tgz")).toBe("audited");
  expect(await status(registry + "sample/-/sample-1.0.0.tgz")).toBe("failed");
}, VERY_HEAVY_TEST_TIMEOUT);

it("requires pinned independent evidence for the exact private artifact in daily and weekly audits", async () => {
  const artifact = { version: "1.0.0", resolved: "https://packages.example.invalid/sample.tgz",
    integrity: "sha512-" + Buffer.alloc(64).toString("base64") };
  for (const folder of [root, join(root, "nested")]) {
    const path = join(folder, "package-lock.json");
    const lock = JSON.parse(await readFile(path, "utf8"));
    lock.packages["node_modules/sample"] = artifact;
    await writeFile(path, JSON.stringify(lock));
  }
  const privateFeed = join(home, "private.json");
  const proof = "Synthetic private advisory review";
  const evidenceHash = createHash("sha256").update(proof).digest("hex");
  const evidencePath = join(home, evidenceHash + ".evidence");
  await writeFile(evidencePath, proof);
  const now = new Date().toISOString();
  const row = { ...artifact, name: "sample", checked_at: now, reviewed_at: now, owner: "team",
    reviewer: "peer", verdict: "approved", complete: true, source: "register",
    evidence_sha256: evidenceHash, advisories: [] };
  async function supply(records: object[]) {
    const data = JSON.stringify({ schema: 1, records });
    await writeFile(privateFeed, data);
    return { home, feed, store, privateFeed, privateDigest: createHash("sha256").update(data).digest("hex") };
  }
  const audit = async (options: Parameters<typeof checkSecurity>[2]) =>
    (await checkSecurity(root, "daily", options)).summary;
  expect((await audit({ home, store, feed })).audited).toBe(0);
  const unrelated = { ...row, name: "elsewhere" };
  expect((await audit(await supply([unrelated]))).audited).toBe(0);
  const opts = await supply([row]);
  expect((await audit(opts)).audited).toBe(0); // public collision
  await writeFile(feed, JSON.stringify({ generated_at: now, packages: { indirect: { versions, advisories: [] } } }));
  expect((await audit(opts)).audited).toBe(2);
  expect((await evidence()).private_digest).toBe(opts.privateDigest);
  await writeFile(evidencePath, "changed");
  expect((await audit(opts)).audited).toBe(0);
  await writeFile(evidencePath, proof);
  expect((await audit({ ...opts, privateDigest: undefined })).audited).toBe(0);
  expect((await audit({ ...opts, privateDigest: "0".repeat(64) })).audited).toBe(0);
  const local = join(root, "untrusted.json");
  await writeFile(local, await readFile(privateFeed));
  expect((await audit({ ...opts, privateFeed: local })).audited).toBe(0);
  expect((await audit(await supply([row, row]))).audited).toBe(0);
  for (const delta of [{ evidence_sha256: "b".repeat(64) }, { complete: false }, { reviewer: " TEAM " }, { verdict: "pending" },
    { checked_at: new Date(Date.now() - 86400001).toISOString() }, { source: "" },
    { reviewed_at: new Date(Date.now() + 86400000).toISOString() }, { version: "1.1.0" },
    { resolved: artifact.resolved + ".other" }, { integrity: "sha512-" + Buffer.alloc(64, 1).toString("base64") },
    { advisories: null }, { advisories: [{ ...advisory, range: ">2" }] }]) {
    expect((await audit(await supply([{ ...row, ...delta }]))).audited).toBe(0);
  }
  for (const invalid of [{ id: " " }, { severity: "unknown" }, { fixed: "bad" }]) {
    const unused = { ...unrelated, advisories: [{ ...advisory, ...invalid }] };
    expect((await audit(await supply([row, unused]))).audited).toBe(0);
  }
  const withHit = await supply([{ ...row, advisories: [advisory] }]);
  const result = await checkSecurity(root, "weekly", withHit);
  expect(result.summary).toMatchObject({ audited: 2, advisories: 1 });
  expect((await evidence("weekly")).advisories[0].hits).toHaveLength(2);
  expect(fetch).not.toHaveBeenCalled();
}, VERY_HEAVY_TEST_TIMEOUT);
