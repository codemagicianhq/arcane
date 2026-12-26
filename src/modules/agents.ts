/**
 * `spell agents` subcommand group.
 *
 * Subcommands:
 *   spell agents init   — Interactive roster setup (naming strategy + role selection)
 *   spell agents sync   — Regenerate all client instruction files from canonical defs
 *   spell agents list   — Show current roster with assigned names and roles
 */

import { select, checkbox, Separator } from "@inquirer/prompts";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, realpath, rename, rm, stat, writeFile, copyFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { parse, stringify } from "yaml";
import type {
  AgentInitOptions,
  AgentRoster,
  AgentRosterEntry,
  AgentSyncOptions,
  NamingStrategy,
  AgentProfileId,
} from "../types.js";
import { AGENT_ROLES } from "../config/agent-roles.js";
import {
  AGENT_PROFILE_CONFIGS,
  getAgentProfileConfig,
} from "../config/agent-profiles.js";
import { applyNamingStrategy } from "./naming.js";
import {
  agentsBaseDir,
  contentRevision,
  loadBundledTemplates,
  loadRoster,
  projectAgentsDir,
  rosterExists,
  AgentConfigValidationError,
  AgentRosterNotFoundError,
} from "./agent-loader.js";
import { syncAgents, KEPT_AGENT_FILE_REASONS, type SyncResult } from "./agent-generator.js";
import { entryOpenClawId, openClawAlias, slugifyName, uniqueSlugs } from "./agent-identity.js";
import { mintAgentRef } from "./agent-ref.js";
import { CURRENT_ROSTER_SCHEMA_VERSION, validateAgentRoster } from "./agent-schema.js";
import { planRosterMigration } from "./agent-migrate.js";
import { validateRealTargetDirectory, validateRealTargetFile } from "./copier.js";
import { printStep, printSuccess } from "./banner.js";
import { readManifest, writeManifest } from "./manifest.js";
import {
  effectiveSpellScope,
  describeFanoutOutcomes,
  syncUserTierFanout,
  userTierRoot,
} from "./user-tier.js";
import type { ArcaneManifest, InstallScope } from "../types.js";

/**
 * Where a run of `spell agents <sub>` operates: this repository, or the user
 * tier's store at `~/.arcane` (CS-06 / ARC-047 decision 2). The store is the
 * same one `spell init --user` creates -- the roster and its definition files
 * sit beside the spells, in the same two paths a repository uses.
 */
export function agentsTargetDir(scope: InstallScope | undefined, cwd: string): string {
  return scope === "user" ? userTierRoot() : cwd;
}

/**
 * The user tier's store manifest, or a message saying how to create one.
 * `spell agents --user` writes into the store `spell init --user` owns and
 * records its fan-out in that manifest, so the store has to exist first --
 * there is deliberately no second, agents-only store shape to reason about.
 */
async function requireUserStore(storeRoot: string): Promise<ArcaneManifest> {
  try {
    return await readManifest(storeRoot);
  } catch {
    console.error(
      `\n  ✗ No user tier at ${storeRoot}.\n` +
        "    Run `spell init --user` once to create it, then re-run this command.\n",
    );
    process.exit(1);
    throw new Error("unreachable");
  }
}

/**
 * The roster a run should use, and where it came from.
 *
 * A repository that has opted into the user tier and has no roster of its own
 * takes the tier's -- ARC-045 decision 6, "the user roster is authoritative
 * for UI-visible agents when `spell_scope: "user"`". Without this a repository
 * that never ran `spell agents init` gets no roster tables at all after opting
 * in, even with a perfectly good roster sitting in the store: the half that
 * removes the repository's files shipped, and the half that falls back for the
 * tables did not. A repository's own roster always wins when it has one.
 */
export interface ResolvedRoster {
  roster: AgentRoster;
  /** The directory its per-role definition files live in, preferred over the bundled assets. */
  definitionsDir: string;
  /** True when it came from the user tier rather than this repository. */
  fromUserTier: boolean;
  /** Which tier the roster was read from (ARC-059 decision 8). */
  origin: RosterOrigin;
  /** One per roster entry, in roster order, with the provenance computed at this resolution. */
  profiles: ResolvedProfile[];
}

