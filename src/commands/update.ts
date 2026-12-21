import { dirname, join } from "node:path";
import { readFile } from "node:fs/promises";
import {
  type SymlinkConversion,
  copyFile,
  copyDirectory,
  describeLinkedEscapes,
  fileExists,
  fileMatchesHash,
  findLinkedEscape,
  findLinkedEscapes,
  hashFile,
  isLink,
  listDirectoryFiles,
  managedPathLinkShape,
  removeEmptyAncestors,
  removeWithin,
  validateTargetPath,
  writeManagedFile,
} from "../modules/copier.js";
import {
  readManifest,
  writeManifest,
  ManifestNotFoundError,
} from "../modules/manifest.js";
import { inspectGitRepository, isUneditedTrackedFile, listSymlinkTrackedPaths } from "../modules/git.js";
import {
  getComponent,
  ComponentNotFoundError,
  SPELL_COMPONENT_NAMES,
  LEGACY_COMPONENT_MIGRATIONS,
  COMPONENT_FILE_MOVES,
  REGISTRY_RETIREMENTS,
} from "../modules/registry.js";
import {
  MANIFEST_RETROFITS,
  runManifestRetrofits,
  offerRegistryScaffold,
  pushPolicyNotice,
  describeFlagPatch,
  hasManifestFlags,
  manifestFlagLine,
  resolveManifestFlags,
  ManifestFlagError,
} from "../modules/hub.js";
import { merge3 } from "../modules/merge3.js";
import {
  findMissingRequires,
  findNewlyAvailable,
  findTrackedRetirements,
  formatRegistryChanges,
  type RegistryChanges,
} from "../modules/registry-changes.js";
import {
  describeInstallPlan,
  executeUpdateInstalls,
  offerableNewComponents,
  planUpdateInstalls,
  selectNewComponents,
  type UpdateInstallPlan,
} from "../modules/update-installs.js";
import { fetchPublishedFile } from "../modules/npm-registry.js";
import { isClientShimPath } from "../modules/spell-compiler.js";
import {
  componentForScope,
  componentForSpellScope,
  describeFanoutOutcomes,
  effectiveSpellScope,
  misplacedUserManifestMessage,
  resolveInstallScope,
  spellIdsInStore,
  SPELL_FANOUT_CLIENTS,
  syncUserTierFanout,
  userTierRoot,
} from "../modules/user-tier.js";
import type {
  ArcaneManifest,
  InstallScope,
  InstalledComponent,
  RegistryComponent,
  SpellUpdateOptions,
} from "../types.js";

/**
 * The `default_spell_scope` change a run should record, or `undefined` when it
 * asks for nothing new (ARC-048).
 *
 * Store-only and preference-only: it decides which answer `spell init`
 * pre-selects for its scope question in a NEW repository on this machine. It
 * never touches an existing repository's manifest, and it does not change what
 * an absent `spell_scope` means -- that stays `"repo"` permanently.
 */
/**
 * Warns, loudly, when a repository depends on a user tier that is not there
 * (ARC-048's gate). `spell doctor`'s scope check already fails on this, but
 * nothing runs `spell doctor` -- no workflow, no hook and no spell -- so it
 * fires when a human types it, which is not when the failure happens.
 * `spell update` is a command people DO run, and a run that says nothing is
 * how a silent opt-out stays silent.
 *
 * Returns the lines rather than printing them, so a test can read them.
 *
 * The home is resolved on its own, NOT from `runUpdate`'s `homeDir`: that one
 * is `dirname(targetDir)`, which is the home only on a user-tier run. On a
 * repository run it is the repository's PARENT DIRECTORY, and an early version
 * of this warning named it -- pointing the operator at a `.arcane` beside
 * their project that was never going to exist.
 */
export async function missingTierWarning(
  scope: InstallScope,
  spellScope: InstallScope,
  homeDir?: string,
): Promise<string[]> {
  if (scope !== "repo" || spellScope !== "user") return [];
  const storeRoot = homeDir === undefined ? userTierRoot() : userTierRoot(homeDir);
  try {
    await readManifest(storeRoot);
    return [];
  } catch {
    return [
      "",
      `  ! This repository takes its spells from the user tier, and ${storeRoot} is not installed (or its manifest cannot be read).`,
      "    No client can reach a spell here: the routing block in CLAUDE.md and AGENTS.md still",
      "    names spells that resolve to nothing, so an agent improvises the workflow instead of",
      "    failing. Fix it with one of:",
      "",
      "      spell init --user                       # install the tier on this machine",
      '      # or set "spell_scope": "repo" in .arcane.json and re-run `spell update`',
      "",
    ];
  }
}

/**
 * Names what the flags recorded, then the ARC-049 notice if push_policy
 * changed by any route in this run. Update installs no push controls.
 */
function reportFlagPatch(
  flagPatch: Partial<ArcaneManifest>,
  before: ArcaneManifest,
  after: ArcaneManifest,
  dryRun: boolean | undefined,
): void {
  console.log(`\n${dryRun ? "[dry-run] Would record" : "Recorded"} from flags:`);
  for (const line of describeFlagPatch(flagPatch)) console.log(`    ${line}`);
  if (!dryRun && after.push_policy !== before.push_policy) {
    for (const line of pushPolicyNotice(after.push_policy)) console.log(line);
  }
}

export function defaultScopePatch(
  options: SpellUpdateOptions,
  manifest: ArcaneManifest,
): { default_spell_scope: InstallScope } | undefined {
  if (options.defaultScope === undefined) return undefined;
  if (manifest.default_spell_scope === options.defaultScope) return undefined;
  return { default_spell_scope: options.defaultScope };
}

/**
 * Runs the `spell update` command.
 *
 * For each installed component, looks up the current registry definition and
 * re-copies files from the current package assets. User-owned files in a
 * skipExisting component are preserved when present and backfilled when absent.
 * The manifest is updated with the new file paths so future updates remain
 * correct even when source paths change between versions.
 *
 * @param options  CLI flags (dryRun)
 * @param targetDir  Directory containing the Arcane installation
 * @param assetsDir  Path to the bundled assets root
 * @param packageVersion  Current package version string
 */
/**
 * Rewrites manifest entries whose component was split or renamed in a later
 * release, so `update` can refresh their files instead of skipping them.
 *
 * Deterministic and idempotent: an already-migrated manifest contains no
 * legacy names, so this returns it unchanged. Entry order is preserved, with
 * each legacy entry's replacements expanded in place. Replacements inherit the
 * legacy entry's `installedVersion` and an empty file list -- the caller
 * re-derives each replacement's files from the registry, which is the source
 * of truth for what a component contains *now*.
 *
 * What the registry cannot supply is the set of paths the legacy component
 * actually wrote into this repository. A spell retired since that install
 * belongs to no current component, so once its entry is expanded, nothing
 * would ever look at it again: not reported, not prunable, and dropped from
 * the manifest in the same run. Those paths and their recorded hashes are
 * therefore returned separately as `inherited`, for the caller to feed through
 * the same orphan resolution every other tracked-but-unclaimed file gets.
 * Discarding them -- which this function used to do -- is exactly how a
 * consumer upgrading across the split kept a dead spell on disk forever.
 *
 * Both legacy spell components map to the same replacement set, so a manifest
 * listing both (the common case) is deduped rather than producing doubles.
 * `carrier` names the replacement that adopts any inherited file still on
 * disk, so a file Arcane wrote stays tracked instead of being forgotten.
 */
