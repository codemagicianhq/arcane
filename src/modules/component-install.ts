import { readFile, readlink, rmdir, stat, symlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import {
  type CopyOptions,
  type LinkedEscape,
  copyFile,
  fileExists,
  findLinkedEscape,
  hashFile,
  isLink,
  listDirectoryFiles,
  removeWithin,
} from "./copier.js";
import type { RegistryComponent } from "../types.js";

/**
 * `linked`: a symlink or junction takes the file's directory outside the
 * repository, so the file is never written there, `--force` or not
 * (TODO.md, decided 2026-10-22). `present`: something is there and the file is
 * the operator's (`skipExisting`), so what it holds is not looked at.
 */
export type DestinationState = "missing" | "identical" | "differs" | "directory" | "linked" | "present";

export interface PlannedFile {
  /** Installed path, relative to the repository root. */
  file: string;
  /** Absolute path of the packaged file it is copied from. */
  src: string;
  state: DestinationState;
  /** The link, for a `linked` file. */
  escape?: LinkedEscape;
}

/**
 * What installing one component would do, decided from the disk before
 * anything is written. `spell add` and `spell update` both consume it, so a
 * dry run and the real run cannot disagree (ARC-052 decision 3).
 */
export interface InstallPlan {
  component: RegistryComponent;
  /** Every file the component ships, directories flattened. */
  files: PlannedFile[];
  /** Files that will be written: absent, identical (adopted), or present and not user-owned under `force`. */
  toCopy: PlannedFile[];
  /** Present and user-owned (`skipExisting`): left alone, `force` or not, and not recorded. */
  kept: PlannedFile[];
  /**
   * Present and not user-owned: refuse unless the caller forces. A directory,
   * or a file under a link that leaves the repository, is always refused.
   */
  conflicts: PlannedFile[];
}

export async function planComponentInstall(
  component: RegistryComponent,
  targetDir: string,
  assetsDir: string,
  opts: { force?: boolean } = {},
): Promise<InstallPlan> {
  const files: PlannedFile[] = [];
  const stateOf = async (file: string, src: string): Promise<PlannedFile> => {
    const escape = findLinkedEscape(targetDir, dirname(file));
    if (escape !== null) return { file, src, state: "linked", escape };
    const dest = join(targetDir, file);
    const exists = await fileExists(dest);
    // A link to a missing file is the operator's too.
    if (component.skipExisting) return { file, src, state: exists || (await isLink(dest)) ? "present" : "missing" };
    if (!exists) return { file, src, state: "missing" };
    if ((await stat(dest)).isDirectory()) return { file, src, state: "directory" };
    const same = (await hashFile(dest)) === (await hashFile(src));
    return { file, src, state: same ? "identical" : "differs" };
  };
  for (const file of component.files) {
    files.push(await stateOf(file, join(assetsDir, component.sourceOverrides?.[file] ?? file)));
  }
  for (const dir of component.directories ?? []) {
    const srcDir = join(assetsDir, dir);
    for (const file of await listDirectoryFiles(srcDir, dir)) {
      files.push(await stateOf(file, join(assetsDir, file)));
    }
  }

  const of = (...states: DestinationState[]) => files.filter((f) => states.includes(f.state));
  // Nothing is written under a link that leaves the repository, user-owned or forced.
  // Ownership comes before `force`, here and so for every caller: a file that is the operator's is
  // never replaced, nor recorded, since `spell uninstall` may delete what the manifest lists (ARC-019).
  if (component.skipExisting) {
    return { component, files, toCopy: of("missing"), kept: of("present"), conflicts: of("linked") };
  }
  // --force overwrites a file's content; it never deletes a tree, so a directory stays a conflict.
  if (opts.force) {
    return { component, files, toCopy: of("missing", "identical", "differs"), kept: [], conflicts: of("directory", "linked") };
  }
  return { component, files, toCopy: of("missing", "identical"), kept: [], conflicts: of("differs", "directory", "linked") };
}

/** Something already in the repository that stops a profile install. */
export interface Clash {
  path: string;
  /**
   * `differs`: a file with other content. `link`: a symlink where a file goes.
   * `directory` and `file`: the wrong kind of thing is there.
   */
  kind: "differs" | "link" | "directory" | "file";
  /** The planned files it stops. */
  files: string[];
}

export interface ProfilePlan {
  plans: InstallPlan[];
  clashes: Clash[];
}

/** The first directory on the way to `file` that exists as something else. */
async function findBlockingFile(targetDir: string, file: string): Promise<string | null> {
  const parts = file.split("/");
  for (let depth = 1; depth < parts.length; depth++) {
    const path = parts.slice(0, depth).join("/");
    try {
      if (!(await stat(join(targetDir, path))).isDirectory()) return path;
    } catch {
      return (await isLink(join(targetDir, path))) ? path : null;
    }
  }
  return null;
}

/**
 * What `spell init` would do with every component of a profile, decided before
 * anything is written.
 */
export async function planProfileInstall(
  components: RegistryComponent[],
  targetDir: string,
  assetsDir: string,
  force: boolean,
): Promise<ProfilePlan> {
  const plans: InstallPlan[] = [];
  const clashes = new Map<string, Clash>();
  const clash = (path: string, kind: Clash["kind"], file: string) => {
    const found = clashes.get(path);
    if (found) found.files.push(file);
    else clashes.set(path, { path, kind, files: [file] });
  };
  for (const component of components) {
    const plan = await planComponentInstall(component, targetDir, assetsDir, { force });
    plans.push(plan);
    // `linked` is the caller's to refuse, before any of this.
    for (const { file, state } of plan.conflicts) {
      if (state === "differs" || state === "directory") clash(file, state, file);
    }
    for (const { file, state } of plan.toCopy) {
      // Writing replaces a link, even a dangling or identical one (#357): that needs --force.
      if (!force && (await isLink(join(targetDir, file)))) {
        clash(file, "link", file);
      } else if (state === "missing") {
        const blocker = await findBlockingFile(targetDir, file);
        if (blocker !== null) clash(blocker, "file", file);
      }
    }
  }
  return { plans, clashes: [...clashes.values()] };
}

export interface InstalledFiles {
  files: string[];
  fileHashes: Record<string, string>;
  /**
   * Undoes these writes, for a caller whose own later step fails. Returns the
   * files that could not be put back.
   */
  rollback(): Promise<string[]>;
}

/**
 * Writes the plan's `toCopy` set and returns what to record in the manifest.
 * A failure part-way undoes the files already written (a created file is
 * removed, an overwritten one gets its previous content back) before the
 * error is rethrown, so nothing is half-installed and unrecorded; a file that
 * could not be put back is added to `opts.leftovers`. A file planned as
 * `missing` that has appeared since is a failure, never an overwrite.
 */
export async function executeInstallPlan(
  plan: Pick<InstallPlan, "toCopy">,
  targetDir: string,
  opts: Pick<CopyOptions, "linkTracked" | "conversions"> & { leftovers?: string[] } = {},
): Promise<InstalledFiles> {
  const { leftovers, ...copyOptions } = opts;
  const files: string[] = [];
  const fileHashes: Record<string, string> = {};
  const written: Written[] = [];
  try {
    for (const { file, src, state } of plan.toCopy) {
      const dest = join(targetDir, file);
      const previous = state === "missing" ? null : await readFile(dest);
      if (state === "missing" && (await fileExists(dest))) {
        throw new Error(`"${file}" appeared while installing; it was not overwritten.`);
      }
      // Recorded first: a copy that fails after creating the file is undone too.
      written.push({
        file,
        previous,
        link: await readlink(dest).catch(() => null),
        created: await missingDirectories(targetDir, file),
      });
      fileHashes[file] = await copyFile(src, targetDir, file, { force: true, ...copyOptions });
      files.push(file);
    }
  } catch (err) {
    const failed = await rollback(written, targetDir);
    leftovers?.push(...failed);
    throw err;
  }
  return { files, fileHashes, rollback: () => rollback(written, targetDir) };
}

/** What one write replaced, so that it can be put back. */
interface Written {
  file: string;
  /** Content before the write; null when there was no file. */
  previous: Buffer | null;
  /** Where the link that was there pointed; null when it was not a link. */
  link: string | null;
  /** Directories the write had to create, outermost first. */
  created: string[];
}

/** The directories above `file` that do not exist yet. */
async function missingDirectories(targetDir: string, file: string): Promise<string[]> {
  const parts = file.split("/");
  const missing: string[] = [];
  for (let depth = 1; depth < parts.length; depth++) {
    const path = parts.slice(0, depth).join("/");
    if (!(await fileExists(join(targetDir, path)))) missing.push(path);
  }
  return missing;
}

async function rollback(written: Written[], targetDir: string): Promise<string[]> {
  const failed: string[] = [];
  for (const { file, previous, link, created } of [...written].reverse()) {
    const dest = join(targetDir, file);
    try {
      if (link !== null) {
        if ((await readlink(dest).catch(() => null)) !== link) {
          await removeWithin(targetDir, file);
          await symlink(link, dest);
        }
      } else if (previous === null) {
        if (await fileExists(dest)) await removeWithin(targetDir, file);
      } else {
        // Untouched when the copy failed before writing, a read-only file say.
        const current = await readFile(dest).catch(() => null);
        if (!current?.equals(previous)) await writeFile(dest, previous);
      }
    } catch {
      // Best effort: the error that stopped the install is the one to report.
      failed.push(file);
    }
    // Only the directories this write made, and only while they are empty.
    for (const directory of [...created].reverse()) {
      await rmdir(join(targetDir, directory)).catch(() => {});
    }
  }
  return failed;
}
