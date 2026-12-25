import { beforeAll, describe, expect, it } from "vitest";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

const PROMPTS = join(process.cwd(), "src", "assets", ".arcane", "spells");

let commitWork: string;
let closeSession: string;
let createPullRequest: string;
let fullCycle: string;
let agentPolicies: string;

beforeAll(async () => {
  [commitWork, closeSession, createPullRequest, fullCycle] = await Promise.all([
    readFile(join(PROMPTS, "spell-commit-work.md"), "utf8"),
    readFile(join(PROMPTS, "spell-close-session.md"), "utf8"),
    readFile(join(PROMPTS, "spell-create-pull-request.md"), "utf8"),
    readFile(join(PROMPTS, "spell-full-cycle.md"), "utf8"),
  ]);
  agentPolicies = await readFile(join(PROMPTS, "..", "governance", "agent-policies.md"), "utf8");
});

describe("commit and merge autonomy gates", () => {
  it("allows interactive grants for commits, requires complete-pr for completion, and downgrades expiry", () => {
    for (const spell of [commitWork, createPullRequest, fullCycle, closeSession]) {
      expect(spell).toContain("Interactive, active grant covering the action");
      expect(spell).toContain("Completion requires `complete-pr`");
      expect(spell).toContain("expired, revoked, ended, excluded or out-of-scope grant fails closed");
      expect(spell).toContain("Acting under grant <id>: <action> PR <id> @ <head SHA>");
      expect(spell).toContain("`exec_allowed: false` always denies execution");
    }
  });
  it("partitions by author before grouping by concern", () => {
    const authorshipStep = commitWork.indexOf("3. **Determine authorship and partition the batch**");
    const groupingStep = commitWork.indexOf("4. **Analyze and group changes within each author partition**");

    expect(authorshipStep).toBeGreaterThan(-1);
    expect(groupingStep).toBeGreaterThan(authorshipStep);
    expect(commitWork).toContain("**Invariant: one commit has exactly one author.**");
    expect(commitWork).toContain("Changes spanning authors must be split into separate commits");
    expect(commitWork).toContain("Partition changed files by author first");
    expect(commitWork).toContain("concern grouping must never recombine authors");
  });

  it("records vendored content without inventing author or version identity", () => {
    expect(commitWork).toContain("**Arcane vendored scaffold/update:** no `--author` override");
    expect(commitWork).toContain("Vendor: arcane-cli");
    expect(commitWork).toContain("running `arcane --version`");
    expect(commitWork).toContain("never type the version");
    expect(commitWork).toContain("omit `Vendor-Version`");
    expect(commitWork).toContain("must be split before concern grouping");
  });

  it("requires authenticated approval tied to the exact interactive commit", () => {
    expect(commitWork).toContain("interaction_context: interactive | autonomous");
    expect(commitWork).toContain("exact staged diff plus proposed commit message");
    expect(commitWork).toContain("authenticated operator response tied to that fingerprint");
    expect(commitWork).toContain("Recompute the fingerprint immediately before `git commit`");
    expect(commitWork).toContain("host-generated fallback");
  });

  it("allows autonomous below-Magus commits but prohibits merge", () => {
    expect(commitWork).toContain("Autonomous, below Magus");
    expect(commitWork).toContain("May commit to topic branch when `exec_allowed`");
    expect(commitWork).toContain("Prohibited; queue PR for human completion");
  });

  it("allows autonomous Magus+ self-merge only with validated execution permission", () => {
    expect(commitWork).toContain("Autonomous, Magus+");
    expect(commitWork).toContain("May self-merge within approved scope");
    expect(commitWork).toContain("loader-validated `exec_allowed`");
  });

  it("visibly degrades missing or invalid authority to human execution", () => {
    expect(commitWork).toContain(
      "Authorization downgraded: <input> is <missing/invalid>. Human execution is required for <commit/merge>.",
    );
    expect(commitWork).toContain("fail closed to the least-authorized path");
    expect(createPullRequest).toContain("visibly downgrades to PR creation only");
    expect(closeSession).toContain("visible authorization downgrade");
  });

  it("says which row governs an interactive session with no roster (#544)", () => {
    expect(commitWork).toContain("**No roster installed, interactive session.**");
    expect(commitWork).toContain("that alone is not a downgrade");
    expect(commitWork).toContain("At that halt print exactly one action for the operator");
    expect(agentPolicies).toContain("**A single approved commit needs no record.**");
  });

  it("keeps commit approval separate from merge approval", () => {
    expect(commitWork).toContain("commit approval never authorizes merge");
    expect(commitWork).toContain("exact PR ID and current head SHA");
    expect(closeSession).toContain("Commit approval is not merge approval");
    expect(fullCycle).toContain("separate from every earlier commit approval");
  });

  it("gates delegated completion and docs-only auto-complete below Magus", () => {
    expect(closeSession).not.toContain("Stage and commit immediately");
    expect(closeSession).toContain("Never invoke merge, auto-complete, or `--status completed` below loader-validated Magus authority");
    expect(createPullRequest).toContain("It does not bypass merge authorization");
    expect(createPullRequest).toContain("Below Magus: create the PR and stop");
    expect(fullCycle).toContain("Below Magus or missing/invalid authority");
  });
});
