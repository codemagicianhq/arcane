import { readFileSync } from "node:fs";
import { it, expect } from "vitest";
import { parse } from "yaml";
import { actions, hostedGateTemplate, feedTemplate } from "../src/modules/security-template-hosted.js";
import { securityTemplate, readinessTemplate } from "../src/modules/security-template.js";

type Step = { uses?: string; with?: Record<string, unknown> };
function steps(yaml: string) {
  const jobs = parse(yaml).jobs as Record<string, { steps: Step[] }>;
  return Object.values(jobs).flatMap(job => job.steps);
}

it("uses the reviewed Node 24 action commits in the repository and generated GitHub workflows", () => {
  expect(actions.checkout).toBe("actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1");
  const setup = "actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce";
  const workflows = ["ci", "publish", "release-drift"].map(name =>
    readFileSync(".github/workflows/" + name + ".yml", "utf8"));
  const generated = [securityTemplate("github"), readinessTemplate("github-pr"),
    hostedGateTemplate("claude", "1.0.0"), hostedGateTemplate("codex", "1.0.0"), feedTemplate("catalog.json", "1.0.0")];
  for (const workflow of [...workflows, ...generated]) {
    const checkouts = steps(workflow).filter(s => s.uses?.startsWith("actions/checkout@"));
    expect(checkouts.length).toBeGreaterThan(0);
    for (const s of checkouts) {
      expect(s.uses).toBe(actions.checkout);
      expect(s.with?.["persist-credentials"]).toBe(false);
      expect(s.with?.["allow-unsafe-pr-checkout"]).not.toBe(true);
    }
  }
  for (const [i, workflow] of workflows.entries()) {
    const versions = steps(workflow).filter(s => s.uses?.startsWith("actions/setup-node@")).map(s => {
      expect(s.uses).toBe(setup);
      return s.with?.["node-version"];
    });
    expect(versions).toContain(24);
    expect(versions.filter(v => v !== 24)).toEqual(i === 0 ? [20] : []);
  }
});