export interface LegacyMigration {
  components: InstalledComponent[];
  inherited: {
    files: string[];
    fileHashes: Record<string, string>;
    /** null when the manifest held no legacy entry at all. */
    carrier: string | null;
  };
}

export function migrateLegacyComponents(components: InstalledComponent[]): LegacyMigration {
  const out: InstalledComponent[] = [];
  const seen = new Set<string>();
  const inheritedFiles: string[] = [];
  const inheritedHashes: Record<string, string> = {};
  let carrier: string | null = null;

  for (const entry of components) {
    const replacements = LEGACY_COMPONENT_MIGRATIONS[entry.name];
    if (!replacements) {
      if (seen.has(entry.name)) continue;
      seen.add(entry.name);
      out.push(entry);
      continue;
    }

    for (const file of entry.files) {
      if (!inheritedFiles.includes(file)) inheritedFiles.push(file);
      const hash = entry.fileHashes?.[file];
      // First writer wins -- deterministic given entry order, and both legacy
      // names describe the same physical install anyway.
      if (hash !== undefined && inheritedHashes[file] === undefined) {
        inheritedHashes[file] = hash;
      }
    }

    for (const name of replacements) {
      carrier ??= name;
      if (seen.has(name)) continue;
      seen.add(name);
      out.push({ name, files: [], installedVersion: entry.installedVersion });
    }
  }

  return {
    components: out,
    inherited: { files: inheritedFiles, fileHashes: inheritedHashes, carrier },
  };
}

/**
 * Re-homes tracked files that moved between two live components
 * (COMPONENT_FILE_MOVES), keeping each file's recorded hash. Idempotent.
 *
 * The destination entry is created only when the source actually tracked a
 * moved file. One that never did -- the operator's own file, preserved and
 * never recorded -- leaves the destination uninstalled, so the
 * newly-available report can offer it (or skip it, when the file is already
 * there) instead of `update` claiming a component Arcane never wrote.
 */
export function moveComponentFiles(
  components: InstalledComponent[],
  present: (file: string) => boolean = () => true,
): InstalledComponent[] {
  let out = components;
  for (const move of COMPONENT_FILE_MOVES) {
    const from = out.find((c) => c.name === move.from);
    const tracked = from?.files.filter((f) => move.files.includes(f)) ?? [];
    if (!from || tracked.length === 0) continue;
    // A moved file already deleted from disk is dropped, not re-homed: an
    // entry with no files would make `spell add` refuse it forever, while an
    // absent entry lets the newly-available report offer a working `spell add`.
    const moving = tracked.filter(present);
    const dropped = tracked.filter((f) => !present(f));

    const movedHashes: Record<string, string> = {};
    const keptHashes: Record<string, string> = {};
    for (const [file, hash] of Object.entries(from.fileHashes ?? {})) {
      if (dropped.includes(file)) continue;
      (moving.includes(file) ? movedHashes : keptHashes)[file] = hash;
    }
    const newFrom: InstalledComponent = {
      ...from,
      files: from.files.filter((f) => !tracked.includes(f)),
      ...(from.fileHashes ? { fileHashes: keptHashes } : {}),
    };
    const existing = out.find((c) => c.name === move.to);
    const newTo: InstalledComponent = existing
      ? {
        ...existing,
        files: [...existing.files, ...moving.filter((f) => !existing.files.includes(f))],
        fileHashes: { ...movedHashes, ...existing.fileHashes },
      }
      : {
        name: move.to,
        files: moving,
        installedVersion: from.installedVersion,
        ...(from.fileHashes ? { fileHashes: movedHashes } : {}),
      };

    out = out.flatMap((c) => {
      if (c === from) return existing || moving.length === 0 ? [newFrom] : [newFrom, newTo];
      if (c === existing) return [newTo];
      return [c];
    });
  }
  return out;
}

/**
 * Every path a repository update may write for the installed components: the
 * registry's current files and directory contents of each, resolved as the
 * main loop resolves them. A component the registry no longer has writes
 * nothing; its files go to the orphan sweep, which refuses a linked one
 * itself (resolveOrphan).
 */
async function plannedUpdateWrites(
  installed: InstalledComponent[],
  scope: InstallScope,
  spellScope: InstallScope,
  assetsDir: string,
): Promise<string[]> {
  const files: string[] = [];
  for (const entry of migrateLegacyComponents(installed).components) {
    let component;
    try {
      component = componentForSpellScope(
        componentForScope(getComponent(entry.name), scope),
        scope === "repo" ? spellScope : "repo",
      );
    } catch (err) {
      if (err instanceof ComponentNotFoundError) continue;
      throw err;
    }
    files.push(...component.files);
    for (const dir of component.directories ?? []) {
      files.push(...(await listDirectoryFiles(join(assetsDir, dir), dir)));
    }
  }
  return files;
}

export type OrphanStatus = "pruned" | "reported" | "not-found";

/**
 * Resolves one orphaned file: previously tracked, no longer part of any
 * current component (TODO.md T10). Report-only unless `prune` is set, and
 * even then only deletes when the on-disk content still matches the hash
 * Arcane last recorded -- an operator edit is exactly as worth preserving
 * here as it is in the main update loop (ARC-038 decision 1's "do not
 * silently discard the edit" applies to deleting a file, not only
 * overwriting one). A file with no recorded hash (predates ARC-038, or was
 * never hashed) is pruned only when git vouches for it -- tracked, clean, and
 * added by its only commit (#358) -- and is otherwise reported with the manual
 * route, so a legacy install can still be cleaned up. A file whose directory a
 * link takes outside the target is reported, not deleted (TODO.md, decided
 * 2026-10-22), unless `followDirectoryLinks` (the user tier).
 */
export async function resolveOrphan(
  targetDir: string,
  file: string,
  recordedHash: string | undefined,
  prune: boolean,
  followDirectoryLinks = false,
): Promise<OrphanStatus> {
  // A manifest path is repository content: one that resolves outside the
  // target directory is never read, hashed or deleted -- the same guard every
  // write path applies, reported rather than acted on.
  try {
    validateTargetPath(targetDir, file);
  } catch {
    console.log(`  ! Refused (path escapes the target directory): ${file}`);
    return "reported";
  }
  const escape = followDirectoryLinks ? null : findLinkedEscape(targetDir, dirname(file));
  if (escape !== null) {
    console.log(
      `  ! Refused (under "${escape.link}", a link to "${escape.resolvesTo}" outside the target directory): ${file}`,
    );
    return "reported";
  }
  const filePath = join(targetDir, file);
  if (!(await fileExists(filePath))) return "not-found";
  if (!prune) return "reported";

  if (recordedHash === undefined) {
    // #358: a component installed before ARC-038 recorded hashes. Git stands
    // in for the hash: tracked, clean, and added by its only commit means
    // nobody edited it since. Anything less is reported with the manual route.
    const evidence = await isUneditedTrackedFile(targetDir, file);
    if (evidence.verdict !== "unedited") {
      console.log(
        `  ! Orphaned, not pruned: ${file} — no recorded hash, and git cannot confirm it is untouched (${evidence.detail}). Delete it yourself (git rm -- <path> if git tracks it), then run spell update --prune again to drop it from .arcane.json.`,
      );
      return "reported";
    }
    await removeWithin(targetDir, file, { followDirectoryLinks });
    await removeEmptyAncestors(targetDir, file, { followDirectoryLinks });
    console.log(`  Pruned orphaned file (no recorded hash; git shows it ${evidence.detail}): ${file}`);
    return "pruned";
  }
  if (!(await fileMatchesHash(filePath, recordedHash))) {
    console.log(`  ! Orphaned but edited since install — not pruning: ${file}`);
    return "reported";
  }
  await removeWithin(targetDir, file, { followDirectoryLinks });
  // A component's files often sit in a directory of their own
  // (.agents/skills/<id>/SKILL.md); leaving 41 empty directories behind is
  // not "pruned".
  await removeEmptyAncestors(targetDir, file, { followDirectoryLinks });
  console.log(`  Pruned orphaned file: ${file}`);
  return "pruned";
}

