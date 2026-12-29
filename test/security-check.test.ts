import { VERY_HEAVY_TEST_TIMEOUT } from "./helpers/timeouts.js";
import { createHash } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { mkdir, readFile, readdir, realpath, rename, rmdir, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parse } from "yaml";
import { createFixtureDir, removeFixtureDir } from "./helpers/fixture-dir.js";
import { compileStateSchema, minimalDocument } from "./helpers/state-schema.js";
import { runStatus } from '../src/commands/status.js';
import { checkSecurity, inspectEvidence } from "../src/modules/security-check.js";
import { localSchedule, securityTemplate } from "../src/modules/security-template.js";
import { readSecurity, refreshInventory, securityLine } from "../src/modules/security.js";
import { runGit } from "./helpers/git-fixture.js";

const baselineFault = vi.hoisted(() => ({ enabled: false, writes: 0 }));
vi.mock("node:fs/promises", async importOriginal => {
  const actual = await importOriginal<typeof import("node:fs/promises")>();
  return { ...actual, async writeFile(...args: Parameters<typeof actual.writeFile>) {
    if (baselineFault.enabled && String(args[0]).includes("notifications.json.")) {
      baselineFault.writes++;
      if (baselineFault.writes === 2) throw new Error("synthetic baseline publication failure");
    }
    return actual.writeFile(...args);
  } };
});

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
  baselineFault.enabled = false; baselineFault.writes = 0;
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

it("does not let a clean daily audit hide unresolved or incomplete weekly coverage", async () => {
  const file = join(root, "nested", "demo.js");
  await writeFile(file, "eval(input)");
  expect((await run("weekly")).summary).toMatchObject({ status: "findings", code: 1 });
  expect((await run()).summary).toMatchObject({ status: "incomplete", weekly_pending: true, weekly_findings: { advisories: 0, code: 1, secrets: 0 } });
  await refreshInventory(root, home);
  const daily = await run();
  expect(daily.summary.weekly_findings).toEqual({ advisories: 0, code: 1, secrets: 0 });
  expect(securityLine(daily.summary)).toContain("last weekly: 0 advisories, 1 code flags, 0 secret flags");
  expect(await evidence()).toMatchObject({ status: "incomplete", weekly_pending: true });
  await writeFile(file, "// fixed");
  expect((await run()).summary).toMatchObject({ status: "stale", weekly_pending: true });
  expect((await run("weekly")).summary.status).toBe("checked");
  expect((await run()).summary.status).toBe("checked");
  await writeFile(join(root, "large.js"), " ".repeat(5_000_001));
  expect((await run("weekly")).summary.status).toBe("stale");
  expect((await run()).summary).toMatchObject({ status: "stale", weekly_pending: true });
  expect(securityLine((await run()).summary)).toContain("weekly review pending");
  const validate = await compileStateSchema();
  expect(validate({ ...minimalDocument(), security: (await run()).summary })).toEqual([]);
});

it("retains weekly code flags independently of the notification baseline", async () => {
  await writeFile(join(root, "sample.js"), "eval(input)");
  expect((await run("weekly")).summary.weekly_findings?.code).toBe(1);
  await unlink(join(store, "notifications.json"));
  expect((await refreshInventory(root,home)).weekly_findings?.code).toBe(1);
  for (let i = 0; i < 2; i++) {
    expect((await run()).summary).toMatchObject({ status: "incomplete", weekly_pending: true, weekly_findings: { code: 1 } });
  }
});

it("keeps a failed weekly attempt visible after a subsequent daily audit", async () => {
  await run("weekly");
  await expect(checkSecurity(root, "weekly", { home, store, feed: "" })).rejects.toThrow();
  const cacheName = createHash("sha256").update(await realpath(root)).digest("hex") + ".json.weekly-pending";
  const localIds = await readdir(join(home, ".cache", "arcane", "security", cacheName));
  const sharedIds = (await readdir(store)).filter(name => name.startsWith(".weekly-pending-")).map(name => name.slice(".weekly-pending-".length));
  expect(localIds).toHaveLength(1);
  expect(sharedIds).toEqual(localIds);
  expect((await run()).summary).toMatchObject({ status: "incomplete", weekly_pending: true });
  expect((await run("weekly")).summary.status).toBe("incomplete");
  expect((await run()).summary.status).toBe("incomplete");
});

