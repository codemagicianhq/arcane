// `spell uninstall` deletes only what Arcane wrote and is still unchanged. A
// project document that was filled in, an edited standard, a persona or a hook
// stays where it is and is named, on a dry run too.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { promises as fs } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import type { ArcaneManifest } from "../src/types.js";
import { hashContent } from "../src/modules/copier.js";
import { createFixtureDir, removeFixtureDir } from "./helpers/fixture-dir.js";
import { VERY_HEAVY_TEST_TIMEOUT } from "./helpers/timeouts.js";

vi.mock("@inquirer/prompts", () => ({
  select: vi.fn(),
  confirm: vi.fn(),
  checkbox: vi.fn(),
  input: vi.fn(),
  Separator: class {},
}));

const { runInit } = await import("../src/commands/init.js");
const { runUpdate } = await import("../src/commands/update.js");
const { runUninstall } = await import("../src/commands/uninstall.js");
const { runAgentsInit } = await import("../src/modules/agents.js");
const { confirm } = await import("@inquirer/prompts");

const ASSETS_DIR = join(process.cwd(), "src/assets");
const PROJECT_DOCS = ["README.md", "project.md", "TODO.md", "DECISIONS.md", "ai-context/system-prompt-context.md"];
const STANDARD = ".arcane/governance/git-conventions.md";
const OTHER_STANDARD = ".arcane/governance/testing-standards.md";
const DEFINITION = ".arcane/agents/architecture-lead.yaml";
const OTHER_DEFINITION = ".arcane/agents/orchestrator.yaml";
const ROSTER = ".arcane/agents.yaml";
const ROSTER_SETUP = { profile: "base", naming: "arcanos" } as const;

let dir: string;
let home: string;
let log: ReturnType<typeof vi.spyOn>;

beforeEach(async () => {
  dir = await createFixtureDir("uninstall-edits-");
  home = await createFixtureDir("uninstall-edits-home-");
  // Agent setup and the user tier write under the home directory.
  vi.stubEnv("HOME", home);
  vi.stubEnv("USERPROFILE", home);
  log = vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(async () => {
  log.mockRestore();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
  await removeFixtureDir(dir);
  await removeFixtureDir(home);
});

async function put(file: string, content: string, root = dir): Promise<void> {
  await fs.mkdir(dirname(join(root, file)), { recursive: true });
  await fs.writeFile(join(root, file), content);
}

const read = (file: string, root = dir) => fs.readFile(join(root, file), "utf8");
const exists = (file: string, root = dir) => fs.lstat(join(root, file)).then(() => true, () => false);
const printed = () => log.mock.calls.map((call: unknown[]) => call.map(String).join(" ")).join("\n");

/** Appends a line of the operator's own, and returns the new content. */
async function edit(file: string, root = dir): Promise<string> {
  const content = `${await read(file, root)}\nMy own words.\n`;
  await put(file, content, root);
  return content;
}

const init = () => runInit({ profile: "full" }, dir, ASSETS_DIR, "0.1.0");
const uninstall = (options: Parameters<typeof runUninstall>[0] = { yes: true }) =>
  runUninstall(options, dir, ASSETS_DIR);

async function writeManifest(components: ArcaneManifest["components"], root = dir): Promise<void> {
  await put(
    ".arcane.json",
    JSON.stringify({ version: "0.1.0", profile: "full", installedAt: "2026-01-01T00:00:00.000Z", components }),
    root,
  );
}

const component = (name: string, files: string[], fileHashes?: Record<string, string>) => ({
  name,
  files,
  installedVersion: "0.1.0",
  ...(fileHashes ? { fileHashes } : {}),
});

describe("files .arcane.json lists", () => {
  it("keeps the ones edited since Arcane wrote them, names them and removes the rest", async () => {
    await init();
    const edited = ["README.md", "DECISIONS.md", "TODO.md", ".gitattributes", STANDARD];
    const contents = new Map<string, string>();
    for (const file of edited) contents.set(file, await edit(file));

    await uninstall();

    for (const [file, content] of contents) {
      expect(await read(file), file).toBe(content);
      expect(printed()).toContain(`${file} (edited since Arcane wrote it)`);
    }
    expect(await exists("project.md")).toBe(false);
    expect(await exists(OTHER_STANDARD)).toBe(false);
    expect(await exists(".arcane.json")).toBe(false);
    expect(printed()).toContain("Kept 5 item(s)");
  }, VERY_HEAVY_TEST_TIMEOUT);

  it("lists what it would remove and keep on a dry run, deleting nothing", async () => {
    await init();
    await edit("DECISIONS.md");

    await uninstall({ dryRun: true });

    expect(printed()).toContain("[dry-run] Would keep: DECISIONS.md (edited since Arcane wrote it)");
    expect(printed()).not.toContain("Would remove: DECISIONS.md");
    expect(printed()).toContain("[dry-run] Would remove: project.md");
    expect(await exists("project.md")).toBe(true);
    expect(await exists(".arcane.json")).toBe(true);
  }, VERY_HEAVY_TEST_TIMEOUT);

  it("says in the confirmation how many files it will keep", async () => {
    await init();
    await edit("DECISIONS.md");
    vi.mocked(confirm).mockResolvedValue(false);

    await uninstall({});

    const { message } = vi.mocked(confirm).mock.calls[0][0] as { message: string };
    expect(message).toContain("keep 1");
    expect(await exists("project.md")).toBe(true);
  }, VERY_HEAVY_TEST_TIMEOUT);

  it("still knows an unchanged project document after spell update", async () => {
    const git = (...args: string[]) =>
      expect(spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { cwd: dir }).status).toBe(0);
    git("init", "-q");
    await init();
    const decisions = await edit("DECISIONS.md");
    git("add", "-A");
    git("commit", "-qm", "baseline", "--no-verify");
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await runUpdate({}, dir, ASSETS_DIR, "0.1.1");

    await uninstall();

    expect(await read("DECISIONS.md")).toBe(decisions);
    for (const file of PROJECT_DOCS.filter((f) => f !== "DECISIONS.md")) {
      expect(await exists(file), file).toBe(false);
    }
  }, VERY_HEAVY_TEST_TIMEOUT);

  describe("with no recorded hash", () => {
    it("keeps a project document, even one identical to the template", async () => {
      const template = await read("DECISIONS.md", ASSETS_DIR);
      await put("DECISIONS.md", template);
      await put("TODO.md", "# Ours\n");
      // What an older `init --force`, or an older `update`, left behind.
      await writeManifest([component("session-continuity", ["DECISIONS.md", "TODO.md"])]);

      await uninstall();

      expect(await read("DECISIONS.md")).toBe(template);
      expect(await read("TODO.md")).toBe("# Ours\n");
      expect(printed()).toContain("DECISIONS.md (Arcane has no record of writing it)");
    });

    it("removes another file only when it is identical to the packaged one", async () => {
      await put(STANDARD, (await read(STANDARD, ASSETS_DIR)).replaceAll("\n", "\r\n"));
      await put(OTHER_STANDARD, "# Our testing rules\n");
      await writeManifest([
        component("git-conventions", [STANDARD]),
        component("testing-standards", [OTHER_STANDARD]),
      ]);

      await uninstall();

      expect(await exists(STANDARD)).toBe(false);
      expect(await read(OTHER_STANDARD)).toBe("# Our testing rules\n");
      expect(printed()).toContain(`${OTHER_STANDARD} (Arcane has no record of writing it)`);
    });
  });

  it("keeps a link where a listed file was", async () => {
    await put("docs/decisions.md", "# Ours\n");
    try {
      await fs.symlink(join(dir, "docs/decisions.md"), join(dir, "DECISIONS.md"), "file");
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "EPERM") return; // Windows without the privilege
      throw err;
    }
    await writeManifest([
      component("session-continuity", ["DECISIONS.md"], { "DECISIONS.md": hashContent("# Ours\n") }),
    ]);

    await uninstall();

    expect((await fs.lstat(join(dir, "DECISIONS.md"))).isSymbolicLink()).toBe(true);
    expect(printed()).toContain("DECISIONS.md (it is a link)");
  });
});