export type RosterOrigin = "repo" | "user";

/**
 * A roster entry as resolved: where it came from and which revision of its
 * role definition it resolved to. Computed here, never stored in the roster,
 * because a stored hash is stale the moment the role file is edited (ARC-059
 * decision 8). Every consumer -- the sync, the state export, the presence
 * channel -- reads provenance from this one place.
 */
export interface ResolvedProfile {
  entry: AgentRosterEntry;
  origin: RosterOrigin;
  /** `sha256:` + hex digest of the role definition file in `definitionsDir`; null when it is missing. */
  definition_revision: string | null;
}

async function definitionRevision(definitionsDir: string, definition: string): Promise<string | null> {
  try {
    return contentRevision(await readFile(join(definitionsDir, `${definition}.yaml`)));
  } catch {
    return null;
  }
}

async function withProvenance(
  roster: AgentRoster,
  definitionsDir: string,
  origin: RosterOrigin,
): Promise<ResolvedRoster> {
  const profiles: ResolvedProfile[] = [];
  for (const entry of roster.roster) {
    profiles.push({ entry, origin, definition_revision: await definitionRevision(definitionsDir, entry.definition) });
  }
  return { roster, definitionsDir, fromUserTier: origin === "user", origin, profiles };
}

export async function resolveRoster(
  targetDir: string,
  scope: InstallScope,
  /** The home the store sits under. Defaults to the real one; a test points it elsewhere. */
  homeDir?: string,
): Promise<ResolvedRoster> {
  let own: AgentRoster;
  try {
    own = await loadRoster(targetDir, scope);
  } catch (err) {
    const missing = err instanceof AgentRosterNotFoundError;
    if (!missing || scope !== "repo" || (await repoSpellScope(targetDir)) !== "user") throw err;
    // Opted in, and nothing local to read: the store is the authority.
    const storeRoot = homeDir === undefined ? userTierRoot() : userTierRoot(homeDir);
    return withProvenance(await loadRoster(storeRoot, "user"), projectAgentsDir(storeRoot, "user"), "user");
  }
  return withProvenance(own, projectAgentsDir(targetDir, scope), scope === "user" ? "user" : "repo");
}

/**
 * This repository's `spell_scope`, for a repo-tier run. A repository with no
 * manifest at all is a plain directory as far as agents are concerned, and
 * takes the default.
 */
async function repoSpellScope(targetDir: string): Promise<InstallScope> {
  try {
    return effectiveSpellScope(await readManifest(targetDir));
  } catch {
    return "repo";
  }
}

/** This repository's manifest, or undefined when there is none or it cannot be read. */
async function readRepoManifest(targetDir: string): Promise<ArcaneManifest | undefined> {
  try {
    return await readManifest(targetDir);
  } catch {
    return undefined;
  }
}

/**
 * Runs `syncAgents` for either tier and finishes what the tier needs.
 *
 * A repository run records the agent files it wrote in the manifest and names
 * the ones it left alone, in `.github/agents` and the OpenClaw workspaces. A user-tier run gets its rendered agent
 * files reconciled through the same fan-out machinery CS-04 built for spells
 * -- hash-recorded in the store manifest, so an operator's edit to one of
 * them is recognized and never overwritten or deleted -- scoped to the agent
 * client so `spell update --user` and this command can share one record
 * without either erasing the other's entries.
 */
