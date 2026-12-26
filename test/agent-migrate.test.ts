/**
 * The roster v2 → v3 migration (features/agent-identity/PRD.md AI-03 and
 * AI-05, stories.json ID-06; ARC-059 decision 5 as amended 2026-12-25).
 * The pure planner first, then `spell agents sync` driving it on disk.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { promises as fs } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { planRosterMigration, type MigrationPlan } from "../src/modules/agent-migrate.js";
import { validateAgentRoster } from "../src/modules/agent-schema.js";
import { loadBundledTemplates, loadRoster } from "../src/modules/agent-loader.js";
import { runAgentsList, runAgentsSync } from "../src/modules/agents.js";
import { collectAgents } from "../src/modules/state/agents.js";
import { writeManifest } from "../src/modules/manifest.js";
import { userTierRoot } from "../src/modules/user-tier.js";
import { createFixtureDir, removeFixtureDir } from "./helpers/fixture-dir.js";
import { HEAVY_TEST_TIMEOUT } from "./helpers/timeouts.js";

const ASSETS_DIR = join(process.cwd(), "src/assets");

/** A v2 roster as an operator keeps one: comments, a blank line, a flow map, a hand-chosen id. */
const V2 = `# Our team. Edit, then run spell agents sync.
schema_version: 2 # do not edit
naming_strategy: arcanos
agent_profile: base
openclaw:
  enabled: true
  workspace_root: ~/.openclaw

roster:
  # the one who routes the work
  - definition: orchestrator
    name: Kellar
    id: main
    epithet: the Maestro

  - definition: qa-lead
    name: QA Lead # renamed in March
    id: bess
    accent: { primary: "#336699", secondary: "#99aacc" }
  - { definition: house-style, name: Zed, id: zed }
`;

const refs = () => {
  let n = 0;
  return () => `arcane:agent:019a3f2c-7b1e-7d4a-9c0b-${String(n++).padStart(12, "0")}`;
};

async function plan(source: string): Promise<MigrationPlan> {
  return planRosterMigration(source, { mint: refs(), templates: await loadBundledTemplates(ASSETS_DIR) });
}

async function migrated(source: string) {
  const result = await plan(source);
  if (result.kind !== "migrated") throw new Error(`expected a migration, got ${JSON.stringify(result)}`);
  return result;
}