describe(".arcane agent setup", () => {
  beforeEach(async () => {
    await writeManifest([]);
    await runAgentsInit(ROSTER_SETUP, dir, ASSETS_DIR);
    log.mockClear();
  });

  it("removes the untouched definitions and keeps the roster, edits and the operator's own files", async () => {
    const definition = await edit(DEFINITION);
    const roster = await read(ROSTER);
    await put(".arcane/agents/our-role.yaml", "id: our-role\n");

    await uninstall();

    expect(await read(DEFINITION)).toBe(definition);
    expect(await read(ROSTER)).toBe(roster);
    expect(await read(".arcane/agents/our-role.yaml")).toBe("id: our-role\n");
    expect(await exists(OTHER_DEFINITION)).toBe(false);
    expect(printed()).toContain(`${DEFINITION} (differs from the definition Arcane ships)`);
    expect(printed()).toContain(".arcane/agents/our-role.yaml (Arcane has no record of writing it)");
    expect(printed()).toContain(`${ROSTER} (your agent roster`);
  });

  it("lists the same on a dry run", async () => {
    await edit(DEFINITION);

    await uninstall({ dryRun: true });

    expect(printed()).toContain(`[dry-run] Would keep: ${DEFINITION}`);
    expect(printed()).toContain(`[dry-run] Would keep: ${ROSTER}`);
    expect(printed()).toContain(`[dry-run] Would remove: ${OTHER_DEFINITION}`);
    expect(await exists(OTHER_DEFINITION)).toBe(true);
  });

  it("removes the generated OpenClaw patch and keeps anything else beside it", async () => {
    await put(".arcane/generated/notes.md", "ours\n");

    await uninstall();

    expect(await exists(".arcane/generated/openclaw-roster.json")).toBe(false);
    expect(await read(".arcane/generated/notes.md")).toBe("ours\n");
    expect(printed()).toContain(".arcane/generated/notes.md");
  });
});

