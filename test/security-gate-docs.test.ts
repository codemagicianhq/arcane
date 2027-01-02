import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { approvalEnvironment, gateCheckName, reviewEnvironment } from "../src/modules/security-template-hosted.js";

const read = (...parts: string[]) => readFile(join(process.cwd(), ...parts), "utf8");
const section = (text: string, heading: string) => {
  const start = text.indexOf(heading);
  if (start === -1) throw new Error("No section " + heading);
  const next = text.indexOf("\n## ", start + heading.length);
  return text.slice(start, next === -1 ? undefined : next);
};

/** SR-13: the written decisions say what the code does, under the names the code uses. */
describe("the hosted gate's decisions and documentation", () => {
  it("records ARC-066 and ARC-067 with options, decision, rationale and limits, and lists them", async () => {
    const decisions = await read("DECISIONS.md");
    for (const id of ["ARC-066", "ARC-067"]) {
      const record = section(decisions, "\n## " + id + " — ");
      for (const part of ["**Options:**", "**Decision:**", "**Rationale:**", "**Known limits:**", "**Status:** Accepted"]) {
        expect(record, id + " " + part).toContain(part);
      }
      expect(decisions).toContain("| [" + id + "](#" + id.toLowerCase() + "--");
    }
    const review = section(decisions, "\n## ARC-067 — ");
    expect(review).toContain("ARC-071");
    // What is observed is said to be observed, and the two things nobody can prevent are named.
    expect(review).toContain("This covers cloud sessions only.");
    expect(review).toContain("a pull request can try to talk the model into a false `pass`");
    expect(review).not.toMatch(/self-review is (prevented|impossible)|cannot review (its|their) own/i);
  });

  it("names the gate workflow, the two environments and the model provider in the shipped threat model", async () => {
    const model = section(await read("src", "assets", ".arcane", "governance", "threat-model.md"), "\n## Hosted Pull Request Security Gate");
    for (const text of ["pull_request_target", ".github/workflows/security-gate.yml", "`" + reviewEnvironment + "`",
      "**The model provider.**", "security.ci_definition", "**Not mitigated**"]) {
      expect(model).toContain(text);
    }
    expect(await read(".arcane", "governance", "threat-model.md")).toContain(model);
  });

  it("describes the hosted setup and the support matrix in the plan, in the setup spell's order", async () => {
    const plan = await read("docs", "plans", "security-coverage", "PLAN.md");
    const start = plan.indexOf("### The hosted gate is the recommended setup");
    expect(start).toBeGreaterThan(-1);
    const hosted = plan.slice(start);
    expect(hosted).toContain("| Public | Any (observed on GitHub Free) |");
    expect(hosted).toContain("| Private | Free | No.");
    expect(hosted).toContain("`" + approvalEnvironment + "`");
    expect(hosted.indexOf("limited to the default branch")).toBeLessThan(hosted.indexOf("The model token, entered by the maintainer"));
    expect(hosted).toContain("10. `" + gateCheckName + "` as a required check, added last");
  });
});
