/**
 * `spell agents list` shows identity (features/agent-identity/PRD.md AI-14,
 * stories.json ID-12). The table is pinned inline for a version 2 and a
 * version 3 roster.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { promises as fs } from "node:fs";
import { join } from "node:path";
import { runAgentsList } from "../src/modules/agents.js";
import { createFixtureDir, removeFixtureDir } from "./helpers/fixture-dir.js";

const HEADER = "naming_strategy: arcanos\nagent_profile: base\nopenclaw:\n  enabled: false\n  workspace_root: ~/.openclaw\nroster:\n";

const V2 = `schema_version: 2\n${HEADER}  - definition: orchestrator
    name: Kellar
    id: main
  - definition: qa-lead
    name: null
    id: bess
`;

const V3 = `schema_version: 3\n${HEADER}  - ref: arcane:agent:019a3f2c-7b1e-7d4a-9c0b-3e5f6a7b8c9d
    slug: kellar
    name: Kellar
    definition: orchestrator
    aliases:
      - value: main
        context: openclaw
    binding: owned
  - ref: arcane:agent:019a3f2c-7b1f-7d4a-9c0b-3e5f6a7b8c9e
    slug: qa-lead
    name: Bess the Second
    definition: qa-lead
    aliases: []
    binding: owned
`;

let dir: string;
let out: string[];

beforeEach(async () => {
  dir = await createFixtureDir("agents-list-identity-");
  await fs.mkdir(join(dir, ".arcane"), { recursive: true });
  out = [];
  vi.spyOn(console, "log").mockImplementation((...args: unknown[]) => void out.push(args.map(String).join(" ")));
});

afterEach(async () => {
  vi.restoreAllMocks();
  await removeFixtureDir(dir);
});

async function list(roster: string): Promise<string> {
  await fs.writeFile(join(dir, ".arcane", "agents.yaml"), roster, "utf8");
  await runAgentsList(dir);
  expect(await fs.readFile(join(dir, ".arcane", "agents.yaml"), "utf8")).toBe(roster);
  return out.join("\n");
}

describe("spell agents list (AI-14)", () => {
  it("on a version 3 roster shows the slug, the openclaw alias (blank when none) and the reference", async () => {
    expect(await list(V3)).toBe(
      [
        "",
        "  Profile: base  |  Naming: arcanos  |  Agents: 2",
        "",
        "  Name             Role ID       Slug     OpenClaw ID  Ref",
        "  ---------------  ------------  -------  -----------  -------------------------------------------------",
        "  Kellar           orchestrator  kellar   main         arcane:agent:019a3f2c-7b1e-7d4a-9c0b-3e5f6a7b8c9d",
        "  Bess the Second  qa-lead       qa-lead               arcane:agent:019a3f2c-7b1f-7d4a-9c0b-3e5f6a7b8c9e",
        "",
      ].join("\n"),
    );
  });

  it("on a version 2 roster leaves Slug and Ref blank and names the command that mints", async () => {
    expect(await list(V2)).toBe(
      [
        "",
        "  Profile: base  |  Naming: arcanos  |  Agents: 2",
        "",
        "  Name       Role ID       Slug  OpenClaw ID  Ref",
        "  ---------  ------------  ----  -----------  ---",
        "  Kellar     orchestrator        main",
        "  (unnamed)  qa-lead             bess",
        "",
        "  This is a version 2 roster: its agents have no references yet.",
        "  Run `spell agents sync` to migrate it; that is the only command that mints them.",
        "",
      ].join("\n"),
    );
  });
});
