// `spell init` into a repository that already has files: the first-install path.
// A clash used to abort half-way with a stack trace and no manifest, and
// `--force` replaced the project's own documents and ignore rules.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { promises as fs } from "node:fs";
import { join } from "node:path";
import type { ArcaneManifest } from "../src/types.js";
import { createFixtureDir, removeFixtureDir } from "./helpers/fixture-dir.js";
import { VERY_HEAVY_TEST_TIMEOUT } from "./helpers/timeouts.js";

vi.mock("@inquirer/prompts", () => ({
  select: vi.fn(),
  confirm: vi.fn(),
  checkbox: vi.fn(),
  input: vi.fn(),
}));

// Passthroughs, so that one test can make a single write fail.
vi.mock("../src/modules/copier.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/modules/copier.js")>();
  return { ...actual, copyFile: vi.fn(actual.copyFile) };
});
vi.mock("../src/modules/manifest.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/modules/manifest.js")>();
  return { ...actual, writeManifest: vi.fn(actual.writeManifest) };
});

const { runInit } = await import("../src/commands/init.js");
const { select, confirm } = await import("@inquirer/prompts");
const { copyFile } = await import("../src/modules/copier.js");
const { writeManifest } = await import("../src/modules/manifest.js");
const actualCopier = await vi.importActual<typeof import("../src/modules/copier.js")>("../src/modules/copier.js");

const ASSETS_DIR = join(process.cwd(), "src/assets");
const VERSION = "0.1.0";
const MINE = "my own content\n";
const COMMAND = ".claude/commands/spell-review.md";
const GOVERNANCE = ".arcane/governance/git-conventions.md";
const OWN_FILES = [
  "README.md",
  "TODO.md",
  "DECISIONS.md",
  "project.md",
  "ai-context/system-prompt-context.md",
  ".gitignore",
  ".gitattributes",
];

let dir: string;
let home: string;
let exit: ReturnType<typeof vi.spyOn>;
let log: ReturnType<typeof vi.spyOn>;
let error: ReturnType<typeof vi.spyOn>;

