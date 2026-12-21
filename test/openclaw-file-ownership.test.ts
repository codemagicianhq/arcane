// Agent setup writes IDENTITY.md, SOUL.md and TOOLS.md into OpenClaw
// workspaces under the home directory. Nothing there is in Git, so an
// overwrite cannot be undone: a file Arcane did not write, or one edited
// since, is never replaced. The workspaces are shared by every repository on
// the machine, so what Arcane wrote is recorded beside them.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { promises as fs } from "node:fs";
import { dirname, join } from "node:path";
import { createFixtureDir, removeFixtureDir } from "./helpers/fixture-dir.js";
import { HEAVY_TEST_TIMEOUT } from "./helpers/timeouts.js";

const { runAgentsInit, runAgentsSync } = await import("../src/modules/agents.js");

const ASSETS_DIR = join(process.cwd(), "src/assets");
const RECORD = ".arcane-agent-files.json";
const FILES = ["IDENTITY.md", "SOUL.md", "TOOLS.md"] as const;
const MINE = "# My own soul\n\nWritten by me.\n";
// The shape of what OpenClaw itself puts in a new main workspace.
const STARTERS = {
  "IDENTITY.md": "# IDENTITY.md - Who Am I?\n\n_Fill this in during your first conversation._\n",
  "SOUL.md": "# SOUL.md - Who You Are\n\n_You're not a chatbot. You're becoming someone._\n",
  "TOOLS.md": "# TOOLS.md - Local Notes\n\nCamera names, SSH hosts, voices.\n",
};

let repo: string;
let other: string;
let home: string;
let log: ReturnType<typeof vi.spyOn>;