async function performAgentSync(
  targetDir: string,
  assetsDir: string,
  roster: AgentRoster,
  options: AgentSyncOptions,
): Promise<SyncResult> {
  const scope: InstallScope = options.scope ?? "repo";
  const spellScope = scope === "user" ? undefined : await repoSpellScope(targetDir);
  const repoManifest = scope === "user" ? undefined : await readRepoManifest(targetDir);
  const result = await syncAgents(targetDir, assetsDir, roster, {
    ...options,
    scope,
    ...(spellScope === undefined ? {} : { spellScope }),
    ...(repoManifest?.agentFiles === undefined ? {} : { recordedAgentFiles: repoManifest.agentFiles }),
  });

  const hashes = result.agentFileHashes;
  if (repoManifest && hashes && JSON.stringify(repoManifest.agentFiles) !== JSON.stringify(hashes)) {
    await writeManifest(targetDir, { ...repoManifest, agentFiles: hashes });
  }

  if (result.keptAgentFiles.length > 0) {
    const verb = options.dryRun ? "Would leave" : "Left";
    console.log(`\n  ! ${verb} ${result.keptAgentFiles.length} agent file(s) alone:\n`);
    for (const { path, reason } of result.keptAgentFiles) {
      console.log(`      ${path} (${KEPT_AGENT_FILE_REASONS[reason]})`);
    }
    if (result.heldWorkspaces.length > 0) {
      console.log(
        `\n    No persona ${options.dryRun ? "would be" : "was"} written to ${result.heldWorkspaces.join(", ")}:` +
          " none of the persona files there is as Arcane wrote it.",
      );
    }
    console.log("\n    To take Arcane's version of a file, move or delete it, then run `spell agents sync`.");
    if (result.heldWorkspaces.length > 0) {
      console.log("    A workspace gets its persona once every file listed from it is moved.");
    }
    console.log();
  }

  if (scope === "user") {
    const manifest = await requireUserStore(targetDir);
    // The store root IS `<home>/.arcane` (userTierRoot), so the home the
    // fan-out paths are relative to is its parent. Derived rather than read
    // from the environment a second time: one source of truth per run, and a
    // test can point the whole thing at a temporary home by passing a store
    // root inside it.
    const fanout = await syncUserTierFanout({
      homeDir: dirname(targetDir),
      storeRoot: targetDir,
      spellIds: [],
      extraFiles: result.userAgentFiles,
      ownedClients: ["copilot-agents"],
      previous: manifest.fanout,
      dryRun: options.dryRun,
      fallbackDir: assetsDir,
    });
    for (const line of describeFanoutOutcomes(fanout.outcomes, options.dryRun)) {
      console.log(`  ${line}`);
    }
    if (!options.dryRun) {
      await writeManifest(targetDir, { ...manifest, fanout: fanout.record }, { followLinks: true });
    }
  }

  if (result.unmanagedAgentFiles.length > 0) {
    console.log(
      `\n  ! This repository takes its spells from the user tier (spell_scope: "user"), so it no\n` +
        `    longer receives agent files of its own. ${result.unmanagedAgentFiles.length} are still on disk\n` +
        `    from before the opt-out. Nothing here deletes them -- no component ever tracked\n` +
        `    them, so there is no recorded hash to prove one untouched. Remove them yourself:\n`,
    );
    for (const file of result.unmanagedAgentFiles) console.log(`      ${file}`);
    console.log(`\n      git rm ${result.unmanagedAgentFiles.join(" ")}\n`);
  }

  return result;
}


// ─── spell agents init ────────────────────────────────────────────────────────

/**
 * Interactive agent roster setup.
 *
 * 1. Prompts for agent profile (base | full | custom)
 * 2. Prompts for naming strategy (generic | random | custom)
 * 3. Applies naming and writes .arcane/agents.yaml + copies definition files
 */
