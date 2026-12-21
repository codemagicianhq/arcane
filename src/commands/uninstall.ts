import { readFile, rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { confirm } from "@inquirer/prompts";
import {
  LinkedDirectoryError,
  fileExists,
  hashContent,
  removeWithin,
  validateRealTargetDirectory,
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
import { ARCANE_HOOKS_DIR, blockedRemotes, hookFilePath, isHookEnforced } from "../modules/push-safety.js";
import {
  KEPT_FILE_REASONS,
  planAgentSetupRemoval,
  planListedRemoval,
  type KeptFile,
} from "../modules/removal-plan.js";
import {
  SECRETS_PRECOMMIT_HOOK_BODY,
  SECRETS_PRECOMMIT_HOOK_NAME,
  removeSecretsPrecommitHook,
} from "../modules/secrets-scan.js";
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
 * Deletes what Arcane wrote and is still unchanged, then .arcane.json, and names
 * everything it keeps (see removal-plan.ts and planAgentRemoval). Prompts for
 * confirmation unless --yes is passed.
 *
 * @param options.yes  Skip confirmation prompt
 * @param options.dryRun  Preview what would be removed and kept without deleting
 * @param options.user  Uninstall the per-user tier at ~/.arcane instead (CS-04)
 * @param targetDir  Directory containing the Arcane installation
 * @param assetsDir  Packaged assets, to recognise an unchanged file that has no record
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
    await uninstallUserTier(options, targetDir, manifest, assetsDir);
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

  // Everything is planned before anything is deleted, so a dry run lists
  // exactly what the real run does.
  const listedFiles = new Set(manifest.components.flatMap((c) => c.files));
  const listed = await planListedRemoval(
    targetDir,
    manifest.components.map((c) => ({ ...c, files: c.files.filter((f) => !isRepoAgentFile(f)) })),
    "repo",
    { assetsDir },
  );
  const setup = await planAgentSetupRemoval(targetDir, "repo", listedFiles, { assetsDir });
  const hookEdited = await isSecretsHookEdited(targetDir);
  const agentOutputs = [...agents.remove, ...setup.remove];
  const totalFiles = listed.remove.length + agentOutputs.length;
  const kept = [
    ...describeKept(listed.keep),
    ...agents.keep.map(({ path, reason }) => `${path} (${KEPT_AGENT_FILE_REASONS[reason]})`),
    ...describeKept(setup.keep),
    ...(hookEdited ? [`${SECRETS_HOOK} (edited since Arcane wrote it, so it stays installed)`] : []),
  ];
  const refused = [
    ...listed.refused,
    ...setup.refused,
    ...(agentsLink ? [{ path: REPO_AGENTS_DIR, error: agentsLink }] : []),
  ];

  // Dry-run: print what would be removed and kept without deleting
  if (options.dryRun) {
    for (const file of listed.remove) console.log(`[dry-run] Would remove: ${file}`);
    console.log(`[dry-run] Would remove: .arcane.json`);
    for (const file of agentOutputs) console.log(`[dry-run] Would remove: ${file}`);
    for (const line of kept) console.log(`[dry-run] Would keep: ${line}`);
    for (const { path, error } of refused) {
      console.log(`[dry-run] Would skip ${path}: ${skipReason(error, targetDir)}`);
    }
    console.log(`[dry-run] Would strip arcane sections from: CLAUDE.md, AGENTS.md, copilot-instructions.md`);
    console.log(`\n[dry-run] ${totalFiles} file(s) + manifest would be removed, ${kept.length} kept.`);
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
      message: `This will remove ${totalFiles} files and .arcane.json${keepClause(kept.length)}. Continue?`,
      default: false,
    });

    if (!confirmed) {
      console.log("Uninstall cancelled.");
      return;
    }
  }

  // Delete what was planned -- through the same traversal guard every write
  // path has: a manifest entry that resolves outside the repository is named
  // and skipped, never deleted.
  let removed = 0;
  let leftBehindLinks = 0;
  const skip = (path: string, err: unknown): void => {
    if (err instanceof LinkedDirectoryError) leftBehindLinks++;
    console.log(`  ! Skipped ${path}: ${skipReason(err, targetDir)}`);
  };
  const remove = async (files: string[]): Promise<void> => {
    for (const file of files) {
      try {
        await removeWithin(targetDir, file);
        removed++;
      } catch (err) {
        skip(file, err);
      }
    }
  };
  for (const { path, error } of refused) skip(path, error);
  await remove(listed.remove);

  // Delete .arcane.json
  await rm(join(targetDir, ".arcane.json"), { force: true });

  // ── Clean up agent setup and sync outputs (not listed under components) ──
  // One by one, and then their directories if that emptied them.
  await remove(agentOutputs);
  if (!agentsLink) await removeDirectoryIfEmpty(join(targetDir, REPO_AGENTS_DIR));
  for (const directory of setup.directories) await removeDirectoryIfEmpty(join(targetDir, directory));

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
    if (!hookEdited) await removeSecretsPrecommitHook(targetDir);
  } catch {
    // Non-fatal.
  }

  console.log(`\n✓ Uninstalled — ${removed} files removed.`);
  if (kept.length > 0) {
    console.log(`  ! Kept ${kept.length} item(s), yours to delete if you do not want them:`);
    for (const line of kept) console.log(`      ${line}`);
    if (
      agents.keep.length > 0 &&
      manifest.agentFiles === undefined &&
      Object.keys(agentRecord).every((f) => !isRepoAgentFile(f))
    ) {
      console.log(
        "    This install had no record of the agent files Arcane wrote, so only files identical\n" +
          "    to what it would write now were removed.",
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

const SECRETS_HOOK = `${ARCANE_HOOKS_DIR}/${SECRETS_PRECOMMIT_HOOK_NAME}`;

/** Whether the secrets hook file is there and is not what Arcane writes. */
async function isSecretsHookEdited(targetDir: string): Promise<boolean> {
  try {
    const hook = await readFile(await hookFilePath(targetDir, SECRETS_PRECOMMIT_HOOK_NAME));
    return hashContent(hook) !== hashContent(SECRETS_PRECOMMIT_HOOK_BODY);
  } catch (err) {
    // No hook is nothing to keep; one that cannot be read is not provably Arcane's.
    return (err as NodeJS.ErrnoException).code !== "ENOENT";
  }
}

function describeKept(files: KeptFile[]): string[] {
  return files.map(({ path, reason }) => `${path} (${KEPT_FILE_REASONS[reason]})`);
}

function keepClause(count: number): string {
  return count > 0 ? ` and keep ${count} (--dry-run lists them)` : "";
}

// ─── spell uninstall --user ───────────────────────────────────────────────────

/**
 * Removes the user tier: every client file the store manifest recorded (only
 * where its content still matches what Arcane wrote -- an edited one is kept
 * and named, exactly as `update --user` treats it), then the store's spells,
 * definitions and manifest under the same rule, then the store directories if
 * they are empty. `~/.arcane` itself is removed only when nothing else lives
 * there (the version cache and the org-token file share it).
 */
async function uninstallUserTier(
  options: { yes?: boolean; dryRun?: boolean },
  storeRoot: string,
  manifest: ArcaneManifest,
  assetsDir: string | undefined,
): Promise<void> {
  const homeDir = dirname(storeRoot);
  const recordedCount = Object.keys(manifest.fanout ?? {}).length;
  // The store follows its directory links: only the operator can make one in
  // a home directory (TODO.md, decided 2026-10-22).
  const planning = { assetsDir, followDirectoryLinks: true };
  const spells = await planListedRemoval(storeRoot, manifest.components, "user", planning);
  const setup = await planAgentSetupRemoval(
    storeRoot,
    "user",
    new Set(manifest.components.flatMap((c) => c.files)),
    planning,
  );
  const kept = [...spells.keep, ...setup.keep];
  const refused = [...spells.refused, ...setup.refused];

  if (options.dryRun) {
    for (const file of [...spells.remove, ...setup.remove]) {
      console.log(`[dry-run] Would remove: ${storeRoot}/${file}`);
    }
    for (const line of describeKept(kept)) console.log(`[dry-run] Would keep: ${storeRoot}/${line}`);
    for (const { path, error } of refused) {
      console.log(`[dry-run] Would skip ${storeRoot}/${path}: ${error instanceof Error ? error.message : String(error)}`);
    }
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
      `\n[dry-run] ${spells.remove.length} spell(s), up to ${recordedCount} client file(s) + manifest would be removed from the user tier.`,
    );
    return;
  }

  if (!options.yes) {
    const confirmed = await confirm({
      message: `This will remove ${spells.remove.length} spells, ${recordedCount} client files and .arcane.json from the user tier at ${storeRoot}${keepClause(kept.length)}. Continue?`,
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

  const skip = (path: string, err: unknown): void => {
    console.log(`  ! Skipped ${path}: ${err instanceof Error ? err.message : String(err)}`);
  };
  for (const { path, error } of refused) skip(path, error);
  const remove = async (files: string[]): Promise<number> => {
    let count = 0;
    for (const file of files) {
      try {
        await removeWithin(storeRoot, file, { followDirectoryLinks: true });
        count++;
      } catch (err) {
        skip(file, err);
      }
    }
    return count;
  };
  const removed = await remove(spells.remove);
  await rm(join(storeRoot, ".arcane.json"), { force: true });
  // What `spell agents init --user` wrote: listed by no component, so nothing
  // else would ever remove it.
  await remove(setup.remove);
  for (const directory of [...setup.directories, USER_TIER_SPELLS_DIR]) {
    await removeDirectoryIfEmpty(join(storeRoot, directory));
  }
  await removeDirectoryIfEmpty(storeRoot);

  for (const line of describeFanoutOutcomes(fanout.outcomes)) console.log(`  ${line}`);
  const pruned = fanout.outcomes.filter((o) => o.status === "pruned").length;
  const keptClientFiles = fanout.outcomes.filter((o) => o.status === "kept-edited").length;
  console.log(
    `\n✓ Uninstalled the user tier — ${removed} spells and ${pruned} client files removed${
      keptClientFiles > 0 ? `; ${keptClientFiles} edited client file(s) kept` : ""
    }.`,
  );
  if (kept.length > 0) {
    console.log(`  ! Kept ${kept.length} item(s) in ${storeRoot}, yours to delete if you do not want them:`);
    for (const line of describeKept(kept)) console.log(`      ${line}`);
  }
}
