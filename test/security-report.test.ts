import { afterEach, beforeEach, expect, it } from "vitest";
import { chmod, mkdir, readFile, readdir, stat, symlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { createFixtureDir, removeFixtureDir, runGit } from "./helpers/git-fixture.js";
import { viewReport } from "../src/commands/security-report.js";
import { auditInput, categories, digest, matchingDetails, scanEvidence, type Report } from "../src/modules/security-report-model.js";
import { history, location, publishReport } from "../src/modules/security-report-store.js";
import { comparison, renderReport } from "../src/modules/security-report-view.js";
import type { LedgerRecord } from "../src/modules/security-ledger.js";

const note = "Checked the synthetic fixture.";
const full = {
  scope: "focused", verdict: "pass", boundary: "Local files enter a parser.", coverage: note,
  dependencies: "One audited root.", secrets: "No matches.", verification: note,
  checks: categories.map(area => ({ area, status: "pass", note })), findings: [],
};
const finding = { severity: "medium", title: "Missing limit", evidence: "reader.ts line 4", impact: "Excess work", fix: "Limit input.", verification: "Test the limit." };
const audit = auditInput(full);
const data = {
  time: "2026-01-01T00:00:00.000Z", head: "a".repeat(40), scope: audit.scope, counts: audit.counts, verdict: audit.verdict, audit,
};
const sample: Report = { ...data, id: "sample", schema: 1 };

let tmp: string;
let repo: string;
let store: string;
beforeEach(async () => {
  tmp = await createFixtureDir("security-report");
  repo = join(tmp, "repo");
  store = join(tmp, "private");
  await mkdir(repo);
  runGit(repo, ["init", "-qb", "main"]);
  runGit(repo, ["-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "--allow-empty", "-qm", "base"]);
});
afterEach(async () => { await removeFixtureDir(tmp); });

it("saves every severity with evidence, stable IDs, accessible offline details and plain Markdown", async () => {
  const save = join(tmp, "audit.json");
  const findings = ["high", "medium", "low", "critical"].map(severity => ({ ...finding, severity, title: severity + " <unsafe>" }));
  await writeFile(save, JSON.stringify({ ...full, findings }), { mode: 0o600 });
  const result = await viewReport(repo, { store, save });
  expect(result.message).toContain("fail");
  const html = await readFile(result.file!, "utf8");
  const folder = dirname(result.file!);
  const markdown = await readFile(join(folder, "report.md"), "utf8");
  expect(html).toContain("default-src 'none'");
  expect(html).not.toMatch(/<unsafe>|<script|https?:|<link /);
  expect(html).toContain("&lt;unsafe&gt;");
  expect(markdown).not.toContain("<unsafe>");
  for (const line of ["Impact", "Coverage", "AI and agent risks", "A10 Server-side requests", "How to verify",
    "Fix all high", "Fix all medium", "Fix all low", "Fix all critical", "F-"]) {
    expect(html).toContain(line);
    expect(markdown).toContain(line);
  }
  expect((await viewReport(repo, { store })).file).toBe(result.file);
  expect((await viewReport(repo, { store, compare: true })).message).toContain("Unknown");
  const index = await viewReport(repo, { store, history: true });
  expect(await readFile(index.file!, "utf8")).toContain("Standalone review");
  if (process.getuid) {
    expect((await stat(result.file!)).mode & 0o077).toBe(0);
    expect((await stat(folder)).mode & 0o077).toBe(0);
  }
});

it("retains known findings on incomplete coverage and never upgrades an incomplete assessment", () => {
  const partial = auditInput({ ...full, checks: [], findings: [finding] });
  expect(partial.verdict).toBe("incomplete");
  expect(partial.counts.medium).toBe(1);
  expect(auditInput({ ...full, verdict: "incomplete" }).verdict).toBe("incomplete");
  expect(auditInput({ ...full, checks: [], findings: [{ ...finding, severity: "high" }] }).verdict).toBe("fail");
  expect(auditInput(full).verdict).toBe("pass");
  const failed = auditInput({ ...full, checks: [], findings: [{ ...finding, severity: "high" }] });
  expect(renderReport({ ...sample, audit: failed, counts: failed.counts, verdict: failed.verdict }, []).html)
    .toContain("Failed · checks outstanding");
  const { markdown } = renderReport({ ...sample, audit: partial, verdict: partial.verdict, counts: partial.counts }, []);
  expect(markdown).toContain("Unknown");
  expect(markdown).toContain(finding.fix);
});

it("rejects extra model data, unsafe text, malformed and duplicate entries", () => {
  for (const input of [{ prompt: "no" }, { secrets: "Bearer " + "x".repeat(28) }, { coverage: "/home/person/report" },
    { boundary: "https://example.invalid" }, { scope: "arbitrary" }, { checks: [full.checks[0], full.checks[0]] },
    { findings: [finding, finding] }, { findings: [{ ...finding, severity: "unknown" }] }, { verdict: "overridden" }]) {
    expect(() => auditInput({ ...full, ...input })).toThrow();
  }
});

it("requires detail to match the protected decision", () => {
  const binding = "b".repeat(64);
  const record = { binding, scope: "focused", counts: audit.counts, verdict: "pass" } as LedgerRecord;
  expect(matchingDetails({ ...full, binding }, record)).toEqual(audit);
  expect(() => matchingDetails({ ...full, binding, findings: [finding] }, record)).toThrow();
  expect(() => matchingDetails({ ...full, binding: "other" }, record)).toThrow();
});

it("isolates repositories and branches, looks up PRs and preserves the failed event after an exception", async () => {
  const { dir } = await location(repo, { store });
  const first = { ...data, pr: 7, binding: "b".repeat(64), verdict: "fail" as const, counts: { ...data.counts, high: 1 }, audit: undefined };
  const original = await publishReport(dir, first);
  const next = await publishReport(dir, { ...first, time: "2026-01-02T00:00:00.000Z", verdict: "overridden", reason: "false-positive" });
  const current = await viewReport(repo, { store, pr: "7", compare: true });
  expect(current.file).toBe(next);
  expect(current.message).toContain("High 0");
  expect(await readFile(next, "utf8")).toContain("false-positive");
  expect(await readFile(next, "utf8")).not.toContain("Fix all high");
  expect(await readFile(original, "utf8")).toContain("Failed");
  expect((await history(dir)).records).toHaveLength(2);
  for (const opts of [{ pr: "8" }, { branch: "../unrelated" }, { repository: "other" }]) {
    expect((await viewReport(repo, { store, ...opts })).file).toBeUndefined();
  }
  expect(comparison(sample, [{ ...sample, scope: "full" }])).toContain("Unknown");
  expect(comparison(sample, [{ ...sample, verdict: "incomplete" }])).toContain("Unknown");
});

it("refuses in-tree destinations, redirects, permissive folders and altered history", async () => {
  await expect(location(repo, { store: join(repo, "out") })).rejects.toThrow();
  await expect(location(repo, { store: "relative" })).rejects.toThrow();
  await symlink(tmp, store, "junction");
  await expect(location(repo, { store })).rejects.toThrow();
  if (process.getuid) {
    const unsafe = join(tmp, "exposed");
    await mkdir(unsafe);
    await chmod(unsafe, 0o755);
    await expect(location(repo, { store: unsafe })).rejects.toThrow();
  }
  const { dir } = await location(repo, { home: tmp });
  const file = await publishReport(dir, data);
  await writeFile(join(dirname(file), "report.json"), "{}");
  expect((await history(dir)).skipped).toBe(1);
  await publishReport(dir, data);
  expect((await history(dir)).records).toHaveLength(1);
  expect(await readFile(join(dir, "index.html"), "utf8")).toContain("Incomplete history");
});

it("keeps concurrent snapshots distinct and rebuilds an index", async () => {
  const { dir } = await location(repo, { store });
  const files = await Promise.all([publishReport(dir, data), publishReport(dir, data)]);
  expect(new Set(files).size).toBe(2);
  expect((await readdir(dir)).filter(name => name !== "index.html")).toHaveLength(2);
  const index = await readFile(join(dir, "index.html"), "utf8");
  expect(index.match(/<article>/g)).toHaveLength(2);
});


it("withholds unsafe scanner locations and reports the CI decision without losing the scan", () => {
  const context = {
    repository: digest(JSON.stringify("fixture")), branch: "topic", base: sample.head, head: sample.head,
    findings: [{ kind: "code", id: "test", file: "someone@example.invalid", line: 4 }],
    advisories: [{ hits: [{ id: "sample", severity: "low", scope: "development", name: "test", version: "1.0.0", fixed: null }] }],
  };
  const record = { ...sample, binding: digest(JSON.stringify(context)), base: sample.head, ci_definition: "unapproved" } as unknown as LedgerRecord;
  const evidence = { ...context, changed: [], checked_at: data.time, roots: [], tools: [], blockers: ["ci-approval-required"] };
  const { scan } = scanEvidence(evidence, record, "fixture");
  expect(scan.flags[0].file).toBe("Withheld");
  expect(scan.withheld).toBe(1);
  expect(scan.blockers).toEqual(["ci-approval-required"]);
  expect(scanEvidence(evidence, { ...record, ci_definition: "approved" }, "fixture").scan.blockers).toEqual([]);
  expect(() => scanEvidence({ ...evidence, branch: "other" }, record, "fixture")).toThrow();
  const view = renderReport({ ...sample, scan }, []);
  expect(view.markdown).toContain("fixed version Unknown");
  expect(view.html).not.toContain("someone@example.invalid");
});

it("compares only an identified matching target and preserves unavailable coverage", () => {
  const r = { ...sample, audit: auditInput({ ...full, target: "reader" }) };
  expect(comparison(r, [r])).toContain("High 0");
  expect(comparison(r, [sample])).toContain("Unknown");
  expect(comparison(r, [{ ...r, audit: auditInput({ ...full, target: "writer" }) }])).toContain("Unknown");
  expect(comparison(r, [r], 1)).toContain("Unknown");
  expect(comparison(r, [{ ...r, verdict: "incomplete" }])).toContain("Unknown");
});

it("refuses in-checkout input, redirected input and a store whose reports child is the checkout", async () => {
  const inside = join(repo, "notes.json");
  await writeFile(inside, JSON.stringify(full), { mode: 0o600 });
  const indirect = join(tmp, "alias");
  await symlink(repo, indirect, "junction");
  for (const save of [inside, join(indirect, "notes.json")]) {
    await expect(viewReport(repo, { store, save })).rejects.toThrow();
  }
  const nested = join(tmp, "reports");
  await mkdir(nested, { mode: 0o700 });
  runGit(nested, ["clone", "-q", repo, "."]);
  await expect(location(nested, { store: tmp })).rejects.toThrow();
  expect(await readdir(nested)).toEqual([".git"]);
});

it("leads with independent blockers even for a passing reviewer", () => {
  const scan = { checked: data.time, feed: null, files: 2, tools: 0, roots: [], advisories: [], flags: [], withheld: 0,
    blockers: ["blocking-advisory", "secret", "ci-approval-required", "missing-or-stale-feed"], ci: "unapproved" as const };
  const rendered = renderReport({ ...sample, scan }, []);
  for (const output of [rendered.html, rendered.markdown]) {
    expect(output).toContain("Blocked · reviewer decision · Passed");
    expect(output).toContain("Update affected versions");
    expect(output).toContain("rotate any confirmed credential");
    expect(output).toContain("maintainer approval");
    expect(output).toContain("approved advisory snapshot");
  }
});

it("shows the same target on earlier revisions but never a different one on the same revision", () => {
  const entry = { ...sample, audit: auditInput({ ...full, target: "reader" }) };
  const previous = { ...entry, head: "b".repeat(40) };
  const other = { ...entry, time: "2025-01-01T12:00:00Z", audit: auditInput({ ...full, target: "other" }) };
  const report = renderReport(entry, [other, previous]);
  expect(report.html).not.toContain(other.time);
  expect(report.html).toContain(previous.head.slice(0, 10));
});
