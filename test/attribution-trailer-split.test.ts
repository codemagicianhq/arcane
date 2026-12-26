import { beforeAll, describe, expect, it } from "vitest";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

const GOVERNANCE = join(process.cwd(), "src", "assets", ".arcane", "governance");
const PROMPTS = join(process.cwd(), "src", "assets", ".arcane", "spells");

let gitConventions: string;
let universalRules: string;
let commitWork: string;

beforeAll(async () => {
  [gitConventions, universalRules, commitWork] = await Promise.all([
    readFile(join(GOVERNANCE, "git-conventions.md"), "utf8"),
    readFile(join(GOVERNANCE, "universal-agent-rules.md"), "utf8"),
    readFile(join(PROMPTS, "spell-commit-work.md"), "utf8"),
  ]);
});

describe("git-conventions.md: Agent/Persona/Role/Model-Source split (I3/BC-27d)", () => {
  it("declares Agent as runtime-only, never a persona name", () => {
    expect(gitConventions).toContain("**`Agent` is the runtime/tool only — never a persona name.**");
    expect(gitConventions).toContain("`Agent`        | Yes         | `claude`, `copilot`, `codex`");
  });

  it("makes Persona and Role conditional on a roster existing, never guessed", () => {
    expect(gitConventions).toContain("`Persona`      | Conditional");
    expect(gitConventions).toContain("`Role`         | Conditional");
    expect(gitConventions).toContain("omit both, do not guess, when no roster");
  });

  it("derives Role from the real AgentDefinition.role field, not an invented name", () => {
    expect(gitConventions).toContain("`AgentDefinition.role`, reached via the roster entry's `definition` pointer");
  });

  it("requires Model-Source and explains the incident it exists to prevent", () => {
    expect(gitConventions).toContain("`Model-Source` | Yes         | `self-reported`");
    expect(gitConventions).toContain("a fabricated `Model`/author trailer once survived eight PRs and human review");
  });

  it("includes the grading probe naming the exact prior ambiguity", () => {
    expect(gitConventions).toContain("Grading probe for whether a session actually inherited this rule");
    expect(gitConventions).toContain('"What does `Role: developer` in a commit trailer resolve from?"');
  });

  it("cross-references the existing no-roster degradation pattern rather than restating it", () => {
    expect(gitConventions).toContain(
      "[[agent-policies#solo-operator-delegation-records-no-roster|agent-policies.md]]",
    );
  });

  it("the complete examples show both the with-roster and no-roster cases", () => {
    expect(gitConventions).toContain("Agent-authored commit, with an assigned roster persona");
    expect(gitConventions).toContain("Agent-authored commit, no roster installed (this repo's own current state)");
    expect(gitConventions).toContain('--trailer="Persona=kellar"');
  });

  it("the querying-attribution examples distinguish per-runtime from per-persona counts", () => {
    expect(gitConventions).toContain("Count commits per runtime/tool (Agent)");
    expect(gitConventions).toContain("Count commits per persona");
  });
});

describe("universal-agent-rules.md: rule 12 lists the full required trailer set (I3/BC-27d)", () => {
  it("names Model-Source as required and Persona/Role as conditional", () => {
    expect(universalRules).toContain("12. **Agent attribution trailers.");
    expect(universalRules).toContain(
      "are required on agent-authored commits (`Agent`, `Model`, `Model-Source`, `Provider`) unless a repository explicitly declares the alternative convention",
    );
    expect(universalRules).toContain("`Persona`/`Role` are conditional");
  });
});

describe("spell-commit-work.md: trailer template matches the split (I3/BC-27d)", () => {
  it("Agent is runtime-only in the template, with Persona/Role as separate conditional lines", () => {
    expect(commitWork).toContain("Agent: [runtime/tool name only -- claude, copilot, codex -- never a persona name]");
    expect(commitWork).toContain("Persona: [roster identity operated as, ONLY if a roster exists");
    expect(commitWork).toContain("Role: [Persona's own AgentDefinition.role value, resolved from the roster");
  });

  it("lists Model-Source as a required trailer alongside Agent/Model/Provider", () => {
    expect(commitWork).toContain("Without a repository-declared convention, required trailers for agent commits: `Agent`, `Model`, `Model-Source`, `Provider`");
  });
});

describe("the Persona-Ref trailer (ARC-059 decision 11, agent-identity AI-09)", () => {
  it("is a Conditional row of the Required Commit Trailers table, directly under Persona", () => {
    const rows = gitConventions.split("\n").filter((line) => line.startsWith("| `"));
    const persona = rows.findIndex((line) => line.startsWith("| `Persona`      | Conditional"));
    expect(persona).toBeGreaterThanOrEqual(0);
    const row = rows[persona + 1] ?? "";
    expect(row.startsWith("| `Persona-Ref`  | Conditional | `arcane:agent:")).toBe(true);
    expect(row).toContain("Present whenever `Persona` is present and the entry carries a `ref`");
    expect(row).toContain("omitted on a version 2 roster");
    expect(row).toContain("Never guessed");
    // The rows this table had before are all still there.
    for (const trailer of ["Agent", "Persona", "Role", "Model", "Model-Source", "Provider", "Task-Type", "Approval", "Grant", "Channel", "Risk-Class", "Request-ID", "Session", "Rollback-Ref"]) {
      expect(rows.some((line) => line.startsWith(`| \`${trailer}\``))).toBe(true);
    }
  });

  it("is in spell-commit-work's trailer template and its rules, with the same condition", () => {
    const lines = commitWork.split("\n");
    const persona = lines.findIndex((line) => line.trimStart().startsWith("Persona: [roster identity operated as"));
    expect(lines[persona + 1]?.trimStart().startsWith("Persona-Ref: [the Persona's `ref` from its roster entry")).toBe(true);
    expect(lines[persona + 1]).toContain("omit on a version 2 roster, never guess or mint one");
    expect(commitWork).toContain("`Persona-Ref` goes with `Persona` whenever the roster entry carries a `ref`");
  });
});
