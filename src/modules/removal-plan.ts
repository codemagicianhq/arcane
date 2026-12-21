/**
 * What `spell uninstall` may delete: ARC-038's rule for writes, applied to
 * deletes. A file goes only when it can be shown to be Arcane's and unchanged;
 * everything else is kept and named. Planning reads and never writes, so a dry
 * run and the real run cannot disagree.
 */

import type { Dirent } from "node:fs";
import { lstat, readdir } from "node:fs/promises";
import { join } from "node:path";
import { KEPT_AGENT_FILE_REASONS, type KeptAgentFileReason } from "./agent-generator.js";
import {
  fileMatchesHash,
  hashFile,
  validateRealTargetDirectory,
  validateRealTargetPath,
  validateTargetPath,
} from "./copier.js";
import { ComponentNotFoundError, REGISTRY_RETIREMENTS, getComponent } from "./registry.js";
import { componentForScope } from "./user-tier.js";
import type { InstallScope, InstalledComponent } from "../types.js";

export type KeptFileReason = KeptAgentFileReason | "not-a-file" | "definition" | "roster";

export const KEPT_FILE_REASONS: Readonly<Record<KeptFileReason, string>> = {
  ...KEPT_AGENT_FILE_REASONS,
  "not-a-file": "it is not a file",
  definition: "differs from the definition Arcane ships",
  roster: "your agent roster; Arcane keeps no record to compare it with",
};

export interface KeptFile {
  /** Path relative to the directory being uninstalled, forward slashes. */
  path: string;
  reason: KeptFileReason;
}

export interface RemovalPlan {
  remove: string[];
  keep: KeptFile[];
  /** Paths that may not be touched at all (they leave the target), with why. */
  refused: Array<{ path: string; error: unknown }>;
  /** Directories to remove if the removals leave them empty. */
  directories: string[];
}

export interface PlanOptions {
  /** The packaged assets; without them nothing can be compared with what Arcane ships. */
  assetsDir: string | undefined;
  /** The user tier, whose directory links only the operator can have made. */
  followDirectoryLinks?: boolean;
}

interface Provenance {
  /** Hashes recorded for the file when Arcane wrote it. */
  recorded: string[];
  /** The packaged file it is a copy of; absent when there is none. */
  source?: string;
  /** A project document or ignore file (`skipExisting`): only a record proves Arcane wrote it. */
  projectOwned?: boolean;
  /** An agent definition, so a changed one is named as such. */
  definition?: boolean;
}

function emptyPlan(): RemovalPlan {
  return { remove: [], keep: [], refused: [], directories: [] };
}

async function compareWithPackaged(file: string, source: string): Promise<"same" | "differs" | "none"> {
  let packaged: string;
  try {
    packaged = await hashFile(source);
  } catch {
    return "none"; // Arcane ships no such file (any more)
  }
  return (await hashFile(file)) === packaged ? "same" : "differs";
}

/** Whether the file may go, is already gone, or why it stays. */
async function classify(file: string, from: Provenance): Promise<"remove" | "gone" | KeptFileReason> {
  let stats;
  try {
    stats = await lstat(file);
  } catch (err) {
    const { code } = err as NodeJS.ErrnoException;
    if (code === "ENOENT" || code === "ENOTDIR") return "gone";
    throw err;
  }
  // A link is the project's own arrangement, whatever it points at.
  if (stats.isSymbolicLink()) return "link";
  if (!stats.isFile()) return "not-a-file";
  for (const hash of from.recorded) {
    if (await fileMatchesHash(file, hash)) return "remove";
  }
  const packaged =
    from.projectOwned || from.source === undefined ? "none" : await compareWithPackaged(file, from.source);
  if (packaged === "same") return "remove";
  if (from.recorded.length > 0) return "edited";
  return packaged === "differs" && from.definition ? "definition" : "unrecorded";
}

async function planFile(
  plan: RemovalPlan,
  targetDir: string,
  path: string,
  from: Provenance,
): Promise<void> {
  try {
    const outcome = await classify(join(targetDir, path), from);
    if (outcome === "remove") plan.remove.push(path);
    else if (outcome !== "gone") plan.keep.push({ path, reason: outcome });
  } catch (error) {
    plan.refused.push({ path, error });
  }
}

/** What a manifest entry's component says about its files. */
function componentFacts(
  name: string,
  scope: InstallScope,
): { sourceOverrides?: Record<string, string>; projectOwned: boolean } {
  try {
    const component = componentForScope(getComponent(name), scope);
    return { sourceOverrides: component.sourceOverrides, projectOwned: component.skipExisting === true };
  } catch (err) {
    if (!(err instanceof ComponentNotFoundError)) throw err;
    return {
      projectOwned: REGISTRY_RETIREMENTS.some(
        (r) => r.kind === "component" && r.name === name && r.userOwned === true,
      ),
    };
  }
}

