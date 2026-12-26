/**
 * Roster v3 in the loader (features/agent-identity/PRD.md AI-02, stories.json
 * ID-01; ARC-059 decision 4). Versions 1 and 2 are covered where they always
 * were, in agent-loader.test.ts; this file pins that v3 loads, that each
 * malformed variant is a hard error naming the entry, and that a v2 roster
 * comes back exactly as it was written.
 */

import { describe, it, expect } from "vitest";
import { validateAgentRoster, AgentConfigValidationError } from "../src/modules/agent-schema.js";
import { entryFileKey, entryOpenClawId, hasIdentity } from "../src/modules/agent-identity.js";

const REF_A = "arcane:agent:019a3f2c-7b1e-7d4a-9c0b-3e5f6a7b8c9d";
const REF_B = "arcane:agent:019a3f2c-7b1f-7d4a-9c0b-3e5f6a7b8c9e";
const TEMPLATE = "arcane:template:019a3f2c-7b1e-7b2a-8f10-1a2b3c4d5e6f";
const REVISION = `sha256:${"4c".repeat(32)}`;

function v3(): Record<string, unknown> & { roster: Array<Record<string, unknown>> } {
  return {
    schema_version: 3,
    naming_strategy: "arcanos",
    agent_profile: "base",
    openclaw: { enabled: true, workspace_root: "~/.openclaw" },
    roster: [
      {
        ref: REF_A,
        slug: "kellar",
        name: "Kellar",
        epithet: "the Maestro",
        definition: "orchestrator",
        derived_from: { template: TEMPLATE, revision: REVISION },
        aliases: [{ value: "main", context: "openclaw" }],
        binding: "owned",
      },
      { ref: REF_B, slug: "merlin", name: "Merlin", definition: "architecture-lead", aliases: [], binding: "owned" },
    ],
  };
}

const V2 = {
  schema_version: 2,
  naming_strategy: "custom",
  agent_profile: "base",
  openclaw: { enabled: true, workspace_root: "~/.openclaw" },
  roster: [
    { definition: "orchestrator", name: "Kellar", id: "main" },
    { definition: "qa-lead", name: "QA Lead", id: "qa" },
  ],
};

function issuesOf(roster: unknown): string {
  try {
    validateAgentRoster(roster, "agents.yaml");
  } catch (error) {
    expect(error).toBeInstanceOf(AgentConfigValidationError);
    return (error as Error).message;
  }
  throw new Error("expected the roster to be refused");
}

