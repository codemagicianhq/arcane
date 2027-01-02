import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { setupVerify } from "../src/modules/security-setup.js";
import { approvalEnvironment, reviewEnvironment } from "../src/modules/security-template-hosted.js";

/** SR-21: the setup spell's promises that a test can hold it to. */
describe("spell-security-setup", () => {
  let spell: string;
  let rows: string[][];

  beforeAll(async () => {
    spell = await readFile(join(process.cwd(), "src", "assets", ".arcane", "spells", "spell-security-setup.md"), "utf8");
    rows = spell.split("\n").filter(line => /^\| \d+ \|/.test(line)).map(line => line.split("|").map(cell => cell.trim()));
  });

  it("gives one step per turn and names the verify command after each", () => {
    expect(spell).toContain("**One step per turn.**");
    expect(spell).toContain("When the\nmaintainer says it is done, run `spell security setup verify`");
    expect(spell).toContain("Never list the remaining steps as instructions");
  });

  it("states what can be enforced before the first step", () => {
    const support = spell.indexOf("## Step 0 — Say what can be enforced");
    expect(support).toBeGreaterThan(-1);
    expect(support).toBeLessThan(spell.indexOf("## Steps 1 to 10"));
    for (const phrase of ["A public repository can enforce", "private repository on the free plan cannot enforce", "Copilot as the reviewer is not built"]) {
      expect(spell.indexOf(phrase)).toBeGreaterThan(support);
    }
  });

  it("covers every line the verify command prints, by the command's own wording", async () => {
    const { lines } = await setupVerify(process.cwd());
    const named = rows.map(row => row[4]).join(" ");
    expect(lines.map(line => line.requirement).filter(requirement => !named.includes(requirement))).toEqual([]);
  });

  it("puts the branch limit before the token and the required check last", () => {
    const step = (text: string) => Number(rows.find(row => row[4].includes(text))?.[1]);
    expect(step("limited to the default branch")).toBeLessThan(step("model token is entered"));
    expect(step("is a required check")).toBe(Math.max(...rows.map(row => Number(row[1]))));
    expect(spell).toContain("the environment `" + reviewEnvironment + "`");
    expect(spell).toContain("the environment `" + approvalEnvironment + "`");
  });

  it("never asks for a secret and never has the agent change a setting", () => {
    expect(spell).toContain("**Never ask for a secret.**");
    expect(spell).toContain("**Never change a setting.**");
    // Every settings step is the maintainer's; the agent only prepares files.
    const settings = rows.filter(row => Number(row[1]) >= 5);
    expect(settings.map(row => row[2])).toEqual(settings.map(() => "Maintainer"));
    expect(spell).not.toMatch(/paste (the|your|a) (token|key|secret) (here|into (the|this) (chat|conversation))/i);
  });
});
