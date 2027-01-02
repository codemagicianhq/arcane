import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { execFile } from "node:child_process";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { createFixtureDir, removeFixtureDir } from "./helpers/fixture-dir.js";
import { HEAVY_TEST_TIMEOUT, VERY_HEAVY_TEST_TIMEOUT } from "./helpers/timeouts.js";
import { runGit } from "./helpers/git-fixture.js";
import { BUILT_CLI_SKIP_REASON, resolveBuiltCli } from "./helpers/resolve-cli.js";
import { notSetUp, readiness, type ReadinessOptions } from "../src/modules/security-readiness.js";

const CLI = resolveBuiltCli();
if (!CLI) console.warn(`[security-not-set-up.test.ts] ${BUILT_CLI_SKIP_REASON}`);
const job = "steps:\n  - run: spell security readiness --base a --head b\n";
const required = JSON.stringify({ security: { readiness: "required" } });
const noPackages = JSON.stringify({ security: { readiness: "required", packages: "none" } });

let dir: string;
let root: string;
let base: string;

async function git(...args: string[]) {
  if (args[0] === "init") return runGit(root, args);
  return runGit(root, ["-c", "user.name=Test", "-c", "user.email=test@example.invalid", ...args]);
}
async function commit(files: Record<string, string>, removed: string[] = []) {
  for (const [file, data] of Object.entries(files)) {
    await mkdir(dirname(join(root, file)), { recursive: true });
    await writeFile(join(root, file), data);
  }
  for (const file of removed) await git("rm", "-q", file);
  await git("add", "-A");
  await git("commit", "-qm", "fixture");
  return git("rev-parse", "HEAD");
}
/** Starts the target branch from `files`, then a topic branch. */
async function start(files: Record<string, string> = {}) {
  base = await commit({ "README.md": "Example", ...files });
  await git("switch", "-qc", "topic");
}
const unset = (head: string, env: NodeJS.ProcessEnv = {}) => notSetUp(root, { base, head }, env);

beforeEach(async () => {
  dir = await createFixtureDir("not-set-up");
  root = join(dir, "repo");
  await mkdir(root);
  await git("init", "-qb", "main");
});
afterEach(async () => { await removeFixtureDir(dir); });

describe("a project that never configured the check", () => {
  it("is not set up, with or without packages and an ordinary .arcane.json", async () => {
    await start({ ".arcane.json": '{"version":"1.0.0","security":{"threat_model":"docs/threat-model.md"}}' });
    expect(await unset(await commit({ "note.md": "Run spell security readiness here" }))).toBe(true);
    expect(await unset(await commit({ "package.json": "{}", "package-lock.json": '{"lockfileVersion":3}' }))).toBe(true);
    // Jobs that only mention security checks are not this check.
    for (const run of ["npm run security check", "codespell security docs", "echo arcane security notes", "make security-check-daily"]) {
      expect(await unset(await commit({ "ci.yml": "pool: arcane-security\nsteps:\n  - run: " + run })), run).toBe(true);
    }
  }, HEAVY_TEST_TIMEOUT);
});