describe("roster v3 (AI-02)", () => {
  it("loads a v3 roster and keeps every identity field", () => {
    const roster = validateAgentRoster(v3(), "agents.yaml");
    expect(roster.schema_version).toBe(3);
    expect(roster.roster[0]).toMatchObject({
      ref: REF_A,
      slug: "kellar",
      aliases: [{ value: "main", context: "openclaw" }],
      binding: "owned",
      derived_from: { template: TEMPLATE, revision: REVISION },
    });
    expect(roster.roster.every(hasIdentity)).toBe(true);
  });

  it("accepts a null revision, an absent derived_from and the reserved shared binding", () => {
    const roster = v3();
    roster.roster[0].derived_from = { template: TEMPLATE, revision: null };
    roster.roster[1].binding = "shared";
    expect(() => validateAgentRoster(roster, "agents.yaml")).not.toThrow();
  });

  it("loads a v2 roster exactly as it was written", () => {
    const roster = validateAgentRoster(structuredClone(V2), "agents.yaml");
    expect(roster).toEqual(V2);
    expect(roster.roster.some(hasIdentity)).toBe(false);
  });

  const malformed: Array<[string, (r: ReturnType<typeof v3>) => void, RegExp]> = [
    ["a missing ref", (r) => delete r.roster[1].ref, /roster\[1\]\.ref is not an agent reference/],
    ["an uppercase ref", (r) => (r.roster[1].ref = REF_B.toUpperCase()), /roster\[1\]\.ref is not an agent reference: a reference must be lowercase/],
    ["a template reference as ref", (r) => (r.roster[1].ref = TEMPLATE), /roster\[1\]\.ref is not an agent reference: expected a agent reference/],
    ["a slug with a dot", (r) => (r.roster[1].slug = "dr.-strange"), /roster\[1\]\.slug must be lowercase letters, digits and single hyphens/],
    ["an uppercase slug", (r) => (r.roster[1].slug = "Merlin"), /roster\[1\]\.slug/],
    ["a slug with a separator", (r) => (r.roster[1].slug = "a/b"), /roster\[1\]\.slug/],
    ["a duplicate slug", (r) => (r.roster[1].slug = "kellar"), /roster\[1\] and roster\[0\] have the same slug "kellar"/],
    ["a duplicate ref", (r) => (r.roster[1].ref = REF_A), /roster\[1\] and roster\[0\] have the same ref/],
    ["an unknown alias context", (r) => (r.roster[1].aliases = [{ value: "m", context: "discord" }]), /roster\[1\]\.aliases\[0\]\.context must be one of: openclaw, slug/],
    ["an alias value that leaves its directory", (r) => (r.roster[1].aliases = [{ value: "../m", context: "openclaw" }]), /roster\[1\]\.aliases\[0\]\.value must not contain/],
    ["two openclaw aliases", (r) => (r.roster[1].aliases = [{ value: "a", context: "openclaw" }, { value: "b", context: "openclaw" }]), /roster\[1\]\.aliases must hold at most one openclaw alias/],
    ["missing aliases", (r) => delete r.roster[1].aliases, /roster\[1\]\.aliases must be an array/],
    ["an unknown binding", (r) => (r.roster[1].binding = "borrowed"), /roster\[1\]\.binding must be one of: owned, shared/],
    ["a v2 id on a v3 entry", (r) => (r.roster[1].id = "merlin"), /roster\[1\]\.id is not a roster v3 field/],
    ["an agent reference as a template", (r) => (r.roster[0].derived_from = { template: REF_A, revision: null }), /roster\[0\]\.derived_from\.template is not a template reference/],
    ["a malformed revision", (r) => (r.roster[0].derived_from = { template: TEMPLATE, revision: "abc" }), /roster\[0\]\.derived_from\.revision/],
    [
      "two entries on one OpenClaw workspace",
      (r) => (r.roster[1].aliases = [{ value: "main", context: "openclaw" }]),
      /roster\[1\] and roster\[0\] have the same OpenClaw workspace name "main"/,
    ],
    [
      "an alias that shadows another entry's slug",
      (r) => (r.roster[0].aliases = [{ value: "merlin", context: "openclaw" }]),
      /roster\[1\] and roster\[0\] have the same OpenClaw workspace name "merlin"/,
    ],
  ];

  it.each(malformed)("refuses %s, naming the entry", (_label, mutate, expected) => {
    const roster = v3();
    mutate(roster);
    expect(issuesOf(roster)).toMatch(expected);
  });

  it("refuses a version newer than 3 with the upgrade message", () => {
    expect(issuesOf({ ...v3(), schema_version: 4 })).toMatch(/schema_version 4 is newer than supported version 3; upgrade Arcane/);
  });
});

describe("entryFileKey and entryOpenClawId (architecture D1)", () => {
  it("answer from the display name and id on a v2 entry", () => {
    const [kellar, qa] = validateAgentRoster(structuredClone(V2), "agents.yaml").roster;
    expect(entryFileKey(kellar)).toBe("kellar");
    expect(entryOpenClawId(kellar)).toBe("main");
    expect(entryFileKey(qa)).toBe("qa-lead");
    expect(entryOpenClawId(qa)).toBe("qa");
  });

  it("answer from the slug and the openclaw alias on a v3 entry", () => {
    const [kellar, merlin] = validateAgentRoster(v3(), "agents.yaml").roster;
    expect(entryFileKey(kellar)).toBe("kellar");
    expect(entryOpenClawId(kellar)).toBe("main");
    expect(entryFileKey(merlin)).toBe("merlin");
    expect(entryOpenClawId(merlin)).toBe("merlin");
  });

  it("names an unnamed v2 entry's file from its definition", () => {
    expect(entryFileKey({ definition: "qa-lead", name: null, id: "qa" })).toBe("qa-lead");
  });
});