/**
 * Whether a retired user-owned component's file is the operator's to keep:
 * on disk, and either edited since Arcane wrote it or never hashed by Arcane
 * (pre-dates ARC-038, or Arcane kept the operator's own copy at install).
 * Such a file leaves the manifest instead of being reported as an orphan on
 * every run -- the orphan path protects files Arcane owns, and a
 * `skipExisting` file was the operator's from the moment it was written
 * (#328). An untouched copy is not released: it is still the scaffold exactly
 * as shipped, and `--prune` is the right way to remove it. A path that
 * escapes the target directory is never read; resolveOrphan refuses it.
 */
async function isReleasableUserOwnedFile(
  targetDir: string,
  file: string,
  recordedHash: string | undefined,
): Promise<boolean> {
  try {
    validateTargetPath(targetDir, file);
  } catch {
    return false;
  }
  const filePath = join(targetDir, file);
  if (!(await fileExists(filePath))) return false;
  if (recordedHash === undefined) return true;
  return !(await fileMatchesHash(filePath, recordedHash));
}

/**
 * An orphan that is still ON DISK stays in the manifest, with whatever hash
 * was recorded for it. The manifest records what Arcane put in this
 * repository, and the file is still there: dropping the entry would untrack a
 * file Arcane wrote, which `spell uninstall` then leaks (the hazard the
 * preserveExisting branch names), would overwrite an operator's edit without a
 * word if the component is ever re-adopted, and would make the remedy `update`
 * prints a lie -- a report-only run that forgot its own orphans leaves
 * `spell update --prune` with nothing to find. Reported every run until it is
 * pruned or removed by hand; dropped as soon as it is ("pruned"/"not-found").
 */
async function retainReportedOrphan(
  targetDir: string,
  file: string,
  recordedHash: string | undefined,
  into: InstalledComponent,
): Promise<void> {
  try {
    validateTargetPath(targetDir, file);
  } catch {
    // Escaping path: refused and reported by resolveOrphan, and deliberately
    // dropped from the manifest -- it is not a file Arcane could have written.
    return;
  }
  if (!(await fileExists(join(targetDir, file)))) return;

  if (!into.files.includes(file)) into.files.push(file);
  if (recordedHash !== undefined) {
    into.fileHashes ??= {};
    into.fileHashes[file] = recordedHash;
  }
}

/**
 * Tracked files that should be on disk but are not. Feeds the same-version
 * restore path in `runUpdate` (ARC-045 / CS-03): an operator who has ported a
 * customized client shim's edits into the canonical spell deletes the old
 * file and runs `spell update` to get the generated shim back -- at the
 * same version, since nothing else changed. Only files the current registry
 * still ships for that component count (anything else is an orphan, handled
 * by `resolveOrphan`). `initOnly` components never do -- `update` must not
 * create those at any version (EF-17) -- and neither do `skipExisting`
 * (user-owned) ones: a continuity file, `.mcp.json` or `journal/.gitkeep`
 * an operator deleted on purpose is backfilled only by a version change, as
 * it always was, not on every same-version run. A component the registry no
 * longer knows has nothing to restore from.
 */
/**
 * Spell components a repository is RE-ADOPTING: it previously opted out
 * (`spell_scope: "user"`, so their manifest entries were emptied and their
 * files pruned) and has now switched back. Their files are shipped by the
 * registry but neither tracked nor on disk, so without naming this case a
 * same-version `spell update` would answer "Already up to date." and the
 * repository would stay empty until the next release -- a rollback that
 * silently does nothing (ARC-045 decision 4 / CS-05).
 *
 * Deliberately narrow. It does NOT relax CS-03's rule that an untracked
 * registry file is neither created nor claimed on a same-version run: only
 * a spell component whose manifest entry lists zero files qualifies, which
 * is a state nothing but the opt-out produces.
 */
export function findReadoptedSpellComponents(
  components: InstalledComponent[],
  scope: InstallScope = "repo",
  spellScope: InstallScope = "repo",
): Set<string> {
  if (scope !== "repo" || spellScope !== "repo") return new Set();
  return new Set(
    components
      .filter((c) => SPELL_COMPONENT_NAMES.includes(c.name) && c.files.length === 0)
      .map((c) => c.name),
  );
}
export async function findMissingTrackedFiles(
  targetDir: string,
  components: InstalledComponent[],
  scope: InstallScope = "repo",
  spellScope: InstallScope = "repo",
  readopted: Set<string> = new Set(),
): Promise<string[]> {
  const missing: string[] = [];
  for (const installed of components) {
    let component: RegistryComponent;
    try {
      component = componentForSpellScope(
        componentForScope(getComponent(installed.name), scope),
        scope === "repo" ? spellScope : "repo",
      );
    } catch {
      continue;
    }
    if (component.initOnly || component.skipExisting) continue;
    const candidates = readopted.has(installed.name) ? component.files : installed.files;
    for (const file of candidates) {
      if (!component.files.includes(file)) continue;
      if (!(await fileExists(join(targetDir, file)))) missing.push(file);
    }
  }
  return missing;
}

/**
 * Tracked files the current registry no longer ships for their component --
 * the orphan candidates. Existence is deliberately not checked here: that is
 * `resolveOrphan`'s job, and this only has to answer whether a run has
 * anything to say at all.
 *
 * It exists because of the opt-out (ARC-045 decision 4 / CS-05). A
 * repository that sets `spell_scope: "user"` without a version change would
 * otherwise meet the `Already up to date.` short-circuit below -- nothing
 * missing, nothing to write -- and its now-unmanaged spell files would go
 * unmentioned until the next release. The opt-out has to be visible on the
 * very next `spell update`, which is the command an operator runs after
 * editing the field.
 */
