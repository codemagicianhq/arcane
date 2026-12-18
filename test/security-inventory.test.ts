import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { mkdir, readFile, readdir, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createFixtureDir, removeFixtureDir } from "./helpers/fixture-dir.js";
import { discover, readSecurity, refreshInventory, securityLine } from "../src/modules/security.js";
import { runStatus } from "../src/commands/status.js";
import { collectState } from "../src/modules/state/collect.js";
import { runGit } from "./helpers/git-fixture.js";

let dir: string;
let root: string;
let nested: string;
beforeEach(async () => {
  dir = await createFixtureDir("inventory");
  root = join(dir, "app");
  nested = join(root, "archive", "demo");
  await mkdir(nested, { recursive: true });
  for (const path of [root, nested]) {
    await writeFile(join(path, "package.json"), JSON.stringify({ scripts: { install: "exit 1" } }));
    await writeFile(join(path, "package-lock.json"), '{"lockfileVersion":3}');
  }
  runGit(root, ["init", "-b", "main"]);
  runGit(root, ["-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "--allow-empty", "-m", "fixture"]);
});
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  await removeFixtureDir(dir);
});

it("counts two independent locks, an unlocked tool and a malformed manifest", async () => {
  for (const folder of ["tools", "broken", "node_modules"]) {
    await mkdir(join(root, folder));
    await writeFile(join(root, folder, "package.json"), folder === "broken" ? "{" : "{}");
  }
  expect(await discover(root)).toMatchObject({ roots: 4, skipped: 2, unlocked: 1, failed: 1 });
  expect((await refreshInventory(root, dir)).status).toBe("failed");
});

it("invalidates cached coverage on age, branch and nested input changes", async () => {
  const summary = await refreshInventory(root, dir);
  expect(summary).toMatchObject({ status: "incomplete", skipped: 2 });
  expect((await readSecurity(nested, dir)).status).toBe("missing");
  expect((await readSecurity(root, dir, new Date(Date.now() + 86_400_000))).status).toBe("stale");
  runGit(root, ["switch", "-c", "topic"]);
  expect((await readSecurity(root, dir)).status).toBe("stale");
  await refreshInventory(root, dir);
  await writeFile(join(nested, "package-lock.json"), '{"lockfileVersion":2}');
  expect((await readSecurity(root, dir)).status).toBe("stale");
});

it("shares one offline summary without rediscovery or raw input details", async () => {
  vi.stubEnv(process.platform === "win32" ? "USERPROFILE" : "HOME", dir);
  const fetch = vi.fn().mockRejectedValue(new Error("unexpected network"));
  vi.stubGlobal("fetch", fetch);
  await writeFile(join(root, ".arcane.json"), JSON.stringify({
    profile: "full", version: "1.0.0", installedAt: "2026-01-01T00:00:00Z", components: [],
  }));
  const cached = await refreshInventory(root, dir);

  const exec = vi.fn();
  const state = await collectState(root, "1.0.0", { online: false, includeLocalPaths: false, homeDir: dir, exec });
  expect(state.security).toEqual(cached);
  expect(JSON.stringify(state.security)).not.toMatch(/archive|demo|exit|lockfileVersion/);
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  await runStatus(root, "1.0.0");
  expect(log).toHaveBeenCalledWith(securityLine(cached));
  expect(exec).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
  await mkdir(join(root, "additional"));
  await writeFile(join(root, "additional", "package.json"), "{}");
  expect((await readSecurity(root, dir)).status).toBe("stale");
  expect((await refreshInventory(root, dir)).unlocked).toBe(1);
});

it("requires plain-language findings and preserves verdict and coverage guidance", async () => {
  const prompt = await readFile("src/assets/.arcane/spells/spell-security-review.md", "utf8");
  expect(prompt).toContain("| Severity | Plain-language summary | Impact | Evidence | Remediation | Verification |");
  for (const field of ["Plain-language summary", "Impact", "Evidence", "Remediation", "Verification"]) {
    expect(prompt).toContain("**" + field + "**");
  }
  for (const phrase of ["CRITICAL", "HIGH", "MEDIUM", "LOW", "No findings in the checked scope",
    "INCOMPLETE", "withhold PASS", "no critical or high findings", "Mermaid", "OWASP", "AI/Agent"]) {
    expect(prompt).toContain(phrase);
  }
});

it("rejects corrupt cache content without exposing it", async () => {
  await refreshInventory(root, dir);
  const cache = join(dir, ".cache", "arcane", "security");
  const [file] = await readdir(cache);
  await writeFile(join(cache, file), '{"status":"pass","failed":0,"details":"example"}');
  const summary = await readSecurity(root, dir);
  expect(summary.status).toBe("failed");
  expect(securityLine(summary)).not.toContain("example");
});

it("does not follow a linked directory or inventory installed dependencies", async () => {
  await symlink(nested, join(root, "link"), "junction");
  await mkdir(join(root, "node_modules"));
  await writeFile(join(root, "node_modules", "package.json"), "{}");
  const inventory = await discover(root);
  expect(inventory.roots).toBe(2);
  expect(inventory.inputs).toHaveLength(4);
});

it.each([
  ["HIGH", "The export ignores account boundaries.", "A member could read another account's report if they know its ID.", "Check ownership", "Cross-account export is denied"],
  ["MEDIUM", "The preview bypasses the size limit.", "A large upload could delay previews for other users.", "Limit input size", "Oversized input is rejected"],
  ["LOW", "The help page prints a build label.", "Visitors could identify the deployed version on public help pages.", "Remove the label", "Anonymous page omits the label"],
])("keeps the %s example's explanation separate from its impact", async (severity, summary, impact, fix, check) => {
  const prompt = await readFile("src/assets/.arcane/spells/spell-security-review.md", "utf8");
  const row = prompt.split("\n").find(line => line.includes("| [level]"))!;
  const cells = row.split("|").slice(1, -1).map(cell => cell.trim());
  expect(cells).toHaveLength(6);
  const fields = [severity, summary, impact, "Synthetic test", fix, check];
  const rendered = cells.map((cell, index) => cell.replace(/^\[.+\]$/, fields[index]));
  expect(rendered).toEqual(fields);
  expect(cells[1]).toContain("one sentence");
  expect(cells[2]).toContain("who could be affected");
});

it("distinguishes a clean check from incomplete coverage without inventing impact", async () => {
  const text = await readFile("src/assets/.arcane/spells/spell-security-review.md", "utf8");
  expect(text.match(/\| Plain-language summary \| Impact \|/g)).toHaveLength(3);
  expect(text).toContain("For PASS, use the observed result and an em dash for Impact");
  expect(text).toContain("For INCOMPLETE, name what could not be checked and mark Impact unknown");
  expect(text).toContain("[ ] INCOMPLETE — coverage gaps prevent a pass");
  expect(text).toContain("Never claim exploitation without evidence");
  expect(text).toContain("No findings in the checked scope");
});