export async function runAgentsInit(
  options: AgentInitOptions,
  targetDir: string,
  assetsDir: string,
): Promise<string[]> {
  const repoFiles: string[] = [];
  const scope: InstallScope = options.scope ?? "repo";
  // Before anything is written: the user tier's roster lives in the store
  // `spell init --user` owns, and its fan-out is recorded in that store's
  // manifest. Checking after the roster is written would leave a half-built
  // tier behind on the way to the same error.
  if (scope === "user") await requireUserStore(targetDir);
  const baseDir = agentsBaseDir(targetDir, scope);
  const label = scope === "user" ? "~/.arcane" : ".arcane";
  if (!options.force && (await rosterExists(targetDir, scope))) {
    console.log(
      'Agent roster already exists at .arcane/agents.yaml. ' +
      'Run "spell agents sync" to regenerate outputs, or use --force to reinitialize.',
    );
    return repoFiles;
  }

  console.log();

  // ── Step 1: Agent profile ────────────────────────────────────────────────
  let profileId: AgentProfileId = options.profile ?? "full";
  if (!options.profile) {
    const baseRoles = getAgentProfileConfig("base").roles;
    const baseRoleNames = baseRoles.map((id) => {
      const role = AGENT_ROLES.find((r) => r.id === id);
      return role ? role.role : id;
    });
    const allCategories = [...new Set(AGENT_ROLES.map((r) => r.category))];

    profileId = (await select({
      message: "Select an agent profile:",
      choices: AGENT_PROFILE_CONFIGS.map((p) => ({
        value: p.id,
        name: `${p.id === "base" ? "🎯" : p.id === "full" ? "🧙" : "🎨"}  ${p.displayName}`,
        description:
          p.id === "base"
            ? `\n4 core roles: ${baseRoleNames.join(", ")}`
            : p.id === "full"
              ? `\nAll 12 roles across ${allCategories.join(", ")}`
              : "\nPick individual roles from the full roster",
      })),
    }));
  }

  // Resolve role IDs for selected profile
  let selectedRoleIds: string[];
  if (profileId === "custom") {
    // Group roles by category with separators
    const categories = [...new Set(AGENT_ROLES.map((r) => r.category))];
    const choicesWithSeparators: Array<
      | { value: string; name: string; checked: boolean }
      | Separator
    > = [];
    for (const cat of categories) {
      choicesWithSeparators.push(new Separator(`── ${cat.charAt(0).toUpperCase() + cat.slice(1)} ──`));
      for (const r of AGENT_ROLES.filter((r) => r.category === cat)) {
        choicesWithSeparators.push({
          value: r.id,
          name: `${r.id} — ${r.role}`,
          checked: true,
        });
      }
    }

    console.log();
    selectedRoleIds = await checkbox({
      message: "Select roles to install:",
      choices: choicesWithSeparators,
      validate: (choices) =>
        choices.length > 0 ? true : "Select at least one role",
    });
  } else {
    selectedRoleIds = getAgentProfileConfig(profileId).roles;
  }

  // ── Step 2: Naming strategy ──────────────────────────────────────────────
  let namingStrategy: NamingStrategy = options.naming ?? "arcanos";
  if (!options.naming) {
    console.log();
    namingStrategy = (await select({
      message: "Choose a naming strategy for your agents:",
      choices: [
        {
          value: "arcanos" as NamingStrategy,
          name: "🃏  Arcanos",
          description: "\nPersona names: Kellar, Merlin, Lafayette, Lince, Prospero...",
        },
        {
          value: "generic" as NamingStrategy,
          name: "🏷️  Generic",
          description: "\nRole-derived labels: Orchestrator, Architect, Developer, QA Lead...",
        },
        {
          value: "random" as NamingStrategy,
          name: "🎲  Random",
          description: "\nCommon first names shuffled randomly: Blake, Morgan, Casey...",
        },
        {
          value: "custom" as NamingStrategy,
          name: "✏️  Custom",
          description: "\nType a unique name for each role interactively",
        },
      ],
    }));
  }

  // ── Step 3: Apply naming ─────────────────────────────────────────────────
  printStep("Assigning names...");
  const named = await applyNamingStrategy(namingStrategy, selectedRoleIds);

  // ── Step 4: Build roster ─────────────────────────────────────────────────
  // Roster v3 (ARC-059 decisions 4 to 6): every entry is minted a reference
  // here, on the write path, and nowhere else. The slug is the stable key
  // its output files are named from; the orchestrator keeps OpenClaw's id
  // for its default agent as a context-qualified alias, never as identity.
  const templates = await loadBundledTemplates(assetsDir);
  const slugs = uniqueSlugs(named.map(({ definition, name }) => slugifyName(name) || slugifyName(definition) || "agent"));
  const rosterEntries: AgentRosterEntry[] = named.map(({ definition, name, epithet }, index) => {
    const template = templates.get(definition);
    return {
      ref: mintAgentRef(),
      slug: slugs[index],
      name,
      ...(epithet ? { epithet } : {}),
      definition,
      ...(template ? { derived_from: { template: template.ref, revision: template.revision } } : {}),
      aliases: definition === "orchestrator" ? [{ value: "main", context: "openclaw" as const }] : [],
      binding: "owned" as const,
    };
  });

  const roster: AgentRoster = {
    schema_version: CURRENT_ROSTER_SCHEMA_VERSION,
    naming_strategy: namingStrategy,
    agent_profile: profileId,
    openclaw: {
      enabled: true,
      workspace_root: "~/.openclaw",
    },
    roster: rosterEntries,
  };

  // ── Step 5: Write .arcane/agents.yaml ────────────────────────────────────
  const arcaneDir = join(baseDir, "agents");
  if (!options.dryRun) {
    // A repository's roster is never written through a linked .arcane; the
    // user tier's store follows its links (TODO.md, decided 2026-10-22).
    // agents.yaml sits one level above agents/, so each is checked: with
    // .arcane linked to the parent of a repository named "agents", agents/
    // resolves back inside while agents.yaml does not.
    if (scope === "repo") {
      validateRealTargetDirectory(targetDir, ".arcane/agents");
      validateRealTargetFile(targetDir, ".arcane/agents.yaml");
    }
    await mkdir(arcaneDir, { recursive: true });
    await writeFile(join(baseDir, "agents.yaml"), stringify(roster), "utf8");
    if (scope === "repo") repoFiles.push(".arcane/agents.yaml");
  } else {
    console.log(`  [dry-run] Would write: ${label}/agents.yaml`);
  }

  // ── Step 6: Copy bundled definition files ─────────────────────────────────
  for (const roleId of selectedRoleIds) {
    const src = join(assetsDir, "agents", `${roleId}.yaml`);
    const dest = join(arcaneDir, `${roleId}.yaml`);
    if (!options.dryRun) {
      // copyFile writes through a link at the destination: refused, not
      // skipped, like agents.yaml above (TODO.md, "writers outside
      // `copier.ts` follow a symlink at the file itself").
      if (scope === "repo") validateRealTargetFile(targetDir, `.arcane/agents/${roleId}.yaml`);
      try {
        await copyFile(src, dest);
        if (scope === "repo") repoFiles.push(`.arcane/agents/${roleId}.yaml`);
      } catch {
        console.warn(`  ! Could not copy definition for "${roleId}" — skipping`);
      }
    } else {
      console.log(`  [dry-run] Would copy: ${label}/agents/${roleId}.yaml`);
    }
  }

  if (options.dryRun) {
    console.log(
      `\n  [dry-run] Would initialize roster with ${selectedRoleIds.length} agents`,
    );
    return repoFiles;
  }

  // ── Step 7: Auto-sync all clients ────────────────────────────────────────
  printStep("Syncing agent definitions to all clients...");
  const { synced, skipped, hasUnresolvedRoles, repoFiles: generated } = await performAgentSync(
    targetDir,
    assetsDir,
    roster,
    { dryRun: false, scope },
  );

  printSuccess("Agent roster initialized");
  console.log(`    📋 Profile: ${profileId} · Naming: ${namingStrategy} · Agents: ${rosterEntries.length}`);
  console.log(
    `    🔄 Synced: ${synced.length} outputs (${scope === "user" ? "agent personas in ~/.claude/agents" : "Copilot, Claude, Codex, OpenClaw"})`,
  );
  if (skipped.length > 0) {
    console.log(`    ⚠️  Skipped: ${skipped.length} (${skipped.join(", ")})`);
  }
  console.log();
  console.log(
    `    💡 Customize: edit ${label}/agents.yaml → spell agents sync${scope === "user" ? " --user" : ""}`,
  );
  console.log();
  if (hasUnresolvedRoles) {
    console.error(
      "  ✗ One or more rostered roles could not be resolved (see \"Skipped\" above) — " +
        "a malformed or missing agent template must not pass silently.",
    );
    process.exitCode = 1;
  }
  return [...repoFiles, ...generated];
}

