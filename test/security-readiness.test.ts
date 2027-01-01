import { afterEach, beforeEach, expect, it } from "vitest";
import { join } from "node:path";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { parse } from "yaml";
import { createFixtureDir, removeFixtureDir } from "./helpers/fixture-dir.js";
import { HEAVY_TEST_TIMEOUT, VERY_HEAVY_TEST_TIMEOUT } from "./helpers/timeouts.js";
import { runGit } from "./helpers/git-fixture.js";
import { readiness, type ReadinessOptions } from "../src/modules/security-readiness.js";
import { scanLines } from "../src/modules/security-text.js";
import { readinessTemplate } from "../src/modules/security-template.js";

let dir: string;
let root: string;
let opts: ReadinessOptions;
async function git(...args: string[]) {
  if (args[0] === "init") return runGit(root, args);
  return runGit(root, ["-c", "user.name=Test", "-c", "user.email=test@example.invalid", ...args]);
}
async function commit(file: string, data: string) {
  await writeFile(join(root, file), data);
  await git("add", "-A");
  await git("commit", "-qm", "fixture");
  return git("rev-parse", "HEAD");
}
async function review(binding: string, scope = "focused", overrides = {}) {
  await writeFile(join(opts.reviews!, "review-" + binding + ".json"), JSON.stringify({
    reviewer: "fixture", reviewed_at: new Date().toISOString(), verdict: "pass", complete: true, binding, scope, ...overrides,
  }));
}

beforeEach(async () => {
  dir = await createFixtureDir("readiness");
  root = join(dir, "repo");
  await mkdir(join(root, "nested"), { recursive: true });
  await mkdir(join(root, "docs"));
  await mkdir(join(dir, "reviews"));
  await git("init", "-qb", "main");
  for (const folder of [root, join(root, "nested")]) {
    await writeFile(join(folder, "package.json"), '{"scripts":{"install":"exit 1"}}');
    await writeFile(join(folder, "package-lock.json"), '{"lockfileVersion":3,"packages":{"":{}}}');
  }
  const base = await commit("docs/threat-model.md", "Synthetic model");
  await git("switch", "-qc", "topic");
  opts = {
    base, head: await commit("note.md", "Example"), repository: "fixture", branch: "topic",
    store: join(dir, "store"), reviews: join(dir, "reviews"), feed: join(dir, "feed.json"),
  };
  await writeFile(opts.feed, JSON.stringify({ generated_at: new Date().toISOString(), packages: {} }));
});
afterEach(async () => { await removeFixtureDir(dir); });

it("checks committed inputs, fails closed on gaps and never trusts stored success", async () => {
  const clean = await readiness(root, opts);
  expect(clean).toMatchObject({ ready: true, scope: "none", threat_model: "docs" });
  expect(clean.roots).toHaveLength(2);
  expect(JSON.stringify(clean)).not.toMatch(/nested|fixture|note.md/);
  await writeFile(join(root, "nested", "package-lock.json"), "{");
  expect((await readiness(root, opts)).ready).toBe(true);
  opts.head = await commit("note.md", "New revision");
  expect((await readiness(root, opts)).blockers).toContain("failed-audit");
  await writeFile(opts.feed, JSON.stringify({ generated_at: "2000-01-01T00:00:00Z", packages: {} }));
  expect((await readiness(root, opts)).blockers).toContain("missing-or-stale-feed");
}, HEAVY_TEST_TIMEOUT);

it("requires protected review for sensitive changes and invalidates it after pushes, branch or base changes and rebase", async () => {
  opts.head = await commit("route.ts", "fetch(input)");
  const result = await readiness(root, opts);
  expect(result).toMatchObject({ ready: false, scope: "focused", blockers: ["review-required"] });
  await review(result.binding, "focused", { complete: false });
  expect((await readiness(root, opts)).ready).toBe(false);
  await review(result.binding, "focused", { reviewed_at: "2000-01-01T00:00:00Z" });
  expect((await readiness(root, opts)).ready).toBe(false);
  await review(result.binding);
  expect((await readiness(root, opts)).ready).toBe(true);
  expect((await readiness(root, { ...opts, repository: "other" })).ready).toBe(false);
  await git("switch", "-qc", "other");
  expect((await readiness(root, { ...opts, branch: "other" })).ready).toBe(false);
  await git("switch", "-q", "topic");
  const previous = opts.head;
  opts.head = await commit("note.md", "Pushed");
  await expect(readiness(root, { ...opts, head: previous })).rejects.toThrow();
  expect((await readiness(root, opts)).ready).toBe(false);
  await review((await readiness(root, opts)).binding);
  await git("switch", "-q", "main");
  opts.base = await commit("base.txt", "Target advanced");
  await git("switch", "-q", "topic");
  await expect(readiness(root, opts)).rejects.toThrow();
  await git("rebase", "main");
  opts.head = await git("rev-parse", "HEAD");
  expect((await readiness(root, opts)).blockers).toContain("review-required");
}, VERY_HEAVY_TEST_TIMEOUT);

