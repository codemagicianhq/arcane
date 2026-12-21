import {
  describe,
  it,
  expect,
  beforeEach,
  afterEach,
  vi,
} from "vitest";
import { promises as fs } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import type { ArcaneManifest } from "../src/types.js";
import { hashContent, hashFile } from "../src/modules/copier.js";
import { USER_FANOUT_PATHS, storeSpellPath, userTierRoot } from "../src/modules/user-tier.js";
import { HEAVY_TEST_TIMEOUT, VERY_HEAVY_TEST_TIMEOUT } from "./helpers/timeouts.js";
import { removeFixtureDir, runGit } from "./helpers/git-fixture.js";
import { installFakeUserTier } from "./helpers/user-tier-home.js";
import { resolveBuiltCli, BUILT_CLI_SKIP_REASON } from "./helpers/resolve-cli.js";

const {
  inspectGitRepositoryMock,
  correctUnbornMasterDefaultMock,
  ensureLocalPullRebaseMock,
  fetchPublishedFileMock,
  listSymlinkTrackedPathsMock,
  recordRegularFileInIndexMock,
  isUneditedTrackedFileMock,
} = vi.hoisted(() => ({
  inspectGitRepositoryMock: vi.fn(),
  correctUnbornMasterDefaultMock: vi.fn(),
  ensureLocalPullRebaseMock: vi.fn(),
  fetchPublishedFileMock: vi.fn(),
  listSymlinkTrackedPathsMock: vi.fn(),
  recordRegularFileInIndexMock: vi.fn(),
  isUneditedTrackedFileMock: vi.fn(),
}));

// ARC-038: never let this suite make a real network call. PACKAGE_VERSION/
// OLD_VERSION below are fake test-only strings that were never actually
// published, so an unmocked fetchPublishedFile would either 404 slowly or
// hang in a sandboxed CI runner with no outbound network access. Defaults to
// "could not fetch" (undefined) -- the same safe, always-correct fallback
// the real implementation degrades to on a genuine network failure. A test
// that specifically exercises the merge path overrides this locally.
vi.mock("../src/modules/npm-registry.js", () => ({
  fetchPublishedFile: fetchPublishedFileMock,
}));

// The two tests that build their fixture via runInit({ profile: "lite" }, ...)
// skip init's own hub question AND tracking-mode question (profile is set --
// non-interactive path), so their manifest genuinely has no `role` or
// `tracking_mode` yet. The subsequent runUpdate() call correctly triggers
// the retrofit wizard for both -- this mock is what lets that resolve
// instead of hanging on real stdin. Every other test in this file goes
// through the local writeManifest() helper, which sets role: "consumer" and
// tracking_mode: "internal" directly and never reaches a prompt at all.
vi.mock("@inquirer/prompts", () => ({
  confirm: vi.fn().mockResolvedValue(true),
  select: vi.fn().mockResolvedValue("internal"),
}));

vi.mock("../src/modules/git.js", () => ({
  inspectGitRepository: inspectGitRepositoryMock,
  countUncommittedChanges: vi.fn().mockResolvedValue(0),
  // #357 / #358: the symlink-conversion and prune-fallback helpers. Their
  // defaults ("no index-tracked symlinks", "git cannot say") are re-armed in
  // beforeEach; a test that exercises them overrides locally. Their real
  // behaviour is covered against fixture repositories in
  // test/copier-symlinks.test.ts and test/update-prune-fallback.test.ts.
  listSymlinkTrackedPaths: listSymlinkTrackedPathsMock,
  recordRegularFileInIndex: recordRegularFileInIndexMock,
  isUneditedTrackedFile: isUneditedTrackedFileMock,
  // Two tests in this file build their fixture via a real runInit() call
  // (see the runInit(...) calls below), which now also calls these two
  // EF-05/EF-32 functions -- mocked here (and re-armed in beforeEach,
  // alongside inspectGitRepositoryMock) purely so that path doesn't crash;
  // their actual behavior is covered by test/init-git-state.test.ts's real
  // fixtures, not here.
  correctUnbornMasterDefault: correctUnbornMasterDefaultMock,
  ensureLocalPullRebase: ensureLocalPullRebaseMock,
}));

const { runUpdate, resolveOrphan, defaultScopePatch, missingTierWarning } = await import("../src/commands/update.js");
const { runInit } = await import("../src/commands/init.js");

const ASSETS_DIR = join(process.cwd(), "src/assets");
const BIN = resolveBuiltCli();
if (!BIN) console.warn(`[update.test.ts] ${BUILT_CLI_SKIP_REASON}`);
const PACKAGE_VERSION = "0.1.0";
const OLD_VERSION = "0.0.9";

// The version BIN itself reports -- asked directly, not read from
// process.cwd()'s package.json. BIN may resolve to an ancestor checkout (see
// resolveBuiltCli) whose own package.json version can legitimately differ
// from this worktree's; the built binary's notion of "current version" is
// whatever IT reports, not whatever this checkout happens to say.
const REAL_PKG_VERSION = BIN
  ? spawnSync("node", [BIN, "--version"], { encoding: "utf8" }).stdout.trim()
  : "0.0.0";

// ─── Helpers ──────────────────────────────────────────────────────────────────

async function writeManifest(dir: string, partial?: Partial<ArcaneManifest>) {
  const manifest: ArcaneManifest = {
    version: OLD_VERSION,
    profile: "lite",
    installedAt: "2026-01-01T00:00:00.000Z",
    components: [],
    // role: "consumer" / tracking_mode: "internal" by default -- these are
    // generic file-copy/update-mechanics tests, unrelated to hub retrofit
    // behavior. Without these, every one of them would trigger
    // runManifestRetrofits' confirm()/select() prompts and hang (only
    // confirm() is mocked in this file, not select() -- see the
    // @inquirer/prompts mock above). The dedicated retrofit-wizard tests
    // override this.
    role: "consumer",
    tracking_mode: "internal",
    external_provider: null,
    ...partial,
  };
  await fs.writeFile(join(dir, ".arcane.json"), JSON.stringify(manifest, null, 2));
  return manifest;
}

async function readManifestFile(dir: string): Promise<ArcaneManifest> {
  const raw = await fs.readFile(join(dir, ".arcane.json"), "utf8");
  return JSON.parse(raw) as ArcaneManifest;
}

/** Write a "previous version" of a component file so we can detect if it was updated */
async function seedComponentFile(dir: string, relativePath: string, content = "old content") {
  const dest = join(dir, relativePath);
  await fs.mkdir(join(dest, ".."), { recursive: true });
  await fs.writeFile(dest, content);
}


function commitBaseline(dir: string) {
  runGit(dir, ["init"]);
  runGit(dir, ["config", "user.name", "Arcane Tests"]);
  runGit(dir, ["config", "user.email", "arcane-tests@example.invalid"]);
  runGit(dir, ["add", "-A"]);
  runGit(dir, ["commit", "-m", "test: seed update baseline"]);
}

// ─── Unit tests ───────────────────────────────────────────────────────────────