describe("planRosterMigration", () => {
  it("produces a v3 roster the loader accepts, with every v2 field intact", async () => {
    const { text, minted } = await migrated(V2);
    const roster = validateAgentRoster(parse(text), "agents.yaml");
    const before = parse(V2) as { roster: Array<Record<string, unknown>> };

    expect(roster.schema_version).toBe(3);
    expect(roster).toMatchObject({ naming_strategy: "arcanos", agent_profile: "base", openclaw: { enabled: true, workspace_root: "~/.openclaw" } });
    roster.roster.forEach((entry, index) => {
      const kept = { ...before.roster[index] };
      delete kept.id;
      expect(entry).toMatchObject(kept);
      expect(entry).not.toHaveProperty("id");
      expect(entry.binding).toBe("owned");
    });
    expect(minted.map((m) => m.ref)).toEqual(roster.roster.map((e) => e.ref));
    expect(new Set(minted.map((m) => m.ref)).size).toBe(3);
  });

  it("takes the slug from the display name and keeps a differing id as an openclaw alias (architecture D2)", async () => {
    const { text } = await migrated(V2);
    const roster = validateAgentRoster(parse(text), "agents.yaml");
    expect(roster.roster.map((e) => [e.slug, e.aliases])).toEqual([
      ["kellar", [{ value: "main", context: "openclaw" }]],
      ["qa-lead", [{ value: "bess", context: "openclaw" }]],
      ["zed", []],
    ]);
  });

  it("records the template with a null revision for a bundled definition and nothing for a custom one", async () => {
    const { text } = await migrated(V2);
    const roster = validateAgentRoster(parse(text), "agents.yaml");
    const templates = await loadBundledTemplates(ASSETS_DIR);
    expect(roster.roster[0]?.derived_from).toEqual({ template: templates.get("orchestrator")?.ref, revision: null });
    expect(roster.roster[1]?.derived_from).toEqual({ template: templates.get("qa-lead")?.ref, revision: null });
    expect(roster.roster[2]).not.toHaveProperty("derived_from");
  });

  it("keeps the operator's comments, blank lines and key order", async () => {
    const { text } = await migrated(V2);
    for (const comment of ["# Our team. Edit, then run spell agents sync.", "# do not edit", "# the one who routes the work", "# renamed in March"]) {
      expect(text).toContain(comment);
    }
    // Every line that was not `id` or `schema_version` is still there, in the same order
    // (an entry's first key no longer carries the dash: `ref` does).
    const kept = V2.split("\n")
      .filter((line) => line.trim() !== "" && !/^\s*id:|schema_version|\{ definition/.test(line))
      .map((line) => line.replace(/^\s*(- )?/, ""));
    let cursor = 0;
    for (const line of kept) {
      const found = text.indexOf(line, cursor);
      expect(found, `line ${JSON.stringify(line)} kept, in order`).toBeGreaterThanOrEqual(cursor);
      cursor = found + line.length;
    }
    // `id` became `slug` where it stood; `ref` is first; the new keys are appended.
    expect(Object.keys((parse(text) as { roster: Array<Record<string, unknown>> }).roster[0] ?? {})).toEqual([
      "ref", "definition", "name", "slug", "epithet", "derived_from", "aliases", "binding",
    ]);
    // The comment above the first entry still sits above that entry.
    expect(text).toMatch(/# the one who routes the work\n {2}- ref: /);
    expect(text).toContain("schema_version: 3 # do not edit");
  });

  it("keeps CRLF line endings and unindented sequences", async () => {
    const crlf = await migrated(V2.replace(/\n/g, "\r\n"));
    expect(crlf.text).not.toMatch(/[^\r]\n/);
    expect(crlf.text.replace(/\r\n/g, "\n")).toBe((await migrated(V2)).text);

    const flush = "schema_version: 2\nnaming_strategy: custom\nagent_profile: base\nopenclaw:\n  enabled: false\n  workspace_root: ~/.openclaw\nroster:\n- definition: qa-lead\n  name: Bess\n  id: bess\n";
    expect((await migrated(flush)).text).toMatch(/^roster:\n- ref: /m);
  });

  it("is a no-op on a roster that is already version 3", async () => {
    const { text } = await migrated(V2);
    expect(await plan(text)).toEqual({ kind: "current" });
  });

  it("migrates a version 1 roster the same way", async () => {
    const { text } = await migrated(V2.replace("schema_version: 2", "schema_version: 1"));
    expect(validateAgentRoster(parse(text), "agents.yaml").schema_version).toBe(3);
  });

  it("refuses two entries with one id, naming both", async () => {
    const twoMerlins = V2.replace("id: bess", "id: zed");
    const result = await plan(twoMerlins);
    expect(result).toEqual({
      kind: "refused",
      issues: ['roster[1] "QA Lead" (id: zed) and roster[2] "Zed" (id: zed) would share the OpenClaw workspace name "zed"'],
    });
  });

  it("refuses two entries with one display name, naming both", async () => {
    const result = await plan(V2.replace("name: Zed", "name: kellar"));
    expect(result).toEqual({
      kind: "refused",
      issues: ['roster[0] "Kellar" (id: main) and roster[2] "kellar" (id: zed) would share the slug "kellar"'],
    });
  });

  it("refuses a name that does not make a valid slug, naming the entry and the value", async () => {
    const result = await plan(V2.replace("name: Zed", "name: Dr. Strange"));
    expect(result.kind).toBe("refused");
    expect(result.kind === "refused" && result.issues).toEqual([expect.stringMatching(/^roster\[2\] "Dr\. Strange" \(id: zed\): its agent file is named "dr\.-strange", which is not a valid slug/)]);
  });

  const HEAD = "schema_version: 2\nnaming_strategy: custom\nagent_profile: base\n";

  it("refuses text the YAML parser rejects, a roster that is not a list, and an entry that is not a mapping", async () => {
    expect(await plan(`${HEAD}roster: [\n`)).toMatchObject({ kind: "refused", issues: [expect.stringMatching(/^the roster is not valid YAML: /)] });
    expect(await plan(`${HEAD}roster: 3\n`)).toEqual({ kind: "refused", issues: ["roster must be a sequence"] });
    expect(await plan(`${HEAD}roster:\n  - 5\n`)).toEqual({ kind: "refused", issues: ["roster[0] must be a mapping"] });
  });

  it("refuses an entry without a string definition and id", async () => {
    expect(await plan(`${HEAD}roster:\n  - definition: x\n    name: A\n    id: [a]\n`)).toEqual({
      kind: "refused",
      issues: ["roster[0] must have a definition and an id"],
    });
  });

  it("keeps a comment that sat between the dash and the entry's first key above the entry", async () => {
    const { text } = await migrated(`${HEAD}roster:\n  -\n    # the lead\n    definition: x\n    name: A\n    id: a\n`);
    expect(text).toBe(
      `schema_version: 3\nnaming_strategy: custom\nagent_profile: base\nroster:\n  # the lead\n  - ref: arcane:agent:019a3f2c-7b1e-7d4a-9c0b-000000000000\n` +
        "    definition: x\n    name: A\n    slug: a\n    aliases: []\n    binding: owned\n",
    );
  });

  it("adds schema_version when the file has none", async () => {
    const { text } = await migrated("naming_strategy: custom\nagent_profile: base\nroster:\n  - definition: x\n    name: A\n    id: a\n");
    expect(parse(text)).toMatchObject({ schema_version: 3 });
  });

  it("refuses an entry that already carries a key the migration writes, naming the keys", async () => {
    const result = await plan(`${HEAD}roster:\n  - definition: x\n    name: A\n    id: a\n    slug: old\n    binding: owned\n`);
    expect(result).toEqual({
      kind: "refused",
      issues: ['roster[0] "A" (id: a): it already has `slug`, `binding`, which a version 2 entry does not use and the migration writes itself. Remove it, then sync again'],
    });
  });

  it("reports an invalid slug and a shared workspace name in the same run", async () => {
    const result = await plan(`${HEAD}roster:\n  - definition: x\n    name: Dr. A\n    id: a\n  - definition: y\n    name: B\n    id: a\n`);
    expect(result.kind === "refused" && result.issues).toEqual([
      expect.stringContaining('roster[0] "Dr. A" (id: a): its agent file is named "dr.-a"'),
      'roster[0] "Dr. A" (id: a) and roster[1] "B" (id: a) would share the OpenClaw workspace name "a"',
    ]);
  });

  it("names an unnamed entry's slug from its definition", async () => {
    const { text } = await migrated(V2.replace("name: Zed", "name: null"));
    expect(validateAgentRoster(parse(text), "agents.yaml").roster[2]).toMatchObject({ slug: "house-style", name: null, aliases: [{ value: "zed", context: "openclaw" }] });
  });
});

// ─── spell agents sync on disk ───────────────────────────────────────────────

let repo: string;
let home: string;
let out: string[];
let err: string[];

beforeEach(async () => {
  repo = await createFixtureDir("agent-migrate-repo-");
  home = await createFixtureDir("agent-migrate-home-");
  vi.stubEnv("HOME", home);
  vi.stubEnv("USERPROFILE", home);
  out = [];
  err = [];
  vi.spyOn(console, "log").mockImplementation((...args: unknown[]) => void out.push(args.map(String).join(" ")));
  vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => void err.push(args.map(String).join(" ")));
  process.exitCode = undefined;
});

afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  process.exitCode = undefined;
  await removeFixtureDir(repo);
  await removeFixtureDir(home);
});