it("uses configured model precedence and escalates broad trust changes", async () => {
  await mkdir(join(root, "security"));
  opts.head = await commit("security/threat-model.md", "Security baseline");
  expect((await readiness(root, opts)).threat_model).toBe("security");
  opts.head = await commit(".arcane.json", '{"security":{"threat_model":"docs/threat-model.md"}}');
  const report = await readiness(root, opts);
  expect(report).toMatchObject({ ready: false, scope: "full", threat_model: "configured" });
  await review(report.binding);
  expect((await readiness(root, opts)).ready).toBe(false);
  await review(report.binding, "full");
  expect((await readiness(root, opts)).ready).toBe(true);
}, HEAVY_TEST_TIMEOUT);

it("resolves the threat model through the self-hosted manifest", async () => {
  await mkdir(join(root, "src", "assets"), { recursive: true });
  await mkdir(join(root, "governance"));
  await writeFile(join(root, "governance", "model.md"), "Self-hosted model");
  const manifest = (extra: object) => JSON.stringify({ selfHosted: true, tracking_mode: "internal", ...extra });
  const configured = { security: { threat_model: "governance/model.md" } };
  opts.head = await commit("src/assets/.arcane.json", manifest(configured));
  expect(await readiness(root, opts)).toMatchObject({ threat_model: "configured", missing_model: false });

  // Without both markers the manifest is ignored, as declaration() ignores it.
  for (const ignored of [{ ...configured, selfHosted: false }, { ...configured, tracking_mode: "external" }]) {
    opts.head = await commit("src/assets/.arcane.json", manifest(ignored));
    expect(await readiness(root, opts)).toMatchObject({ threat_model: "docs", missing_model: false });
  }

  opts.head = await commit("src/assets/.arcane.json", manifest({ security: { threat_model: "governance/absent.md" } }));
  expect(await readiness(root, opts)).toMatchObject({ threat_model: "docs", missing_model: true });

  opts.head = await commit("src/assets/.arcane.json", manifest({ security: { threat_model: "../outside.md" } }));
  await expect(readiness(root, opts)).rejects.toThrow("Unsafe model path");

  // A root manifest still wins over the self-hosted one.
  await writeFile(join(root, "src", "assets", ".arcane.json"), manifest(configured));
  opts.head = await commit(".arcane.json", '{"security":{"threat_model":"docs/threat-model.md"}}');
  expect(await readiness(root, opts)).toMatchObject({ threat_model: "configured", missing_model: false });
}, VERY_HEAVY_TEST_TIMEOUT);

it("identifies fallback and never lets review clear secrets or uncovered files", async () => {
  await git("rm", "docs/threat-model.md");
  const dummy = "synthetic-value-only";
  await writeFile(join(root, "blob"), Buffer.from([0, 1]));
  opts.head = await commit("data.js", 'const password = "' + dummy + '"');
  const report = await readiness(root, opts);
  expect(report.threat_model).toBe("generic");
  expect(report.missing_model).toBe(true);
  await review(report.binding, "full", { generic_reviewed: true });
  expect((await readiness(root, opts)).blockers.sort()).toEqual(["secret", "unscanned-change"]);
  const stored = await readFile(join(opts.store, "pr-" + report.binding + ".json"), "utf8");
  expect(stored).not.toContain(dummy);
}, HEAVY_TEST_TIMEOUT);

it("checks exact merge parents for both provider paths and rejects a stale head", async () => {
  await git("switch", "-q", "main");
  await git("merge", "--no-ff", "-qm", "synthetic merge", "topic");
  await git("switch", "-q", "--detach");
  const ci = { ...opts, mergeCheckout: true };
  expect((await readiness(root, ci)).ready).toBe(true);
  await expect(readiness(root, { ...ci, head: await git("rev-parse", "HEAD") })).rejects.toThrow();
  const gh = parse(readinessTemplate("github-pr"));
  const az = parse(readinessTemplate("azure-pr"));
  expect(gh.on.pull_request.types).toContain("synchronize");
  expect(gh.on.pull_request.paths).toBeUndefined();
  expect(gh.permissions).toEqual({ contents: "read" });
  expect(az.trigger).toBe("none");
  expect(az.pr).toBe("none");
  const command = gh.jobs.readiness.steps[1].run;
  expect(command).toContain("spell security readiness --base");
  expect(command).toContain("--merge-checkout");
  expect(az.jobs[0].steps[1].bash).toContain(command);
}, HEAVY_TEST_TIMEOUT);

