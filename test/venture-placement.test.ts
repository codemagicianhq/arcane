import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { getComponent } from "../src/modules/registry.js";

const read = (name: string) => readFileSync(resolve("src/assets/.arcane/spells", name + ".md"), "utf8");
const summon = read("spell-summon-venture");
const place = read("spell-place-venture");

describe("venture placement contract", () => {
  it("ships creation and placement together on all clients", () => {
    const files = getComponent("spells-venture")?.files;
    for (const id of ["spell-summon-venture", "spell-place-venture"]) {
      expect(files).toEqual(expect.arrayContaining([
        `.arcane/spells/${id}.md`, `.agents/skills/${id}/SKILL.md`,
        `.claude/commands/${id}.md`, `.github/prompts/${id}.prompt.md`,
      ]));
    }
  });

  it("selects a home before scaffolding and leaves standalone consumers untouched", () => {
    const gate = summon.split("## Step 2")[0];
    expect(gate).toContain("another named hub");
    expect(gate).toContain("standalone workspace without a hub");
    expect(gate).toContain("Skip hub scaffolding");
    expect(gate).toContain('role: "hub"');
    expect(gate).toContain("slug or alias collisions");
    expect(gate).toContain("spell-place-venture.md");
    expect(summon).toContain('"status": "idea"');
    expect(summon).toContain('"visibility": "private"');
  });

  it("uses the selected hub's own role, business root and local placement guide", () => {
    for (const spell of [summon, place]) {
      expect(spell).toContain('role: "hub"');
      expect(spell).toContain("business_root");
      expect(spell).toContain("playbooks/venture-placement.md");
      expect(spell).toMatch(/never infer (?:a hub|hub status) from a/iu);
    }
  });

  it("preserves identity and access when moving a display reference", () => {
    for (const guard of [
      "playbooks/venture-placement.md", "verifying the destination first",
      "Never attach an entire workspace", "identical reference is a no-op",
      "Never grant document access", "Re-read the inputs", "keep the source available",
      "before retiring the old registration", "Repeat the preview",
    ]) expect(place).toContain(guard);
  });
});
