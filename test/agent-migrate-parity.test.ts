/**
 * A migrated roster renders the same paths and bytes it rendered as v2
 * (features/agent-identity/PRD.md AI-04's acceptance, stories.json ID-07;
 * ARC-059 decision 7). Two whole output trees are compared: the repository
 * and the OpenClaw root, the patch and the hash records included.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { promises as fs } from "node:fs";
import { join } from "node:path";
import { runAgentsSync } from "../src/modules/agents.js";
import { loadRoster } from "../src/modules/agent-loader.js";
import { writeManifest } from "../src/modules/manifest.js";
import { createFixtureDir, removeFixtureDir } from "./helpers/fixture-dir.js";
import { readTree } from "./helpers/output-tree.js";
import { VERY_HEAVY_TEST_TIMEOUT } from "./helpers/timeouts.js";

const ASSETS_DIR = join(process.cwd(), "src/assets");
const ROSTER = ".arcane/agents.yaml";

const HEADER = `schema_version: 2
naming_strategy: arcanos
agent_profile: custom
openclaw:
  enabled: true
  workspace_root: ~/.openclaw
roster:
`;

/** What \`spell agents init\` wrote before 1.36.0: id is the name's slug, except the orchestrator's \`main\`. */
const INIT_SHAPED = `${HEADER}  - definition: orchestrator
    name: Kellar
    id: main
    epithet: the Maestro
  - definition: architecture-lead
    name: Merlin
    id: merlin
    epithet: the Archmage
  - definition: fullstack-dev
    name: Lafayette
    id: lafayette
  - definition: qa-lead
    name: Bess
    id: bess
`;

/** Hand-edited: ids that differ from the names, a two-word name, an unnamed entry, an accent. */
const HAND_EDITED = `${HEADER}  # renamed twice; the workspaces kept their first ids
  - definition: orchestrator
    name: Kellar
    id: main
  - definition: architecture-lead
    name: Merlin the Elder
    id: merlin
    accent: { primary: "#336699", secondary: "#99aacc" }
  - definition: qa-lead
    name: QA Lead
    id: bess
  - definition: devops
    name: null
    id: ops
`;

let repo: string;
let home: string;

beforeEach(async () => {
  repo = await createFixtureDir("agent-parity-repo-");
  home = await createFixtureDir("agent-parity-home-");
  vi.stubEnv("HOME", home);
  vi.stubEnv("USERPROFILE", home);
  vi.spyOn(console, "log").mockImplementation(() => {});
  await writeManifest(repo, { version: "1.35.1", profile: "full", installedAt: "2026-12-01T00:00:00.000Z", components: [] });
});

afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await removeFixtureDir(repo);
  await removeFixtureDir(home);
});

/**
 * Renders \`source\` the way 1.35.1 did: \`syncAgents\` on the v2 roster as
 * loaded, with no migration. That is exactly what \`runAgentsSync\` did before
 * this feature, including the manifest's hash record.
 */
async function renderAsV2(source: string): Promise<{ repo: Record<string, string>; home: Record<string, string> }> {
  const v2Repo = await createFixtureDir("agent-parity-v2-repo-");
  const v2Home = await createFixtureDir("agent-parity-v2-home-");
  try {
    vi.stubEnv("HOME", v2Home);
    vi.stubEnv("USERPROFILE", v2Home);
    await writeManifest(v2Repo, { version: "1.35.1", profile: "full", installedAt: "2026-12-01T00:00:00.000Z", components: [] });
    await fs.mkdir(join(v2Repo, ".arcane"), { recursive: true });
    await fs.writeFile(join(v2Repo, ROSTER), source, "utf8");
    const { syncAgents } = await import("../src/modules/agent-generator.js");
    const { readManifest } = await import("../src/modules/manifest.js");
    const result = await syncAgents(v2Repo, ASSETS_DIR, await loadRoster(v2Repo), {});
    const manifest = await readManifest(v2Repo);
    await writeManifest(v2Repo, { ...manifest, agentFiles: result.agentFileHashes ?? {} });
    expect(await fs.readFile(join(v2Repo, ROSTER), "utf8")).toBe(source);
    return { repo: await readTree(v2Repo), home: await readTree(v2Home) };
  } finally {
    vi.stubEnv("HOME", home);
    vi.stubEnv("USERPROFILE", home);
    await removeFixtureDir(v2Repo);
    await removeFixtureDir(v2Home);
  }
}

const without = (tree: Record<string, string>, path: string) => Object.fromEntries(Object.entries(tree).filter(([p]) => p !== path));

describe.each([
  ["a roster as spell agents init wrote it", INIT_SHAPED],
  ["a hand-edited roster whose ids differ from its names", HAND_EDITED],
])("%s", (_label, source) => {
  it("migrates and renders the same set of paths with the same bytes as the v2 run", async () => {
    const v2 = await renderAsV2(source);

    await fs.mkdir(join(repo, ".arcane"), { recursive: true });
    await fs.writeFile(join(repo, ROSTER), source, "utf8");
    await runAgentsSync({}, repo, ASSETS_DIR);
    expect((await loadRoster(repo)).schema_version).toBe(3);

    const v3 = { repo: await readTree(repo), home: await readTree(home) };
    // Everything but the roster itself: every agent file, the instruction
    // files, the OpenClaw patch, the manifest's hash record, every workspace.
    expect(without(v3.repo, ROSTER)).toEqual(without(v2.repo, ROSTER));
    expect(v3.home).toEqual(v2.home);
    expect(Object.keys(v3.repo).some((p) => p.startsWith(".github/agents/"))).toBe(true);
    expect(Object.keys(v3.repo)).toContain(".arcane/generated/openclaw-roster.json");
    expect(Object.keys(v3.home).some((p) => p.startsWith(".openclaw/workspace"))).toBe(true);
  }, VERY_HEAVY_TEST_TIMEOUT);

  it("a display-name change after migration keeps every path and changes the agent file's content", async () => {
    await fs.mkdir(join(repo, ".arcane"), { recursive: true });
    await fs.writeFile(join(repo, ROSTER), source, "utf8");
    await runAgentsSync({}, repo, ASSETS_DIR);
    const before = { repo: await readTree(repo), home: await readTree(home) };

    const migrated = await fs.readFile(join(repo, ROSTER), "utf8");
    expect(migrated).toContain("name: Kellar\n");
    await fs.writeFile(join(repo, ROSTER), migrated.replace("name: Kellar\n", "name: Kellar Reborn\n"), "utf8");
    await runAgentsSync({}, repo, ASSETS_DIR);
    const after = { repo: await readTree(repo), home: await readTree(home) };

    expect(Object.keys(after.repo)).toEqual(Object.keys(before.repo));
    expect(Object.keys(after.home)).toEqual(Object.keys(before.home));
    const file = ".github/agents/kellar.agent.md";
    expect(after.repo[file]).not.toBe(before.repo[file]);
    expect(Buffer.from(after.repo[file] ?? "", "base64").toString("utf8")).toContain("name: Kellar Reborn");
    // The reference did not move with the name.
    const ref = /ref: (arcane:agent:\S+)/.exec(migrated)?.[1];
    expect((await loadRoster(repo)).roster[0]?.ref).toBe(ref);
  }, VERY_HEAVY_TEST_TIMEOUT);
});
