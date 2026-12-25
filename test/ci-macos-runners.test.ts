import { promises as fs } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

/**
 * ARC-056, amended 2026-12-23 and 2026-12-25: GitHub cancels a job that gets
 * no runner within 15 minutes, and its arm64 Macs ran short in December 2026.
 * A cancelled job fails the whole CI run, so no job in ci.yml may wait for an
 * arm64 Mac. Moving a job back to arm64 means changing this test with it.
 */

/** GitHub's standard arm64 macOS labels: macos-latest, macos-<version>, xcode-<version>. */
const ARM64_MAC = /^(macos-(latest|\d+)|xcode-\d+)(-xlarge)?$/;

interface Job {
  "runs-on"?: unknown;
  strategy?: { matrix?: Record<string, unknown> };
}

function strings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(strings);
  if (value && typeof value === "object") return Object.values(value).flatMap(strings);
  return [];
}

describe("macOS runners in ci.yml (ARC-056)", () => {
  it("recognizes the arm64 labels and not the Intel ones", () => {
    for (const label of ["macos-latest", "macos-26", "macos-15", "xcode-27", "macos-26-xlarge"]) expect(label).toMatch(ARM64_MAC);
    for (const label of ["macos-26-intel", "macos-15-intel", "macos-26-large", "ubuntu-latest"]) expect(label).not.toMatch(ARM64_MAC);
  });

  it("names no arm64 Mac in any job's runner or matrix", async () => {
    const workflow = parse(await fs.readFile(join(process.cwd(), ".github", "workflows", "ci.yml"), "utf8")) as { jobs: Record<string, Job> };
    const offenders: string[] = [];
    let macJobs = 0;
    for (const [id, job] of Object.entries(workflow.jobs)) {
      const labels = [...strings(job["runs-on"]), ...strings(job.strategy?.matrix)];
      if (labels.some((label) => label.startsWith("macos-"))) macJobs += 1;
      for (const label of labels) if (ARM64_MAC.test(label)) offenders.push(`${id}: ${label}`);
    }
    expect(offenders).toEqual([]);
    // Both macOS jobs must still be there: the test is not satisfied by deleting them.
    expect(macJobs).toBe(2);
  });
});