it("marks a weekly source scan stale after an in-place edit, including after a daily check", async () => {
  const file = join(root, "nested", "app.js");
  await writeFile(file, "// safe a");
  expect((await run("weekly")).summary.status).toBe("checked");
  await writeFile(file, "// safe b");
  expect((await readSecurity(root, home)).status).toBe("stale");
  expect((await refreshInventory(root, home)).status).toBe("incomplete");
  expect((await run()).summary.status).toBe("stale");
  expect((await run("weekly")).summary.status).toBe("checked");
});

it("does not hide a new source file by refreshing daily directory stamps", async () => {
  expect((await run("weekly")).summary.status).toBe("checked");
  await writeFile(join(root, "nested", "new.js"), "eval(input)");
  expect((await run()).summary.status).toBe("stale");
  expect((await run("weekly")).summary).toMatchObject({ status: "findings", code: 1 });
});

it("does not renew an old weekly source scan when the daily check runs", async () => {
  expect((await run("weekly")).summary.status).toBe("checked");
  const name = createHash("sha256").update(await realpath(root)).digest("hex") + ".json";
  const file = join(home, ".cache", "arcane", "security", name);
  const payload = JSON.parse(await readFile(file, "utf8"));
  delete payload.checksum;
  payload.audit.source_checked_at = new Date(Date.now() - 8 * 86_400_000).toISOString();
  const checksum = createHash("sha256").update(JSON.stringify(payload)).digest("hex");
  await writeFile(file, JSON.stringify({ ...payload, checksum }));
  expect((await run()).summary.status).toBe("stale");
});

