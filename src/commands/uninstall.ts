import { rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { confirm } from "@inquirer/prompts";
import {
  LinkedDirectoryError,
  fileExists,
  removeWithin,
  validateRealTargetDirectory,
  validateRealTargetPath,
} from "../modules/copier.js";
import {
  KEPT_AGENT_FILE_REASONS,
  REPO_AGENTS_DIR,
  isRepoAgentFile,
  planAgentRemoval,
  type AgentRemovalPlan,
} from "../modules/agent-generator.js";
import {
  readManifest,
  ManifestNotFoundError,
} from "../modules/manifest.js";
import { stripMarkerSection } from "../modules/merger.js";
import { isHookEnforced, blockedRemotes } from "../modules/push-safety.js";
import { removeSecretsPrecommitHook } from "../modules/secrets-scan.js";
import {
  USER_TIER_SPELLS_DIR,
  describeFanoutOutcomes,
  misplacedUserManifestMessage,
  removeDirectoryIfEmpty,
  resolveInstallScope,
  syncUserTierFanout,
} from "../modules/user-tier.js";
import type { ArcaneManifest } from "../types.js";

/**
 * Runs the `spell uninstall` command.
 *
 * Deletes every file tracked in .arcane.json then removes .arcane.json itself.
 * In .github/agents it deletes only Arcane's unchanged agent files and names
 * the rest. Prompts for confirmation unless --yes is passed.
 *
 * @param options.yes  Skip confirmation prompt
 * @param options.dryRun  Preview what would be removed without deleting files
 * @param options.user  Uninstall the per-user tier at ~/.arcane instead (CS-04)
 * @param targetDir  Directory containing the Arcane installation
 * @param assetsDir  Packaged assets, for a role the project has no definition of
 */
export async function runUninstall(
  options: { yes?: boolean; dryRun?: boolean; user?: boolean },
  targetDir: string,
  assetsDir?: string,
): Promise<void> {
  // Read existing manifest
  let manifest;
  try {
    manifest = await readManifest(targetDir);
  } catch (err) {
    if (err instanceof ManifestNotFoundError) {
      console.error(`Not initialized. Run "spell init${options.user ? " --user" : ""}" first.`);
      process.exit(1);
      return; // guard: process.exit is mocked in tests
    }
    throw err;
  }

  // ARC-045 decision 3 / CS-04: the user tier has no push policy, no agent
  // outputs, no marker sections and no hooks -- only the store and the client
  // files it fanned out, which come off under the same hash rule they went
  // on with.
  const resolvedScope = resolveInstallScope(targetDir, manifest.scope, options.user);
  if (resolvedScope.misplacedUserManifest) {
    console.error(misplacedUserManifestMessage(targetDir));
    process.exit(1);
    return;
  }
  if (resolvedScope.scope === "user") {
    await uninstallUserTier(options, targetDir, manifest);
    return;
  }

  // A push-blocked repository must not be uninstalled while the block stands.
  //
  // Uninstall deletes .arcane.json but has no idea about core.hooksPath or the
  // sentinel push URLs, so the repo was left unable to push while `spell
  // unblock-push` -- the only supported way out -- refused to run because the
  // manifest it reads was gone. The operator was told "Uninstalled" and handed
  // a repository whose recovery required hand-editing git config.
  //
  // Refusing is the right shape rather than silently unblocking: ARC-034 R5
  // makes lifting the block a deliberate, interactive, separately-confirmed act,
  // and quietly doing it as a side effect of `uninstall --yes` would hand any
  // script exactly the bypass that command exists to deny.
  // Keyed on what the repository ACTUALLY has, not only on what the manifest
  // declares. A manifest-only check is the same declaration-versus-enforcement
  // confusion this feature exists to remove, and it is reachable without anyone
  // hand-editing: a partially-failed `unblock-push` writes push_policy "open"
  // while remotes stay blocked, after which uninstall would strand the repo
  // exactly as before.
  const policy = manifest.push_policy ?? "open";
  const controlsInForce =
    (await isHookEnforced(targetDir)) || (await blockedRemotes(targetDir)).length > 0;
  if ((policy === "blocked" || controlsInForce) && !options.dryRun) {
    const why =
      policy === "blocked"
        ? `this repository's push_policy is "blocked"`
        : `this repository still has Arcane's push block in force (the manifest says "${policy}", ` +
          "but the controls are actually installed)";
    console.error(
      `Refusing to uninstall: ${why}.\n` +
        "Uninstalling now would delete .arcane.json while leaving the pre-push hook and the\n" +
        "disabled push URLs in place — the repository could not push, and `spell unblock-push`\n" +
        "would no longer recognise it.\n\n" +
        "Run `spell unblock-push` first (interactive), then uninstall.",
    );
    process.exit(1);
    return; // guard: process.exit is mocked in tests
  }

  // A project keeps agent files of its own in .github/agents, so only what is
  // provably Arcane's comes out of it (ARC-038). Planned before anything is
  // deleted, while the roster and definitions are still on disk. Agent files an
  // older install tracks under a component (the retired `agent-files`) come out
  // under the same rule, not as tracked files.
  const agentRecord: Record<string, string> = Object.assign(
    {},
    ...manifest.components.map((c) => c.fileHashes),
    manifest.agentFiles,
  );
  let agents: AgentRemovalPlan = { remove: [], keep: [] };
  let agentsLink: LinkedDirectoryError | undefined;
  try {
    validateRealTargetDirectory(targetDir, REPO_AGENTS_DIR);
    agents = await planAgentRemoval(targetDir, assetsDir, agentRecord);
  } catch (err) {
    if (!(err instanceof LinkedDirectoryError)) throw err;
    if (await fileExists(join(targetDir, REPO_AGENTS_DIR))) agentsLink = err;
  }

  // Count total tracked files
  const allFiles = manifest.components.flatMap((c) => c.files).filter((f) => !isRepoAgentFile(f));
  const totalFiles = allFiles.length + agents.remove.length;

  // Dry-run: print what would be removed without deleting
  if (options.dryRun) {
    for (const file of allFiles) {
      console.log(`[dry-run] Would remove: ${file}`);
    }
    console.log(`[dry-run] Would remove: .arcane.json`);
    for (const file of agents.remove) console.log(`[dry-run] Would remove: ${file}`);
    for (const { path, reason } of agents.keep) {
      console.log(`[dry-run] Would keep: ${path} (${KEPT_AGENT_FILE_REASONS[reason]})`);
    }
    if (agentsLink) {
      console.log(`[dry-run] Would skip ${REPO_AGENTS_DIR}: ${skipReason(agentsLink, targetDir)}`);
    }
    console.log(`[dry-run] Would remove: .arcane/agents/ (directory)`);
    console.log(`[dry-run] Would remove: .arcane/generated/ (directory)`);
    console.log(`[dry-run] Would remove: .arcane/agents.yaml`);
    console.log(`[dry-run] Would strip arcane sections from: CLAUDE.md, AGENTS.md, copilot-instructions.md`);
    console.log(`\n[dry-run] ${totalFiles} file(s) + manifest + agent outputs would be removed.`);
    if (policy === "blocked" || controlsInForce) {
      console.log(
        `[dry-run] BUT the real run would refuse: Arcane's push block is in force. Run \`spell unblock-push\` first.`,
      );
    }
    return;
  }

  // Confirmation prompt (skipped with --yes)
  if (!options.yes) {
    const confirmed = await confirm({
      message: `This will remove ${totalFiles} files and .arcane.json. Continue?`,
      default: false,
    });

    if (!confirmed) {
      console.log("Uninstall cancelled.");
      return;
    }
  }

  // Delete each file tracked in the manifest -- through the same traversal
  // guard every write path has: a manifest entry that resolves outside the
  // repository is named and skipped, never deleted.
  let removed = 0;
  let leftBehindLinks = 0;
  const skip = (path: string, err: unknown): void => {
    if (err instanceof LinkedDirectoryError) leftBehindLinks++;
    console.log(`  ! Skipped ${path}: ${skipReason(err, targetDir)}`);
  };
  for (const file of allFiles) {
    try {
      await removeWithin(targetDir, file);
      removed++;
    } catch (err) {
      skip(file, err);
    }
  }

  // Delete .arcane.json
  await rm(join(targetDir, ".arcane.json"), { force: true });

  // ── Clean up agent sync outputs (not tracked in manifest) ──────────────
  // Arcane's agent files, one by one, and then their directory if that
  // emptied it.
  for (const file of agents.remove) {
    try {
      await removeWithin(targetDir, file);
      removed++;
    } catch (err) {
      skip(file, err);
    }
  }
  if (agentsLink) skip(REPO_AGENTS_DIR, agentsLink);
  else await removeDirectoryIfEmpty(join(targetDir, REPO_AGENTS_DIR));

  // Directories created by agent init/sync, and the roster file. The
  // directories go recursively, so each is checked first: under a linked
  // .arcane or .github, `rm -r` empties the directory the link points at
  // (TODO.md, decided 2026-10-22). Skipped and named only when something is
  // there to delete.
  const agentOutputs = [
    ".arcane/agents",
    ".arcane/generated",
    ".arcane/agents.yaml",
  ];
  for (const output of agentOutputs) {
    try {
      validateRealTargetPath(targetDir, output);
    } catch (err) {
      if (await fileExists(join(targetDir, output))) skip(output, err);
      continue;
    }
    await rm(join(targetDir, output), { recursive: true, force: true });
  }

  // Strip arcane marker sections from merged files (keeps user content intact)
  const markerFiles = [
    "CLAUDE.md",
    "AGENTS.md",
    ".github/copilot-instructions.md",
  ];
  for (const file of markerFiles) {
    try {
      await stripMarkerSection(targetDir, file, { dryRun: false });
    } catch (err) {
      skip(file, err);
    }
  }

  // Secrets pre-commit hook (ARC-037): installed unconditionally by `spell
  // init` regardless of push_policy, so -- unlike the push-safety pre-push
  // hook -- there is no push_policy invariant above already guaranteeing
  // nothing is left behind. Without this, the hook would keep running
  // `spell doctor --leaks` against a project that no longer has an
  // .arcane.json to configure it, since `spell` itself is a separate global
  // install this command never touches. Best-effort: a failure here is a
  // leftover local convenience hook, not a reason to report uninstall itself
  // as failed.
  try {
    await removeSecretsPrecommitHook(targetDir);
  } catch {
    // Non-fatal.
  }

  console.log(`\n✓ Uninstalled — ${removed} files removed.`);
  if (agents.keep.length > 0) {
    console.log(`  ! Kept ${agents.keep.length} item(s) in ${REPO_AGENTS_DIR}:`);
    for (const { path, reason } of agents.keep) {
      console.log(`      ${path} (${KEPT_AGENT_FILE_REASONS[reason]})`);
    }
    if (manifest.agentFiles === undefined && Object.keys(agentRecord).every((f) => !isRepoAgentFile(f))) {
      console.log(
        "    This install had no record of the agent files Arcane wrote, so only files identical\n" +
          "    to what it would write now were removed. Delete any others you do not want.",
      );
    }
  }
  if (leftBehindLinks > 0) {
    console.log(
      `  ! Left ${leftBehindLinks} path(s) where a link outside "${resolve(targetDir)}" points (named above): ` +
        "Arcane deletes nothing outside it.",
    );
  }
}

/**
 * Why uninstall skipped a path. A path under a link that leaves the target
 * directory is named without the refusal's advice to run the command again:
 * uninstall still finishes, and what the link points at is never deleted
 * (TODO.md, decided 2026-10-22).
 */
function skipReason(err: unknown, targetDir: string): string {
  if (err instanceof LinkedDirectoryError) {
    return `it is under "${err.escape.link}", a link to "${err.escape.resolvesTo}" outside "${resolve(targetDir)}"; nothing there is deleted.`;
  }
  return err instanceof Error ? err.message : String(err);
}

// ─── spell uninstall --user ───────────────────────────────────────────────────

/**
 * Removes the user tier: every client file the store manifest recorded (only
 * where its content still matches what Arcane wrote -- an edited one is kept
 * and named, exactly as `update --user` treats it), then the store's spells
 * and manifest, then the store directories if they are empty. `~/.arcane`
 * itself is removed only when nothing else lives there (the version cache
 * and the org-token file share it).
 */
async function uninstallUserTier(
  options: { yes?: boolean; dryRun?: boolean },
  storeRoot: string,
  manifest: ArcaneManifest,
): Promise<void> {
  const homeDir = dirname(storeRoot);
  const storeFiles = manifest.components.flatMap((c) => c.files);
  const recordedCount = Object.keys(manifest.fanout ?? {}).length;

  if (options.dryRun) {
    for (const file of storeFiles) console.log(`[dry-run] Would remove: ${storeRoot}/${file}`);
    const preview = await syncUserTierFanout({
      homeDir,
      storeRoot,
      spellIds: [],
      previous: manifest.fanout,
      dryRun: true,
    });
    for (const line of describeFanoutOutcomes(preview.outcomes, true)) console.log(line);
    console.log(`[dry-run] Would remove: ${storeRoot}/.arcane.json`);
    console.log(
      `\n[dry-run] ${storeFiles.length} spell(s), up to ${recordedCount} client file(s) + manifest would be removed from the user tier.`,
    );
    return;
  }

  if (!options.yes) {
    const confirmed = await confirm({
      message: `This will remove ${storeFiles.length} spells, ${recordedCount} client files and .arcane.json from the user tier at ${storeRoot}. Continue?`,
      default: false,
    });
    if (!confirmed) {
      console.log("Uninstall cancelled.");
      return;
    }
  }

  // Client files first (they reference the store), under the hash rule.
  const fanout = await syncUserTierFanout({
    homeDir,
    storeRoot,
    spellIds: [],
    previous: manifest.fanout,
  });

  let removed = 0;
  for (const file of storeFiles) {
    try {
      // The store follows its directory links: only the operator can make
      // one in a home directory (TODO.md, decided 2026-10-22).
      await removeWithin(storeRoot, file, { followDirectoryLinks: true });
      removed++;
    } catch (err) {
      console.log(`  ! Skipped ${file}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  await rm(join(storeRoot, ".arcane.json"), { force: true });
  // The agent roster and its definition files, mirroring the repository
  // tier's own cleanup: they are written by `spell agents init --user` and
  // tracked by no component, so nothing else would ever remove them.
  await rm(join(storeRoot, "agents"), { recursive: true, force: true });
  await rm(join(storeRoot, "agents.yaml"), { force: true });
  await removeDirectoryIfEmpty(join(storeRoot, USER_TIER_SPELLS_DIR));
  await removeDirectoryIfEmpty(storeRoot);

  for (const line of describeFanoutOutcomes(fanout.outcomes)) console.log(`  ${line}`);
  const pruned = fanout.outcomes.filter((o) => o.status === "pruned").length;
  const kept = fanout.outcomes.filter((o) => o.status === "kept-edited").length;
  console.log(
    `\n✓ Uninstalled the user tier — ${removed} spells and ${pruned} client files removed${
      kept > 0 ? `; ${kept} edited client file(s) kept` : ""
    }.`,
  );
}
