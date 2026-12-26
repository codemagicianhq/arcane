/**
 * Names are labels, not identity (features/agent-identity/PRD.md AI-11,
 * stories.json ID-11; ARC-059 decision 13). Both copies of the convention
 * carry the text, and its Enforcement line names the checks that exist.
 */

import { describe, expect, it } from "vitest";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

const COPIES = [
  join(process.cwd(), "src", "assets", ".arcane", "governance", "naming-conventions.md"),
  join(process.cwd(), ".arcane", "governance", "naming-conventions.md"),
];

describe.each(COPIES)("naming-conventions.md Assignment Rules: %s", (path) => {
  const rules = async () => {
    const text = await readFile(path, "utf8");
    const start = text.indexOf("### Assignment Rules");
    return text.slice(start, text.indexOf("\n### ", start + 1));
  };

  it("says unique names are recommended for clarity and never identity; identity is the reference", async () => {
    const text = await rules();
    expect(text).toContain("Unique persona names are recommended for clarity and are never identity.");
    expect(text).toContain("An agent's identity is its reference");
    expect(text).toContain("Two independent rosters may both have a Merlin. They are two agents, unless one is explicitly shared");
    expect(text).not.toContain("globally unique across all projects");
  });

  it("names the loader's reference and slug checks on its Enforcement line", async () => {
    const enforcement = (await rules()).split("\n").find((line) => line.startsWith("- **Enforcement:")) ?? "";
    expect(enforcement).toContain("executable check (ARC-023)");
    expect(enforcement).toContain("`agent-schema.ts` refuses a malformed or duplicate `ref`, a malformed or duplicate `slug`");
    expect(enforcement).toContain("Persona-name uniqueness itself stays explicitly advisory prose");
  });
});

describe("the two copies", () => {
  it("are the same file", async () => {
    const [source, root] = await Promise.all(COPIES.map((path) => readFile(path, "utf8")));
    expect(root.replace(/\r\n/g, "\n")).toBe(source.replace(/\r\n/g, "\n"));
  });
});