/**
 * Replaces a file's content without a moment at which it is half written:
 * the new text goes to a temporary file beside it, which is then renamed
 * over it. A run killed part-way leaves the old file whole. The user tier's
 * roster is in no repository, so a truncated one could not be recovered. A
 * linked file is replaced where it really lives, and keeps its mode.
 */
async function replaceFile(path: string, text: string): Promise<void> {
  const real = await realpath(path);
  const { mode } = await stat(real);
  const temp = `${real}.${randomUUID()}.tmp`;
  try {
    await writeFile(temp, text, { encoding: "utf8", mode: mode & 0o777, flag: "wx" });
    await rename(temp, real);
  } catch (err) {
    await rm(temp, { force: true });
    throw err;
  }
}

/**
 * Rewrites this scope's version 1 or 2 roster as version 3 and returns the
 * roster to render, or null after printing why it was refused (ARC-059
 * decision 5). Nothing is written under `--dry-run`: the rewritten file is
 * printed instead, and the references shown are not kept.
 */
async function migrateRosterFile(
  targetDir: string,
  assetsDir: string,
  scope: InstallScope,
  dryRun: boolean,
): Promise<AgentRoster | null> {
  const label = scope === "user" ? "~/.arcane/agents.yaml" : ".arcane/agents.yaml";
  const rosterPath = join(agentsBaseDir(targetDir, scope), "agents.yaml");
  const source = await readFile(rosterPath, "utf8");
  const plan = planRosterMigration(source, { mint: mintAgentRef, templates: await loadBundledTemplates(assetsDir) });

  if (plan.kind === "current") return loadRoster(targetDir, scope);
  if (plan.kind === "refused") {
    console.error(
      `  ✗ ${label} cannot be migrated to roster version ${CURRENT_ROSTER_SCHEMA_VERSION}, and nothing was written:\n` +
        plan.issues.map((issue) => `      - ${issue}`).join("\n") +
        "\n\n    Each agent needs a slug and an OpenClaw workspace name of its own. Edit the roster, then run `spell agents sync` again.\n",
    );
    return null;
  }

  // What is rendered is the roster as rewritten, validated by the loader every reader uses.
  const roster = validateAgentRoster(parse(plan.text), rosterPath);
  const verb = dryRun ? "Would migrate" : "Migrated";
  console.log(`  ${verb} ${label} to roster version ${CURRENT_ROSTER_SCHEMA_VERSION} (ARC-059): ${plan.minted.length} agent reference(s) minted.\n`);
  for (const entry of plan.minted) {
    const alias = entry.openclawAlias === null ? "" : `  (OpenClaw id: ${entry.openclawAlias})`;
    console.log(`      ${entry.name}  slug: ${entry.slug}${alias}\n        ${entry.ref}`);
  }
  console.log();

  if (dryRun) {
    console.log(`  [dry-run] ${label} would become (the references above are examples; a real run mints its own):\n`);
    console.log(plan.text.replace(/^/gm, "      "));
    return roster;
  }

  // A repository's roster is never written through a linked .arcane; the
  // user tier's store follows its links, as `spell agents init` does.
  if (scope === "repo") validateRealTargetFile(targetDir, ".arcane/agents.yaml");
  await replaceFile(rosterPath, plan.text);
  console.log(
    `    ${label} changed: commit it. Output paths are unchanged. An older Arcane CLI refuses a version ${CURRENT_ROSTER_SCHEMA_VERSION} roster,` +
      "\n    so collaborators upgrade before their next sync.\n",
  );
  return roster;
}

