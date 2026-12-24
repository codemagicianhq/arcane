import { createHash } from "node:crypto";
import { mkdir, readFile, symlink, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { checkSecurity } from "../src/modules/security-check.js";
import { launcherPath, matchesLockedTool } from "../src/modules/security-mcp.js";
import { readiness } from "../src/modules/security-readiness.js";
import { readSecurity } from "../src/modules/security.js";
import { createFixtureDir, removeFixtureDir } from "./helpers/fixture-dir.js";
import { runGit } from "./helpers/git-fixture.js";
import { VERY_HEAVY_TEST_TIMEOUT } from "./helpers/timeouts.js";

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const launcher = "tools/example/launch.mjs";
const config = ".mcp.json";
const command = { command: "node", args: [launcher, "demo"] };
const settings = JSON.stringify({ mcpServers: { sample: command } });
const source = 'throw new Error("must never execute");';
const name = "@example/server";
const bin = "example-tool";
const entry = "lib/start.js";
const version = "1.0.0";
const pkg = { dependencies: { [name]: version } };
const artifact = (id: string) => ({
  version, integrity: "sha512-" + Buffer.alloc(64).toString("base64"),
  resolved: "https://registry.npmjs.org/" + id + "/-/" + id.split("/").pop() + "-" + version + ".tgz",
});
const tool = { ...artifact(name), bin: { [bin]: entry }, dependencies: { indirect: "^1" } };
const packages = { "": pkg, ["node_modules/" + name]: tool, "node_modules/indirect": artifact("indirect") };
const lock = { lockfileVersion: 3, packages };
const binding = {
  config, server: "sample", launcher, launcherSha256: sha(source), configSha256: sha(settings),
  manifestSha256: sha(JSON.stringify(pkg)), lockSha256: sha(JSON.stringify(lock)),
};
const rule = { ...binding, package: name, bin, entry };
const policy = JSON.stringify([rule]);

let home: string;
let root: string;
let opts: { home: string; feed: string; store: string; mcpPolicy: string; mcpDigest: string };
let base: string;
const git = (...args: string[]) => runGit(root, ["-c", "user.name=Test", "-c", "user.email=test@example.invalid", ...args]);
const run = (mode: "daily" | "weekly" = "daily") => checkSecurity(root, mode, opts);
const evidence = async () => JSON.parse(await readFile(join(opts.store, "daily.json"), "utf8"));
async function mirror(include = true, vulnerable = false) {
  const clean = { versions: [version], advisories: [] };
  const advisories = vulnerable ? [{ id: "TEST-01", range: "<2", severity: "high", fixed: "2.0.0" }] : [];
  await writeFile(opts.feed, JSON.stringify({ generated_at: new Date().toISOString(),
    packages: { [name]: clean, ...(include ? { indirect: { ...clean, advisories } } : {}) } }));
}

beforeEach(async () => {
  home = await createFixtureDir("locked-tool");
  root = join(home, "repo");
  opts = { home, feed: join(home, "feed"), store: join(home, "reports"),
    mcpPolicy: join(home, "policy"), mcpDigest: sha(policy) };
  const dir = join(root, "tools/example");
  await mkdir(dir, { recursive: true });
  await mkdir(join(root, "docs"));
  await writeFile(join(root, "docs/threat-model.md"), "Example");
  git("init", "-qb", "main");
  git("add", ".");
  git("commit", "-qm", "base");
  base = git("rev-parse", "HEAD");
  await writeFile(join(root, config), settings);
  await writeFile(join(root, launcher), source);
  await writeFile(join(dir, "package.json"), JSON.stringify(pkg));
  await writeFile(join(dir, "package-lock.json"), JSON.stringify(lock));
  await writeFile(opts.mcpPolicy, policy);
  await mirror();
  vi.stubGlobal("fetch", vi.fn(() => { throw new Error("offline"); }));
});
afterEach(async () => { vi.unstubAllGlobals(); await removeFixtureDir(home); });

it("counts only a reviewed, audited root and invalidates cached evidence on launcher edits", async () => {
  const result = await run();
  expect(result.summary).toMatchObject({ status: "checked", audited: 1, tool_gaps: 0 });
  expect(JSON.stringify(result.summary)).not.toContain("example");
  expect((await evidence()).tools).toMatchObject([{ status: "audited", pinned: true }]);
  expect((await run("weekly")).summary.status).toBe("checked");
  await writeFile(join(root, launcher), source + "\n");
  expect((await readSecurity(root, home)).status).toBe("stale");
  expect((await run()).summary).toMatchObject({ status: "incomplete", tool_gaps: 1 });
  expect(fetch).not.toHaveBeenCalled();
});

it("separates structural recognition from incomplete coverage and preserves transitive findings", async () => {
  await mirror(false);
  expect((await run()).summary).toMatchObject({ failed: 1, tool_gaps: 1 });
  expect((await evidence()).tools[0].status).toBe("locked");
  await mirror(true, true);
  expect((await run()).summary).toMatchObject({ status: "findings", tool_gaps: 0, advisories: 1 });
  expect((await evidence()).advisories[0].hits).toHaveLength(1);
});

it("keeps separate gaps for unreviewed servers and rejects ambiguous server maps", async () => {
  const mixed = JSON.stringify({ mcpServers: { sample: command, other: command } });
  const updated = JSON.stringify([{ ...rule, configSha256: sha(mixed) }]);
  await writeFile(join(root, config), mixed);
  await writeFile(opts.mcpPolicy, updated);
  opts.mcpDigest = sha(updated);
  expect((await run()).summary.tool_gaps).toBe(1);
  expect((await evidence()).tools.map((t: {status: string}) => t.status)).toEqual(["audited", "unresolved"]);
  await writeFile(join(root, config), JSON.stringify({ mcpServers: {}, servers: { other: command } }));
  expect((await run()).summary.status).toBe("failed");
});

it("never accepts checkout approval or changed policy bytes", async () => {
  const { home, feed, store } = opts;
  expect((await checkSecurity(root, "daily", { home, feed, store })).summary.tool_gaps).toBe(1);
  await writeFile(opts.mcpPolicy, policy + " ");
  await expect(run()).rejects.toThrow("MCP policy changed");
  opts.mcpPolicy = join(root, "policy");
  await writeFile(opts.mcpPolicy, policy);
  await expect(run()).rejects.toThrow("Invalid MCP policy");
});

it("rejects altered commands, locks, and absent launchers even when dependencies look clean", async () => {
  const path = join(root, "tools/example/package-lock.json");
  await writeFile(path, JSON.stringify(lock) + " ");
  expect((await run()).summary.tool_gaps).toBe(1);
  await writeFile(path, JSON.stringify(lock));
  await writeFile(join(root, config), settings.replace("demo", "other"));
  expect((await run()).summary.tool_gaps).toBe(1);
  await writeFile(join(root, config), settings);
  await unlink(join(root, launcher));
  expect((await run()).summary.tool_gaps).toBe(1);
});

it.skipIf(process.platform === "win32")("refuses identical launcher bytes through a link", async () => {
  await writeFile(join(home, "outside"), source);
  await unlink(join(root, launcher));
  await symlink(join(home, "outside"), join(root, launcher));
  expect((await run()).summary.tool_gaps).toBeGreaterThan(0);
});

it("uses committed launcher bytes, binds policy changes and blocks uncovered tools", async () => {
  git("add", ".");
  git("commit", "-qm", "fixture");
  const options = { ...opts, repository: "fictional", base, head: git("rev-parse", "HEAD") };
  await writeFile(join(root, launcher), "edited");
  const result = await readiness(root, options);
  expect(result.blockers).toEqual(["review-required"]);
  await writeFile(opts.mcpPolicy, policy + "\n");
  options.mcpDigest = sha(policy + "\n");
  expect((await readiness(root, options)).binding).not.toBe(result.binding);
  await mirror(true, true);
  expect((await readiness(root, options)).blockers).toContain("blocking-advisory");
  await mirror();
  git("add", ".");
  git("commit", "-qm", "changed");
  options.head = git("rev-parse", "HEAD");
  expect((await readiness(root, options)).blockers).toContain("tool-coverage");
}, VERY_HEAVY_TEST_TIMEOUT);

it("rejects ambiguous, unpinned and unsupported launcher shapes", () => {
  for (const args of [["-e", launcher], ["../outside.mjs"], ["/absolute.mjs"], ["a/../launch.mjs"],
    ["a\\launch.mjs"], ["node_modules/a.mjs"], [launcher, 4]]) {
    expect(launcherPath({ ...command, args })).toBeUndefined();
  }
  expect(launcherPath({ ...command, env: { NODE_OPTIONS: "example" } })).toBeUndefined();
  expect(launcherPath({ ...command, cwd: "elsewhere" })).toBeUndefined();
  expect(matchesLockedTool([rule, rule], binding, pkg, lock)).toBe(false);
  expect(matchesLockedTool([rule], binding, { dependencies: { [name]: "^1" } }, lock)).toBe(false);
  for (const patch of [{ version: "2.0.0" }, { link: true }, { integrity: "" }, { name: "other" },
    { resolved: "https://example.invalid/other.tgz" }, { bin: { [bin]: "../start.js" } }]) {
    expect(matchesLockedTool([rule], binding, pkg, { ...lock,
      packages: { ...packages, ["node_modules/" + name]: { ...tool, ...patch } } })).toBe(false);
  }
});
