/**
 * `spell agents init` writes roster v3 (features/agent-identity/PRD.md AI-03
 * and AI-05, stories.json ID-05; ARC-059 decisions 5 and 6).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import type { AgentRoster } from "../src/types.js";
import { createFixtureDir, removeFixtureDir } from "./helpers/fixture-dir.js";
import { HEAVY_TEST_TIMEOUT } from "./helpers/timeouts.js";

vi.mock("@inquirer/prompts", () => ({
  select: vi.fn(),
  confirm: vi.fn(),
  checkbox: vi.fn(),
  input: vi.fn(),
  Separator: class {},
}));

const { runAgentsInit } = await import("../src/modules/agents.js");
const { loadRoster } = await import("../src/modules/agent-loader.js");
const { slugifyName, uniqueSlugs } = await import("../src/modules/agent-identity.js");
const { parseRef } = await import("../src/modules/agent-ref.js");
const { ROSTER_SLUG_PATTERN } = await import("../src/modules/agent-schema.js");
const { input } = await import("@inquirer/prompts");

const ASSETS_DIR = join(process.cwd(), "src/assets");

let dir: string;
let home: string;

beforeEach(async () => {
  dir = await createFixtureDir("agents-init-v3-");
  home = await createFixtureDir("agents-init-v3-home-");
  vi.stubEnv("HOME", home);
  vi.stubEnv("USERPROFILE", home);
  vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await removeFixtureDir(dir);
  await removeFixtureDir(home);
});

const listed = async (sub: string) => (await fs.readdir(join(dir, sub))).sort();

describe("spell agents init writes roster v3", () => {
  it("mints a distinct reference per entry and writes slug, aliases, binding and lineage", async () => {
    await runAgentsInit({ profile: "base", naming: "arcanos" }, dir, ASSETS_DIR);

    const text = await fs.readFile(join(dir, ".arcane", "agents.yaml"), "utf8");
    const raw = parse(text) as AgentRoster;
    expect(raw.schema_version).toBe(3);

    // The file loads through the same validator every reader uses.
    const roster = await loadRoster(dir);
    expect(roster.roster).toHaveLength(4);
    expect(new Set(roster.roster.map((e) => e.ref)).size).toBe(4);
    for (const entry of roster.roster) {
      expect(parseRef(entry.ref, "agent")).toMatchObject({ ok: true });
      expect(entry.slug).toMatch(ROSTER_SLUG_PATTERN);
      expect(entry.binding).toBe("owned");
      expect(entry).not.toHaveProperty("id");
    }

    const orchestrator = roster.roster.find((e) => e.definition === "orchestrator");
    expect(orchestrator).toMatchObject({ slug: "kellar", name: "Kellar", aliases: [{ value: "main", context: "openclaw" }] });
    expect(roster.roster.filter((e) => e.definition !== "orchestrator").every((e) => e.aliases?.length === 0)).toBe(true);

    // Key order of an entry, as the PRD's example shows it.
    expect(Object.keys(raw.roster[0] ?? {})).toEqual(["ref", "slug", "name", "epithet", "definition", "derived_from", "aliases", "binding"]);
  }, HEAVY_TEST_TIMEOUT);

  it("records derived_from with the template reference and the hash of the bundled file it copied", async () => {
    await runAgentsInit({ profile: "base", naming: "generic" }, dir, ASSETS_DIR);
    const roster = await loadRoster(dir);
    for (const entry of roster.roster) {
      const bundled = await fs.readFile(join(ASSETS_DIR, "agents", `${entry.definition}.yaml`));
      const copied = await fs.readFile(join(dir, ".arcane", "agents", `${entry.definition}.yaml`));
      expect(copied.equals(bundled)).toBe(true);
      expect(entry.derived_from).toEqual({
        template: (parse(bundled.toString("utf8")) as { template_ref: string }).template_ref,
        revision: `sha256:${createHash("sha256").update(bundled).digest("hex")}`,
      });
    }
  }, HEAVY_TEST_TIMEOUT);

  it("renders the default Arcanos roster to the paths it always had", async () => {
    await runAgentsInit({ profile: "base", naming: "arcanos" }, dir, ASSETS_DIR);
    const roster = await loadRoster(dir);
    expect(await listed(".github/agents")).toEqual(roster.roster.map((e) => `${(e.name ?? "").toLowerCase()}.agent.md`).sort());
    const workspaces = (await fs.readdir(join(home, ".openclaw"))).filter((d) => d.startsWith("workspace")).sort();
    // The orchestrator is OpenClaw's `main`, whose workspace has no suffix.
    expect(workspaces).toEqual(
      ["workspace", ...roster.roster.filter((e) => e.definition !== "orchestrator").map((e) => `workspace-${e.slug}`)].sort(),
    );
  }, HEAVY_TEST_TIMEOUT);

  it("gives a custom name with punctuation a valid slug, and two names that slug alike distinct slugs", async () => {
    const names = ["Dr. Strange", "dr strange", "José", "???"];
    vi.mocked(input).mockImplementation(() => Promise.resolve(names.shift() ?? "x") as ReturnType<typeof input>);
    await runAgentsInit({ profile: "base", naming: "custom" }, dir, ASSETS_DIR);

    const roster = await loadRoster(dir);
    expect(roster.roster.map((e) => e.name)).toEqual(["Dr. Strange", "dr strange", "José", "???"]);
    const slugs = roster.roster.map((e) => e.slug);
    expect(slugs.slice(0, 3)).toEqual(["dr-strange", "dr-strange-2", "jos"]);
    // A name with no usable character falls back to its role's id.
    expect(slugs[3]).toBe(roster.roster[3]?.definition);
    expect(await listed(".github/agents")).toEqual(slugs.map((s) => `${s}.agent.md`).sort());
  }, HEAVY_TEST_TIMEOUT);

  it("--dry-run writes no roster", async () => {
    await runAgentsInit({ profile: "base", naming: "arcanos", dryRun: true }, dir, ASSETS_DIR);
    await expect(fs.access(join(dir, ".arcane", "agents.yaml"))).rejects.toThrow();
  });
});

describe("slugifyName and uniqueSlugs (architecture D5)", () => {
  it.each([
    ["Kellar", "kellar"],
    ["QA Lead", "qa-lead"],
    ["  Dr.  Strange!  ", "dr-strange"],
    ["a--b", "a-b"],
    ["???", ""],
  ])("%j → %j", (name, slug) => {
    expect(slugifyName(name)).toBe(slug);
  });

  it("suffixes a taken slug in roster order", () => {
    expect(uniqueSlugs(["a", "b", "a", "a", "a-2"])).toEqual(["a", "b", "a-2", "a-3", "a-2-2"]);
  });
});