describe("spell uninstall --user", () => {
  let store: string;
  const SPELL = "spells/spell-status.md";
  const OTHER_SPELL = "spells/spell-bug.md";
  const uninstallUser = (options: Parameters<typeof runUninstall>[0] = {}) =>
    runUninstall({ user: true, yes: true, ...options }, store, ASSETS_DIR);

  beforeEach(async () => {
    store = join(home, ".arcane");
    await runInit({ user: true }, store, ASSETS_DIR, "0.1.0");
    await runAgentsInit({ ...ROSTER_SETUP, scope: "user" }, store, ASSETS_DIR);
    log.mockClear();
  }, VERY_HEAVY_TEST_TIMEOUT);

  it("keeps an edited spell, an edited persona and the roster, and removes the rest", async () => {
    const spell = await edit(SPELL, store);
    const definition = await edit("agents/architecture-lead.yaml", store);
    const roster = await read("agents.yaml", store);

    await uninstallUser();

    expect(await read(SPELL, store)).toBe(spell);
    expect(await read("agents/architecture-lead.yaml", store)).toBe(definition);
    expect(await read("agents.yaml", store)).toBe(roster);
    expect(await exists(OTHER_SPELL, store)).toBe(false);
    expect(await exists("agents/orchestrator.yaml", store)).toBe(false);
    expect(await exists(".arcane.json", store)).toBe(false);
    expect(printed()).toContain(`${SPELL} (edited since Arcane wrote it)`);
    expect(printed()).toContain("agents/architecture-lead.yaml (differs from the definition Arcane ships)");
  }, VERY_HEAVY_TEST_TIMEOUT);

  it("can be reinstalled over what it kept: init refuses up front, writing nothing", async () => {
    const spell = await edit(SPELL, store);
    await uninstallUser();
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const exit = vi.spyOn(process, "exit").mockImplementation((() => {}) as never);

    await runInit({ user: true }, store, ASSETS_DIR, "0.1.0");

    expect(exit).toHaveBeenCalledWith(1);
    expect(error.mock.calls.map((call) => String(call[0])).join("\n")).toContain(SPELL);
    expect(await read(SPELL, store)).toBe(spell);
    expect(await exists(OTHER_SPELL, store)).toBe(false);

    // Moved aside, the store installs again.
    await fs.unlink(join(store, SPELL));
    exit.mockClear();
    await runInit({ user: true }, store, ASSETS_DIR, "0.1.0");

    expect(exit).not.toHaveBeenCalled();
    expect(await exists(".arcane.json", store)).toBe(true);
    exit.mockRestore();
    error.mockRestore();
  }, VERY_HEAVY_TEST_TIMEOUT);

  it("says on a dry run that the reinstall would be refused, without failing", async () => {
    await edit(SPELL, store);
    await uninstallUser();
    log.mockClear();
    const exit = vi.spyOn(process, "exit").mockImplementation((() => {}) as never);

    await runInit({ user: true, dryRun: true }, store, ASSETS_DIR, "0.1.0");

    expect(exit).not.toHaveBeenCalled();
    expect(printed()).toContain(`Would refuse: ${store}/${SPELL}`);
    expect(printed()).not.toContain("Would copy");
    expect(await exists(OTHER_SPELL, store)).toBe(false);
    exit.mockRestore();
  }, VERY_HEAVY_TEST_TIMEOUT);

  it("lists what it would keep on a dry run, deleting nothing", async () => {
    await edit(SPELL, store);

    await uninstallUser({ dryRun: true });

    expect(printed()).toContain(`[dry-run] Would keep: ${store}/${SPELL} (edited since Arcane wrote it)`);
    expect(printed()).not.toContain(`Would remove: ${store}/${SPELL}`);
    expect(printed()).toContain(`[dry-run] Would remove: ${store}/${OTHER_SPELL}`);
    expect(await exists(OTHER_SPELL, store)).toBe(true);
  }, VERY_HEAVY_TEST_TIMEOUT);
});

describe("the secrets pre-commit hook", () => {
  const HOOK = ".arcane/hooks/pre-commit";

  beforeEach(async () => {
    expect(spawnSync("git", ["init", "-q"], { cwd: dir }).status).toBe(0);
    await init();
    expect(await exists(HOOK)).toBe(true);
    log.mockClear();
  }, VERY_HEAVY_TEST_TIMEOUT);

  it("is removed as Arcane wrote it", async () => {
    await uninstall();

    expect(await exists(HOOK)).toBe(false);
  }, VERY_HEAVY_TEST_TIMEOUT);

  it("is kept and named once edited", async () => {
    const hook = await edit(HOOK);

    await uninstall();

    expect(await read(HOOK)).toBe(hook);
    expect(printed()).toContain(`${HOOK} (edited since Arcane wrote it`);
  }, VERY_HEAVY_TEST_TIMEOUT);
});