/** The files `.arcane.json` lists under its components. */
export async function planListedRemoval(
  targetDir: string,
  components: InstalledComponent[],
  scope: InstallScope,
  options: PlanOptions,
): Promise<RemovalPlan> {
  const files = new Map<string, Provenance>();
  for (const component of components) {
    const { sourceOverrides, projectOwned } = componentFacts(component.name, scope);
    for (const file of component.files) {
      const entry = files.get(file) ?? { recorded: [] };
      const hash = component.fileHashes?.[file];
      if (hash !== undefined) entry.recorded.push(hash);
      if (projectOwned) entry.projectOwned = true;
      if (options.assetsDir !== undefined) {
        entry.source = join(options.assetsDir, sourceOverrides?.[file] ?? file);
      }
      files.set(file, entry);
    }
  }

  const plan = emptyPlan();
  for (const [file, from] of files) {
    // A manifest path is repository content: one that leaves the target is not even read.
    try {
      if (options.followDirectoryLinks) validateTargetPath(targetDir, file);
      else validateRealTargetPath(targetDir, file);
    } catch (error) {
      plan.refused.push({ path: file, error });
      continue;
    }
    await planFile(plan, targetDir, file, from);
  }
  return plan;
}

async function exists(path: string): Promise<boolean> {
  return lstat(path).then(
    () => true,
    () => false,
  );
}

async function entriesOf(directory: string): Promise<Dirent[]> {
  try {
    const entries = await readdir(directory, { withFileTypes: true });
    return entries.sort((a, b) => a.name.localeCompare(b.name));
  } catch (err) {
    const { code } = err as NodeJS.ErrnoException;
    if (code === "ENOENT" || code === "ENOTDIR") return [];
    throw err;
  }
}

/**
 * What `spell agents` writes and no component lists, under `.arcane` in a
 * repository or the store itself in the user tier. None of it is hashed. A
 * definition goes only when identical to the packaged one. The roster holds the
 * operator's choices and always stays. The OpenClaw patch goes: every sync
 * rewrites it.
 */
export async function planAgentSetupRemoval(
  targetDir: string,
  scope: InstallScope,
  listed: ReadonlySet<string>,
  options: PlanOptions,
): Promise<RemovalPlan> {
  const plan = emptyPlan();
  const base = scope === "user" ? "" : ".arcane/";
  const follow = options.followDirectoryLinks === true;
  // Checked before anything is read or removed: under a link that leaves a
  // repository, the files are another directory's (TODO.md, decided 2026-10-22).
  const allowed = async (path: string, check: (dir: string, path: string) => void): Promise<boolean> => {
    try {
      (follow ? validateTargetPath : check)(targetDir, path);
      return true;
    } catch (error) {
      if (await exists(join(targetDir, path))) plan.refused.push({ path, error });
      return false;
    }
  };

  const definitions = `${base}agents`;
  if (await allowed(definitions, validateRealTargetDirectory)) {
    plan.directories.push(definitions);
    for (const entry of await entriesOf(join(targetDir, definitions))) {
      const path = `${definitions}/${entry.name}`;
      if (listed.has(path)) continue;
      if (entry.isDirectory()) {
        plan.keep.push({ path: `${path}/`, reason: "unrecorded" });
        continue;
      }
      const source =
        options.assetsDir !== undefined && entry.name.endsWith(".yaml")
          ? join(options.assetsDir, "agents", entry.name)
          : undefined;
      await planFile(plan, targetDir, path, { recorded: [], source, definition: true });
    }
  }

  const roster = `${base}agents.yaml`;
  if ((await allowed(roster, validateRealTargetPath)) && (await exists(join(targetDir, roster)))) {
    plan.keep.push({ path: roster, reason: "roster" });
  }

  if (scope === "repo") {
    const generated = `${base}generated`;
    if (await allowed(generated, validateRealTargetDirectory)) {
      plan.directories.push(generated);
      for (const entry of await entriesOf(join(targetDir, generated))) {
        const path = `${generated}/${entry.name}${entry.isDirectory() ? "/" : ""}`;
        if (entry.name === "openclaw-roster.json" && entry.isFile()) plan.remove.push(path);
        else plan.keep.push({ path, reason: entry.isSymbolicLink() ? "link" : "unrecorded" });
      }
    }
  }
  return plan;
}