export function findUnmanagedTrackedFiles(
  components: InstalledComponent[],
  scope: InstallScope = "repo",
  spellScope: InstallScope = "repo",
): string[] {
  const unmanaged: string[] = [];
  for (const installed of components) {
    let component: RegistryComponent;
    try {
      component = componentForSpellScope(
        componentForScope(getComponent(installed.name), scope),
        scope === "repo" ? spellScope : "repo",
      );
    } catch {
      // Component gone from the registry entirely: every file it tracked is
      // an orphan, and the main loop already reports that case by itself.
      unmanaged.push(...installed.files);
      continue;
    }
    const shipped = new Set(component.files);
    for (const file of installed.files) {
      if (!shipped.has(file)) unmanaged.push(file);
    }
  }
  return unmanaged;
}
export async function runUpdate(
  options: SpellUpdateOptions,
  targetDir: string,
  assetsDir: string,
  packageVersion: string,
): Promise<void> {
  // Read existing manifest
  let manifest: ArcaneManifest;
  try {
    manifest = await readManifest(targetDir);
  } catch (err) {
    if (err instanceof ManifestNotFoundError) {
      console.error(
        `Not initialized. Run "spell init${options.user ? " --user" : ""}" first before updating.`,
      );
      process.exit(1);
      return; // guard: process.exit is mocked in tests
    }
    throw err;
  }
  // PRD D-09: re-home files that moved component before anything below
  // (up-to-date check, orphan sweep) reads the old entry as their owner.
  const movedFilesPresent = new Set<string>();
  for (const move of COMPONENT_FILE_MOVES) {
    for (const file of move.files) {
      if (await fileExists(join(targetDir, file))) movedFilesPresent.add(file);
    }
  }
  manifest = {
    ...manifest,
    components: moveComponentFiles(manifest.components, (f) => movedFilesPresent.has(f)),
  };

  // ARC-045 decision 3 / CS-04: the user tier at ~/.arcane is not a
  // repository -- its merge baseline is the recorded hash plus the published
  // vendor file, so the git checks below do not apply; and its client shims
  // live outside the store and are reconciled after the store itself (see
  // the fan-out calls below). Everything else in this command runs unchanged
  // over the store through componentForScope.
  const resolvedScope = resolveInstallScope(targetDir, manifest.scope, options.user);
  if (resolvedScope.misplacedUserManifest) {
    console.error(misplacedUserManifestMessage(targetDir));
    process.exit(1);
    return;
  }
  const scope: InstallScope = resolvedScope.scope;

  // ARC-052 / D-07: newly available components are a repository question.
  if (options.addNew && scope !== "repo") {
    console.error(
      "\n  ✗ --add-new offers the components a repository's profile gained; the user tier has no profile. Run it without --user, inside a repository.\n",
    );
    process.exit(1);
    return;
  }

  // PRD D-02: validated and conflict-checked before anything is written, so a
  // refused flag (including any attempt to loosen push_policy) changes nothing.
  let flagPatch: Partial<ArcaneManifest> = {};
  if (hasManifestFlags(options.manifestFlags)) {
    if (scope !== "repo") {
      console.error(
        "\n  ✗ The manifest-question flags describe a repository; the user tier has none of those fields.\n",
      );
      process.exit(1);
      return;
    }
    try {
      flagPatch = resolveManifestFlags(options.manifestFlags, manifest, join(targetDir, ".arcane.json"));
    } catch (err) {
      if (!(err instanceof ManifestFlagError)) throw err;
      console.error(`\n  ✗ ${err.message}\n`);
      process.exit(1);
      return;
    }
  }
  const answered: ArcaneManifest = { ...manifest, ...flagPatch };
  // ARC-045 decision 4 / CS-05: where THIS repository takes its spells
  // from. Absent means "repo", so every manifest written before 1.2.0
  // behaves exactly as it did. Meaningless for the store itself, which is
  // the thing being pointed at -- hence the scope === "repo" guards below.
  const spellScope: InstallScope = effectiveSpellScope(manifest);
  // Components this repository is re-adopting after opting back in; see
  // findReadoptedSpellComponents. Empty in every other case.
  const readopted = findReadoptedSpellComponents(manifest.components, scope, spellScope);
  const homeDir = dirname(targetDir);
  // #359: a repository that takes its spells from a user tier this machine
  // does not have is not updated. The warning this used to print let the run
  // succeed, and that success is what left consumers with a routing block
  // naming spells that resolve to nothing. A dry run refuses too.
  const tierGate = await missingTierWarning(scope, spellScope);
  if (tierGate.length > 0) {
    for (const line of tierGate) console.error(line);
    console.error(
      "  ✗ Update refused: nothing was written. Install the tier or change spell_scope, then run `spell update` again.",
    );
    process.exit(1);
    return;
  }

  if (scope === "repo") {
    console.warn(
      `WARNING: Arcane v${packageVersion} update safety notice: commit your work before updating.`,
    );
    console.warn(
      "Updates can replace managed files. A clean committed baseline is required for recovery.",
    );

    const gitState = await inspectGitRepository(targetDir);
    if (gitState.status === "not-repository") {
      console.error(
        "Update refused: this directory is not a Git repository or Git is unavailable.",
      );
      process.exit(1);
      return;
    }
    if (gitState.status === "no-commits") {
      console.error(
        "Update refused: this repository has no commits. Commit the current baseline before updating.",
      );
      process.exit(1);
      return;
    }
    if (gitState.uncommittedChanges > 0) {
      console.error(
        `Update refused: this repository has ${gitState.uncommittedChanges} uncommitted change${gitState.uncommittedChanges === 1 ? "" : "s"}. Commit or otherwise clean the working tree before updating.`,
      );
      process.exit(1);
      return;
    }
  }

  // #357: the paths the index tracks as symlinks, read once. Every managed
  // write below turns such a path into a regular file and reports it. A
  // repository only: the user tier's store is a plain directory.
  const linkTracked: ReadonlySet<string> =
    scope === "repo" ? await listSymlinkTrackedPaths(targetDir) : new Set<string>();
  const conversions: SymlinkConversion[] = [];
  // A directory link that leaves the target refuses the path in a repository
  // and is followed in the user tier's store, whose links only the operator
  // can make (TODO.md, decided 2026-10-22).
  const followDirectoryLinks = scope === "user";

  // TODO.md, decided 2026-10-22: every path this run may write is checked by
  // real path before any is written. A directory that a symlink or junction
  // takes outside the target directory refuses the whole run, each link named
  // once, and a dry run refuses too; the per-write check in copier.ts is the
  // backstop. A version change is refused here, before anything is asked; a
  // same-version restore just before it is announced; an up-to-date run,
  // which writes nothing, is not refused.
  const linkedEscapes =
    followDirectoryLinks || manifest.components.length === 0
      ? []
      : findLinkedEscapes(targetDir, await plannedUpdateWrites(manifest.components, scope, spellScope, assetsDir));
  const refusedForLinks = (): boolean => {
    if (linkedEscapes.length === 0) return false;
    for (const line of describeLinkedEscapes(targetDir, linkedEscapes)) console.error(line);
    console.error(
      "  ✗ Update refused: nothing was written. Arcane writes and deletes managed files only inside its " +
        "target directory: replace each link named above with a directory, then run `spell update` again.",
    );
    process.exit(1);
    return true;
  };
  if (manifest.version !== packageVersion && refusedForLinks()) return;

  // PRD D-15, computed before anything is written. Retirements read the
  // manifest as it was, before migration renames a legacy entry away. The
  // newly-available list is repository-only: `spell add` has no --user.
  const registryChanges: RegistryChanges = {
    retired: findTrackedRetirements(manifest.components),
    ...(scope === "repo"
      ? {
        profile: manifest.profile,
        newlyAvailable: await findNewlyAvailable(
          targetDir,
          manifest.profile,
          migrateLegacyComponents(manifest.components).components,
          spellScope,
        ),
        missingRequires: findMissingRequires(manifest.components, manifest.profile),
      }
      : {}),
  };
  // ARC-052: beyond refreshing what is installed, `update` installs the
  // `requires` prerequisites of installed components, and the newly available
  // components the operator opted into (R-293b). The plan is made once, from
  // the disk, before anything is written: the dry run prints it and the real
  // run executes it. What is installed leaves the lists printed below.
  let installPlan: UpdateInstallPlan = { items: [], leftAlone: [] };
  if (scope === "repo" && manifest.components.length > 0) {
    const missingRequires = registryChanges.missingRequires ?? [];
    const selectedNew = await selectNewComponents(
      offerableNewComponents(registryChanges.newlyAvailable ?? [], missingRequires),
      { addNew: Boolean(options.addNew), interactive: Boolean(process.stdin.isTTY), dryRun: Boolean(options.dryRun) },
    );
    installPlan = await planUpdateInstalls({ targetDir, assetsDir, spellScope, missingRequires, selectedNew });
    const installing = new Set(installPlan.items.map((i) => i.plan.component.name));
    registryChanges.installedByUpdate = installing.size > 0;
    registryChanges.addNewUsed = Boolean(options.addNew);
    registryChanges.newlyAvailable = (registryChanges.newlyAvailable ?? []).filter((c) => !installing.has(c.name));
    registryChanges.missingRequires = missingRequires
      .filter((m) => !installing.has(m.name))
      .map((m) => ({ ...m, leftAloneReason: installPlan.leftAlone.find((l) => l.name === m.name)?.reason }));
  }
  const printRegistryChanges = (): void => {
    for (const line of formatRegistryChanges(registryChanges)) console.log(line);
  };
  const applyInstalls = async (): Promise<InstalledComponent[]> => {
    const declined = installPlan.leftAlone.filter((l) => l.kind === "new");
    if (installPlan.items.length === 0 && declined.length === 0) return [];
    console.log(options.dryRun ? "\n[dry-run] Components this update would install (ARC-052):" : "\nComponents installed by this update (ARC-052):");
    for (const l of declined) console.log(`  ! Not installed: ${l.name} — ${l.reason}`);
    if (options.dryRun) {
      for (const line of describeInstallPlan(installPlan)) console.log(line);
      return [];
    }
    const { installed, lines } = await executeUpdateInstalls(installPlan, targetDir, packageVersion, {
      linkTracked,
      conversions,
    });
    for (const line of lines) console.log(line);
    return installed;
  };

  // Already up to date -- unless a tracked file has gone missing, in which
  // case a same-version run restores exactly that and nothing else (the
  // ARC-045 / CS-03 remedy path; see findMissingTrackedFiles).
  let sameVersionRestore = false;
  if (manifest.version === packageVersion && manifest.components.length > 0) {
    const missing = await findMissingTrackedFiles(targetDir, manifest.components, scope, spellScope, readopted);
    const unmanaged = findUnmanagedTrackedFiles(manifest.components, scope, spellScope);
    if (missing.length === 0 && unmanaged.length === 0) {
      console.log(installPlan.items.length === 0 ? "Already up to date." : "Installed components are at the current version.");
      const newlyInstalled = await applyInstalls();
      // Still surfaced here: a component the operator has not added yet is
      // news on every run, not only on the run that changed the version.
      printRegistryChanges();
      // Flags still record their answers on a current install: a harness
      // finishing setup is not upgrading anything.
      if (scope === "repo" && (Object.keys(flagPatch).length > 0 || newlyInstalled.length > 0)) {
        if (!options.dryRun) {
          await writeManifest(targetDir, { ...answered, components: [...answered.components, ...newlyInstalled] });
        }
        if (Object.keys(flagPatch).length > 0) reportFlagPatch(flagPatch, manifest, answered, options.dryRun);
      }
      // The user tier's client files can go missing (or a renderer can
      // change) with the store itself intact -- reconcile them on every
      // same-version run too. A no-op when nothing changed.
      if (scope === "user") {
        const fanout = await syncUserTierFanout({
          ownedClients: SPELL_FANOUT_CLIENTS,
          homeDir,
          storeRoot: targetDir,
          spellIds: spellIdsInStore(manifest.components),
          previous: manifest.fanout,
          dryRun: options.dryRun,
          fallbackDir: assetsDir,
        });
        for (const line of describeFanoutOutcomes(fanout.outcomes, options.dryRun)) console.log(`  ${line}`);
        const scopePatch = defaultScopePatch(options, manifest);
        if (
          !options.dryRun
          && (JSON.stringify(fanout.record) !== JSON.stringify(manifest.fanout ?? {})
            || scopePatch !== undefined)
        ) {
          await writeManifest(targetDir, { ...manifest, ...scopePatch, fanout: fanout.record }, { followLinks: scope === "user" });
        }
      }
      return;
    }
    if (refusedForLinks()) return;
    sameVersionRestore = true;
    const prefix = options.dryRun ? "[dry-run] " : "";
    if (missing.length > 0) {
      console.log(
        `${prefix}Already at v${packageVersion}, but ${missing.length} tracked file${missing.length === 1 ? " is" : "s are"} missing — restoring.`,
      );
    } else {
      console.log(
        `${prefix}Already at v${packageVersion}, but ${unmanaged.length} tracked file${unmanaged.length === 1 ? " is" : "s are"} no longer managed here — reviewing.`,
      );
    }
  }

  if (manifest.components.length === 0) {
    console.log("No components installed. Nothing to update.");
    if (scope === "repo" && Object.keys(flagPatch).length > 0) {
      if (!options.dryRun) await writeManifest(targetDir, answered);
      reportFlagPatch(flagPatch, manifest, answered, options.dryRun);
    }
    return;
  }

  const changedFiles = new Set<string>();
  const unchangedFiles = new Set<string>();
  const recordComparison = (file: string, changed: boolean) => {
    if (changed) {
      changedFiles.add(file);
      unchangedFiles.delete(file);
    } else if (!changedFiles.has(file)) {
      unchangedFiles.add(file);
    }
  };
  const differsFromDisk = async (file: string, next: Buffer | string): Promise<boolean> => {
    const target = join(targetDir, file);
    if (!(await fileExists(target))) return true;
    return !(await readFile(target)).equals(Buffer.isBuffer(next) ? next : Buffer.from(next));
  };
  const updatedComponents: InstalledComponent[] = [];
  // ARC-038 decision 1: files whose merge produced genuine conflict markers,
  // collected across every component so the operator gets one summary at the
  // end rather than a per-file interruption -- the update still completes
  // for every other file either way.
  const conflictedFiles: string[] = [];
  // ARC-045 / CS-03: generated client shims the operator had edited, kept
  // untouched rather than merged -- see the per-file branch below.
  const customizedShims: string[] = [];
  // TODO.md T10: files tracked before this update that no longer belong to
  // any current component, reported always and deleted only with --prune
  // (and only when untouched -- see resolveOrphan).
  const orphanReport: Array<{ file: string; status: OrphanStatus }> = [];
  // Collected during the component loop, resolved in one sweep after it.
  // The decision cannot be made per component: `updatedFiles` below is
  // per-component, so a file another component still ships looks orphaned
  // from here. Only the union of every component's claims answers the actual
  // question -- "is this file part of any current component?" -- and getting
  // that wrong means deleting a live file under --prune.
  const orphanCandidates: Array<{
    owner: string;
    file: string;
    recordedHash: string | undefined;
  }> = [];

  const { components: componentsToUpdate, inherited } =
    migrateLegacyComponents(manifest.components);

  // Files a legacy component wrote, whose entry has just been expanded away.
  // They belong to no component now by construction, so they enter the sweep
  // as candidates like any other unclaimed file.
  if (inherited.carrier !== null) {
    for (const file of inherited.files) {
      orphanCandidates.push({
        owner: inherited.carrier,
        file,
        recordedHash: inherited.fileHashes[file],
      });
    }
  }

  for (const installed of componentsToUpdate) {
    // Look up the current registry definition (source of truth for file paths)
    let component;
    try {
      // ARC-045 decision 4 / CS-05: in a repository that takes its spells
      // from the user tier, every spells-* component installs nothing -- and
      // the files it installed before opting out fall through to the orphan
      // path below, which reports them always and deletes them only under
      // --prune, only while their recorded hash still holds.
      component = componentForSpellScope(
        componentForScope(getComponent(installed.name), scope),
        scope === "repo" ? spellScope : "repo",
      );
    } catch (err) {
      if (err instanceof ComponentNotFoundError) {
        // Component removed from registry entirely -- every file it used to
        // track is now orphaned, not just individually dropped ones. Report
        // even during dry-run (that's the point of a preview); only the
        // actual deletion is dry-run-gated, inside resolveOrphan's `prune`.
        console.log(`  ! ${installed.name} not in registry — skipping.`);
        // A retired user-owned component (#328): an edited or never-hashed
        // file is the operator's and leaves the manifest; only an untouched
        // copy stays on the orphan path. See isReleasableUserOwnedFile.
        const userOwned = REGISTRY_RETIREMENTS.some(
          (r) => r.kind === "component" && r.name === installed.name && r.userOwned === true,
        );
        const stillTracked: string[] = [];
        for (const file of installed.files) {
          const recordedHash = installed.fileHashes?.[file];
          if (userOwned && (await isReleasableUserOwnedFile(targetDir, file, recordedHash))) {
            console.log(
              `  ${options.dryRun ? "[dry-run] Would release" : "Released"}: ${file} — yours (edited since Arcane wrote it, or never written by Arcane), no longer tracked. Delete it yourself if you do not want it.`,
            );
            continue;
          }
          const status = await resolveOrphan(
            targetDir,
            file,
            recordedHash,
            Boolean(options.prune) && !options.dryRun,
            followDirectoryLinks,
          );
          orphanReport.push({ file, status });
          if (status === "reported") stillTracked.push(file);
        }
        if (userOwned && !options.dryRun) {
          // Released, pruned or gone: nothing left for a later run to retry.
          if (stillTracked.length === 0) continue;
          const fileHashes: Record<string, string> = {};
          for (const file of stillTracked) {
            const hash = installed.fileHashes?.[file];
            if (hash !== undefined) fileHashes[file] = hash;
          }
          updatedComponents.push({ ...installed, files: stillTracked, fileHashes });
          continue;
        }
        // Drop the manifest entry once every file it tracked is gone or was
        // never there; otherwise keep it so a future update can retry
        // pruning what --prune (or a hash mismatch) left behind.
        if (
          options.prune &&
          !options.dryRun &&
          installed.files.every((f) => orphanReport.find((o) => o.file === f)?.status !== "reported")
        ) {
          continue;
        }
        // Keep only the files still on the orphan path: a file this run pruned,
        // or found gone, must not stay listed as if Arcane still tracked it
        // (#358; the user-owned branch above already does this).
        const keptHashes: Record<string, string> = {};
        for (const file of stillTracked) {
          const hash = installed.fileHashes?.[file];
          if (hash !== undefined) keptHashes[file] = hash;
        }
        updatedComponents.push({
          ...installed,
          files: stillTracked,
          ...(installed.fileHashes ? { fileHashes: keptHashes } : {}),
        });
        continue;
      }
      throw err;
    }

    // Copy files using current registry paths (handles path changes between versions)
    const updatedFiles: string[] = [];
    const fileHashes: Record<string, string> = {};
    for (const file of component.files) {
      const srcPath = join(assetsDir, component.sourceOverrides?.[file] ?? file);
      const targetExists = await fileExists(join(targetDir, file));
      const preserveExisting =
        Boolean(component.skipExisting) && (targetExists || (await isLink(join(targetDir, file))));
      const recordedHash = installed.fileHashes?.[file];

      // initOnly: update never creates these. Their appearance alone changes
      // how Git treats the whole repository, so adding one mid-life is the
      // operator's call, not a side effect of a version upgrade (EF-17). That
      // holds even for a `requires` prerequisite: update installs nothing on
      // its own except the prerequisites of installed components, and never an
      // initOnly one (ARC-052).
      if (component.initOnly && !targetExists) {
        console.log(
          `  ! Missing: ${file} — not added automatically, because doing so would change how Git treats existing files. Run "spell add ${component.name}" if you want it.`,
        );
        continue;
      }

      // Same-version restore (see the up-to-date check above): only a file
      // that is tracked, absent, and shipped by a non-user-owned component
      // falls through to be written -- exactly the set the gate counted.
      // Everything else keeps its recorded state: a present file is not
      // re-hashed or merged, an untracked registry file is neither created
      // nor claimed, and a user-owned (skipExisting) file is left to the
      // version-change backfill it always had.
      if (sameVersionRestore) {
        const tracked = installed.files.includes(file) || readopted.has(installed.name);
        const restorable = tracked && !targetExists && !component.skipExisting;
        if (!restorable) {
          if (tracked) {
            updatedFiles.push(file);
            if (recordedHash !== undefined) fileHashes[file] = recordedHash;
          }
          continue;
        }
      }

      // #357: a symlinked path (a link in the working tree, or an index entry
      // of mode 120000) or a client shim whose whole body is a link target is
      // a broken client file, not an operator's edit. Its content differs
      // from the recorded hash by construction, so without this it would be
      // kept as "customized" or merged, and the link would survive the update.
      // It falls through to the rewrite below instead.
      const linkShape = targetExists
        ? await managedPathLinkShape(targetDir, file, linkTracked, isClientShimPath(file))
        : null;

      // ARC-038 decision 1: on-disk content that no longer matches what
      // Arcane last wrote means the operator edited this file, and that edit
      // must never be silently discarded.
      const editedByOperator =
        recordedHash !== undefined &&
        targetExists &&
        !preserveExisting &&
        linkShape === null &&
        !(await fileMatchesHash(join(targetDir, file), recordedHash));

      if (preserveExisting) {
        // skipExisting keeps its pre-ARC-038 whole-file behavior unchanged --
        // never rewritten, no merge machinery (ARC-038 decision 1). The hash of
        // what Arcane wrote is carried forward: without it `spell uninstall`
        // cannot tell an untouched project document from a filled-in one.
        if (recordedHash !== undefined) fileHashes[file] = recordedHash;
        console.log(`  ${options.dryRun ? "[dry-run] Would preserve" : "Preserved"}: ${file}`);
      } else if (editedByOperator && isClientShimPath(file)) {
        // ARC-045 decision 2 / CS-03: a generated client shim (Copilot
        // prompt, Claude command, Codex skill) carries no authored prose, so
        // there is nothing an operator's edit could be merged INTO. A
        // three-way merge here either reports success while leaving the edit
        // dangling under the new shim, or writes conflict markers over a body
        // that is gone -- both observed live against a real consumer fixture
        // (2026-09-09, features/codex-support/architecture.md). Keep the
        // operator's file byte-untouched, name it, and carry the previously
        // recorded hash forward: recording the edited content would make the
        // next update read the file as untouched and overwrite it; recording
        // nothing would drop it into the pre-ARC-038 overwrite path. The
        // canonical spell is written beside it as an ordinary new file, so the
        // spell keeps working in every client meanwhile.
        customizedShims.push(file);
        fileHashes[file] = recordedHash!;
        console.log(
          `  ${options.dryRun ? "[dry-run] Would keep" : "Kept"} customized (not merged): ${file}`,
        );
      } else if (options.dryRun) {
        if (editedByOperator) {
          const oldVendorContent = await fetchPublishedFile(
            installed.installedVersion, component.sourceOverrides?.[file] ?? file,
          );
          if (oldVendorContent !== undefined) {
            console.log(`  [dry-run] Would merge edits into: ${file}`);
            const currentContent = await readFile(join(targetDir, file), "utf-8");
            const newContent = await readFile(srcPath, "utf-8");
            recordComparison(file, await differsFromDisk(file, merge3(oldVendorContent, currentContent, newContent).content));
          } else {
            console.log(`  ! Could not fetch the previously published version of ${file}; it would be left untouched.`);
          }
        } else {
          console.log(
            `  [dry-run] Would ${linkShape !== null ? "convert to a regular file (it is a symlink, or a link written out as text)" : sameVersionRestore ? "restore missing" : "update"}: ${file}`,
          );
          recordComparison(file, linkShape !== null || await differsFromDisk(file, await readFile(srcPath)));
        }
      } else {
        let handled = false;
        let wroteFile = false;
        const beforeContent = targetExists && linkShape === null ? await readFile(join(targetDir, file)) : null;

        if (editedByOperator) {
          // Fetch by the ASSET path: the published tarball holds the source
          // (`docs-baseline/gitignore`, `.arcane/spells/<id>.md`), not the
          // installed name a sourceOverrides component or the user tier's
          // store gives it.
          const oldVendorContent = await fetchPublishedFile(
            installed.installedVersion,
            component.sourceOverrides?.[file] ?? file,
          );
          if (oldVendorContent === undefined) {
            console.log(
              `  ! Could not fetch the previously published version of ${file} to merge your edits — left your version untouched. Update it manually if you want the latest.`,
            );
            // Untouched means still edited: keep the recorded hash so the
            // next update recognizes the edit again instead of reading the
            // file as Arcane-written and overwriting it.
            fileHashes[file] = recordedHash!;
            handled = true;
          } else {
            const [currentContent, newContent] = await Promise.all([
              readFile(join(targetDir, file), "utf-8"),
              readFile(srcPath, "utf-8"),
            ]);
            const result = merge3(oldVendorContent, currentContent, newContent);
            await writeManagedFile(targetDir, file, result.content, { linkTracked, conversions, followDirectoryLinks });
            wroteFile = true;
            // Record the VENDOR content's hash, not the merged file's. The
            // recorded hash means "what a clean install of this version
            // wrote"; recording the merged content made the next update read
            // the file as untouched and overwrite it, so an operator's edit
            // survived exactly one update (observed live 2026-09-09, variant D
            // in features/codex-support/architecture.md).
            fileHashes[file] = await hashFile(srcPath);
            if (result.hasConflict) {
              conflictedFiles.push(file);
              console.log(`  ⚠ Merge conflict in ${file} — resolve the <<<<<<< markers before committing.`);
            } else {
              console.log(`  Merged your edits into: ${file}`);
            }
            handled = true;
          }
        }

        if (!handled) {
          wroteFile = true;
          fileHashes[file] = await copyFile(srcPath, targetDir, file, {
            force: true,
            linkTracked,
            conversions,
            followDirectoryLinks,
          });
          // copyFile records the two link shapes it replaces; a link written
          // out as text is an ordinary file to it, so it is recorded here.
          if (linkShape === "path-body") conversions.push({ file, shape: "path-body" });
          if (sameVersionRestore) console.log(`  Restored missing: ${file}`);
        }
        if (wroteFile) {
          const afterContent = await readFile(join(targetDir, file));
          recordComparison(file, beforeContent === null || !beforeContent.equals(afterContent));
        }
      }

      // Only record a preserved file if Arcane installed it in the first
      // place. Recording one it merely declined to overwrite would claim
      // ownership of an operator-authored file, and `spell uninstall` deletes
      // everything the manifest lists -- so an operator's own .gitignore or
      // DECISIONS.md would be destroyed by an uninstall that never wrote it.
      // A file Arcane DID write must stay recorded, or uninstall leaks it.
      if (!preserveExisting || installed.files.includes(file)) {
        updatedFiles.push(file);
      }
    }
    // Also copy directories
    for (const dir of component.directories ?? []) {
      const srcDirPath = join(assetsDir, dir);
      const directoryFiles = await listDirectoryFiles(srcDirPath, dir);
      for (const file of directoryFiles) {
        const linkShape = await managedPathLinkShape(targetDir, file, linkTracked, isClientShimPath(file));
        recordComparison(file, linkShape !== null || await differsFromDisk(file, await readFile(join(assetsDir, file))));
      }
      if (options.dryRun) {
        console.log(`  [dry-run] Would update directory: ${dir}/`);
      } else {
        // Directory-tracked files are always freshly generated content
        // (agent rosters, etc.), never hand-edited in place -- unconditional
        // overwrite, same as before ARC-038, is still correct here.
        const copied = await copyDirectory(srcDirPath, targetDir, dir, {
          force: true,
          linkTracked,
          conversions,
          followDirectoryLinks,
        });
        for (const { path: copiedPath, hash } of copied) {
          updatedFiles.push(copiedPath);
          fileHashes[copiedPath] = hash;
        }
      }
    }

    // TODO.md T10: a file this component tracked before this update but no
    // longer does (dropped from the registry's current file/directory list)
    // is orphaned -- still on disk, no longer represented in the manifest
    // this update is about to write.
    for (const file of installed.files) {
      if (updatedFiles.includes(file)) continue;
      orphanCandidates.push({
        owner: installed.name,
        file,
        recordedHash: installed.fileHashes?.[file],
      });
    }

    updatedComponents.push({
      ...installed,
      files: updatedFiles,
      installedVersion: packageVersion,
      fileHashes,
    });
  }

  updatedComponents.push(...(await applyInstalls()));

  // One sweep, once every component has declared what it claims. A candidate
  // some other component still ships is not an orphan at all -- the check a
  // per-component loop structurally cannot make, and getting it wrong means
  // deleting a live file under --prune.
  const claimed = new Set(updatedComponents.flatMap((c) => c.files));
  const resolvedOrphans = new Set<string>();

  for (const { owner, file, recordedHash } of orphanCandidates) {
    if (claimed.has(file) || resolvedOrphans.has(file)) continue;
    resolvedOrphans.add(file);

    const status = await resolveOrphan(
      targetDir,
      file,
      recordedHash,
      Boolean(options.prune) && !options.dryRun,
      followDirectoryLinks,
    );
    orphanReport.push({ file, status });
    if (status !== "reported") continue;

    let into = updatedComponents.find((c) => c.name === owner);
    if (!into) {
      // The owner's entry was dropped (gone from the registry, fully pruned),
      // but this file is still on disk, so it still needs somewhere to live.
      into = { name: owner, files: [], installedVersion: packageVersion, fileHashes: {} };
      updatedComponents.push(into);
    }
    await retainReportedOrphan(targetDir, file, recordedHash, into);
  }

  // TODO.md T10: report orphans -- files tracked before this update but no
  // longer part of any current component -- in both dry-run and real runs.
  // Only files still present matter; anything already gone needs no action.
  const orphansToReport = orphanReport.filter((o) => o.status !== "not-found");
  if (orphansToReport.length > 0) {
    const verb = options.dryRun ? "[dry-run] Found" : "Found";
    console.log(
      `\n${verb} ${orphansToReport.length} orphaned file(s) (tracked before this update, no longer part of any current component):`,
    );
    for (const { file, status } of orphansToReport) {
      const marker = status === "pruned" ? "pruned" : options.prune ? "kept (see reason above)" : "not removed";
      console.log(`    ${file} — ${marker}`);
    }
    if (scope === "repo" && spellScope === "user") {
      console.log(
        '  This repository takes its spells from the user tier (spell_scope: "user"), so the files above are no longer managed here — every client reads ~/.arcane instead.',
      );
    }
    if (!options.prune) {
      console.log("  Run `spell update --prune` to remove the ones that are safe to delete.");
    }
  }

  // #357: every managed path that was a symlink and is a regular file now.
  if (conversions.length > 0) {
    console.log(`\n  Converted ${conversions.length} symlinked managed file(s) to regular files (#357):`);
    const describe: Record<SymlinkConversion["shape"], string> = {
      "index-symlink": "the index tracked it as a symlink (mode 120000); rewritten and staged as a regular file",
      symlink: "was a symlink in the working tree; now a regular file (stage the typechange with git add)",
      "path-body": "its body was only a link target, a symlink written out as text; rewritten as a real file",
    };
    for (const c of conversions) console.log(`    ${c.file} — ${describe[c.shape]}`);
    if (conversions.some((c) => c.shape === "index-symlink")) {
      console.log(
        "  Commit the staged typechange, or every other checkout keeps reading a link whose target is the file's own text.",
      );
    }
  }

  printRegistryChanges();

  // ARC-045 / CS-03: one summary for every customized client shim, in both
  // dry-run and real runs, with the remedy spelled out once.
  if (customizedShims.length > 0) {
    const verb = options.dryRun ? "[dry-run] Would keep" : "Kept";
    console.log(
      `\n! ${verb} ${customizedShims.length} customized client file(s) untouched (ARC-045): an edited Copilot prompt, Claude command or Codex skill is never merged into the new generated shim, because a shim carries no prose of its own to merge into.\n` +
        customizedShims.map((f) => `    ${f}`).join("\n") +
        `\n  Each keeps working in its client as-is. To converge: move your edits into the canonical spell (.arcane/spells/<id>.md — later updates merge edits there), delete the customized file, commit, and run \`spell update\` again — it restores the generated shim at the current version.`,
    );
  }

  // ARC-045 decision 3 / CS-04: with the store current, reconcile the client
  // files outside it -- a renderer change regenerates every shim, a dropped
  // spell's shims are pruned, a missing one comes back, and an edited or
  // foreign file is left alone and named. Dry-run reports the same decisions.
  let fanoutRecord: Record<string, string> | undefined;
  if (scope === "user") {
    const fanout = await syncUserTierFanout({
      ownedClients: SPELL_FANOUT_CLIENTS,
      homeDir,
      storeRoot: targetDir,
      spellIds: spellIdsInStore(updatedComponents),
      previous: manifest.fanout,
      dryRun: options.dryRun,
      // A dry run has restored nothing yet, so a missing store spell renders
      // from the vendor asset the real run would write (review finding F1).
      fallbackDir: assetsDir,
    });
    const lines = describeFanoutOutcomes(fanout.outcomes, options.dryRun);
    if (lines.length > 0) console.log();
    for (const line of lines) console.log(`  ${line}`);
    fanoutRecord = fanout.record;
  }

  if (options.dryRun) {
    console.log(
      `\n[dry-run] Would change ${changedFiles.size} files, ${unchangedFiles.size} unchanged.`,
    );
    if (Object.keys(flagPatch).length > 0) reportFlagPatch(flagPatch, manifest, answered, true);
    const applicableRetrofits =
      scope === "repo" ? MANIFEST_RETROFITS.filter((r) => r.needsRetrofit(answered)) : [];
    if (applicableRetrofits.length > 0) {
      console.log(
        `[dry-run] Would ask ${applicableRetrofits.length} manifest retrofit question${applicableRetrofits.length === 1 ? "" : "s"}: ${applicableRetrofits.map((r) => r.field).join(", ")}.`,
      );
    }
    return;
  }

  // Retrofit wizard: ask about any manifest field this install predates
  // (e.g. `role`), once, before writing the updated manifest.
  //
  // Skipped without a TTY. These are interactive questions, and @inquirer
  // throws ExitPromptError on a closed stdin -- which would crash `update`
  // AFTER files were copied but BEFORE the manifest was written, leaving the
  // repo with new files and a stale recorded version. CI, piped input, and
  // scripted upgrades all land here. The fields stay unset and are asked on
  // the next interactive run, which is exactly how a scripted `init` already
  // behaves.
  //
  // Skipped entirely for the user tier: every retrofit field describes a
  // repository (hub role, tracking mode, subject root, sensitivity, push
  // policy), none of which the store has.
  // Flags (PRD D-02) are applied first, so a flagged question is answered
  // without a prompt, with or without a terminal.
  const interactive = Boolean(process.stdin.isTTY) && scope === "repo";
  const retrofitPatch = interactive ? await runManifestRetrofits(answered, targetDir) : {};
  if (!interactive && scope === "repo") {
    const pending = MANIFEST_RETROFITS.filter((r) => r.needsRetrofit(answered));
    if (pending.length > 0) {
      console.log(
        `  ! Skipped ${pending.length} manifest question${pending.length === 1 ? "" : "s"} (${pending
          .map((r) => r.field)
          .join(", ")}) — no interactive terminal. Run \`spell update\` from a terminal, or answer by flags:`,
      );
      for (const line of manifestFlagLine(answered) ?? []) console.log(`      ${line}`);
    }
  }

  // Update manifest with new version, refreshed component file paths, and
  // any retrofit answers (and, for the user tier, the reconciled fan-out).
  const updated: ArcaneManifest = {
    ...manifest,
    version: packageVersion,
    components: updatedComponents,
    ...flagPatch,
    ...retrofitPatch,
    ...(fanoutRecord !== undefined ? { fanout: fanoutRecord } : {}),
    ...defaultScopePatch(options, manifest),
  };
  await writeManifest(targetDir, updated, { followLinks: scope === "user" });

  console.log(
    `\n\u2713 ${changedFiles.size} files changed, ${unchangedFiles.size} unchanged.`,
  );

  if (Object.keys(flagPatch).length > 0) {
    reportFlagPatch(flagPatch, manifest, updated, false);
  } else if (updated.push_policy !== manifest.push_policy) {
    for (const line of pushPolicyNotice(updated.push_policy)) console.log(line);
  }

  // ARC-038 decision 1: the update completes regardless of conflicts -- a
  // conflicted file blocking every other file's update would be a worse
  // outcome than a clearly flagged conflict the operator resolves before
  // committing (this repository's own pre-commit/pre-push hooks, and any
  // CI the operator has, still catch an unresolved <<<<<<< marker before it
  // reaches main).
  if (conflictedFiles.length > 0) {
    console.log(
      `\n\u26a0 ${conflictedFiles.length} file(s) have unresolved merge conflicts:\n` +
        conflictedFiles.map((f) => `    ${f}`).join("\n") +
        `\n  Search for "<<<<<<< yours" and resolve before committing.`,
    );
  }

  // If this update just turned the repo into a hub, offer to scaffold the
  // venture registry from whatever already exists under business_root.
  if (scope === "repo" && manifest.role !== "hub" && updated.role === "hub") {
    // `--role hub` reaches this without a terminal; the scaffold offer is a prompt.
    if (process.stdin.isTTY) {
      await offerRegistryScaffold(targetDir, updated.business_root ?? "ventures");
    } else {
      console.log(
        `  This repository is now a hub. Run \`spell update\` from a terminal to scaffold ${updated.business_root ?? "ventures"}/registry.json from existing venture folders.`,
      );
    }
  }
}