describe("spell update — handler", () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(join(tmpdir(), "update-test-"));
    inspectGitRepositoryMock.mockResolvedValue({
      status: "ready",
      uncommittedChanges: 0,
    });
    correctUnbornMasterDefaultMock.mockResolvedValue({ corrected: false, to: "main" });
    ensureLocalPullRebaseMock.mockResolvedValue({ action: "already-set" });
    fetchPublishedFileMock.mockReset().mockResolvedValue(undefined);
    listSymlinkTrackedPathsMock.mockReset().mockResolvedValue(new Set<string>());
    recordRegularFileInIndexMock.mockReset().mockResolvedValue(undefined);
    isUneditedTrackedFileMock.mockReset().mockResolvedValue({ verdict: "unknown", detail: "mocked: git cannot say" });
  });

  afterEach(async () => {
    await removeFixtureDir(tmpDir);
    vi.restoreAllMocks();
  });

  // ─── Not initialized ───────────────────────────────────────────────────────

  it("prints helpful error and exits 1 when no .arcane.json", async () => {
    const consoleSpy = vi.spyOn(console, "error");
    const exitSpy = vi.spyOn(process, "exit").mockImplementation((() => { }) as never);

    await runUpdate({}, tmpDir, ASSETS_DIR, PACKAGE_VERSION);

    expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining("spell init"));
    expect(exitSpy).toHaveBeenCalledWith(1);
  });

  it("rethrows non-ManifestNotFoundError from readManifest", async () => {
    // Write invalid JSON to trigger ManifestCorruptError (not caught by the handler)
    await fs.writeFile(join(tmpDir, ".arcane.json"), "{ not valid json");

    await expect(runUpdate({}, tmpDir, ASSETS_DIR, PACKAGE_VERSION)).rejects.toThrow();
  });

  // ─── Emergency safety guard ────────────────────────────────────────────────

  it("refuses update outside a Git repository", async () => {
    await writeManifest(tmpDir);
    inspectGitRepositoryMock.mockResolvedValue({ status: "not-repository" });
    const consoleSpy = vi.spyOn(console, "error");
    const exitSpy = vi.spyOn(process, "exit").mockImplementation((() => { }) as never);

    await runUpdate({}, tmpDir, ASSETS_DIR, PACKAGE_VERSION);

    expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining("not a Git repository"));
    expect(exitSpy).toHaveBeenCalledWith(1);
  });

  it("refuses update when the repository has no commits", async () => {
    await writeManifest(tmpDir);
    inspectGitRepositoryMock.mockResolvedValue({ status: "no-commits" });
    const consoleSpy = vi.spyOn(console, "error");
    const exitSpy = vi.spyOn(process, "exit").mockImplementation((() => { }) as never);

    await runUpdate({}, tmpDir, ASSETS_DIR, PACKAGE_VERSION);

    expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining("no commits"));
    expect(exitSpy).toHaveBeenCalledWith(1);
  });

  it("refuses update when the working tree is dirty", async () => {
    await writeManifest(tmpDir);
    inspectGitRepositoryMock.mockResolvedValue({
      status: "ready",
      uncommittedChanges: 2,
    });
    const consoleSpy = vi.spyOn(console, "error");
    const exitSpy = vi.spyOn(process, "exit").mockImplementation((() => { }) as never);

    await runUpdate({}, tmpDir, ASSETS_DIR, PACKAGE_VERSION);

    expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining("2 uncommitted changes"));
    expect(exitSpy).toHaveBeenCalledWith(1);
  });

  it("warns operators to commit before updating", async () => {
    await writeManifest(tmpDir, { components: [] });
    const consoleSpy = vi.spyOn(console, "warn");

    await runUpdate({}, tmpDir, ASSETS_DIR, PACKAGE_VERSION);

    expect(consoleSpy).toHaveBeenCalledWith(
      expect.stringContaining(`Arcane v${PACKAGE_VERSION} update safety notice`),
    );
    expect(consoleSpy).toHaveBeenCalledWith(
      expect.stringContaining("clean committed baseline"),
    );
  });

  // ─── Already up to date ────────────────────────────────────────────────────

  it("prints 'Already up to date.' when manifest version matches package version", async () => {
    await writeManifest(tmpDir, {
      version: PACKAGE_VERSION,
      components: [
        {
          name: "testing-standards",
          files: [".arcane/governance/testing-standards.md"],
          installedVersion: PACKAGE_VERSION,
        },
      ],
    });
    // The tracked file is present: genuinely up to date. (A missing tracked
    // file at the same version is the restore case, tested further down.)
    await seedComponentFile(tmpDir, ".arcane/governance/testing-standards.md");

    const consoleSpy = vi.spyOn(console, "log");
    await runUpdate({}, tmpDir, ASSETS_DIR, PACKAGE_VERSION);

    expect(consoleSpy).toHaveBeenCalledWith("Already up to date.");
  });

  // ─── No components ─────────────────────────────────────────────────────────

  it("prints nothing-to-update when no components are installed", async () => {
    await writeManifest(tmpDir, { version: OLD_VERSION, components: [] });

    const consoleSpy = vi.spyOn(console, "log");
    await runUpdate({}, tmpDir, ASSETS_DIR, PACKAGE_VERSION);

    expect(consoleSpy).toHaveBeenCalledWith(
      expect.stringContaining("Nothing to update"),
    );
  });

  // ─── Successful update ─────────────────────────────────────────────────────

  it("replaces files with new content", async () => {
    const file = ".arcane/governance/testing-standards.md";
    await writeManifest(tmpDir, {
      version: OLD_VERSION,
      components: [
        {
          name: "testing-standards",
          files: [file],
          installedVersion: OLD_VERSION,
        },
      ],
    });

    // Seed old file content
    await seedComponentFile(tmpDir, file);

    await runUpdate({}, tmpDir, ASSETS_DIR, PACKAGE_VERSION);

    // File was replaced (content is no longer "old content")
    const newContent = await fs.readFile(join(tmpDir, file), "utf8");
    expect(newContent).not.toBe("old content");
  });

  it("updates manifest version after successful update", async () => {
    const file = ".arcane/governance/testing-standards.md";
    await writeManifest(tmpDir, {
      version: OLD_VERSION,
      components: [
        {
          name: "testing-standards",
          files: [file],
          installedVersion: OLD_VERSION,
        },
      ],
    });
    await seedComponentFile(tmpDir, file);

    await runUpdate({}, tmpDir, ASSETS_DIR, PACKAGE_VERSION);

    const manifest = await readManifestFile(tmpDir);
    expect(manifest.version).toBe(PACKAGE_VERSION);
  });

  it("prints success message with file count", async () => {
    const file = ".arcane/governance/testing-standards.md";
    await writeManifest(tmpDir, {
      version: OLD_VERSION,
      components: [
        {
          name: "testing-standards",
          files: [file],
          installedVersion: OLD_VERSION,
        },
      ],
    });
    await seedComponentFile(tmpDir, file);

    const consoleSpy = vi.spyOn(console, "log");
    await runUpdate({}, tmpDir, ASSETS_DIR, PACKAGE_VERSION);

    expect(consoleSpy).toHaveBeenCalledWith(
      expect.stringContaining("1 files changed"),
    );
  });

  it.each([false, true])("reports changed and unchanged bytes in update and dry run (dryRun=%s)", async (dryRun) => {
    const files = [".arcane/governance/testing-standards.md", ".arcane/governance/git-conventions.md", ".arcane/governance/naming-conventions.md"];
    const names = ["testing-standards", "git-conventions", "naming-conventions"];
    await writeManifest(tmpDir, {
      version: OLD_VERSION,
      components: files.map((file, index) => ({
        name: names[index],
        files: [file], installedVersion: OLD_VERSION,
      })),
    });
    await seedComponentFile(tmpDir, files[0], await fs.readFile(join(ASSETS_DIR, files[0]), "utf8"));
    await seedComponentFile(tmpDir, files[1], "old content");
    await seedComponentFile(tmpDir, files[2], await fs.readFile(join(ASSETS_DIR, files[2]), "utf8"));
    const consoleSpy = vi.spyOn(console, "log");
    await runUpdate({ dryRun }, tmpDir, ASSETS_DIR, PACKAGE_VERSION);
    expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining(
      dryRun ? "Would change 1 files, 2 unchanged" : "1 files changed, 2 unchanged",
    ));
    if (dryRun) expect(await fs.readFile(join(tmpDir, files[1]), "utf8")).toBe("old content");
  });

  // ─── Multiple components ───────────────────────────────────────────────────

  it("updates all files across multiple components", async () => {
    await writeManifest(tmpDir, {
      version: OLD_VERSION,
      components: [
        {
          name: "testing-standards",
          files: [".arcane/governance/testing-standards.md"],
          installedVersion: OLD_VERSION,
        },
        {
          name: "git-conventions",
          files: [".arcane/governance/git-conventions.md"],
          installedVersion: OLD_VERSION,
        },
      ],
    });
    await seedComponentFile(tmpDir, ".arcane/governance/testing-standards.md");
    await seedComponentFile(tmpDir, ".arcane/governance/git-conventions.md");

    const consoleSpy = vi.spyOn(console, "log");
    await runUpdate({}, tmpDir, ASSETS_DIR, PACKAGE_VERSION);

    // Success message shows total count
    expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining("2 files changed"));
  });

  it("does not touch files not in the manifest", async () => {
    const file = ".arcane/governance/testing-standards.md";
    await writeManifest(tmpDir, {
      version: OLD_VERSION,
      components: [
        {
          name: "testing-standards",
          files: [file],
          installedVersion: OLD_VERSION,
        },
      ],
    });
    await seedComponentFile(tmpDir, file);

    // Extra file not in manifest
    const extraFile = join(tmpDir, "my-custom-notes.md");
    await fs.writeFile(extraFile, "keep me");

    await runUpdate({}, tmpDir, ASSETS_DIR, PACKAGE_VERSION);

    // Extra file is untouched
    const extra = await fs.readFile(extraFile, "utf8");
    expect(extra).toBe("keep me");
    // And no .bak was created for it
    await expect(fs.stat(`${extraFile}.bak`)).rejects.toThrow();
  });

  it("preserves edited continuity files byte-for-byte, and does not silently discard a hand-edited managed file either (ARC-038)", async () => {
    await runInit({ profile: "lite" }, tmpDir, ASSETS_DIR, PACKAGE_VERSION);

    const operatorContent = new Map([
      ["TODO.md", "# Operator TODO\r\n\r\n- [ ] preserve exact bytes\r\n"],
      ["DECISIONS.md", "# Operator Decisions\n\nKeep this decision.\n"],
      [
        "ai-context/system-prompt-context.md",
        "# Operator Context\n\nNext action: preserve continuity.\n",
      ],
    ]);
    for (const [file, content] of operatorContent) {
      await fs.writeFile(join(tmpDir, file), content, "utf8");
    }

    const managedFile = ".arcane/governance/testing-standards.md";
    await fs.writeFile(join(tmpDir, managedFile), "old managed content", "utf8");

    await runUpdate({}, tmpDir, ASSETS_DIR, "0.2.0");

    for (const [file, content] of operatorContent) {
      await expect(fs.readFile(join(tmpDir, file), "utf8")).resolves.toBe(content);
    }
    // Pre-ARC-038, a managed (non-skipExisting) file was always unconditionally
    // overwritten. Now, its on-disk content no longer matches the hash
    // recorded at install (runInit above), so update treats it as
    // operator-edited and attempts a merge rather than blindly overwriting
    // it -- fetchPublishedFileMock defaults to "could not fetch" (see the
    // top-of-file mock), so there is no merge base to reconcile against, and
    // the safe, correct behavior is to leave the hand-written content alone
    // rather than guess. This is the actual guarantee ARC-038 exists to
    // provide, not a bug -- see the two tests below for what happens when
    // the merge base IS available.
    await expect(fs.readFile(join(tmpDir, managedFile), "utf8")).resolves.toBe(
      "old managed content",
    );
    await expect(readManifestFile(tmpDir)).resolves.toMatchObject({ version: "0.2.0" });
  }, HEAVY_TEST_TIMEOUT); // real runInit (~90 files, now hashed too) + real runUpdate; the default 5s margin is too tight under full-suite contention.

  // These two tests use an ISOLATED fixture assets dir, not the real
  // src/assets/ -- editing the real repo's own governance content in place
  // (even temporarily, restored via try/finally) would race any other test
  // or process reading that same file concurrently. "testing-standards" is a
  // real registry component (so getComponent(...) resolves normally); only
  // its one file's CONTENT is faked here.
  const managedFile = ".arcane/governance/testing-standards.md";
  const isolatedAssetsDirs: string[] = [];

  afterEach(async () => {
    await Promise.all(isolatedAssetsDirs.splice(0).map((dir) => removeFixtureDir(dir)));
  });

  async function isolatedAssetsDir(content: string): Promise<string> {
    const dir = await fs.mkdtemp(join(tmpdir(), "update-isolated-assets-"));
    isolatedAssetsDirs.push(dir);
    await fs.mkdir(join(dir, ".arcane/governance"), { recursive: true });
    await fs.writeFile(join(dir, managedFile), content, "utf8");
    return dir;
  }

  it("auto-merges a hand-edited managed file with a genuine vendor-side change when the merge base is available (ARC-038)", async () => {
    const originalContent = ["line one", "line two", "line three"].join("\n");
    const oldAssetsDir = await isolatedAssetsDir(originalContent);
    await writeManifest(tmpDir, {
      components: [
        {
          name: "testing-standards",
          files: [managedFile],
          installedVersion: OLD_VERSION,
          fileHashes: { [managedFile]: await hashFile(join(oldAssetsDir, managedFile)) },
        },
      ],
    });
    await seedComponentFile(tmpDir, managedFile, originalContent);
    // Operator edits the FIRST line only.
    await fs.writeFile(
      join(tmpDir, managedFile),
      ["OPERATOR EDITED THIS FIRST LINE", "line two", "line three"].join("\n"),
      "utf8",
    );

    // New vendor version edits only the LAST line -- a non-overlapping
    // change, so the merge should auto-resolve without a conflict.
    fetchPublishedFileMock.mockResolvedValue(originalContent);
    const newAssetsDir = await isolatedAssetsDir(
      ["line one", "line two", "VENDOR EDITED THIS LAST LINE"].join("\n"),
    );

    await runUpdate({}, tmpDir, newAssetsDir, "0.2.0");

    const merged = await fs.readFile(join(tmpDir, managedFile), "utf8");
    expect(merged).toContain("OPERATOR EDITED THIS FIRST LINE");
    expect(merged).toContain("VENDOR EDITED THIS LAST LINE");
    expect(merged).not.toContain("<<<<<<<");
  });

  it.each([true, false])("dry-run reports merge availability without writing (base available=%s)", async (available) => {
    const base = "first\nsecond\nthird\n";
    const oldAssetsDir = await isolatedAssetsDir(base);
    await writeManifest(tmpDir, { components: [{
      name: "testing-standards", files: [managedFile], installedVersion: OLD_VERSION,
      fileHashes: { [managedFile]: await hashFile(join(oldAssetsDir, managedFile)) },
    }] });
    const edited = "operator\nsecond\nthird\n";
    await seedComponentFile(tmpDir, managedFile, edited);
    fetchPublishedFileMock.mockResolvedValue(available ? base : undefined);
    const newAssetsDir = await isolatedAssetsDir("first\nsecond\nvendor\n");
    const consoleSpy = vi.spyOn(console, "log");
    await runUpdate({ dryRun: true }, tmpDir, newAssetsDir, "0.2.0");
    expect(await fs.readFile(join(tmpDir, managedFile), "utf8")).toBe(edited);
    expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining(
      available ? "Would change 1 files, 0 unchanged" : "it would be left untouched",
    ));
  });

  it("writes standard conflict markers, and reports the file, when both sides edit the same line (ARC-038)", async () => {
    const originalContent = ["line one", "line two", "line three"].join("\n");
    const oldAssetsDir = await isolatedAssetsDir(originalContent);
    await writeManifest(tmpDir, {
      components: [
        {
          name: "testing-standards",
          files: [managedFile],
          installedVersion: OLD_VERSION,
          fileHashes: { [managedFile]: await hashFile(join(oldAssetsDir, managedFile)) },
        },
      ],
    });
    await seedComponentFile(tmpDir, managedFile, originalContent);
    await fs.writeFile(
      join(tmpDir, managedFile),
      ["OPERATOR VERSION OF LINE ONE", "line two", "line three"].join("\n"),
      "utf8",
    );

    fetchPublishedFileMock.mockResolvedValue(originalContent);
    const newAssetsDir = await isolatedAssetsDir(
      ["VENDOR VERSION OF LINE ONE", "line two", "line three"].join("\n"),
    );

    const consoleSpy = vi.spyOn(console, "log");
    await runUpdate({}, tmpDir, newAssetsDir, "0.2.0");

    const merged = await fs.readFile(join(tmpDir, managedFile), "utf8");
    expect(merged).toContain("<<<<<<<");
    expect(merged).toContain("OPERATOR VERSION OF LINE ONE");
    expect(merged).toContain("VENDOR VERSION OF LINE ONE");
    expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining("Merge conflict"));
    expect(consoleSpy).toHaveBeenCalledWith(
      expect.stringContaining("unresolved merge conflicts"),
    );
  });

  it("keeps an operator edit through TWO consecutive updates -- the recorded hash is the vendor content's, not the merged file's (ARC-038 gap found by CS-03)", async () => {
    // Observed live 2026-09-09 (features/codex-support/architecture.md,
    // variant D): after a successful merge the merged file's own hash was
    // recorded as "what Arcane last wrote", so the NEXT update read the
    // file as untouched and overwrote it. Edits survived exactly one update.
    const v1 = ["line one", "line two", "line three"].join("\n");
    const v1AssetsDir = await isolatedAssetsDir(v1);
    await writeManifest(tmpDir, {
      components: [
        {
          name: "testing-standards",
          files: [managedFile],
          installedVersion: OLD_VERSION,
          fileHashes: { [managedFile]: await hashFile(join(v1AssetsDir, managedFile)) },
        },
      ],
    });
    await seedComponentFile(
      tmpDir,
      managedFile,
      ["OPERATOR EDITED THIS FIRST LINE", "line two", "line three"].join("\n"),
    );

    // Update 1: the vendor changes the last line; base is v1.
    fetchPublishedFileMock.mockResolvedValue(v1);
    const v2 = ["line one", "line two", "VENDOR V2 LAST LINE"].join("\n");
    const v2AssetsDir = await isolatedAssetsDir(v2);
    await runUpdate({}, tmpDir, v2AssetsDir, "0.2.0");

    const afterFirst = await readManifestFile(tmpDir);
    const recorded = afterFirst.components.find((c) => c.name === "testing-standards")!.fileHashes!;
    expect(recorded[managedFile]).toBe(await hashFile(join(v2AssetsDir, managedFile)));
    expect(recorded[managedFile]).not.toBe(await hashFile(join(tmpDir, managedFile)));

    // Update 2: the vendor changes the last line again; base is now v2.
    fetchPublishedFileMock.mockResolvedValue(v2);
    const v3AssetsDir = await isolatedAssetsDir(["line one", "line two", "VENDOR V3 LAST LINE"].join("\n"));
    await runUpdate({}, tmpDir, v3AssetsDir, "0.3.0");

    const merged = await fs.readFile(join(tmpDir, managedFile), "utf8");
    expect(merged).toContain("OPERATOR EDITED THIS FIRST LINE");
    expect(merged).toContain("VENDOR V3 LAST LINE");
    expect(merged).not.toContain("<<<<<<<");
  });

  it("keeps the recorded hash when the merge base cannot be fetched, so the edit is recognized again next time", async () => {
    const original = ["line one", "line two"].join("\n");
    const originalAssetsDir = await isolatedAssetsDir(original);
    const recordedHash = await hashFile(join(originalAssetsDir, managedFile));
    await writeManifest(tmpDir, {
      components: [
        { name: "testing-standards", files: [managedFile], installedVersion: OLD_VERSION, fileHashes: { [managedFile]: recordedHash } },
      ],
    });
    await seedComponentFile(tmpDir, managedFile, "OPERATOR VERSION\nline two");
    // fetchPublishedFileMock defaults to undefined -- "could not fetch".

    await runUpdate({}, tmpDir, await isolatedAssetsDir("vendor v2\nline two"), "0.2.0");

    const manifest = await readManifestFile(tmpDir);
    expect(manifest.components[0].fileHashes![managedFile]).toBe(recordedHash);
    await expect(fs.readFile(join(tmpDir, managedFile), "utf8")).resolves.toBe("OPERATOR VERSION\nline two");
  });

  // ─── Canonical-source migration (ARC-045 / CS-03, PRD AC8) ─────────────────
  // `spells-docs` is the smallest real spells-* component (one spell, four
  // files: canonical + three shims), so it serves as the migration fixture
  // without faking a registry component. The consumer starts as a pre-move
  // install: full prompt body, old stub, old skill, no canonical file.

  const migratedSpell = "spell-adopt-docs";
  const canonicalFile = `.arcane/spells/${migratedSpell}.md`;
  const promptShimFile = `.github/prompts/${migratedSpell}.prompt.md`;
  const commandShimFile = `.claude/commands/${migratedSpell}.md`;
  const skillShimFile = `.agents/skills/${migratedSpell}/SKILL.md`;
  const NEW_PROMPT_SHIM = `---\nname: Spell — Adopt Docs\ndescription: d\n---\n\nThis prompt is the Arcane \`${migratedSpell}\` spell. Read \`${canonicalFile}\` and follow it as the complete workflow.\n`;
  const NEW_COMMAND_STUB = `---\ndescription: d\n---\n\n@${canonicalFile}\n`;
  const NEW_SKILL = `---\nname: ${migratedSpell}\ndescription: d\n---\n\nRead \`${canonicalFile}\` and follow it.\n`;
  const NEW_CANONICAL = "---\nname: Spell — Adopt Docs\ndescription: d\n---\n\n## Step 1\n\nthe authored body, now canonical\n";

  async function migrationAssetsDir(): Promise<string> {
    const dir = await fs.mkdtemp(join(tmpdir(), "update-migration-assets-"));
    isolatedAssetsDirs.push(dir);
    for (const [rel, content] of [
      [canonicalFile, NEW_CANONICAL],
      [promptShimFile, NEW_PROMPT_SHIM],
      [commandShimFile, NEW_COMMAND_STUB],
      [skillShimFile, NEW_SKILL],
    ] as const) {
      await fs.mkdir(join(dir, rel, ".."), { recursive: true });
      await fs.writeFile(join(dir, rel), content, "utf8");
    }
    return dir;
  }

  async function seedPreMoveConsumer(options: { editPrompt: boolean }) {
    const oldPrompt = "---\nname: Spell — Adopt Docs\ndescription: d\n---\n\n## Step 1\n\nthe full authored body\n";
    const oldCommand = `---\ndescription: d\n---\n\n@${promptShimFile}\n`;
    const oldSkill = `---\nname: ${migratedSpell}\ndescription: d\n---\n\nRead \`${promptShimFile}\`.\n`;
    await seedComponentFile(tmpDir, promptShimFile, oldPrompt);
    await seedComponentFile(tmpDir, commandShimFile, oldCommand);
    await seedComponentFile(tmpDir, skillShimFile, oldSkill);
    const recorded = {
      [promptShimFile]: await hashFile(join(tmpDir, promptShimFile)),
      [commandShimFile]: await hashFile(join(tmpDir, commandShimFile)),
      [skillShimFile]: await hashFile(join(tmpDir, skillShimFile)),
    };
    const editedPrompt = `${oldPrompt}\n<!-- operator customization: keep me -->\nOPERATOR-EDIT-MARKER\n`;
    if (options.editPrompt) await fs.writeFile(join(tmpDir, promptShimFile), editedPrompt, "utf8");
    await writeManifest(tmpDir, {
      components: [
        {
          name: "spells-docs",
          files: [promptShimFile, commandShimFile, skillShimFile],
          installedVersion: OLD_VERSION,
          fileHashes: recorded,
        },
      ],
    });
    return { recorded, editedPrompt, oldCommand };
  }

  it("AC8: keeps a hand-edited prompt byte-untouched, names it, replaces the untouched shims, and writes the canonical file", async () => {
    const { recorded, editedPrompt } = await seedPreMoveConsumer({ editPrompt: true });
    const consoleSpy = vi.spyOn(console, "log");

    await runUpdate({}, tmpDir, await migrationAssetsDir(), PACKAGE_VERSION);

    // The edited file: exactly as the operator left it. No merge was even attempted.
    await expect(fs.readFile(join(tmpDir, promptShimFile), "utf8")).resolves.toBe(editedPrompt);
    expect(fetchPublishedFileMock).not.toHaveBeenCalled();
    // Named, with the remedy.
    expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining(`Kept customized (not merged): ${promptShimFile}`));
    const summary = consoleSpy.mock.calls.map((c) => String(c[0])).find((line) => line.includes("customized client file(s) untouched"));
    expect(summary).toBeDefined();
    expect(summary).toContain(promptShimFile);
    expect(summary).toContain(".arcane/spells/<id>.md");
    // Untouched shims are replaced; the canonical file appears.
    await expect(fs.readFile(join(tmpDir, commandShimFile), "utf8")).resolves.toBe(NEW_COMMAND_STUB);
    await expect(fs.readFile(join(tmpDir, skillShimFile), "utf8")).resolves.toBe(NEW_SKILL);
    await expect(fs.readFile(join(tmpDir, canonicalFile), "utf8")).resolves.toBe(NEW_CANONICAL);
    // Manifest: canonical tracked; the edited file's PRE-edit hash carried
    // forward so the next update recognizes the customization again.
    const manifest = await readManifestFile(tmpDir);
    const component = manifest.components.find((c) => c.name === "spells-docs")!;
    expect(component.files).toEqual(expect.arrayContaining([canonicalFile, promptShimFile, commandShimFile, skillShimFile]));
    expect(component.fileHashes![promptShimFile]).toBe(recorded[promptShimFile]);
    expect(component.fileHashes![commandShimFile]).toBe(await hashFile(join(tmpDir, commandShimFile)));
    expect(component.fileHashes![canonicalFile]).toBe(await hashFile(join(tmpDir, canonicalFile)));
  });

  it("AC8: an untouched prompt is replaced by the shim with no customization notice", async () => {
    await seedPreMoveConsumer({ editPrompt: false });
    const consoleSpy = vi.spyOn(console, "log");

    await runUpdate({}, tmpDir, await migrationAssetsDir(), PACKAGE_VERSION);

    await expect(fs.readFile(join(tmpDir, promptShimFile), "utf8")).resolves.toBe(NEW_PROMPT_SHIM);
    expect(consoleSpy.mock.calls.some((c) => String(c[0]).includes("customized"))).toBe(false);
  });

  it("AC8: dry-run reports the customized file it would keep and writes nothing", async () => {
    const { editedPrompt, oldCommand } = await seedPreMoveConsumer({ editPrompt: true });
    const consoleSpy = vi.spyOn(console, "log");

    await runUpdate({ dryRun: true }, tmpDir, await migrationAssetsDir(), PACKAGE_VERSION);

    expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining(`[dry-run] Would keep customized (not merged): ${promptShimFile}`));
    expect(consoleSpy.mock.calls.some((c) => String(c[0]).includes("[dry-run] Would keep 1 customized client file(s)"))).toBe(true);
    await expect(fs.readFile(join(tmpDir, promptShimFile), "utf8")).resolves.toBe(editedPrompt);
    await expect(fs.readFile(join(tmpDir, commandShimFile), "utf8")).resolves.toBe(oldCommand);
    await expect(fs.access(join(tmpDir, canonicalFile))).rejects.toThrow();
    expect((await readManifestFile(tmpDir)).version).toBe(OLD_VERSION);
  });

  it("a same-version run restores a deleted tracked file (the customized-shim remedy path) and leaves everything else alone", async () => {
    const file = ".arcane/governance/testing-standards.md";
    await writeManifest(tmpDir, {
      version: PACKAGE_VERSION,
      components: [{ name: "testing-standards", files: [file], installedVersion: PACKAGE_VERSION }],
    });
    // Nothing on disk: the operator deleted it after porting their edits.
    const consoleSpy = vi.spyOn(console, "log");

    await runUpdate({}, tmpDir, ASSETS_DIR, PACKAGE_VERSION);

    expect(consoleSpy).not.toHaveBeenCalledWith("Already up to date.");
    expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining("1 tracked file is missing — restoring"));
    expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining(`Restored missing: ${file}`));
    const restored = await fs.readFile(join(tmpDir, file), "utf8");
    expect(restored).toBe(await fs.readFile(join(ASSETS_DIR, file), "utf8"));
    const manifest = await readManifestFile(tmpDir);
    expect(manifest.components[0].fileHashes![file]).toBe(await hashFile(join(tmpDir, file)));
  });

  it("a same-version run restores only what is tracked, absent and vendor-owned; present files keep their recorded state and untracked registry files are not created", async () => {
    // Manifest at the current version tracks the canonical and two of the
    // three shims. The canonical is operator-edited (hash mismatch), one
    // tracked shim is deleted, and the third shim is absent AND untracked.
    const assets = await migrationAssetsDir();
    await seedComponentFile(tmpDir, canonicalFile, NEW_CANONICAL);
    await seedComponentFile(tmpDir, promptShimFile, NEW_PROMPT_SHIM);
    const recorded = {
      [canonicalFile]: await hashFile(join(tmpDir, canonicalFile)),
      [promptShimFile]: await hashFile(join(tmpDir, promptShimFile)),
      [commandShimFile]: "0".repeat(64),
    };
    const editedCanonical = `${NEW_CANONICAL}\nOPERATOR EDIT IN THE CANONICAL FILE\n`;
    await fs.writeFile(join(tmpDir, canonicalFile), editedCanonical, "utf8");
    await writeManifest(tmpDir, {
      version: PACKAGE_VERSION,
      components: [
        {
          name: "spells-docs",
          files: [canonicalFile, promptShimFile, commandShimFile],
          installedVersion: PACKAGE_VERSION,
          fileHashes: recorded,
        },
      ],
    });
    const consoleSpy = vi.spyOn(console, "log");

    await runUpdate({}, tmpDir, assets, PACKAGE_VERSION);

    // The gate counted one file, and exactly one file was written.
    expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining("1 tracked file is missing — restoring"));
    expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining("1 files changed"));
    await expect(fs.readFile(join(tmpDir, commandShimFile), "utf8")).resolves.toBe(NEW_COMMAND_STUB);
    // Present files: untouched, not merged, not re-hashed.
    await expect(fs.readFile(join(tmpDir, canonicalFile), "utf8")).resolves.toBe(editedCanonical);
    expect(fetchPublishedFileMock).not.toHaveBeenCalled();
    // Untracked registry file: neither created nor claimed.
    await expect(fs.access(join(tmpDir, skillShimFile))).rejects.toThrow();
    const manifest = await readManifestFile(tmpDir);
    const component = manifest.components.find((c) => c.name === "spells-docs")!;
    expect([...component.files].sort()).toEqual([canonicalFile, promptShimFile, commandShimFile].sort());
    expect(component.fileHashes![canonicalFile]).toBe(recorded[canonicalFile]);
    expect(component.fileHashes![promptShimFile]).toBe(recorded[promptShimFile]);
    expect(component.fileHashes![commandShimFile]).toBe(await hashFile(join(tmpDir, commandShimFile)));
    expect(consoleSpy.mock.calls.some((c) => String(c[0]).includes("orphaned"))).toBe(false);
  });

  it("a same-version dry-run announces and lists the restore without writing", async () => {
    const file = ".arcane/governance/testing-standards.md";
    await writeManifest(tmpDir, {
      version: PACKAGE_VERSION,
      components: [{ name: "testing-standards", files: [file], installedVersion: PACKAGE_VERSION }],
    });
    const consoleSpy = vi.spyOn(console, "log");

    await runUpdate({ dryRun: true }, tmpDir, ASSETS_DIR, PACKAGE_VERSION);

    expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining("[dry-run] Already at v"));
    expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining(`[dry-run] Would restore missing: ${file}`));
    await expect(fs.access(join(tmpDir, file))).rejects.toThrow();
  });

  it("a same-version run leaves a deleted user-owned (skipExisting) file to the version-change backfill", async () => {
    // session-continuity is skipExisting: an operator who deleted TODO.md on
    // purpose must not see it return on every same-version run.
    await writeManifest(tmpDir, {
      version: PACKAGE_VERSION,
      components: [{ name: "session-continuity", files: ["TODO.md"], installedVersion: PACKAGE_VERSION }],
    });
    const consoleSpy = vi.spyOn(console, "log");

    await runUpdate({}, tmpDir, ASSETS_DIR, PACKAGE_VERSION);

    expect(consoleSpy).toHaveBeenCalledWith("Already up to date.");
    await expect(fs.access(join(tmpDir, "TODO.md"))).rejects.toThrow();
  });

  it("a same-version run does not treat a missing initOnly file as something to restore (EF-17)", async () => {
    await writeManifest(tmpDir, {
      version: PACKAGE_VERSION,
      components: [{ name: "docs-baseline", files: [".gitattributes", ".gitignore"], installedVersion: PACKAGE_VERSION }],
    });
    const consoleSpy = vi.spyOn(console, "log");

    await runUpdate({}, tmpDir, ASSETS_DIR, PACKAGE_VERSION);

    expect(consoleSpy).toHaveBeenCalledWith("Already up to date.");
    await expect(fs.access(join(tmpDir, ".gitattributes"))).rejects.toThrow();
  });

  // File symlinks need a privilege Windows test machines do not have.
  it.skipIf(process.platform === "win32")("keeps a user-owned file that is a link to a missing file", async () => {
    await writeManifest(tmpDir, {
      version: OLD_VERSION,
      components: [{ name: "session-continuity", files: [], installedVersion: OLD_VERSION }],
    });
    await fs.symlink("docs/readme.md", join(tmpDir, "README.md"));

    await runUpdate({}, tmpDir, ASSETS_DIR, PACKAGE_VERSION);

    expect(await fs.readlink(join(tmpDir, "README.md"))).toBe("docs/readme.md");
    expect(JSON.stringify(await readManifestFile(tmpDir))).not.toContain("README.md");
  });

  it("backfills a missing continuity file during update", async () => {
    await runInit({ profile: "lite" }, tmpDir, ASSETS_DIR, PACKAGE_VERSION);
    await removeFixtureDir(join(tmpDir, "TODO.md"));

    await runUpdate({}, tmpDir, ASSETS_DIR, "0.2.0");

    await expect(fs.readFile(join(tmpDir, "TODO.md"), "utf8")).resolves.toContain("# TODO");
  }, HEAVY_TEST_TIMEOUT); // real runInit (~90 files, now hashed too) + real runUpdate; see the note on the test above.

  // ─── Dry-run ───────────────────────────────────────────────────────────────

  it("does not copy files or update manifest on --dry-run", async () => {
    const file = ".arcane/governance/testing-standards.md";
    await writeManifest(tmpDir, {
      version: OLD_VERSION,
      components: [
        {
          name: "testing-standards",
          files: [file],
          installedVersion: OLD_VERSION,
        },
      ],
    });
    await seedComponentFile(tmpDir, file);

    const consoleSpy = vi.spyOn(console, "log");
    await runUpdate({ dryRun: true }, tmpDir, ASSETS_DIR, PACKAGE_VERSION);

    // File still has old content
    const content = await fs.readFile(join(tmpDir, file), "utf8");
    expect(content).toBe("old content");

    // No .bak file
    await expect(fs.stat(join(tmpDir, `${file}.bak`))).rejects.toThrow();

    // Manifest version unchanged
    const manifest = await readManifestFile(tmpDir);
    expect(manifest.version).toBe(OLD_VERSION);

    // Dry-run output
    expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining("[dry-run]"));
    expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining("[dry-run]"));
  });

  it("dry-run prints summary with file count", async () => {
    const file = ".arcane/governance/testing-standards.md";
    await writeManifest(tmpDir, {
      version: OLD_VERSION,
      components: [
        {
          name: "testing-standards",
          files: [file],
          installedVersion: OLD_VERSION,
        },
      ],
    });
    await seedComponentFile(tmpDir, file);

    const consoleSpy = vi.spyOn(console, "log");
    await runUpdate({ dryRun: true }, tmpDir, ASSETS_DIR, PACKAGE_VERSION);

    const summaryLog = consoleSpy.mock.calls.find((c) =>
      (c[0] as string).includes("Would change") && (c[0] as string).includes("files"),
    );
    expect(summaryLog).toBeDefined();
    expect(summaryLog![0]).toContain("1 files");
  });

  // ─── Unknown component (removed from registry) ──────────────────────────────

  it("skips components not found in registry and continues updating others", async () => {
    const file = ".arcane/governance/testing-standards.md";
    await writeManifest(tmpDir, {
      version: OLD_VERSION,
      components: [
        {
          // This component was removed from the registry — should be skipped
          name: "component-that-was-removed-from-registry",
          files: ["some/old/file.md"],
          installedVersion: OLD_VERSION,
        },
        {
          name: "testing-standards",
          files: [file],
          installedVersion: OLD_VERSION,
        },
      ],
    });
    await seedComponentFile(tmpDir, file);

    const consoleSpy = vi.spyOn(console, "log");
    await runUpdate({}, tmpDir, ASSETS_DIR, PACKAGE_VERSION);

    // Prints the skip message for the unknown component
    expect(consoleSpy).toHaveBeenCalledWith(
      expect.stringContaining("not in registry — skipping"),
    );
    // Still updates the known component
    expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining("files changed"));
  });

  it("skips removed component in dry-run mode", async () => {
    await writeManifest(tmpDir, {
      version: OLD_VERSION,
      components: [
        {
          name: "component-that-was-removed-from-registry",
          files: ["some/old/file.md"],
          installedVersion: OLD_VERSION,
        },
      ],
    });

    const consoleSpy = vi.spyOn(console, "log");
    await runUpdate({ dryRun: true }, tmpDir, ASSETS_DIR, PACKAGE_VERSION);

    expect(consoleSpy).toHaveBeenCalledWith(
      expect.stringContaining("not in registry — skipping"),
    );
  });

  // ─── Orphan report + --prune (TODO.md T10) ─────────────────────────────────

  describe("resolveOrphan", () => {
    it("reports without deleting when prune is false", async () => {
      const file = "orphan.md";
      await fs.writeFile(join(tmpDir, file), "content");
      const hash = createHash("sha256").update("content").digest("hex");

      const status = await resolveOrphan(tmpDir, file, hash, false);

      expect(status).toBe("reported");
      await expect(fs.access(join(tmpDir, file))).resolves.toBeUndefined();
    });

    it("prunes a file whose on-disk content still matches its recorded hash", async () => {
      const file = "orphan.md";
      await fs.writeFile(join(tmpDir, file), "content");
      const hash = createHash("sha256").update("content").digest("hex");

      const status = await resolveOrphan(tmpDir, file, hash, true);

      expect(status).toBe("pruned");
      await expect(fs.access(join(tmpDir, file))).rejects.toThrow();
    });

    it("does not prune a file edited since it was recorded, even with prune=true", async () => {
      const file = "orphan.md";
      await fs.writeFile(join(tmpDir, file), "EDITED content");
      const staleHash = createHash("sha256").update("original content").digest("hex");

      const status = await resolveOrphan(tmpDir, file, staleHash, true);

      expect(status).toBe("reported");
      await expect(fs.access(join(tmpDir, file))).resolves.toBeUndefined();
    });

    it("does not prune a file with no recorded hash, even with prune=true", async () => {
      const file = "orphan.md";
      await fs.writeFile(join(tmpDir, file), "content");

      const status = await resolveOrphan(tmpDir, file, undefined, true);

      expect(status).toBe("reported");
      await expect(fs.access(join(tmpDir, file))).resolves.toBeUndefined();
    });

    it("reports not-found when the file is already gone, regardless of prune", async () => {
      expect(await resolveOrphan(tmpDir, "never-existed.md", "somehash", true)).toBe("not-found");
      expect(await resolveOrphan(tmpDir, "never-existed.md", "somehash", false)).toBe("not-found");
    });

    it("refuses a manifest path that resolves outside the target directory, even with prune=true and a matching hash (TODO.md traversal finding)", async () => {
      const outside = await fs.mkdtemp(join(tmpdir(), "update-orphan-outside-"));
      try {
        const victim = join(outside, "keep-me.md");
        await fs.writeFile(victim, "precious");
        const escaping = `../${outside.split(/[\\/]/).pop()}/keep-me.md`;
        const consoleSpy = vi.spyOn(console, "log");

        const status = await resolveOrphan(tmpDir, escaping, hashContent("precious"), true);

        expect(status).toBe("reported");
        await expect(fs.readFile(victim, "utf8")).resolves.toBe("precious");
        expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining("Refused (path escapes the target directory)"));
      } finally {
        await removeFixtureDir(outside);
      }
    });

    it("prunes a file whose only difference from the record is its line endings", async () => {
      const file = "orphan.md";
      await fs.writeFile(join(tmpDir, file), "line one\r\nline two\r\n");
      const recordedAtInstall = hashContent("line one\nline two\n");

      expect(await resolveOrphan(tmpDir, file, recordedAtInstall, true)).toBe("pruned");
    });
  });

  // ─── Line endings and the recorded hash (TODO.md, "a recorded file hash is byte-exact") ──

  describe("line endings", () => {
    const file = ".arcane/governance/testing-standards.md";

    it("a managed file git rewrote from CRLF to LF is untouched: refreshed normally, never merged", async () => {
      const asset = await fs.readFile(join(ASSETS_DIR, file), "utf8");
      // Installed at a time the asset shipped with CRLF (hash recorded from
      // that content), then normalized to LF by a checkout -- or the reverse.
      await seedComponentFile(tmpDir, file, asset.replace(/\n/g, "\r\n"));
      await writeManifest(tmpDir, {
        components: [
          {
            name: "testing-standards",
            files: [file],
            installedVersion: OLD_VERSION,
            fileHashes: { [file]: hashContent(asset) },
          },
        ],
      });
      const consoleSpy = vi.spyOn(console, "log");

      await runUpdate({}, tmpDir, ASSETS_DIR, PACKAGE_VERSION);

      expect(fetchPublishedFileMock).not.toHaveBeenCalled();
      expect(consoleSpy).not.toHaveBeenCalledWith(expect.stringContaining("Merged your edits"));
      expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining("1 files changed"));
      expect(await fs.readFile(join(tmpDir, file), "utf8")).toBe(asset);
    });

    it("a hash recorded before normalization (raw CRLF bytes) still reads the unchanged file as untouched", async () => {
      const asset = await fs.readFile(join(ASSETS_DIR, file), "utf8");
      const crlf = asset.replace(/\n/g, "\r\n");
      await seedComponentFile(tmpDir, file, crlf);
      await writeManifest(tmpDir, {
        components: [
          {
            name: "testing-standards",
            files: [file],
            installedVersion: OLD_VERSION,
            fileHashes: { [file]: createHash("sha256").update(crlf).digest("hex") },
          },
        ],
      });

      await runUpdate({}, tmpDir, ASSETS_DIR, PACKAGE_VERSION);

      expect(fetchPublishedFileMock).not.toHaveBeenCalled();
      const manifest = await readManifestFile(tmpDir);
      // Re-recorded in the normalized form going forward.
      expect(manifest.components[0].fileHashes![file]).toBe(hashContent(asset));
    });

    it("a genuine edit inside a CRLF file is still an edit", async () => {
      const asset = await fs.readFile(join(ASSETS_DIR, file), "utf8");
      await seedComponentFile(tmpDir, file, `${asset}OPERATOR EDIT\n`.replace(/\n/g, "\r\n"));
      await writeManifest(tmpDir, {
        components: [
          {
            name: "testing-standards",
            files: [file],
            installedVersion: OLD_VERSION,
            fileHashes: { [file]: hashContent(asset) },
          },
        ],
      });
      // "Could not fetch" keeps the operator's file and its recorded hash.
      const consoleSpy = vi.spyOn(console, "log");

      await runUpdate({}, tmpDir, ASSETS_DIR, PACKAGE_VERSION);

      expect(fetchPublishedFileMock).toHaveBeenCalledWith(OLD_VERSION, file);
      expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining("left your version untouched"));
      expect(await fs.readFile(join(tmpDir, file), "utf8")).toContain("OPERATOR EDIT");
    });
  });

  describe("orphan report integration", () => {
    it("reports, but does not delete, a file dropped from a component's current file list", async () => {
      const orphanFile = "some/old/file.md";
      await writeManifest(tmpDir, {
        components: [
          {
            name: "testing-standards",
            files: [".arcane/governance/testing-standards.md", orphanFile],
            installedVersion: OLD_VERSION,
          },
        ],
      });
      await seedComponentFile(tmpDir, ".arcane/governance/testing-standards.md");
      await seedComponentFile(tmpDir, orphanFile, "stale content");

      const consoleSpy = vi.spyOn(console, "log");
      await runUpdate({}, tmpDir, ASSETS_DIR, "0.2.0");

      expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining("1 orphaned file"));
      expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining(orphanFile));
      await expect(fs.access(join(tmpDir, orphanFile))).resolves.toBeUndefined();

      // Changed by CS-05, deliberately: an orphan that is still on disk stays
      // TRACKED until it is actually removed. The previous assertion encoded
      // report-once-then-forget, which made `spell update --prune` -- the
      // remedy this very run prints -- find nothing on the next invocation,
      // and left a file Arcane wrote untracked for `spell uninstall`.
      const manifest = await readManifestFile(tmpDir);
      expect(manifest.components[0].files).toContain(orphanFile);

      // ...and it is reported again, every run, until it is resolved.
      consoleSpy.mockClear();
      await runUpdate({}, tmpDir, ASSETS_DIR, "0.3.0");
      expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining("1 orphaned file"));

    });

    // Upgrading across the spell-prompts/claude-commands split used to discard
    // the legacy entry's file list, so a spell retired since that install was
    // left on disk belonging to no component: never reported, unreachable by
    // --prune, and dropped from the manifest in the same run. Observed in a
    // real consumer going 0.15.8 -> 1.2.0.
    describe("legacy component migration", () => {
      const RETIRED = ".github/prompts/spell-bootstrap-business.prompt.md";
      const RETIRED_COMMAND = ".claude/commands/spell-bootstrap-business.md";
      // Still shipped today by one of the replacement components.
      const LIVE = ".github/prompts/spell-open-session.prompt.md";

      async function seedLegacyInstall(extra?: Partial<ArcaneManifest>) {
        const hash = (content: string) => createHash("sha256").update(content).digest("hex");
        await writeManifest(tmpDir, {
          components: [
            {
              name: "spell-prompts",
              files: [RETIRED, LIVE],
              fileHashes: { [RETIRED]: hash("retired prompt"), [LIVE]: hash("live prompt") },
              installedVersion: OLD_VERSION,
            },
            {
              name: "claude-commands",
              files: [RETIRED_COMMAND],
              fileHashes: { [RETIRED_COMMAND]: hash("retired command") },
              installedVersion: OLD_VERSION,
            },
          ],
          ...extra,
        });
        await seedComponentFile(tmpDir, RETIRED, "retired prompt");
        await seedComponentFile(tmpDir, RETIRED_COMMAND, "retired command");
        await seedComponentFile(tmpDir, LIVE, "live prompt");
      }

      it(
        "reports a retired spell's files and keeps them tracked",
        async () => {
          await seedLegacyInstall();
          const consoleSpy = vi.spyOn(console, "log");

          await runUpdate({}, tmpDir, ASSETS_DIR, "0.2.0");

          expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining(RETIRED));
          expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining(RETIRED_COMMAND));
          await expect(fs.access(join(tmpDir, RETIRED))).resolves.toBeUndefined();

          // Still on disk, so still tracked -- otherwise the --prune this run
          // recommends would find nothing on the next invocation.
          const tracked = (await readManifestFile(tmpDir)).components.flatMap((c) => c.files);
          expect(tracked).toContain(RETIRED);
          expect(tracked).toContain(RETIRED_COMMAND);
        },
        VERY_HEAVY_TEST_TIMEOUT,
      );

      it(
        "--prune removes the retired files and drops them from the manifest",
        async () => {
          await seedLegacyInstall();

          await runUpdate({ prune: true }, tmpDir, ASSETS_DIR, "0.2.0");

          await expect(fs.access(join(tmpDir, RETIRED))).rejects.toThrow();
          await expect(fs.access(join(tmpDir, RETIRED_COMMAND))).rejects.toThrow();
          const tracked = (await readManifestFile(tmpDir)).components.flatMap((c) => c.files);
          expect(tracked).not.toContain(RETIRED);
          expect(tracked).not.toContain(RETIRED_COMMAND);
        },
        VERY_HEAVY_TEST_TIMEOUT,
      );

      it(
        "--dry-run --prune deletes nothing",
        async () => {
          await seedLegacyInstall();

          await runUpdate({ prune: true, dryRun: true }, tmpDir, ASSETS_DIR, "0.2.0");

          await expect(fs.access(join(tmpDir, RETIRED))).resolves.toBeUndefined();
          await expect(fs.access(join(tmpDir, RETIRED_COMMAND))).resolves.toBeUndefined();
        },
        VERY_HEAVY_TEST_TIMEOUT,
      );

      // The hazard the obvious fix walks into. `updatedFiles` is per-component,
      // so carrying the legacy files onto one replacement makes every file a
      // DIFFERENT replacement still ships look orphaned -- hash-matching, and
      // therefore deleted under --prune. That is worse than the bug.
      it(
        "never prunes a legacy file that a live replacement still ships",
        async () => {
          await seedLegacyInstall();

          await runUpdate({ prune: true }, tmpDir, ASSETS_DIR, "0.2.0");

          await expect(fs.access(join(tmpDir, LIVE))).resolves.toBeUndefined();
          const tracked = (await readManifestFile(tmpDir)).components.flatMap((c) => c.files);
          expect(tracked).toContain(LIVE);
        },
        VERY_HEAVY_TEST_TIMEOUT,
      );

      it(
        "leaves nothing half-deleted in a repository that takes spells from the user tier",
        async () => {
          // #359: the update refuses without a user tier, so point it at one.
          const restoreHome = await installFakeUserTier("0.2.0");
          try {
            await seedLegacyInstall({ spell_scope: "user" });

            await runUpdate({ prune: true }, tmpDir, ASSETS_DIR, "0.2.0");

            // Opted out: no spell file is managed here, so every one of them is
            // an orphan -- pruned if untouched, never silently forgotten.
            const manifest = await readManifestFile(tmpDir);
            const tracked = manifest.components.flatMap((c) => c.files);
            for (const file of [RETIRED, RETIRED_COMMAND, LIVE]) {
              const onDisk = await fs
                .access(join(tmpDir, file))
                .then(() => true)
                .catch(() => false);
              expect(onDisk).toBe(tracked.includes(file));
            }
          } finally {
            await restoreHome();
          }
        },
        VERY_HEAVY_TEST_TIMEOUT,
      );
    });

    it("--prune deletes an orphaned file whose hash was recorded and still matches", async () => {
      const orphanFile = "some/old/file.md";
      const orphanHash = createHash("sha256").update("stale content").digest("hex");
      await writeManifest(tmpDir, {
        components: [
          {
            name: "testing-standards",
            files: [".arcane/governance/testing-standards.md", orphanFile],
            installedVersion: OLD_VERSION,
            fileHashes: { [orphanFile]: orphanHash },
          },
        ],
      });
      await seedComponentFile(tmpDir, ".arcane/governance/testing-standards.md");
      await seedComponentFile(tmpDir, orphanFile, "stale content");

      await runUpdate({ prune: true }, tmpDir, ASSETS_DIR, "0.2.0");

      await expect(fs.access(join(tmpDir, orphanFile))).rejects.toThrow();
      // Gone from disk, so gone from the manifest: a tracked orphan is kept
      // only while it is still there to prune (CS-05).
      const manifest = await readManifestFile(tmpDir);
      expect(manifest.components[0].files).not.toContain(orphanFile);
    });

    it("--prune reports but does not delete an orphaned file with no recorded hash", async () => {
      const orphanFile = "some/old/file.md";
      await writeManifest(tmpDir, {
        components: [
          {
            name: "testing-standards",
            files: [".arcane/governance/testing-standards.md", orphanFile],
            installedVersion: OLD_VERSION,
            // No fileHashes entry for orphanFile -- predates ARC-038.
          },
        ],
      });
      await seedComponentFile(tmpDir, ".arcane/governance/testing-standards.md");
      await seedComponentFile(tmpDir, orphanFile, "stale content");

      const consoleSpy = vi.spyOn(console, "log");
      await runUpdate({ prune: true }, tmpDir, ASSETS_DIR, "0.2.0");

      expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining("no recorded hash"));
      await expect(fs.access(join(tmpDir, orphanFile))).resolves.toBeUndefined();
    });

    it("does not delete anything, but still reports, on --dry-run --prune", async () => {
      const orphanFile = "some/old/file.md";
      const orphanHash = createHash("sha256").update("stale content").digest("hex");
      await writeManifest(tmpDir, {
        components: [
          {
            name: "testing-standards",
            files: [".arcane/governance/testing-standards.md", orphanFile],
            installedVersion: OLD_VERSION,
            fileHashes: { [orphanFile]: orphanHash },
          },
        ],
      });
      await seedComponentFile(tmpDir, ".arcane/governance/testing-standards.md");
      await seedComponentFile(tmpDir, orphanFile, "stale content");

      const consoleSpy = vi.spyOn(console, "log");
      await runUpdate({ dryRun: true, prune: true }, tmpDir, ASSETS_DIR, "0.2.0");

      expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining("[dry-run] Found"));
      await expect(fs.access(join(tmpDir, orphanFile))).resolves.toBeUndefined();
    });

    it("reports and prunes every file of a component removed from the registry entirely, dropping its manifest entry", async () => {
      const orphanFile = "some/old/file.md";
      const orphanHash = createHash("sha256").update("stale content").digest("hex");
      await writeManifest(tmpDir, {
        components: [
          {
            name: "component-that-was-removed-from-registry",
            files: [orphanFile],
            installedVersion: OLD_VERSION,
            fileHashes: { [orphanFile]: orphanHash },
          },
        ],
      });
      await seedComponentFile(tmpDir, orphanFile, "stale content");

      await runUpdate({ prune: true }, tmpDir, ASSETS_DIR, "0.2.0");

      await expect(fs.access(join(tmpDir, orphanFile))).rejects.toThrow();
      const manifest = await readManifestFile(tmpDir);
      expect(
        manifest.components.find((c) => c.name === "component-that-was-removed-from-registry"),
      ).toBeUndefined();
    });
  });

  // ─── --user: the per-user tier (ARC-045 decision 3 / CS-04) ────────────────
  // tmpDir is the home directory; the store is its `.arcane` child. The
  // fixture is a real `runInit --user`, so these run against exactly the
  // manifest and fan-out record the product writes.

  // Every test here runs a real user-tier runUpdate (spell render + fan-out to two client
  // trees) after a real runInit in beforeEach. Alone each takes ~0.4 s; under full-suite
  // contention a different one crossed the 5 s default on 3 of 5 Windows runs (TODO.md,
  // "MEDIUM (test infrastructure)"), so the budget is set on the describe, not per test.
  describe("--user", { timeout: HEAVY_TEST_TIMEOUT }, () => {
    let home: string;
    let storeRoot: string;
    const storeFile = storeSpellPath("spell-status");
    const codexFile = USER_FANOUT_PATHS.codex("spell-status");
    const claudeFile = USER_FANOUT_PATHS.claude("spell-status");

    beforeEach(async () => {
      home = tmpDir;
      storeRoot = join(home, ".arcane");
      vi.spyOn(console, "log").mockImplementation(() => {});
      await runInit({ user: true }, storeRoot, ASSETS_DIR, PACKAGE_VERSION);
      vi.mocked(console.log).mockClear();
      inspectGitRepositoryMock.mockClear();
    });

    it("runs no git check and asks no retrofit question", async () => {
      const { select, confirm } = await import("@inquirer/prompts");
      vi.mocked(select).mockClear();
      vi.mocked(confirm).mockClear();
      // Force a TTY: the retrofit wizard is TTY-gated, so without this the
      // prompt assertions would hold for a repository manifest too and prove
      // nothing about the user tier (review finding F5).
      const realIsTTY = process.stdin.isTTY;
      process.stdin.isTTY = true;
      try {
        await runUpdate({ user: true }, storeRoot, ASSETS_DIR, "0.2.0");
      } finally {
        process.stdin.isTTY = realIsTTY;
      }

      expect(inspectGitRepositoryMock).not.toHaveBeenCalled();
      expect(vi.mocked(select)).not.toHaveBeenCalled();
      expect(vi.mocked(confirm)).not.toHaveBeenCalled();
      expect((await readManifestFile(storeRoot)).version).toBe("0.2.0");
    });

    it("--dry-run with a deleted store spell previews the restore and the fan-out without throwing (review F1)", async () => {
      await removeFixtureDir(join(storeRoot, storeFile));

      await expect(runUpdate({ user: true, dryRun: true }, storeRoot, ASSETS_DIR, PACKAGE_VERSION)).resolves.toBeUndefined();
      expect(console.log).toHaveBeenCalledWith(expect.stringContaining(`[dry-run] Would restore missing: ${storeFile}`));
      await expect(fs.access(join(storeRoot, storeFile))).rejects.toThrow();
      // Rendered from the vendor asset and found current on disk: nothing to write.
      expect(vi.mocked(console.log).mock.calls.some((c) => String(c[0]).includes("Would write"))).toBe(false);

      // The version-change dry run takes the other path to the same fan-out call.
      await expect(runUpdate({ user: true, dryRun: true }, storeRoot, ASSETS_DIR, "0.2.0")).resolves.toBeUndefined();
      await expect(fs.access(join(storeRoot, storeFile))).rejects.toThrow();
    });

    it("--prune removes an orphaned store spell and, with it, the client files it fanned out", async () => {
      // A spell the registry no longer ships: tracked, on disk and recorded, but absent from the registry.
      const manifest = await readManifestFile(storeRoot);
      const oldStore = storeSpellPath("spell-old");
      const oldCodex = USER_FANOUT_PATHS.codex("spell-old");
      const oldClaude = USER_FANOUT_PATHS.claude("spell-old");
      await fs.writeFile(join(storeRoot, oldStore), await fs.readFile(join(storeRoot, storeFile), "utf8"), "utf8");
      for (const rel of [oldCodex, oldClaude]) {
        await fs.mkdir(join(home, rel, ".."), { recursive: true });
        await fs.writeFile(join(home, rel), "shim for spell-old\n", "utf8");
      }
      const component = manifest.components.find((c) => c.files.includes(storeFile))!;
      component.files.push(oldStore);
      component.fileHashes![oldStore] = await hashFile(join(storeRoot, oldStore));
      manifest.fanout![oldCodex] = await hashFile(join(home, oldCodex));
      manifest.fanout![oldClaude] = await hashFile(join(home, oldClaude));
      await fs.writeFile(join(storeRoot, ".arcane.json"), JSON.stringify(manifest, null, 2));

      await runUpdate({ user: true, prune: true }, storeRoot, ASSETS_DIR, "0.2.0");

      await expect(fs.access(join(storeRoot, oldStore))).rejects.toThrow();
      await expect(fs.access(join(home, oldCodex))).rejects.toThrow();
      await expect(fs.access(join(home, ".agents/skills/spell-old"))).rejects.toThrow();
      await expect(fs.access(join(home, oldClaude))).rejects.toThrow();
      const after = await readManifestFile(storeRoot);
      expect(after.fanout![oldCodex]).toBeUndefined();
      expect(after.fanout![oldClaude]).toBeUndefined();
      expect(after.components.some((c) => c.files.includes(oldStore))).toBe(false);
      // The live spell is untouched.
      await expect(fs.access(join(home, codexFile))).resolves.toBeUndefined();
    });

    it("refuses a scope: user manifest found outside the store when --user is not given (review F4)", async () => {
      const elsewhere = await fs.mkdtemp(join(tmpdir(), "update-user-misplaced-"));
      const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      const exitSpy = vi.spyOn(process, "exit").mockImplementation((() => {}) as never);
      try {
        await fs.writeFile(
          join(elsewhere, ".arcane.json"),
          JSON.stringify({ version: PACKAGE_VERSION, profile: "full", installedAt: "x", components: [], scope: "user" }),
        );

        await runUpdate({}, elsewhere, ASSETS_DIR, PACKAGE_VERSION);

        expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining("is not the store"));
        expect(exitSpy).toHaveBeenCalledWith(1);
        expect(inspectGitRepositoryMock).not.toHaveBeenCalled();
        await expect(fs.access(join(elsewhere, "..", ".agents"))).rejects.toThrow();
      } finally {
        await removeFixtureDir(elsewhere);
      }
    });

    it("prints 'Already up to date.' at the same version and leaves an intact fan-out untouched", async () => {
      const before = await readManifestFile(storeRoot);

      await runUpdate({ user: true }, storeRoot, ASSETS_DIR, PACKAGE_VERSION);

      expect(console.log).toHaveBeenCalledWith("Already up to date.");
      expect(await readManifestFile(storeRoot)).toEqual(before);
    });

    it("a same-version run restores a deleted client file even though the store itself is intact", async () => {
      await removeFixtureDir(join(home, claudeFile));

      await runUpdate({ user: true }, storeRoot, ASSETS_DIR, PACKAGE_VERSION);

      expect(console.log).toHaveBeenCalledWith("Already up to date.");
      expect(console.log).toHaveBeenCalledWith(expect.stringContaining("Wrote 1 client file(s): 1 Claude Code commands."));
      const manifest = await readManifestFile(storeRoot);
      expect(manifest.fanout![claudeFile]).toBe(await hashFile(join(home, claudeFile)));
    });

    it("a same-version run restores a deleted store spell through the ordinary restore path", async () => {
      await removeFixtureDir(join(storeRoot, storeFile));

      await runUpdate({ user: true }, storeRoot, ASSETS_DIR, PACKAGE_VERSION);

      expect(console.log).toHaveBeenCalledWith(expect.stringContaining("1 tracked file is missing — restoring"));
      expect(console.log).toHaveBeenCalledWith(expect.stringContaining(`Restored missing: ${storeFile}`));
      expect(await fs.readFile(join(storeRoot, storeFile), "utf8")).toBe(
        await fs.readFile(join(ASSETS_DIR, ".arcane/spells/spell-status.md"), "utf8"),
      );
    });

    it("an edited store spell goes through the three-way merge, fetching the published file by its ASSET path", async () => {
      const vendor = await fs.readFile(join(ASSETS_DIR, ".arcane/spells/spell-status.md"), "utf8");
      fetchPublishedFileMock.mockResolvedValue(vendor);
      await fs.appendFile(join(storeRoot, storeFile), "\nOPERATOR EDIT IN THE STORE\n");

      await runUpdate({ user: true }, storeRoot, ASSETS_DIR, "0.2.0");

      expect(fetchPublishedFileMock).toHaveBeenCalledWith(PACKAGE_VERSION, ".arcane/spells/spell-status.md");
      expect(console.log).toHaveBeenCalledWith(expect.stringContaining(`Merged your edits into: ${storeFile}`));
      expect(await fs.readFile(join(storeRoot, storeFile), "utf8")).toContain("OPERATOR EDIT IN THE STORE");
      // The vendor hash is recorded (variant D rule), so the edit survives the next update too.
      const manifest = await readManifestFile(storeRoot);
      const component = manifest.components.find((c) => c.files.includes(storeFile))!;
      expect(component.fileHashes![storeFile]).toBe(await hashFile(join(ASSETS_DIR, ".arcane/spells/spell-status.md")));
    });

    it("keeps an edited client file, says so, and carries its recorded hash forward across a version bump", async () => {
      const before = await readManifestFile(storeRoot);
      const edited = `${await fs.readFile(join(home, codexFile), "utf8")}\nOPERATOR EDIT\n`;
      await fs.writeFile(join(home, codexFile), edited, "utf8");

      await runUpdate({ user: true }, storeRoot, ASSETS_DIR, "0.2.0");

      expect(await fs.readFile(join(home, codexFile), "utf8")).toBe(edited);
      expect(console.log).toHaveBeenCalledWith(expect.stringContaining("Kept 1 customized client file(s) untouched"));
      const manifest = await readManifestFile(storeRoot);
      expect(manifest.fanout![codexFile]).toBe(before.fanout![codexFile]);
      expect(manifest.version).toBe("0.2.0");
    });

    it("--dry-run reports the client-file decisions and writes nothing", async () => {
      await removeFixtureDir(join(home, claudeFile));
      const before = await readManifestFile(storeRoot);

      await runUpdate({ user: true, dryRun: true }, storeRoot, ASSETS_DIR, "0.2.0");

      expect(console.log).toHaveBeenCalledWith(expect.stringContaining("[dry-run] Would write 1 client file(s)"));
      expect(console.log).toHaveBeenCalledWith(expect.stringContaining("[dry-run] Would change"));
      await expect(fs.access(join(home, claudeFile))).rejects.toThrow();
      expect(await readManifestFile(storeRoot)).toEqual(before);
    });

    it("points a missing store at spell init --user", async () => {
      const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      const exitSpy = vi.spyOn(process, "exit").mockImplementation((() => {}) as never);
      const emptyHome = await fs.mkdtemp(join(tmpdir(), "update-user-empty-"));
      try {
        await runUpdate({ user: true }, join(emptyHome, ".arcane"), ASSETS_DIR, PACKAGE_VERSION);
        expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('spell init --user'));
        expect(exitSpy).toHaveBeenCalledWith(1);
      } finally {
        await removeFixtureDir(emptyHome);
      }
    });
  });

  // ─── The repository opt-out (ARC-045 decision 4 / CS-05) ───────────────────
  // Opting out installs nothing spell-shaped and turns whatever is already on
  // disk into orphans -- reported always, deleted only under --prune, and only
  // while the recorded hash still holds. No new prune logic: this exercises the
  // machinery TODO.md T10 already shipped, through the new door.

  describe("spell_scope", () => {
    const SPELL_PREFIXES = [".arcane/spells/", ".github/prompts/", ".claude/commands/", ".agents/skills/"];
    const isSpellFile = (f: string) => SPELL_PREFIXES.some((p) => f.startsWith(p));

    async function optIn() {
      const m = await readManifestFile(tmpDir);
      await fs.writeFile(join(tmpDir, ".arcane.json"), JSON.stringify({ ...m, spell_scope: "user" }, null, 2));
    }

    async function spellFilesOnDisk(): Promise<number> {
      let n = 0;
      for (const dir of [".arcane/spells", ".github/prompts", ".claude/commands", ".agents/skills"]) {
        try {
          n += (await fs.readdir(join(tmpDir, dir))).length;
        } catch {
          // absent
        }
      }
      return n;
    }

    // #359: a user-scoped repository refuses to update when the machine has
    // no user tier. These tests exercise the opt-out itself, so they point
    // the tier at a temp home holding a store manifest; before this they
    // depended on whether the machine running them had a real ~/.arcane.
    let restoreHome: () => Promise<void>;

    beforeEach(async () => {
      restoreHome = await installFakeUserTier(PACKAGE_VERSION);
      await runInit({ profile: "lite" }, tmpDir, ASSETS_DIR, PACKAGE_VERSION);
      vi.mocked(console.log).mockClear?.();
    });

    afterEach(async () => {
      await restoreHome();
    });

    it("reports every spell file as unmanaged on the very next same-version update, and deletes none", async () => {
      const before = await spellFilesOnDisk();
      expect(before).toBeGreaterThan(0);
      await optIn();
      const consoleSpy = vi.spyOn(console, "log");

      await runUpdate({}, tmpDir, ASSETS_DIR, PACKAGE_VERSION);

      const output = consoleSpy.mock.calls.map((c) => String(c[0])).join("\n");
      // Not "Already up to date." -- the opt-out has to be visible on the run
      // right after the field is edited, not at the next release.
      expect(consoleSpy).not.toHaveBeenCalledWith("Already up to date.");
      expect(output).toContain("no longer managed here");
      expect(output).toContain("orphaned file(s)");
      expect(output).toContain("takes its spells from the user tier");
      expect(output).toContain("spell update --prune");
      expect(await spellFilesOnDisk()).toBe(before);
    }, VERY_HEAVY_TEST_TIMEOUT);

    it("--prune removes the untouched spell files and keeps an edited one, naming it", async () => {
      const edited = ".github/prompts/spell-status.prompt.md";
      await fs.appendFile(join(tmpDir, edited), "\nOPERATOR EDIT\n");
      await optIn();
      const consoleSpy = vi.spyOn(console, "log");

      await runUpdate({ prune: true }, tmpDir, ASSETS_DIR, PACKAGE_VERSION);

      const output = consoleSpy.mock.calls.map((c) => String(c[0])).join("\n");
      expect(output).toContain(`Orphaned but edited since install — not pruning: ${edited}`);
      await expect(fs.readFile(join(tmpDir, edited), "utf8")).resolves.toContain("OPERATOR EDIT");
      // Everything else went, including the canonical folder.
      await expect(fs.access(join(tmpDir, ".arcane/spells/spell-status.md"))).rejects.toThrow();
      await expect(fs.access(join(tmpDir, ".claude/commands/spell-status.md"))).rejects.toThrow();
      // Governance is untouched by the opt-out.
      await expect(fs.access(join(tmpDir, ".arcane/governance/git-conventions.md"))).resolves.toBeUndefined();
      const manifest = await readManifestFile(tmpDir);
      expect(manifest.components.flatMap((c) => c.files).filter(isSpellFile)).toEqual([edited]);
    }, VERY_HEAVY_TEST_TIMEOUT);

    it("--dry-run reports the same decisions and deletes nothing", async () => {
      const before = await spellFilesOnDisk();
      await optIn();
      const consoleSpy = vi.spyOn(console, "log");

      await runUpdate({ prune: true, dryRun: true }, tmpDir, ASSETS_DIR, PACKAGE_VERSION);

      const output = consoleSpy.mock.calls.map((c) => String(c[0])).join("\n");
      expect(output).toContain("[dry-run] Found");
      expect(output).toContain("takes its spells from the user tier");
      expect(await spellFilesOnDisk()).toBe(before);
    }, VERY_HEAVY_TEST_TIMEOUT);

    it("installs no spell files across a version bump while it is opted in", async () => {
      await optIn();
      await runUpdate({ prune: true }, tmpDir, ASSETS_DIR, PACKAGE_VERSION);
      expect(await spellFilesOnDisk()).toBe(0);

      await runUpdate({}, tmpDir, ASSETS_DIR, "0.2.0");

      expect(await spellFilesOnDisk()).toBe(0);
      const manifest = await readManifestFile(tmpDir);
      expect(manifest.version).toBe("0.2.0");
      expect(manifest.components.flatMap((c) => c.files).filter(isSpellFile)).toEqual([]);
      // The components themselves stay listed, so switching back has somewhere to land.
      expect(manifest.components.some((c) => c.name.startsWith("spells-"))).toBe(true);
    }, VERY_HEAVY_TEST_TIMEOUT);

    it("switching back to repo reinstalls every spell file on the next update", async () => {
      const before = await spellFilesOnDisk();
      await optIn();
      await runUpdate({ prune: true }, tmpDir, ASSETS_DIR, PACKAGE_VERSION);
      expect(await spellFilesOnDisk()).toBe(0);

      const m = await readManifestFile(tmpDir);
      await fs.writeFile(join(tmpDir, ".arcane.json"), JSON.stringify({ ...m, spell_scope: "repo" }, null, 2));
      await runUpdate({}, tmpDir, ASSETS_DIR, PACKAGE_VERSION);

      expect(await spellFilesOnDisk()).toBe(before);
      await expect(fs.access(join(tmpDir, ".arcane/spells/spell-status.md"))).resolves.toBeUndefined();
    }, VERY_HEAVY_TEST_TIMEOUT);

    it("a repository that has not opted in is untouched by any of this", async () => {
      const before = await spellFilesOnDisk();
      const consoleSpy = vi.spyOn(console, "log");

      await runUpdate({}, tmpDir, ASSETS_DIR, PACKAGE_VERSION);

      expect(consoleSpy).toHaveBeenCalledWith("Already up to date.");
      expect(await spellFilesOnDisk()).toBe(before);
    }, VERY_HEAVY_TEST_TIMEOUT);
  });

});

