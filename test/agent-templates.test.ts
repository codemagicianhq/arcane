/**
 * Template references in the bundle (features/agent-identity/PRD.md AI-05,
 * stories.json ID-02; ARC-059 decision 6). The twelve references below were
 * minted once, on 2026-12-25, and are pinned here: a reference that changes
 * would orphan the lineage every installed roster recorded against it.
 */

import { describe, it, expect } from "vitest";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { loadAgentDefinition, loadBundledTemplates } from "../src/modules/agent-loader.js";
import { validateAgentDefinition } from "../src/modules/agent-schema.js";
import { parseRef } from "../src/modules/agent-ref.js";
import { AGENT_ROLES } from "../src/config/agent-roles.js";

const ASSETS = join(__dirname, "..", "src", "assets");

const PINNED: Record<string, string> = {
  "architecture-lead": "arcane:template:01a2ac77-7434-71c0-b319-8e05f2414489",
  collaborator: "arcane:template:01a2ac77-7434-71c1-9bd5-f189d461d1f9",
  devops: "arcane:template:01a2ac77-7435-7629-82f1-15baa0007dd3",
  "frontend-dev": "arcane:template:01a2ac77-7435-762a-8271-53041c4dae14",
  "fullstack-dev": "arcane:template:01a2ac77-7436-779c-841b-766999921ac4",
  "marketing-strategist": "arcane:template:01a2ac77-7436-779d-8b39-c17eaa7a5032",
  "mobile-dev": "arcane:template:01a2ac77-7436-779e-9ca7-cddf2114dd35",
  "operations-comms": "arcane:template:01a2ac77-7436-779f-afe2-2907186b2c38",
  orchestrator: "arcane:template:01a2ac77-7437-74e1-9196-6c319208dff5",
  "qa-lead": "arcane:template:01a2ac77-7437-74e2-8f15-565c0a206e26",
  "research-analyst": "arcane:template:01a2ac77-7437-74e3-9e83-5603f86261f9",
  "security-ops": "arcane:template:01a2ac77-7438-7258-844e-f99655beac39",
};

describe("bundled template references (AI-05)", () => {
  it("carries twelve distinct, well-formed references, one per bundled role", async () => {
    const templates = await loadBundledTemplates(ASSETS);
    expect(Object.fromEntries([...templates].map(([id, t]) => [id, t.ref]))).toEqual(PINNED);
    expect(new Set(Object.values(PINNED)).size).toBe(12);
    expect([...templates.keys()].sort()).toEqual(AGENT_ROLES.map((r) => r.id).sort());
    for (const { ref } of templates.values()) expect(parseRef(ref, "template")).toMatchObject({ ok: true });
  });

  it("reports each template's revision as the sha256 of the bundled file", async () => {
    const templates = await loadBundledTemplates(ASSETS);
    const bytes = await readFile(join(ASSETS, "agents", "orchestrator.yaml"));
    expect(templates.get("orchestrator")?.revision).toBe(`sha256:${createHash("sha256").update(bytes).digest("hex")}`);
  });

  it("returns nothing for a directory with no bundle", async () => {
    expect((await loadBundledTemplates(join(ASSETS, "no-such-dir"))).size).toBe(0);
  });
});

describe("template_ref on a definition (AI-05)", () => {
  it("is optional: a definition without it still validates", async () => {
    const definition = { ...(await loadAgentDefinition(join(ASSETS, "agents"), "qa-lead")) };
    delete definition.template_ref;
    expect(() => validateAgentDefinition(definition, "qa-lead.yaml")).not.toThrow();
  });

  it.each([
    ["an agent reference", "arcane:agent:019a3f2c-7b1e-7d4a-9c0b-3e5f6a7b8c9d", /template_ref is not a template reference: expected a template reference/],
    ["a bare uuid", "019a3f2c-7b1e-7d4a-9c0b-3e5f6a7b8c9d", /template_ref is not a template reference/],
    ["a number", 7, /template_ref is not a template reference: a reference must be a string/],
  ])("refuses %s", async (_label, value, expected) => {
    const definition = { ...(await loadAgentDefinition(join(ASSETS, "agents"), "qa-lead")), template_ref: value };
    expect(() => validateAgentDefinition(definition, "qa-lead.yaml")).toThrow(expected);
  });
});