describe("anything that shows the check is configured", () => {
  it("counts every setting, even an empty or partial one, and every CI merge check", async () => {
    await start();
    const head = await commit({ "note.md": "Example" });
    expect(await unset(head, { PATH: "x" })).toBe(true);
    for (const env of [{ ARCANE_SECURITY_FEED: "" }, { ARCANE_SECURITY_REPOSITORY: "1" },
      { ARCANE_SECURITY_STORE: "/x" }, { arcane_security_feed: "/x" }]) {
      expect(await unset(head, env as NodeJS.ProcessEnv)).toBe(false);
    }
    expect(await notSetUp(root, { base, head, mergeCheckout: true }, {})).toBe(false);
  }, HEAVY_TEST_TIMEOUT);

  it("counts a declaration on either side, so a PR cannot drop it", async () => {
    await start();
    expect(await unset(await commit({ ".arcane.json": required }))).toBe(false);
    base = await git("rev-parse", "HEAD");
    expect(await unset(await commit({}, [".arcane.json"]))).toBe(false);
  }, HEAVY_TEST_TIMEOUT);

  it("fails closed on misspelled, malformed and unreadable input", async () => {
    await start();
    for (const text of ['{"security":{"readiness":"requird"}}', '{"security":{"packages":"none"}}',
      '{"security":"required"}', '{"security":["readiness"]}', "[]", "{"]) {
      expect(await unset(await commit({ ".arcane.json": text })), text).toBe(false);
    }
    const head = await commit({ ".arcane.json": "{}" });
    expect(await unset(head)).toBe(true);
    expect(await notSetUp(root, { base: "0".repeat(40), head }, {})).toBe(false);
    expect(await notSetUp(root, { base: "main", head }, {})).toBe(false);
    expect(await notSetUp(dir, { base, head }, {})).toBe(false);
  }, HEAVY_TEST_TIMEOUT);

  it("counts a committed pipeline on either side, from any folder", async () => {
    await start();
    expect(await unset(await commit({ ".github/workflows/pr.yml": job }))).toBe(false);
    base = await git("rev-parse", "HEAD");
    const head = await commit({ "docs/note.md": "Example" }, [".github/workflows/pr.yml"]);
    expect(await unset(head)).toBe(false);
    // Neither lookup may depend on the folder the command runs in.
    expect(await notSetUp(join(root, "docs"), { base, head }, {})).toBe(false);
  }, VERY_HEAVY_TEST_TIMEOUT);

  it("recognizes the usual ways to call the command in a pipeline", async () => {
    await start();
    for (const text of [
      "- bash: arcane security check daily",
      "- run: npx --yes arcane-cli@1.35.0 security readiness",
      "- run: npm exec --yes arcane-cli@1.35.0 -- security readiness",
      "- run: \"$HOME/.arcane/bin/spell\" security check $MODE",
      "- run: spell.cmd security evidence",
      "- run: node /opt/arcane/dist/index.js security readiness",
      "- run: \"$ARCANE_CLI\" security check daily",
      "command: [\"spell\", \"security\", \"check\", \"daily\"]",
      "args:\n  - security\n  - readiness",
      "- run: |\n    spell \\\n      security readiness",
      "- run: npm run gate\n  env:\n    ARCANE_SECURITY_FEED: /srv/feed.json",
    ]) {
      expect(await unset(await commit({ "ci/AZURE.YAML": text })), text).toBe(false);
    }
    expect(await unset(await commit({ Jenkinsfile: "sh 'spell security check daily'" }, ["ci/AZURE.YAML"]))).toBe(false);
  }, VERY_HEAVY_TEST_TIMEOUT);

  it("counts a pipeline it cannot read, as in a partial clone", async () => {
    await start({ "ci.yml": job });
    const head = await commit({ "note.md": "Example" }, ["ci.yml"]);
    const id = await git("rev-parse", base + ":ci.yml");
    const object = join(root, ".git", "objects", id.slice(0, 2), id.slice(2));
    await rename(object, join(dir, "hidden"));
    expect(await unset(head)).toBe(false);
  }, HEAVY_TEST_TIMEOUT);

  it("also looks at the checkout when the caller passes outdated commits", async () => {
    await start();
    const old = await commit({ "note.md": "Example" });
    await commit({ ".arcane.json": required });
    expect(await unset(old)).toBe(false);
    const tree = await git("rev-parse", old + "^{tree}");
    await git("switch", "-q", "--detach", old);
    expect(await unset(old)).toBe(true);
    expect(await unset(tree)).toBe(false);
  }, HEAVY_TEST_TIMEOUT);

  it("reads Arcane's own marker only from a self-hosted source checkout", async () => {
    await start();
    const marker = "src/assets/.arcane.json";
    const security = { readiness: "required" };
    expect(await unset(await commit({ [marker]: JSON.stringify({ security }) }))).toBe(true);
    expect(await unset(await commit({
      [marker]: JSON.stringify({ selfHosted: true, tracking_mode: "internal", security }),
    }))).toBe(false);
    // This repository uses the check, so it must keep declaring it, with its own threat model,
    // the catalog the feed workflow reads and the paths that define its CI (ARC-071).
    expect(JSON.parse(await readFile(marker, "utf8")).security).toEqual({
      ...security, threat_model: ".arcane/governance/threat-model.md", feed_catalog: "docs/security/feed-catalog.json",
      ci_definition: [".github/**", ".husky/**", "scripts/**", "package.json#scripts", "vitest.config.ts", "eslint.config.js",
        "tsconfig*.json", "tsup.config.ts"],
    });
  }, HEAVY_TEST_TIMEOUT);
});