it("shares the same guard across spell and raw provider paths", async () => {
  const base = "src/assets/.arcane/";
  const fragment = (await readFile(base + "spells/_fragments/pr-readiness.md", "utf8")).trim();
  for (const spell of ["commit-work", "create-pull-request", "sync-pull-request", "full-cycle", "ship", "close-session", "address-review", "unattended-run"]) {
    expect(await readFile(base + "spells/spell-" + spell + ".md", "utf8")).toContain(fragment);
  }
  expect(await readFile(base + "governance/git-conventions.md", "utf8")).toContain(fragment);
  expect(fragment).toContain("spell security readiness");
  expect(fragment).toContain("direct `gh` and `az`");
});

it("tells an authoring session that the hosted gate reviews and that it never records a review", async () => {
  const base = "src/assets/.arcane/spells/";
  const fragment = await readFile(base + "_fragments/pr-readiness.md", "utf8");
  // The old instruction to record is gone, with or without the hosted gate.
  expect(fragment).not.toContain("Record the review against the exact returned binding");
  expect(fragment).toContain("An authoring session never records a review of its own change");
  expect(fragment).toContain("never run `spell security review record`");
  expect(fragment).toContain("a job named `Security review gate` on the `pull_request_target` event");
  expect(fragment).toContain("Read that from the default branch, never from the pull request");
  expect(fragment).toContain("fix what the gate shows on the lines the pull request added");
  expect(fragment).toContain("wait for the maintainer's approval");
  // The local check stays for projects without the hosted gate.
  expect(fragment).toContain("for a project that runs `spell security readiness` without the hosted gate");
  expect(await readFile(base + "spell-security-review.md", "utf8")).toContain("a review run in a session is advisory");
  const close = await readFile(base + "spell-close-session.md", "utf8");
  expect(close).toContain("spell security ledger sync --comments <file>");
  expect(close).toContain("commit them alone on their own branch");
});

it("catches removed authentication checks and distinguishes skipped and unlocked roots", async () => {
  opts.base = await commit("main.ts", "requireAuth(user);");
  opts.head = await commit("main.ts", "return true;");
  expect((await readiness(root, opts)).scope).toBe("focused");
  await git("rm", "nested/package-lock.json");
  opts.head = await commit("note.md", "Unlocked");
  expect((await readiness(root, opts)).blockers).toContain("unlocked");
  opts.head = await commit("nested/yarn.lock", "test");
  expect((await readiness(root, opts)).blockers).toContain("skipped");
}, HEAVY_TEST_TIMEOUT);

it("invalidates a review on changed advisories without a push and blocks high severity", async () => {
  opts.head = await commit("nested/package-lock.json", JSON.stringify({
    lockfileVersion: 3, packages: { "": {}, "node_modules/sample": { version: "1.0.0" } },
  }));
  const update = (severity: string) => writeFile(opts.feed, JSON.stringify({
    generated_at: new Date().toISOString(), packages: { sample: { versions: ["1.0.0"],
      advisories: [{ id: "TEST-02", severity, range: "<2", fixed: null }] } },
  }));
  await update("low");
  const first = await readiness(root, opts);
  expect(first.scope).toBe("focused");
  await review(first.binding);
  expect((await readiness(root, opts)).ready).toBe(true);
  await update("high");
  const blocked = await readiness(root, opts);
  expect(blocked.binding).not.toBe(first.binding);
  expect(blocked.blockers).toContain("blocking-advisory");
  await review(blocked.binding, "full");
  expect((await readiness(root, opts)).ready).toBe(false);
}, HEAVY_TEST_TIMEOUT);

it("rejects pre-rebase review in both the local and synthetic merge context", async () => {
  opts.head = await commit("routes.ts", "fetch(input)");
  const old = await readiness(root, opts);
  await review(old.binding);
  expect((await readiness(root, opts)).ready).toBe(true);
  await git("switch", "-q", "main");
  opts.base = await commit("base.txt", "Advanced");
  await git("switch", "-q", "topic");
  await git("rebase", "main");
  opts.head = await git("rev-parse", "HEAD");
  const next = await readiness(root, opts);
  expect(next.ready).toBe(false);
  expect(next.binding).not.toBe(old.binding);
  await git("switch", "-q", "main");
  await git("merge", "--no-ff", "-qm", "fixture merge", "topic");
  await git("switch", "-q", "--detach");
  const ci = await readiness(root, { ...opts, mergeCheckout: true });
  expect(ci.binding).toBe(next.binding);
  expect(ci.blockers).toContain("review-required");
  await review(next.binding);
  expect((await readiness(root, { ...opts, mergeCheckout: true })).ready).toBe(true);
}, VERY_HEAVY_TEST_TIMEOUT);