// ─── Built binary integration tests ──────────────────────────────────────────

describe.skipIf(!BIN)("spell update — built CLI integration", () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(join(tmpdir(), "update-bin-test-"));
  });

  afterEach(async () => {
    await removeFixtureDir(tmpDir);
  });

  it("exits 1 with helpful message when not initialized", () => {
    const result = spawnSync("node", [BIN!, "update"], {
      cwd: tmpDir,
      encoding: "utf8",
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("spell init");
  });

  it("refuses a manifest-backed update outside a Git repository", async () => {
    await writeManifest(tmpDir);

    const result = spawnSync("node", [BIN!, "update"], {
      cwd: tmpDir,
      encoding: "utf8",
    });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("not a Git repository");
  });

  it("refuses a manifest-backed update when Git has no commits", async () => {
    await writeManifest(tmpDir);
    runGit(tmpDir, ["init"]);

    const result = spawnSync("node", [BIN!, "update"], {
      cwd: tmpDir,
      encoding: "utf8",
    });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("no commits");
  });

  it("refuses a manifest-backed update when the working tree is dirty", async () => {
    await writeManifest(tmpDir);
    await fs.writeFile(join(tmpDir, "tracked.txt"), "baseline");
    commitBaseline(tmpDir);
    await fs.writeFile(join(tmpDir, "tracked.txt"), "changed");

    const result = spawnSync("node", [BIN!, "update"], {
      cwd: tmpDir,
      encoding: "utf8",
    });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("1 uncommitted change");
  });

  it("prints 'Already up to date.' when version matches", async () => {
    await fs.writeFile(
      join(tmpDir, ".arcane.json"),
      JSON.stringify({
        version: REAL_PKG_VERSION,
        profile: "lite",
        installedAt: "2026-01-01T00:00:00.000Z",
        components: [
          {
            name: "testing-standards",
            files: [".arcane/governance/testing-standards.md"],
            installedVersion: REAL_PKG_VERSION,
          },
        ],
      }),
    );
    // Present on disk: genuinely up to date. A missing tracked file at the
    // same version is restored instead (CS-03) -- covered by the handler tests.
    await fs.mkdir(join(tmpDir, ".arcane", "governance"), { recursive: true });
    await fs.writeFile(join(tmpDir, ".arcane", "governance", "testing-standards.md"), "installed\n");
    commitBaseline(tmpDir);

    const result = spawnSync("node", [BIN!, "update"], {
      cwd: tmpDir,
      encoding: "utf8",
    });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("Already up to date.");
  });

  // The manifest is the one file `update` always rewrites, so on a CRLF
  // checkout it was the one file `update` always dirtied -- and the clean-tree
  // gate then refused the next run.
  it("leaves a CRLF manifest on CRLF after a same-version restore", async () => {
    const file = ".arcane/governance/testing-standards.md";
    const manifest = {
      version: REAL_PKG_VERSION,
      profile: "lite",
      installedAt: "2026-01-01T00:00:00.000Z",
      components: [{ name: "testing-standards", files: [file], installedVersion: REAL_PKG_VERSION }],
    };
    // Tracked but absent on disk: the same-version restore path, which is the
    // run that actually rewrites the manifest (CS-03).
    await fs.writeFile(
      join(tmpDir, ".arcane.json"),
      JSON.stringify(manifest, null, 2).replaceAll("\n", "\r\n"),
    );
    runGit(tmpDir, ["init"]);
    runGit(tmpDir, ["config", "core.autocrlf", "true"]);
    runGit(tmpDir, ["config", "user.name", "Arcane Tests"]);
    runGit(tmpDir, ["config", "user.email", "arcane-tests@example.invalid"]);
    runGit(tmpDir, ["add", "-A"]);
    runGit(tmpDir, ["commit", "-m", "test: seed a CRLF manifest"]);

    const result = spawnSync("node", [BIN!, "update"], {
      cwd: tmpDir,
      encoding: "utf8",
      env: { ...process.env, ARCANE_ASSETS_DIR: join(process.cwd(), "src/assets") },
    });

    expect(result.status).toBe(0);
    const content = await fs.readFile(join(tmpDir, ".arcane.json"), "utf-8");
    expect(/(?<!\r)\n/.test(content)).toBe(false);
  }, VERY_HEAVY_TEST_TIMEOUT);

  it("--dry-run exits 0 and prints dry-run output", async () => {
    const file = ".arcane/governance/testing-standards.md";
    await fs.mkdir(join(tmpDir, ".arcane", "governance"), { recursive: true });
    await fs.writeFile(join(tmpDir, file), "old content");
    await fs.writeFile(
      join(tmpDir, ".arcane.json"),
      JSON.stringify({
        version: OLD_VERSION,
        profile: "lite",
        installedAt: "2026-01-01T00:00:00.000Z",
        components: [
          {
            name: "testing-standards",
            files: [file],
            installedVersion: OLD_VERSION,
          },
        ],
      }),
    );
    commitBaseline(tmpDir);

    const result = spawnSync(
      "node",
      [BIN!, "update", "--dry-run"],
      {
        cwd: tmpDir,
        encoding: "utf8",
        timeout: 30_000,
        env: { ...process.env, ARCANE_ASSETS_DIR: join(process.cwd(), "src/assets") },
      },
    );
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("[dry-run]");
    // File not touched
    const content = await fs.readFile(join(tmpDir, file), "utf8");
    expect(content).toBe("old content");
  }, VERY_HEAVY_TEST_TIMEOUT);
});