describe("a configured repository without packages", () => {
  let opts: ReadinessOptions;
  async function check(head: string) {
    return readiness(root, { ...opts, base, head });
  }
  beforeEach(async () => {
    await mkdir(join(dir, "reviews"));
    opts = { base: "", head: "", branch: "topic", repository: "fixture", store: join(dir, "store"),
      reviews: join(dir, "reviews"), feed: join(dir, "feed.json") };
    await writeFile(opts.feed, JSON.stringify({ generated_at: new Date().toISOString(), packages: {} }));
  });

  it("passes only when the target commit declares it", async () => {
    await start({ "docs/threat-model.md": "Synthetic model" });
    const plain = await check(await commit({ "note.md": "Example" }));
    expect(plain).toMatchObject({ ready: false, blockers: ["missing-root-coverage"] });
    expect(plain).not.toHaveProperty("packages");
    // A PR cannot exempt itself.
    const head = await commit({ ".arcane.json": noPackages });
    expect((await check(head)).blockers).toContain("missing-root-coverage");
    base = head;
    expect(await check(await commit({ "note.md": "Changed" }))).toMatchObject({
      ready: true, blockers: [], packages: "none-declared",
    });
    // Dropping it in the PR leaves the target's declaration in force for that PR, under full review.
    expect((await check(await commit({ ".arcane.json": required }))).blockers).toEqual(["review-required"]);
  }, VERY_HEAVY_TEST_TIMEOUT);

  it("keeps every other block", async () => {
    await start({ "docs/threat-model.md": "Synthetic model", ".arcane.json": noPackages });
    expect((await check(await commit({ "note.md": 'password = "' + "synthetic-value-only" + '"' }))).blockers).toContain("secret");
    base = await git("rev-parse", "HEAD");
    expect((await check(await commit({ "routes.md": "fetch(input)" }))).blockers).toEqual(["review-required"]);
    base = await git("rev-parse", "HEAD");
    const head = await commit({ "note.md": "Example" });
    expect((await check(head)).ready).toBe(true);
    await writeFile(opts.feed, JSON.stringify({ generated_at: "2000-01-01T00:00:00Z", packages: {} }));
    expect((await check(head)).blockers).toEqual(["missing-or-stale-feed"]);
    opts.feed = join(dir, "absent.json");
    expect((await check(head)).blockers).toEqual(["missing-or-stale-feed"]);
  }, VERY_HEAVY_TEST_TIMEOUT);

  it("ignores documents about package files and voids the declaration for submodules", async () => {
    await start({ "docs/threat-model.md": "Synthetic model", ".arcane.json": noPackages });
    expect((await check(await commit({ "docs/dockerfile.md": "Guide", "docs/requirements.md": "Guide" }))).ready).toBe(true);
    await git("update-index", "--add", "--cacheinfo", "160000," + base + ",vendor");
    await git("commit", "-qm", "submodule");
    expect((await check(await git("rev-parse", "HEAD"))).blockers).toContain("missing-root-coverage");
  }, HEAVY_TEST_TIMEOUT);

  it("treats an unreadable declaration on the target as none, with the full result", async () => {
    await start({ "docs/threat-model.md": "Synthetic model", ".arcane.json": "{" });
    const result = await check(await commit({ ".arcane.json": "{}" }));
    expect(result.blockers).toContain("missing-root-coverage");
    expect(result.binding).toMatch(/^[0-9a-f]{64}$/);
  }, HEAVY_TEST_TIMEOUT);

  it("stops applying once a package file appears", async () => {
    await start({ "docs/threat-model.md": "Synthetic model", ".arcane.json": noPackages });
    let previous: string[] = [];
    for (const file of ["requirements/base.txt", "dev-requirements.in", "uv.lock", "package.yaml", "go.sum", "app/App.csproj",
      "Gemfile", "Dockerfile.dev", "gradle/libs.versions.toml"]) {
      expect((await check(await commit({ [file]: "x" }, previous))).blockers, file).toContain("missing-root-coverage");
      previous = [file];
    }
    // An unlocked Node project is audited as usual, declaration or not.
    expect((await check(await commit({ "package.json": "{}" }, previous))).blockers).toContain("unlocked");
    // A lock without its manifest is a failed input, never an empty repository.
    expect((await check(await commit({ "package-lock.json": "{}" }, ["package.json"]))).blockers).toContain("failed-audit");
  }, VERY_HEAVY_TEST_TIMEOUT);
});