it("does not reuse weekly coverage after switching branch or advancing HEAD", async () => {
  expect((await run("weekly")).summary.status).toBe("checked");
  runGit(root, ["switch", "-c", "topic"]);
  expect((await run()).summary.status).toBe("stale");
  expect((await run("weekly")).summary.status).toBe("checked");
  runGit(root, ["-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "--allow-empty", "-m", "advance"]);
  expect((await run()).summary.status).toBe("stale");
});

it("retains the last complete weekly findings through partial and failed checks", async () => {
  await writeFile(join(root, "nested", "app.js"), "eval(input)");
  expect((await run("weekly")).summary.weekly_findings).toMatchObject({ code: 1 });
  await writeFile(join(root, "large.js"), " ".repeat(5_000_001));
  const partial = await run("weekly");
  expect(partial.summary.weekly_findings).toMatchObject({ code: 1 });
  await expect(checkSecurity(root, "weekly", { home, store, feed: "" })).rejects.toThrow();
  expect(await readSecurity(root, home)).toMatchObject({ status: "failed", weekly_findings: { code: 1 } });
  expect((await run()).summary.weekly_findings).toMatchObject({ code: 1 });
});

it("retains partial weekly findings separately until a complete weekly scan", async () => {
  await writeFile(join(root, "nested", "partial.js"), "eval(input)");
  await writeFile(join(root, "large.js"), " ".repeat(5_000_001));
  const partial = await run("weekly");
  expect(partial.summary).toMatchObject({ status: "incomplete", partial_weekly_observations: { advisories: 0, code: 1, secrets: 0 } });
  expect(await refreshInventory(root,home)).toMatchObject({weekly_pending:true, partial_weekly_observations:{code:1}});
  expect((await run()).summary).toMatchObject({ status: "incomplete", partial_weekly_observations: { code: 1 } });
  expect(await refreshInventory(root, home)).toMatchObject({weekly_pending:true, partial_weekly_observations:{code:1}});
  expect((await run()).summary.partial_weekly_observations).toMatchObject({ code: 1 });
  await run("weekly"); // Repeated partial scans must not double count.
  expect((await run()).summary.partial_weekly_observations).toMatchObject({ code: 1 });
  await writeFile(join(root, "nested", "second.js"), "eval(input)");
  await run("weekly");
  expect((await run()).summary.partial_weekly_observations).toMatchObject({ code: 2 });
  await expect(checkSecurity(root, "weekly", { home, store, feed: "" })).rejects.toThrow();
  expect(await readSecurity(root, home)).toMatchObject({ status: "failed", partial_weekly_observations: { code: 2 } });
  const daily = await run();
  const validate = await compileStateSchema();
  expect(validate({ ...minimalDocument(), security: daily.summary })).toEqual([]);
  expect(securityLine(daily.summary)).toContain("retained partial weekly observations: 0 advisories, 2 code flags, 0 secret flags");
  await unlink(join(root, "large.js"));
  const complete = await run("weekly");
  expect(complete.summary).toMatchObject({ weekly_findings: { code: 2 } });
  expect(complete.summary.partial_weekly_observations).toBeUndefined();
});

it("retains findings if a complete scan fails while publishing its baseline", async () => {
  await writeFile(join(root, "nested", "finding.js"), "eval(input)");
  baselineFault.enabled = true;
  await expect(run("weekly")).rejects.toThrow("synthetic baseline publication failure");
  baselineFault.enabled = false;
  expect(await readSecurity(root, home)).toMatchObject({ status: "failed", partial_weekly_observations: { code: 1 } });
  expect((await run()).summary).toMatchObject({ status: "incomplete", partial_weekly_observations: { code: 1 } });
});

it("persists partial observations before a later scan write fails", async () => {
  const key = "code:" + "a".repeat(64);
  await expect(refreshInventory(root, home, async (_inventory, _revision, _previous, retainPartial) => {
    await retainPartial([key]);
    throw new Error("simulated later write failure");
  }, undefined, true)).rejects.toThrow("simulated later write failure");
  expect(await readSecurity(root, home)).toMatchObject({ status: "failed", partial_weekly_observations: { code: 1 } });
  await refreshInventory(root, home);
  expect((await run()).summary).toMatchObject({ status: "incomplete", partial_weekly_observations: { code: 1 } });
});

it("does not turn a legacy weekly cache without source provenance green", async () => {
  await writeFile(join(root, "nested", "old.js"), "eval(input)");
  expect((await run("weekly")).summary.status).toBe("findings");
  const name = createHash("sha256").update(await realpath(root)).digest("hex") + ".json";
  const file = join(home, ".cache", "arcane", "security", name);
  const payload = JSON.parse(await readFile(file, "utf8"));
  delete payload.checksum;
  delete payload.audit.weekly_findings;
  delete payload.audit.source_inputs;
  delete payload.audit.source_directories;
  delete payload.audit.source_checked_at;
  delete payload.audit.source_revision;
  const checksum = createHash("sha256").update(JSON.stringify(payload)).digest("hex");
  await writeFile(file, JSON.stringify({ ...payload, checksum }));
  await writeFile(join(root, "nested", "new.js"), "eval(input)");
  expect((await refreshInventory(root, home)).status).toBe("incomplete");
  expect((await run()).summary).toMatchObject({ status: "incomplete", weekly_pending: true, weekly_findings: { advisories: 0, code: 1, secrets: 0 } });
});

it("retains a weekly failure before inventory when Git has no revision", async () => {
  await run("weekly");
  const before = await readFile(join(store, "weekly.json"), "utf8");
  runGit(root, ["symbolic-ref", "HEAD", "refs/heads/unborn"]);
  await expect(run("weekly")).rejects.toThrow();
  runGit(root, ["symbolic-ref", "HEAD", "refs/heads/main"]);
  expect(await readFile(join(store, "weekly.json"), "utf8")).toBe(before);
  expect((await run()).summary).toMatchObject({ status: "incomplete", weekly_pending: true });
  expect((await run("weekly")).summary.status).toBe("incomplete");
});

it("retains a weekly failure when the store is unavailable, even across inventory", async () => {
  await run("weekly");
  const saved = join(home, "saved-store");
  await rename(store, saved);
  await writeFile(store, "unavailable");
  await expect(run("weekly")).rejects.toThrow();
  await unlink(store);
  await rename(saved, store);
  await refreshInventory(root, home);
  expect((await run()).summary).toMatchObject({ status: "incomplete", weekly_pending: true });
  expect((await run("weekly")).summary.status).toBe("incomplete");
});

it("records a failed weekly attempt in the cache if both marker paths are unavailable", async () => {
  await run("weekly");
  const cacheName = createHash("sha256").update(await realpath(root)).digest("hex") + ".json.weekly-pending";
  const pending = join(home, ".cache", "arcane", "security", cacheName);
  await rmdir(pending);
  await writeFile(pending, "unavailable");
  const saved = join(home, "saved-store");
  await rename(store, saved);
  await writeFile(store, "unavailable");
  await expect(run("weekly")).rejects.toThrow();
  await unlink(pending); await mkdir(pending);
  await unlink(store); await rename(saved, store);
  expect((await run()).summary).toMatchObject({ status: "incomplete", weekly_pending: true });
});

it("records a weekly failure in the store if its local home is unavailable", async () => {
  await run("weekly");
  const brokenHome = join(home, "unavailable-home");
  await writeFile(brokenHome, "not a directory");
  await expect(checkSecurity(root, "weekly", { home: brokenHome, feed, store })).rejects.toThrow();
  expect((await run()).summary).toMatchObject({ status: "incomplete", weekly_pending: true });
  expect((await run("weekly")).summary.status).toBe("incomplete");
});

it("reads a cached summary without accessing the protected store", async () => {
  await run("weekly");
  expect((await run()).summary.status).toBe("checked");
  const saved = join(home, "offline-store");
  await rename(store, saved);
  expect((await readSecurity(root, home)).status).toBe("checked");
  await rename(saved, store);
});

it("refuses concurrent checks without replacing evidence or the baseline", async () => {
  await run("weekly");
  const beforeEvidence = await readFile(join(store, "weekly.json"), "utf8");
  const beforeBaseline = await readFile(join(store, "notifications.json"), "utf8");
  const lock = join(store, ".security-check.lock");
  await mkdir(lock);
  await expect(run("daily")).rejects.toMatchObject({ name: "SecurityCheckBusyError" });
  await expect(run("weekly")).rejects.toMatchObject({ name: "SecurityCheckBusyError" });
  expect(await readFile(join(store, "weekly.json"), "utf8")).toBe(beforeEvidence);
  expect(await readFile(join(store, "notifications.json"), "utf8")).toBe(beforeBaseline);
  await rmdir(lock);
  expect((await run()).summary).toMatchObject({ status: "incomplete", weekly_pending: true });
  expect((await run("weekly")).summary.status).toBe("incomplete");
});

it("shows a refused weekly attempt even after a daily result was already cached", async () => {
  await run("weekly");
  expect((await run()).summary.status).toBe("checked");
  const lock = join(store, ".security-check.lock");
  await mkdir(lock);
  await expect(run("weekly")).rejects.toMatchObject({ name: "SecurityCheckBusyError" });
  expect((await readSecurity(root, home))).toMatchObject({ status: "incomplete", weekly_pending: true });
  await rmdir(lock);
  expect((await run()).summary).toMatchObject({ status: "incomplete", weekly_pending: true });
  expect((await run("weekly")).summary.status).toBe("incomplete");
});

it("serializes overlapping daily and weekly checks against one store", async () => {
  await run("weekly");
  const [daily, weekly] = await Promise.allSettled([run("daily"), run("weekly")]);
  expect([daily, weekly].filter(result => result.status === "fulfilled")).toHaveLength(1);
  const refused = [daily, weekly].find(result => result.status === "rejected");
  expect(refused).toMatchObject({ status: "rejected", reason: { name: "SecurityCheckBusyError" } });
  if (weekly.status === "rejected") {
    expect(await readSecurity(root, home)).toMatchObject({ status: "incomplete", weekly_pending: true });
  } else {
    expect(weekly.value.summary.status).toBe("checked");
  }
});

it("does not clear a refused concurrent weekly attempt when another weekly run succeeds", async () => {
  await run("weekly");
  const results = await Promise.allSettled([run("weekly"), run("weekly")]);
  expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
  expect(results.find(result => result.status === "rejected")).toMatchObject({ reason: { name: "SecurityCheckBusyError" } });
  expect(await readSecurity(root, home)).toMatchObject({ status: "incomplete", weekly_pending: true });
  expect((await run()).summary).toMatchObject({ status: "incomplete", weekly_pending: true });
  expect((await run("weekly")).summary.status).toBe("incomplete");
});

it("preserves the last protected report when a feed path is invalid", async () => {
  await run("weekly");
  const before = await readFile(join(store, "weekly.json"), "utf8");
  await expect(checkSecurity(root, "weekly", { home, store, feed: "" })).rejects.toThrow();
  expect(await readFile(join(store, "weekly.json"), "utf8")).toBe(before);
  expect((await run()).summary).toMatchObject({ status: "incomplete", weekly_pending: true });
});

it("retains prior alerts across an expired feed and detects new findings after recovery", async () => {
  const sink: number[] = [];
  const capture = async () => { const result = await run(); sink.push(result.changed); return result; };
  await publishFixture([advisory]);
  expect((await capture()).summary.status).toBe("findings");
  await publishFixture([], 86_400_000);
  expect((await capture()).summary.status).toBe("failed");
  await publishFixture([advisory]);
  expect((await capture()).summary.status).toBe("findings");
  await publishFixture([{ ...advisory, severity: "critical" }]);
  expect((await capture()).summary.status).toBe("findings");
  expect(sink).toEqual([1, 0, 0, 1]);
});

it("keeps separate checkout coverage, detects missed checks and allows a runner to retry rejected delivery", async () => {
  const separate = join(root, "nested");
  runGit(separate, ["init", "-b", "main"]);
  runGit(separate, ["-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "--allow-empty", "-m", "fixture"]);
  const second = () => checkSecurity(separate, "daily", {home, feed, store: join(home, "second")});
  expect((await readSecurity(separate, home)).status).toBe("missing");
  expect((await run()).summary.audited).toBe(2);
  expect((await second()).summary.audited).toBe(1);
  await publishFixture([advisory]);
  expect((await second()).changed).toBe(1);
  expect((await readSecurity(root, home)).status).toBe("checked");
  // The job wrapper must retain failed deliveries independently of the CLI baseline.
  const pending = new Set<string>();
  const sink: boolean[] = [];
  for (const acknowledge of [false, true, true]) {
    const result = await run();
    expect(result.changed).toBe(sink.length === 0 ? 1 : 0);
    for (const id of (await evidence()).changes) pending.add(id);
    for (const id of pending) {
      sink.push(acknowledge);
      if (acknowledge) pending.delete(id);
    }
  }
  expect(sink).toEqual([false, true]);
  expect(pending.size).toBe(0);
  const tomorrow = new Date(Date.now() + 86_400_000);
  expect((await readSecurity(root, home, tomorrow)).status).toBe("stale");
  expect((await readSecurity(separate, home, tomorrow)).status).toBe("stale");
  await publishFixture();
  expect((await second()).summary.status).toBe("checked");
  expect((await readSecurity(root, home)).status).toBe("findings");
  expect(fetch).not.toHaveBeenCalled();
}, VERY_HEAVY_TEST_TIMEOUT);

it("renders equivalent read-only provider schedules and dependency path triggers", () => {
  const github = parse(securityTemplate("github"));
  const azure = parse(securityTemplate("azure"));
  expect(github.jobs.coverage.env).toEqual({
    ARCANE_SECURITY_CI_REF: "${{ github.ref }}", ARCANE_SECURITY_CI_REVISION: "${{ github.sha }}",
  });
  expect(azure.jobs[0].variables).toEqual({
    ARCANE_SECURITY_CI_REF: "$(Build.SourceBranch)", ARCANE_SECURITY_CI_REVISION: "$(Build.SourceVersion)",
  });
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
    summary: { status: "incomplete", code: 0, excluded: 0 } });
  expect((await evidence("weekly")).text.reviewed).toEqual(text.findings);
  expect((await inspectEvidence(root, store, home)).summary.status).toBe("incomplete");
  await writeFile(demo, example + " ");
  expect(await rerun()).toMatchObject({ changed: 1, summary: { status: "incomplete", code: 1 } });
  await writeFile(image, Buffer.concat([bytes, Buffer.from("change")]));
  await writeFile(join(root, "other.png"), bytes);
  expect((await rerun()).summary).toMatchObject({ status: "stale", excluded: 2 });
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