it("binds private evidence to the reviewed revision and blocks high advisories", async () => {
  const { createHash } = await import("node:crypto");
  const locked = { version: "1.0.0", resolved: "https://packages.example.invalid/lib.tgz",
    integrity: "sha512-" + Buffer.alloc(64).toString("base64") };
  opts.head = await commit("package-lock.json", JSON.stringify({
    lockfileVersion: 3, packages: { "": {}, "node_modules/internal": locked },
  }));
  expect((await readiness(root, opts)).blockers).toContain("failed-audit");
  opts.privateFeed = join(dir, "private.json");
  const proof = "Synthetic private advisory review";
  const evidenceHash = createHash("sha256").update(proof).digest("hex");
  const evidencePath = join(dir, evidenceHash + ".evidence");
  await writeFile(evidencePath, proof);
  const now = new Date().toISOString();
  const row = { ...locked, name: "internal", checked_at: now, reviewed_at: now, owner: "team",
    reviewer: "peer", verdict: "approved", complete: true, source: "register", evidence_sha256: evidenceHash };
  async function supply(changes: object) {
    const data = JSON.stringify({ schema: 1, records: [{ ...row, advisories: [], ...changes }] });
    await writeFile(opts.privateFeed!, data);
    opts.privateDigest = createHash("sha256").update(data).digest("hex");
    return readiness(root, opts);
  }
  const first = await supply({});
  expect(first.roots.every(r => r.status === "audited")).toBe(true);
  expect((await supply({ reviewer: "other" })).binding).not.toBe(first.binding);
  const result = await supply({ advisories: [{ id: "FIXTURE-1", range: "=1.0.0", severity: "high", fixed: null }] });
  expect(result.blockers).toContain("blocking-advisory");
  expect(JSON.stringify(result)).not.toContain("internal");
}, VERY_HEAVY_TEST_TIMEOUT);

it("recognizes a whole Azure token variable while retaining the full pipeline review", async () => {
  const key = "EXAMPLE_" + "TOKEN";
  const mapping = key + ": $(DEPLOY_KEY)";
  opts.head = await commit("azure-pipelines.yml", "env:\r\n  " + mapping + "\r\n");
  const result = await readiness(root, opts);
  expect(result).toMatchObject({ findings: 0, ready: false, blockers: ["review-required"], scope: "full" });
  await review(result.binding, "full");
  expect((await readiness(root, opts)).ready).toBe(true);
  for (const value of ["example-value", "$(DEPLOY_KEY)extra", "$(not a macro)", "$(DEPLOY_KEY) # " + key + ": example-value"]) {
    opts.head = await commit("azure-pipelines.yml", key + ": " + value);
    expect((await readiness(root, opts)).blockers).toContain("secret");
  }
  opts.head = await commit("azure-pipelines.yml", mapping);
  opts.head = await commit("settings.yaml", mapping);
  expect((await readiness(root, opts)).blockers).toContain("secret");
}, VERY_HEAVY_TEST_TIMEOUT);

it("limits Azure macro handling to whole token mappings in pipeline files", () => {
  const key = "SYSTEM_" + "ACCESSTOKEN";
  const ref = key + ": $(System.AccessToken)";
  for (const file of ["azure-pipelines.yml", "ci/azure-pipelines-sync.yaml"]) {
    expect(scanLines(file, "  " + ref + "\r\n")).toEqual([]);
    for (const value of ["$(A)tail", "$(A)$(B)", "$(1)", "$(A", "example-value"]) {
      expect(scanLines(file, key + ": " + value)).toMatchObject([{ kind: "secret" }]);
    }
    const embedded = "ghp_" + "x".repeat(36);
    expect(scanLines(file, key + ": $(" + embedded + ")")).toMatchObject([{ kind: "secret" }]);
    expect(scanLines(file, ref + "\n" + key + ": example-value")).toMatchObject([{ line: 2 }]);
  }
  for (const file of ["settings.yaml", "not-azure-pipelines.yml", "azure-pipelines.yml.txt"]) {
    expect(scanLines(file, ref)).toMatchObject([{ kind: "secret" }]);
  }
});
