/**
 * Outputs are keyed by slug and alias, not by display name
 * (features/agent-identity/PRD.md AI-04, stories.json ID-04; ARC-059
 * decision 7). Rendered against the real bundled definitions.
 */

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtemp, readFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { syncAgents } from "../src/modules/agent-generator.js";
import type { AgentRoster } from "../src/types.js";
import { removeFixtureDir } from "./helpers/fixture-dir.js";
import { readTree } from "./helpers/output-tree.js";

const ASSETS = join(process.cwd(), "src", "assets");

/** The workspace directories in an OpenClaw root (it also holds Arcane's own hash record). */
function workspacesOf(tree: Record<string, string>): string[] {
  return [...new Set(Object.keys(tree).map((p) => p.split("/")[0] ?? ""))].filter((d) => d.startsWith("workspace"));
}

let root: string;
afterEach(async () => {
  await removeFixtureDir(root);
});
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "arcane-identity-outputs-"));
});

function v3(openclawRoot: string, names: { kellar?: string; qa?: string } = {}): AgentRoster {
  return {
    schema_version: 3,
    naming_strategy: "custom",
    agent_profile: "custom",
    openclaw: { enabled: true, workspace_root: openclawRoot },
    roster: [
      {
        ref: "arcane:agent:019a3f2c-7b1e-7d4a-9c0b-3e5f6a7b8c9d",
        slug: "kellar",
        name: names.kellar ?? "Kellar",
        definition: "orchestrator",
        aliases: [{ value: "main", context: "openclaw" }],
        binding: "owned",
      },
      {
        ref: "arcane:agent:019a3f2c-7b1f-7d4a-9c0b-3e5f6a7b8c9e",
        slug: "bess",
        name: names.qa ?? "Bess",
        definition: "qa-lead",
        aliases: [{ value: "qa", context: "openclaw" }],
        binding: "owned",
      },
      {
        ref: "arcane:agent:019a3f2c-7b20-7d4a-9c0b-3e5f6a7b8c9f",
        slug: "merlin",
        name: "Merlin",
        definition: "architecture-lead",
        aliases: [],
        binding: "owned",
      },
    ],
  };
}

async function render(name: string, roster: (openclawRoot: string) => AgentRoster) {
  const repo = join(root, name, "repo");
  const openclaw = join(root, name, "openclaw");
  await mkdir(repo, { recursive: true });
  await mkdir(openclaw, { recursive: true });
  await syncAgents(repo, ASSETS, roster(openclaw));
  return { repo, openclaw, repoTree: await readTree(repo), openclawTree: await readTree(openclaw) };
}

describe("a v3 roster's outputs (AI-04)", () => {
  it("names agent files from the slug and workspaces from the openclaw alias, else the slug", async () => {
    const out = await render("a", (oc) => v3(oc));
    expect(Object.keys(out.repoTree).filter((p) => p.startsWith(".github/agents/"))).toEqual([
      ".github/agents/bess.agent.md",
      ".github/agents/kellar.agent.md",
      ".github/agents/merlin.agent.md",
    ]);
    const workspaces = workspacesOf(out.openclawTree);
    // `main` is OpenClaw's default agent, whose workspace has no suffix.
    expect(workspaces).toEqual(["workspace", "workspace-merlin", "workspace-qa"]);

    const patch = JSON.parse(await readFile(join(out.repo, ".arcane", "generated", "openclaw-roster.json"), "utf8")) as {
      agents: Array<{ id: string; identity: { name: string } }>;
    };
    expect(patch.agents.map((a) => [a.id, a.identity.name])).toEqual([
      ["main", "Kellar"],
      ["qa", "Bess"],
      ["merlin", "Merlin"],
    ]);
  });

  it("a display-name change changes the agent file's content and not its path", async () => {
    const before = await render("before", (oc) => v3(oc));
    const after = await render("after", (oc) => v3(oc, { qa: "Bess the Second" }));

    expect(Object.keys(after.repoTree)).toEqual(Object.keys(before.repoTree));
    expect(Object.keys(after.openclawTree)).toEqual(Object.keys(before.openclawTree));

    const file = ".github/agents/bess.agent.md";
    expect(after.repoTree[file]).not.toBe(before.repoTree[file]);
    expect(Buffer.from(after.repoTree[file] ?? "", "base64").toString("utf8")).toContain("name: Bess the Second");
    // The entry that was not renamed is untouched.
    expect(after.repoTree[".github/agents/merlin.agent.md"]).toBe(before.repoTree[".github/agents/merlin.agent.md"]);
  });

  it("at the user tier the fan-out path comes from the slug too", async () => {
    const result = await syncAgents(root, ASSETS, v3(join(root, "oc"), { qa: "Bess the Second" }), { scope: "user" });
    expect(result.userAgentFiles.map((f) => f.relativePath).sort()).toEqual(
      ["bess", "kellar", "merlin"].map((slug) => `.claude/agents/${slug}.md`),
    );
  });
});

describe("a v2 roster's outputs are what they were", () => {
  it("still names the agent file from the display name and the workspace from id", async () => {
    const out = await render("v2", (oc) => ({
      schema_version: 2,
      naming_strategy: "custom",
      agent_profile: "custom",
      openclaw: { enabled: true, workspace_root: oc },
      roster: [{ definition: "qa-lead", name: "QA Lead", id: "bess" }],
    }));
    expect(Object.keys(out.repoTree).filter((p) => p.startsWith(".github/agents/"))).toEqual([".github/agents/qa-lead.agent.md"]);
    expect(workspacesOf(out.openclawTree)).toEqual(["workspace-bess"]);
  });
});