// ─── spell agents sync ────────────────────────────────────────────────────────

/** Regenerates all client instruction files from the current roster + definitions. */
export async function runAgentsSync(
  options: AgentSyncOptions,
  targetDir: string,
  assetsDir: string,
): Promise<void> {
  const scope: InstallScope = options.scope ?? "repo";
  let roster: AgentRoster;
  let definitionsDir: string | undefined;
  let fromUserTier = false;
  try {
    ({ roster, definitionsDir, fromUserTier } = await resolveRoster(targetDir, scope));
  } catch (err) {
    if (
      err instanceof AgentRosterNotFoundError
      || err instanceof AgentConfigValidationError
    ) {
      console.error(err.message);
      process.exit(1);
      return;
    }
    throw err;
  }

  if (options.dryRun) {
    console.log("\n  [dry-run] Would sync agents from roster:\n");
  } else {
    console.log("\n  Syncing agents...\n");
  }

  if (fromUserTier && scope === "repo") {
    console.log(
      "  This repository has no roster of its own and takes its spells from the user tier," +
        "\n  so its roster tables are built from ~/.arcane/agents.yaml.\n",
    );
  }

  // ── Roster v3 migration (ARC-059 decision 5) ─────────────────────────────
  // `sync` is the one write path an existing roster has, so it is where a v2
  // roster gains its references. Only the roster this run's own scope owns is
  // rewritten: a repository run that borrowed the user tier's roster renders
  // it as it is and says which command migrates it.
  if (roster.schema_version < CURRENT_ROSTER_SCHEMA_VERSION) {
    if (fromUserTier && scope === "repo") {
      console.log(
        "  ~/.arcane/agents.yaml is a version 2 roster, so its agents have no references yet." +
          "\n  A repository run does not rewrite the user tier: run `spell agents sync --user` to migrate it.\n",
      );
    } else {
      const migrated = await migrateRosterFile(targetDir, assetsDir, scope, options.dryRun === true);
      if (migrated === null) {
        process.exit(1);
        return;
      }
      roster = migrated;
    }
  }

  const { synced, skipped, hasUnresolvedRoles } = await performAgentSync(
    targetDir,
    assetsDir,
    roster,
    { ...options, scope, ...(definitionsDir === undefined ? {} : { definitionsDir }) },
  );

  if (options.dryRun) {
    console.log(`\n  [dry-run] ${synced.length} outputs would be generated`);
    return;
  }

  console.log(`\n  ✓ Synced ${synced.length} outputs`);
  for (const item of synced) {
    console.log(`    + ${item}`);
  }
  if (skipped.length > 0) {
    console.log(`\n  ! Skipped ${skipped.length}:`);
    for (const item of skipped) {
      console.log(`    - ${item}`);
    }
  }
  console.log();
  if (hasUnresolvedRoles) {
    console.error(
      "  ✗ One or more rostered roles could not be resolved (see \"Skipped\" above) — " +
        "a malformed or missing agent template must not pass silently.",
    );
    process.exitCode = 1;
  }
}