describe("defaultScopePatch — the store-only preference (ARC-048)", () => {
  const store = (pref?: "repo" | "user") =>
    ({
      version: "1.4.0",
      profile: "full" as const,
      installedAt: "x",
      components: [],
      scope: "user" as const,
      ...(pref === undefined ? {} : { default_spell_scope: pref }),
    });

  it("asks for nothing when the flag was not passed", () => {
    expect(defaultScopePatch({}, store())).toBeUndefined();
    expect(defaultScopePatch({}, store("user"))).toBeUndefined();
  });

  it("records a change", () => {
    expect(defaultScopePatch({ defaultScope: "user" }, store())).toEqual({ default_spell_scope: "user" });
    expect(defaultScopePatch({ defaultScope: "repo" }, store("user"))).toEqual({ default_spell_scope: "repo" });
  });

  it("asks for nothing when the store already says that", () => {
    expect(defaultScopePatch({ defaultScope: "user" }, store("user"))).toBeUndefined();
    expect(defaultScopePatch({ defaultScope: "repo" }, store("repo"))).toBeUndefined();
  });
});

describe("missingTierWarning — the loud gate (ARC-048)", () => {
  let home: string;

  beforeEach(async () => {
    home = await fs.mkdtemp(join(tmpdir(), "missing-tier-"));
  });
  afterEach(async () => {
    await removeFixtureDir(home);
  });

  it("says nothing for a repository that carries its own spells", async () => {
    expect(await missingTierWarning("repo", "repo", home)).toEqual([]);
  });

  it("says nothing on a user-tier run — that run IS the tier", async () => {
    expect(await missingTierWarning("user", "user", home)).toEqual([]);
  });

  it("warns when a repository depends on a tier that is not installed", async () => {
    const lines = (await missingTierWarning("repo", "user", home)).join("\n");
    expect(lines).toContain("is not installed");
    expect(lines).toContain("spell init --user");
    // Names the actual store path, not a guess.
    expect(lines).toContain(join(home, ".arcane"));
  });

  it("says nothing once the tier is there", async () => {
    await fs.mkdir(join(home, ".arcane"), { recursive: true });
    await fs.writeFile(
      join(home, ".arcane", ".arcane.json"),
      JSON.stringify({ version: "1.4.0", profile: "full", installedAt: "x", components: [], scope: "user" }),
    );
    expect(await missingTierWarning("repo", "user", home)).toEqual([]);
  });

  it("names the store under the home, never a directory beside the project", async () => {
    // Regression: an early version passed `runUpdate`'s homeDir, which is
    // dirname(targetDir) -- the home only on a user-tier run, and the
    // repository's PARENT on a repo run. It named a .arcane beside the
    // project that was never going to exist.
    const lines = (await missingTierWarning("repo", "user", home)).join("\n");
    expect(lines).toContain(userTierRoot(home));
    expect(lines).not.toContain(join(home, "repo"));
  });
});