const rosterPath = () => join(repo, ".arcane", "agents.yaml");

/** The v2 fixture without its custom definition, so every role resolves from the bundle. */
const BUNDLED_V2 = V2.replace("  - { definition: house-style, name: Zed, id: zed }\n", "");

async function writeRoster(source: string): Promise<void> {
  await fs.mkdir(join(repo, ".arcane"), { recursive: true });
  await fs.writeFile(rosterPath(), source, "utf8");
}

const everyFile = async (dir: string): Promise<string[]> => {
  const found: string[] = [];
  const walk = async (d: string) => {
    for (const e of await fs.readdir(d, { withFileTypes: true }).catch(() => [])) {
      if (e.isDirectory()) await walk(join(d, e.name));
      else found.push(join(d, e.name));
    }
  };
  await walk(dir);
  return found.sort();
};

describe("spell agents sync migrates a v2 roster (AI-03)", () => {
  it("rewrites the roster as v3, says what it minted, and renders", async () => {
    await writeRoster(BUNDLED_V2);
    await runAgentsSync({}, repo, ASSETS_DIR);

    const roster = await loadRoster(repo);
    expect(roster.schema_version).toBe(3);
    const text = await fs.readFile(rosterPath(), "utf8");
    expect(text).toContain("# renamed in March");

    const printed = out.join("\n");
    expect(printed).toContain("Migrated .arcane/agents.yaml to roster version 3 (ARC-059): 2 agent reference(s) minted.");
    for (const entry of roster.roster) expect(printed).toContain(entry.ref);
    expect(printed).toContain("Kellar  slug: kellar  (OpenClaw id: main)");
    expect(printed).toContain(".arcane/agents.yaml changed: commit it.");

    await expect(fs.access(join(repo, ".github", "agents", "qa-lead.agent.md"))).resolves.toBeUndefined();
    await expect(fs.access(join(home, ".openclaw", "workspace-bess"))).resolves.toBeUndefined();
    expect(process.exitCode).toBeUndefined();
  }, HEAVY_TEST_TIMEOUT);

  it("a second sync mints nothing and leaves the roster byte-identical", async () => {
    await writeRoster(BUNDLED_V2);
    await runAgentsSync({}, repo, ASSETS_DIR);
    const after = await fs.readFile(rosterPath());
    out.length = 0;
    await runAgentsSync({}, repo, ASSETS_DIR);
    expect((await fs.readFile(rosterPath())).equals(after)).toBe(true);
    expect(out.join("\n")).not.toContain("minted");
  }, HEAVY_TEST_TIMEOUT);

  it("--dry-run shows the rewrite and writes nothing at all", async () => {
    await writeRoster(BUNDLED_V2);
    await runAgentsSync({ dryRun: true }, repo, ASSETS_DIR);

    expect(await fs.readFile(rosterPath(), "utf8")).toBe(BUNDLED_V2);
    expect(await everyFile(repo)).toEqual([rosterPath()]);
    expect(await everyFile(home)).toEqual([]);

    const printed = out.join("\n");
    expect(printed).toContain("Would migrate .arcane/agents.yaml to roster version 3 (ARC-059): 2 agent reference(s) minted.");
    expect(printed).toContain("[dry-run] .arcane/agents.yaml would become");
    expect(printed).toContain("schema_version: 3 # do not edit");
    expect(printed).toContain("slug: qa-lead");
  });

  it("refuses a roster whose entries would collide: both named, exit 1, the file byte-identical, nothing rendered", async () => {
    const twoMerlins = BUNDLED_V2.replace("name: QA Lead # renamed in March\n    id: bess", "name: Merlin\n    id: merlin").replace(
      "roster:\n",
      "roster:\n  - definition: architecture-lead\n    name: Merlin\n    id: merlin\n",
    );
    await writeRoster(twoMerlins);
    const exit = vi.spyOn(process, "exit").mockImplementation((() => undefined) as never);

    await runAgentsSync({}, repo, ASSETS_DIR);

    expect(exit).toHaveBeenCalledWith(1);
    const refusal = err.join("\n");
    expect(refusal).toContain(".arcane/agents.yaml cannot be migrated to roster version 3, and nothing was written");
    expect(refusal).toContain('roster[0] "Merlin" (id: merlin) and roster[2] "Merlin" (id: merlin) would share the slug "merlin"');
    expect(refusal).toContain('roster[0] "Merlin" (id: merlin) and roster[2] "Merlin" (id: merlin) would share the OpenClaw workspace name "merlin"');
    expect(await fs.readFile(rosterPath(), "utf8")).toBe(twoMerlins);
    expect(await everyFile(repo)).toEqual([rosterPath()]);
    expect(await everyFile(home)).toEqual([]);
  });

  it("refuses an entry that already has a slug key without claiming a migration", async () => {
    const withSlug = BUNDLED_V2.replace("    id: main\n", "    id: main\n    slug: boss\n");
    await writeRoster(withSlug);
    const exit = vi.spyOn(process, "exit").mockImplementation((() => undefined) as never);

    await runAgentsSync({}, repo, ASSETS_DIR);

    expect(exit).toHaveBeenCalledWith(1);
    expect(err.join("\n")).toContain('roster[0] "Kellar" (id: main): it already has `slug`');
    expect(out.join("\n")).not.toContain("Migrated");
    expect(await fs.readFile(rosterPath(), "utf8")).toBe(withSlug);
  });

  it("replaces the roster by rename: its mode is kept and no temporary file is left", async () => {
    await writeRoster(BUNDLED_V2);
    await fs.chmod(rosterPath(), 0o640);

    await runAgentsSync({}, repo, ASSETS_DIR);

    expect((await loadRoster(repo)).schema_version).toBe(3);
    expect(await fs.readdir(join(repo, ".arcane"))).not.toContainEqual(expect.stringMatching(/\.tmp$/));
    if (process.platform !== "win32") expect((await fs.stat(rosterPath())).mode & 0o777).toBe(0o640);
  }, HEAVY_TEST_TIMEOUT);

  it.skipIf(process.platform === "win32")("a linked user-tier roster stays a link and its target is migrated", async () => {
    const store = userTierRoot(home);
    await fs.mkdir(store, { recursive: true });
    await writeManifest(store, { version: "1.3.0", profile: "full", installedAt: "2026-09-11T00:00:00.000Z", components: [] });
    const target = join(home, "dotfiles-agents.yaml");
    await fs.writeFile(target, BUNDLED_V2, "utf8");
    await fs.symlink(target, join(store, "agents.yaml"));

    await runAgentsSync({ scope: "user" }, store, ASSETS_DIR);

    expect((await fs.lstat(join(store, "agents.yaml"))).isSymbolicLink()).toBe(true);
    expect(parse(await fs.readFile(target, "utf8"))).toMatchObject({ schema_version: 3 });
  }, HEAVY_TEST_TIMEOUT);

  it("the read-only commands leave a v2 roster byte-identical", async () => {
    await writeRoster(BUNDLED_V2);
    await runAgentsList(repo);
    const state = await collectAgents(repo, { homeDir: home });
    expect(state.agents?.schema).toBe("roster-v2");
    expect(await fs.readFile(rosterPath(), "utf8")).toBe(BUNDLED_V2);
    expect(await everyFile(repo)).toEqual([rosterPath()]);
  });

  it("a repository run on a borrowed user-tier roster renders it as v2 and does not write the store", async () => {
    const store = userTierRoot(home);
    await fs.mkdir(store, { recursive: true });
    await writeManifest(store, { version: "1.3.0", profile: "full", installedAt: "2026-09-11T00:00:00.000Z", components: [] });
    await fs.writeFile(join(store, "agents.yaml"), BUNDLED_V2, "utf8");
    await writeManifest(repo, { version: "1.3.2", profile: "full", installedAt: "2026-09-11T00:00:00.000Z", components: [], spell_scope: "user" });

    await runAgentsSync({}, repo, ASSETS_DIR);

    expect(await fs.readFile(join(store, "agents.yaml"), "utf8")).toBe(BUNDLED_V2);
    expect(out.join("\n")).toContain("run `spell agents sync --user` to migrate it");
    expect(out.join("\n")).not.toContain("minted");
  }, HEAVY_TEST_TIMEOUT);

  it("spell agents sync --user migrates the store's own roster", async () => {
    const store = userTierRoot(home);
    await fs.mkdir(store, { recursive: true });
    await writeManifest(store, { version: "1.3.0", profile: "full", installedAt: "2026-09-11T00:00:00.000Z", components: [] });
    await fs.writeFile(join(store, "agents.yaml"), BUNDLED_V2, "utf8");

    await runAgentsSync({ scope: "user" }, store, ASSETS_DIR);

    expect((await loadRoster(store, "user")).schema_version).toBe(3);
    expect(out.join("\n")).toContain("Migrated ~/.arcane/agents.yaml to roster version 3");
  }, HEAVY_TEST_TIMEOUT);
});