beforeEach(async () => {
  dir = await createFixtureDir("init-existing-");
  home = await createFixtureDir("init-existing-home-");
  // An empty home: init asks about the user tier when the real one has it.
  vi.stubEnv("HOME", home);
  vi.stubEnv("USERPROFILE", home);
  exit = vi.spyOn(process, "exit").mockImplementation((() => {}) as never);
  log = vi.spyOn(console, "log").mockImplementation(() => {});
  error = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(async () => {
  exit.mockRestore();
  log.mockRestore();
  error.mockRestore();
  vi.unstubAllEnvs();
  vi.mocked(copyFile).mockImplementation(actualCopier.copyFile);
  await removeFixtureDir(dir);
  await removeFixtureDir(home);
});

async function put(file: string, content = MINE): Promise<void> {
  await fs.mkdir(join(dir, file, ".."), { recursive: true });
  await fs.writeFile(join(dir, file), content);
}

const read = (file: string) => fs.readFile(join(dir, file), "utf8");

/** Every directory and file under the repository, with each file's content. */
async function snapshot(relative = ""): Promise<string[]> {
  const entries: string[] = [];
  for (const entry of await fs.readdir(join(dir, relative), { withFileTypes: true })) {
    const path = relative ? `${relative}/${entry.name}` : entry.name;
    if (entry.isDirectory()) entries.push(`${path}/`, ...(await snapshot(path)));
    else entries.push(`${path}=${await read(path)}`);
  }
  return entries.sort();
}

const init = (options: Parameters<typeof runInit>[0]) => runInit(options, dir, ASSETS_DIR, VERSION);
const printed = (spy: { mock: { calls: unknown[][] } }) => spy.mock.calls.map((call) => String(call[0])).join("\n");
const manifest = async () => JSON.parse(await read(".arcane.json")) as ArcaneManifest;
const recorded = async () => (await manifest()).components.flatMap((component) => component.files);

describe("spell init — a destination already exists", () => {
  it("names every clash, exits 1 and writes nothing", async () => {
    await put(COMMAND);
    await put(GOVERNANCE);
    const before = await snapshot();

    await init({ profile: "full" });

    expect(exit).toHaveBeenCalledWith(1);
    expect(printed(error)).toContain(`"${COMMAND}" already exists`);
    expect(printed(error)).toContain(`"${GOVERNANCE}" already exists`);
    expect(printed(error)).toContain("Init refused: nothing was installed.");
    expect(printed(error)).toContain("--force");
    expect(await snapshot()).toEqual(before);
  }, VERY_HEAVY_TEST_TIMEOUT);

  it("is reported by a dry run instead of 'Would copy'", async () => {
    await put(COMMAND);
    const before = await snapshot();

    await init({ profile: "full", dryRun: true });

    expect(printed(log)).toContain(`Would refuse: ${COMMAND}`);
    expect(printed(log)).not.toContain(`Would copy: ${COMMAND}`);
    expect(exit).toHaveBeenCalledWith(1);
    expect(await snapshot()).toEqual(before);
  }, VERY_HEAVY_TEST_TIMEOUT);

  it.each([{ force: false }, { force: true }])(
    "refuses a directory where a file goes (force: $force)",
    async ({ force }) => {
      await put(`${COMMAND}/keep.md`);
      const before = await snapshot();

      await init({ profile: "full", force });

      expect(exit).toHaveBeenCalledWith(1);
      expect(printed(error)).toContain(`"${COMMAND}" is a directory`);
      expect(await snapshot()).toEqual(before);
    },
    VERY_HEAVY_TEST_TIMEOUT,
  );

  it.each([
    { force: false, dryRun: false },
    { force: true, dryRun: false },
    { force: false, dryRun: true },
  ])(
    "refuses a file where a directory goes (force: $force, dry run: $dryRun)",
    async ({ force, dryRun }) => {
      await put(".claude");
      const before = await snapshot();

      await init({ profile: "full", force, dryRun });

      expect(exit).toHaveBeenCalledWith(1);
      expect(printed(dryRun ? log : error)).toContain('".claude" is a file');
      expect(await snapshot()).toEqual(before);
    },
    VERY_HEAVY_TEST_TIMEOUT,
  );

  it("names the first clashes and counts the rest", async () => {
    const commands = await fs.readdir(join(ASSETS_DIR, ".claude/commands"));
    for (const file of commands) await put(`.claude/commands/${file}`);

    await init({ profile: "full" });

    const named = printed(error).match(/already exists/g)!.length;
    expect(named).toBeLessThan(commands.length);
    expect(printed(error)).toContain(`and ${commands.length - named} more`);
  }, VERY_HEAVY_TEST_TIMEOUT);

  it("refuses a file that appears while the questions are being answered", async () => {
    vi.mocked(confirm).mockImplementation((async ({ message }: { message: string }) => !message.includes("hub")) as never);
    vi.mocked(select).mockImplementation((async ({ message }: { message: string }) => {
      if (message.includes("installation profile")) return "full";
      await put(COMMAND);
      return "open";
    }) as never);

    await init({});

    expect(exit).toHaveBeenCalledWith(1);
    expect(printed(error)).toContain(`"${COMMAND}" already exists`);
    expect(await read(COMMAND)).toBe(MINE);
    await expect(manifest()).rejects.toThrow();
  }, VERY_HEAVY_TEST_TIMEOUT);

  // File symlinks need a privilege Windows test machines do not have.
  it.skipIf(process.platform === "win32")("refuses a dangling link where a directory goes", async () => {
    await fs.symlink("gone", join(dir, ".claude"));

    await init({ profile: "full", force: true });

    expect(exit).toHaveBeenCalledWith(1);
    expect(printed(error)).toContain('".claude" is a file');
    expect(await fs.readdir(dir)).toEqual([".claude"]);
  }, VERY_HEAVY_TEST_TIMEOUT);

  it.skipIf(process.platform === "win32").each(["missing.md", "../../shared.md"])(
    "refuses a link where a file goes, and --force replaces it (target: %s)",
    async (target) => {
      const identical = await fs.readFile(join(ASSETS_DIR, COMMAND), "utf8");
      await put("shared.md", identical);
      await fs.mkdir(join(dir, ".claude/commands"), { recursive: true });
      await fs.symlink(target, join(dir, COMMAND));

      await init({ profile: "full" });

      expect(exit).toHaveBeenCalledWith(1);
      expect(printed(error)).toContain(`"${COMMAND}" is a link`);
      expect(await fs.readlink(join(dir, COMMAND))).toBe(target);

      exit.mockClear();
      await init({ profile: "full", force: true });
      expect(exit).not.toHaveBeenCalled();
      expect((await fs.lstat(join(dir, COMMAND))).isFile()).toBe(true);
      expect(await read("shared.md")).toBe(identical);
    },
    VERY_HEAVY_TEST_TIMEOUT,
  );

  it("adopts the identical files an interrupted install left behind", async () => {
    await init({ profile: "full" });
    const first = await recorded();
    await removeFixtureDir(join(dir, ".arcane.json"));

    await init({ profile: "full" });

    expect(exit).not.toHaveBeenCalled();
    // The session-continuity and baseline files are the project's own once
    // written, so the retry keeps them and no longer tracks them.
    expect(await recorded()).toEqual(expect.arrayContaining([COMMAND, GOVERNANCE]));
    expect(first).toEqual(expect.arrayContaining(await recorded()));
  }, VERY_HEAVY_TEST_TIMEOUT);
});

describe("spell init — a write fails", () => {
  it("removes what it wrote when a copy fails part-way", async () => {
    await put(".claude/commands/mine.md");
    const before = await snapshot();
    vi.mocked(copyFile).mockImplementation(async (src, target, file, opts) => {
      if (file === COMMAND) throw new Error("disk full");
      return actualCopier.copyFile(src, target, file, opts);
    });

    await init({ profile: "full" });

    expect(exit).toHaveBeenCalledWith(1);
    expect(printed(error)).toContain("Init failed: disk full");
    expect(printed(error)).toContain("Nothing was installed");
    expect(await snapshot()).toEqual(before);
  }, VERY_HEAVY_TEST_TIMEOUT);

  it("removes what it wrote when the manifest cannot be written", async () => {
    await put(GOVERNANCE);
    const before = await snapshot();
    vi.mocked(writeManifest).mockImplementationOnce(async () => {
      await put(".arcane.json", "{");
      throw new Error("read-only file system");
    });

    await init({ profile: "full", force: true });

    expect(exit).toHaveBeenCalledWith(1);
    expect(printed(error)).toContain("Init failed: read-only file system");
    // --force replaced the governance file; the rollback puts it back.
    expect(await snapshot()).toEqual(before);
  }, VERY_HEAVY_TEST_TIMEOUT);

  it("names a file it could not put back", async () => {
    await put(GOVERNANCE);
    vi.mocked(copyFile).mockImplementation(async (src, target, file, opts) => {
      if (file !== COMMAND) return actualCopier.copyFile(src, target, file, opts);
      // Something else takes the replaced file's place before the failure.
      await removeFixtureDir(join(dir, GOVERNANCE));
      await put(`${GOVERNANCE}/other.md`);
      throw new Error("disk full");
    });

    await init({ profile: "full", force: true });

    expect(exit).toHaveBeenCalledWith(1);
    expect(printed(error)).toContain(`could not be put back: ${GOVERNANCE}.`);
    expect(printed(error)).not.toContain("Nothing was installed");
  }, VERY_HEAVY_TEST_TIMEOUT);

  it("has written nothing when a setup question is cancelled", async () => {
    await put("src/app.ts");
    const before = await snapshot();
    vi.mocked(confirm).mockResolvedValue(true as never);
    vi.mocked(select).mockImplementation((async ({ message }: { message: string }) => {
      if (message.includes("installation profile")) return "full";
      throw new Error("User force closed the prompt");
    }) as never);

    await expect(init({})).rejects.toThrow("force closed");

    expect(await snapshot()).toEqual(before);
  }, VERY_HEAVY_TEST_TIMEOUT);
});

describe("spell init — agent setup is cancelled", () => {
  it.each(["team", "profile"])("finishes the install without it (at the %s question)", async (question) => {
    const cancel = () => {
      throw Object.assign(new Error("User force closed the prompt"), { name: "ExitPromptError" });
    };
    vi.mocked(confirm).mockImplementation((async ({ message }: { message: string }) =>
      question === "team" && message.includes("agent team") ? cancel() : !message.includes("hub")) as never);
    vi.mocked(select).mockImplementation((async ({ message }: { message: string }) => {
      if (message.includes("installation profile")) return "full";
      return message.includes("agent profile") ? cancel() : "open";
    }) as never);

    await init({});

    expect(exit).not.toHaveBeenCalled();
    expect(await recorded()).toContain(COMMAND);
    expect(printed(log)).toContain("spell agents init");
    expect(printed(log)).toContain("Commit the new files: git add");
  }, VERY_HEAVY_TEST_TIMEOUT);
});

describe("spell init --force — the project's own files", () => {
  async function seed(): Promise<void> {
    for (const file of OWN_FILES) await put(file);
    await put(".gitignore", ".env\n");
    await put(GOVERNANCE);
  }

  it("replaces Arcane's files and keeps the project's documents and ignore rules", async () => {
    await seed();

    await init({ profile: "full", force: true });

    expect(exit).not.toHaveBeenCalled();
    for (const file of OWN_FILES) {
      expect(await read(file), file).toBe(file === ".gitignore" ? ".env\n" : MINE);
      expect(printed(log), file).toContain(file);
    }
    expect(await read(GOVERNANCE)).not.toBe(MINE);
    const tracked = await recorded();
    expect(tracked).toContain(GOVERNANCE);
    for (const file of OWN_FILES) expect(tracked, file).not.toContain(file);
  }, VERY_HEAVY_TEST_TIMEOUT);

  it("says in a dry run that it would keep them", async () => {
    await seed();

    await init({ profile: "full", force: true, dryRun: true });

    for (const file of OWN_FILES) {
      expect(printed(log), file).toContain(`Would keep: ${file}`);
      expect(printed(log), file).not.toContain(`Would copy: ${file}`);
    }
    expect(printed(log)).toContain(`Would overwrite: ${GOVERNANCE}`);
  }, VERY_HEAVY_TEST_TIMEOUT);

  // Root reads any file, and Windows has no mode to set this way.
  it.skipIf(process.platform === "win32" || process.getuid?.() === 0)(
    "keeps a project document it cannot read",
    async () => {
      await put("README.md");
      await fs.chmod(join(dir, "README.md"), 0o000);

      await init({ profile: "lite" });

      expect(exit).not.toHaveBeenCalled();
      expect(await recorded()).not.toContain("README.md");
    },
    VERY_HEAVY_TEST_TIMEOUT,
  );

  // File symlinks need a privilege Windows test machines do not have.
  it.skipIf(process.platform === "win32")(
    "keeps a project document that is a link to a missing file",
    async () => {
      await fs.symlink("docs/readme.md", join(dir, "README.md"));

      await init({ profile: "lite", force: true });

      expect((await fs.lstat(join(dir, "README.md"))).isSymbolicLink()).toBe(true);
      expect(await recorded()).not.toContain("README.md");
    },
    VERY_HEAVY_TEST_TIMEOUT,
  );
});