// ─── spell agents list ────────────────────────────────────────────────────────

/** Displays the current agent roster in a table. */
export async function runAgentsList(
  targetDir: string,
  scope: InstallScope = "repo",
): Promise<void> {
  let roster: AgentRoster;
  try {
    roster = await loadRoster(targetDir, scope);
  } catch (err) {
    if (
      err instanceof AgentRosterNotFoundError
      || err instanceof AgentConfigValidationError
    ) {
      console.error(err.message);
      process.exit(1);
      return;
    }
    throw err;
  }

  // Identity columns (ARC-059; PRD AI-14). A version 2 roster has no slug
  // and no reference, and this command never mints: those cells stay blank
  // and one line names the write path that fills them. `OpenClaw ID` is the
  // v2 `id`, or on v3 the entry's `openclaw` alias, blank when it has none.
  const v3 = roster.schema_version >= CURRENT_ROSTER_SCHEMA_VERSION;
  const rows = roster.roster.map((entry) => [
    entry.name ?? "(unnamed)",
    entry.definition,
    entry.slug ?? "",
    v3 ? (openClawAlias(entry)?.value ?? "") : entryOpenClawId(entry),
    entry.ref ?? "",
  ]);
  const headers = ["Name", "Role ID", "Slug", "OpenClaw ID", "Ref"];
  const widths = headers.map((header, column) => Math.max(header.length, ...rows.map((row) => (row[column] ?? "").length)));
  const line = (cells: string[]) => `  ${cells.map((cell, column) => cell.padEnd(widths[column] ?? 0)).join("  ")}`.trimEnd();

  console.log(
    `\n  Profile: ${roster.agent_profile}  |  Naming: ${roster.naming_strategy}  |  Agents: ${roster.roster.length}\n`,
  );
  console.log(line(headers));
  console.log(line(widths.map((width) => "-".repeat(width))));
  for (const row of rows) console.log(line(row));
  console.log();
  if (!v3) {
    console.log(
      `  This is a version ${roster.schema_version} roster: its agents have no references yet.` +
        `\n  Run \`spell agents sync${scope === "user" ? " --user" : ""}\` to migrate it; that is the only command that mints them.\n`,
    );
  }
}