beforeEach(async () => {
  repo = await createFixtureDir("openclaw-files-");
  other = await createFixtureDir("openclaw-files-other-");
  home = await createFixtureDir("openclaw-files-home-");
  vi.stubEnv("HOME", home);
  vi.stubEnv("USERPROFILE", home);
  log = vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(async () => {
  log.mockRestore();
  vi.unstubAllEnvs();
  await removeFixtureDir(repo);
  await removeFixtureDir(other);
  await removeFixtureDir(home);
});

const openclaw = (file: string) => join(home, ".openclaw", file);
const read = (file: string) => fs.readFile(openclaw(file), "utf8");
const exists = (file: string) => fs.access(openclaw(file)).then(() => true, () => false);
async function put(file: string, content: string): Promise<void> {
  await fs.mkdir(dirname(openclaw(file)), { recursive: true });
  await fs.writeFile(openclaw(file), content);
}
const record = async () => (JSON.parse(await read(RECORD)) as { files: Record<string, string> }).files;
const printed = () => log.mock.calls.map((call: unknown[]) => call.map(String).join(" ")).join("\n");

const agentsInit = (dir = repo, naming: "arcanos" | "generic" = "arcanos") =>
  runAgentsInit({ profile: "base", naming }, dir, ASSETS_DIR);
const sync = (options: Parameters<typeof runAgentsSync>[0] = {}, dir = repo) =>
  runAgentsSync(options, dir, ASSETS_DIR);

/** Changes the definition Merlin is rendered from, so a regeneration shows. */
async function changeDefinition(rule: string, dir = repo): Promise<void> {
  const path = join(dir, ".arcane/agents/architecture-lead.yaml");
  const definition = await fs.readFile(path, "utf8");
  await fs.writeFile(path, definition.replace(/^( +)behavioral_rules:\n/m, `$&$1  - "${rule}"\n`));
}

describe("a workspace that already holds files Arcane did not write", () => {
  it("keeps the file, writes no persona beside it and names it", async () => {
    await put("workspace/SOUL.md", MINE);

    await agentsInit();

    expect(await read("workspace/SOUL.md")).toBe(MINE);
    expect(await exists("workspace/IDENTITY.md")).toBe(false);
    expect(await exists("workspace/TOOLS.md")).toBe(false);
    expect(await read("workspace-merlin/SOUL.md")).toContain("# Merlin — Behavioral Directives");
    expect(printed()).toContain("~/.openclaw/workspace/SOUL.md (Arcane has no record of writing it)");
    expect(printed()).toContain("No persona was written to ~/.openclaw/workspace");
    expect(Object.keys(await record()).filter((key) => key.startsWith("workspace/"))).toEqual([]);
  }, HEAVY_TEST_TIMEOUT);

  it("keeps all of OpenClaw's starter files", async () => {
    for (const file of FILES) await put(`workspace/${file}`, STARTERS[file]);

    await agentsInit();
    await sync();

    for (const file of FILES) expect(await read(`workspace/${file}`)).toBe(STARTERS[file]);
  }, HEAVY_TEST_TIMEOUT);

  it("takes Arcane's version once the files are moved aside", async () => {
    await put("workspace/SOUL.md", MINE);
    await agentsInit();

    await fs.rename(openclaw("workspace/SOUL.md"), openclaw("workspace/SOUL.mine.md"));
    await sync();

    for (const file of FILES) expect(await read(`workspace/${file}`)).toContain("# Kellar — ");
    expect(await read("workspace/SOUL.mine.md")).toBe(MINE);
  }, HEAVY_TEST_TIMEOUT);

  it("gets nothing even when the record remembers an earlier one there", async () => {
    await agentsInit();
    await fs.unlink(openclaw("workspace/IDENTITY.md"));
    await fs.unlink(openclaw("workspace/TOOLS.md"));
    await put("workspace/SOUL.md", MINE);

    await sync();

    expect(await read("workspace/SOUL.md")).toBe(MINE);
    expect(await exists("workspace/IDENTITY.md")).toBe(false);
    expect(await exists("workspace/TOOLS.md")).toBe(false);
  }, HEAVY_TEST_TIMEOUT);

  it("writes nothing on a dry run and says what it would leave", async () => {
    await agentsInit();
    await put("workspace-merlin/SOUL.md", MINE);
    await fs.unlink(openclaw(RECORD));
    await fs.unlink(openclaw("workspace-merlin/IDENTITY.md"));
    await fs.unlink(openclaw("workspace-merlin/TOOLS.md"));

    await sync({ dryRun: true });

    expect(await read("workspace-merlin/SOUL.md")).toBe(MINE);
    expect(await exists("workspace-merlin/IDENTITY.md")).toBe(false);
    expect(await exists(RECORD)).toBe(false);
    expect(printed()).toContain("No persona would be written to ~/.openclaw/workspace-merlin");
    expect(printed()).not.toContain("Would write: ~/.openclaw/workspace-merlin/IDENTITY.md");
  }, HEAVY_TEST_TIMEOUT);
});

describe("files Arcane wrote", () => {
  it("records them and regenerates the untouched ones", async () => {
    await agentsInit();
    expect(await record()).toHaveProperty(["workspace-merlin/SOUL.md"]);

    await changeDefinition("Prefer boring technology");
    await sync();

    expect(await read("workspace-merlin/SOUL.md")).toContain("- Prefer boring technology");
  }, HEAVY_TEST_TIMEOUT);

  it("keeps an edited one, names it, and still updates the others", async () => {
    await agentsInit();
    const edited = `${await read("workspace-merlin/TOOLS.md")}\n## Local notes\n\nThe build box is "hulk".\n`;
    await put("workspace-merlin/TOOLS.md", edited);

    await changeDefinition("Prefer boring technology");
    await sync();
    await sync();

    expect(await read("workspace-merlin/TOOLS.md")).toBe(edited);
    expect(await read("workspace-merlin/SOUL.md")).toContain("- Prefer boring technology");
    expect(printed()).toContain("~/.openclaw/workspace-merlin/TOOLS.md (edited since Arcane wrote it)");
  }, HEAVY_TEST_TIMEOUT);

  it.each([true, false])("keeps a rename in the heading (recorded: %s)", async (recorded) => {
    await agentsInit();
    const renamed = (await read("workspace-merlin/SOUL.md")).replace("# Merlin ", "# Gandalf ");
    await put("workspace-merlin/SOUL.md", renamed);
    if (!recorded) await fs.unlink(openclaw(RECORD));

    await sync();

    expect(await read("workspace-merlin/SOUL.md")).toBe(renamed);
  }, HEAVY_TEST_TIMEOUT);

  it("keeps updating one rendered from a customized definition", async () => {
    await agentsInit();
    await changeDefinition("Prefer boring technology");
    await sync();

    await changeDefinition("Write the decision down");
    await sync();

    expect(await read("workspace-merlin/SOUL.md")).toContain("- Write the decision down");
  }, HEAVY_TEST_TIMEOUT);

  it("updates what another repository rendered from its own definition", async () => {
    await agentsInit();
    await agentsInit(other);
    await changeDefinition("Only in the other repository", other);
    await sync({}, other);
    expect(await read("workspace-merlin/SOUL.md")).toContain("- Only in the other repository");

    await sync();

    expect(await read("workspace-merlin/SOUL.md")).not.toContain("- Only in the other repository");
  }, HEAVY_TEST_TIMEOUT);

  it("lets another repository's roster replace them, and remembers that", async () => {
    await agentsInit();
    await put("workspace/TOOLS.md", MINE);

    await agentsInit(other, "generic");
    await sync({}, other);

    expect(await read("workspace/IDENTITY.md")).not.toContain("Kellar");
    expect(await read("workspace/TOOLS.md")).toBe(MINE);
  }, HEAVY_TEST_TIMEOUT);

  it("replaces one an older CLI rewrote without updating the record", async () => {
    await agentsInit();
    // What 1.32.2 does on a sync from a repository with other names.
    await put("workspace-merlin/SOUL.md", (await read("workspace-merlin/SOUL.md")).replace("# Merlin ", "# Architect "));

    await sync();

    expect(await read("workspace-merlin/SOUL.md")).toContain("# Merlin — Behavioral Directives");
  }, HEAVY_TEST_TIMEOUT);

  it("still recognizes one whose line endings were converted", async () => {
    await agentsInit();
    await put("workspace-merlin/SOUL.md", (await read("workspace-merlin/SOUL.md")).replace(/\n/g, "\r\n"));

    await changeDefinition("Prefer boring technology");
    await sync();

    expect(await read("workspace-merlin/SOUL.md")).toContain("- Prefer boring technology");
  }, HEAVY_TEST_TIMEOUT);
});

describe("an install made before the record", () => {
  it("updates untouched stock files, under Arcane's own names, and keeps edited ones", async () => {
    await agentsInit();
    const edited = `${await read("workspace/TOOLS.md")}\nMy own note.\n`;
    await put("workspace/TOOLS.md", edited);
    await fs.unlink(openclaw(RECORD));

    await agentsInit(other, "generic");

    expect(await read("workspace/IDENTITY.md")).not.toContain("Kellar");
    expect(await read("workspace/SOUL.md")).not.toContain("Kellar");
    expect(await read("workspace/TOOLS.md")).toBe(edited);
    expect(await record()).toHaveProperty(["workspace/IDENTITY.md"]);
    expect(await record()).not.toHaveProperty(["workspace/TOOLS.md"]);
  }, HEAVY_TEST_TIMEOUT);

  it("recognizes the same when the record cannot be read", async () => {
    await agentsInit();
    await put("workspace/SOUL.md", MINE);
    await put(RECORD, "{ not json");

    await sync();

    expect(await read("workspace/SOUL.md")).toBe(MINE);
    expect(await record()).toHaveProperty(["workspace/IDENTITY.md"]);
  }, HEAVY_TEST_TIMEOUT);
});

describe("the record itself", () => {
  it.skipIf(process.platform === "win32")("is not written through a link that leaves ~/.openclaw", async () => {
    const outside = join(other, "victim.json");
    await fs.writeFile(outside, "keep me\n");
    await fs.mkdir(openclaw("."), { recursive: true });
    await fs.symlink(outside, openclaw(RECORD));

    await expect(agentsInit()).rejects.toThrow(/Linked file/);

    expect(await fs.readFile(outside, "utf8")).toBe("keep me\n");
  }, HEAVY_TEST_TIMEOUT);
});