it("evaluates the whole repository from any folder", async () => {
  const opts = { branch: "topic", repository: "fixture", store: join(dir, "store"), feed: join(dir, "feed.json") };
  await writeFile(opts.feed, JSON.stringify({ generated_at: new Date().toISOString(), packages: {} }));
  const locked = { "package.json": "{}", "package-lock.json": '{"lockfileVersion":3,"packages":{"":{}}}' };
  await start({ ...locked, "docs/threat-model.md": "Synthetic model", "app/docs/threat-model.md": "Synthetic model",
    "app/package.json": locked["package.json"], "app/package-lock.json": locked["package-lock.json"] });
  const head = await commit({ "leak.js": 'const password = "' + "synthetic-value-only" + '"' });
  const top = await readiness(root, { ...opts, base, head });
  const nested = await readiness(join(root, "app"), { ...opts, base, head });
  expect(top.blockers).toContain("secret");
  expect(top.roots).toHaveLength(2);
  expect(nested).toMatchObject({ ready: false, binding: top.binding, blockers: top.blockers });
}, HEAVY_TEST_TIMEOUT);

describe.skipIf(!CLI)("spell security readiness", () => {
  function run(head: string, settings: Record<string, string> = {}) {
    const env: NodeJS.ProcessEnv = { ...process.env };
    for (const key of Object.keys(env)) if (/^(GIT|ARCANE_SECURITY)_/.test(key)) delete env[key];
    return new Promise<{ code: number; result: Record<string, unknown> }>((resolve) => {
      execFile(process.execPath, [CLI!, "security", "readiness", "--base", base, "--head", head, "--branch", "topic"],
        { cwd: root, env: { ...env, ...settings } }, (error, stdout) => {
          resolve({ code: error ? Number(error.code) : 0, result: JSON.parse(stdout) });
        });
    });
  }

  it("exits 3 when not set up, 1 when configured and blocked, and 0 when ready", async () => {
    await start({ "docs/threat-model.md": "Synthetic model", "package.json": "{}",
      "package-lock.json": '{"lockfileVersion":3,"packages":{"":{}}}' });
    const head = await commit({ "note.md": "Example" });
    const bare = await run(head);
    expect(bare.code).toBe(3);
    expect(bare.result).toMatchObject({ ready: false, status: "not-set-up", blockers: ["not-set-up"] });
    const old = { ready: false, blockers: ["invalid-revision-or-unavailable-evidence"] };
    expect(await run(head, { ARCANE_SECURITY_REPOSITORY: "1" })).toEqual({ code: 1, result: old });
    const settings = { ARCANE_SECURITY_REPOSITORY: "1", ARCANE_SECURITY_STORE: join(dir, "store"),
      ARCANE_SECURITY_FEED: join(dir, "feed.json") };
    const missing = await run(head, settings);
    expect(missing).toMatchObject({ code: 1, result: { ready: false, blockers: expect.arrayContaining(["missing-or-stale-feed"]) } });
    await writeFile(settings.ARCANE_SECURITY_FEED, JSON.stringify({ generated_at: new Date().toISOString(), packages: {} }));
    expect(await run(head, settings)).toMatchObject({ code: 0, result: { ready: true } });
    // Declared, with no feed configured: the setup is unfinished, and the result names the command that says what is missing.
    expect(await run(await commit({ ".arcane.json": required }))).toEqual({ code: 1, result: { ...old,
      message: "This project declares the check but no feed is configured. Run `spell security setup verify` to see what is missing." } });
  }, VERY_HEAVY_TEST_TIMEOUT);
});

it("tells the spells to treat only this result as an exception", async () => {
  const fragment = await readFile("src/assets/.arcane/spells/_fragments/pr-readiness.md", "utf8");
  expect(fragment).toContain('Exit 3 with `status: "not-set-up"`');
  expect(fragment).toContain("Only this result lets a PR go ahead without `ready: true`");
  expect(fragment).toContain("Any other nonzero exit still blocks");
  expect(fragment).toContain("On missing, stale, failed or partial coverage, keep the PR in draft");
});
