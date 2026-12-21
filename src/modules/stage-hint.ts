// The `git add` line `spell init` prints after an install.
import { join, relative, sep } from "node:path";
import { fileExists, listDirectoryFiles } from "./copier.js";
import { runGit } from "./git.js";
import { resolveRealPath } from "./real-path.js";

/** Directories named whole when that stages nothing but installed files. */
const TREES = [".arcane", ".github/prompts", ".github/agents", ".claude/commands", ".agents/skills"];

export interface StageHint {
  /** `git add` arguments relative to targetDir, quoted where a shell needs it. */
  args: string[];
  /** Installed files git ignores: left out, because git reports an error for each one named. */
  ignored: string[];
  /** Installed files inside a submodule or a nested clone: left out, because git adds nothing across it. */
  nested: string[];
}

async function listFiles(targetDir: string, args: string[]): Promise<string[]> {
  const { stdout } = await runGit(targetDir, ["--literal-pathspecs", "ls-files", "-z", ...args]);
  return stdout.split("\0").filter(Boolean);
}

/** The directories above `files` that are a Git repository of their own. */
async function nestedRepositories(root: string, files: Iterable<string>, inGitRepository: boolean): Promise<string[]> {
  const parents = new Set<string>();
  for (const file of files) {
    for (let end = file.lastIndexOf("/"); end > 0; end = file.lastIndexOf("/", end - 1)) parents.add(file.slice(0, end));
  }
  const nested: string[] = [];
  for (const parent of parents) {
    if (await fileExists(join(root, parent, ".git"))) nested.push(parent);
  }
  const top = [...parents].filter((parent) => !parent.includes("/"));
  if (inGitRepository && top.length > 0) {
    // A submodule that is not checked out has no `.git`; the index still lists it, with mode 160000.
    for (const entry of await listFiles(root, ["--stage", "--", ...top])) {
      if (entry.startsWith("160000 ")) nested.push(entry.slice(entry.indexOf("\t") + 1));
    }
  }
  return nested;
}

/** Double quotes read alike in bash, zsh, PowerShell and cmd; POSIX single quotes for the rest. */
function quote(arg: string): string {
  if (/^[a-zA-Z0-9_./-]+$/.test(arg)) return arg;
  if (!/["$`\\!%]/.test(arg)) return `"${arg}"`;
  return `'${arg.replaceAll("'", "'\\''")}'`;
}

/**
 * What to hand `git add` so that it stages the files an install wrote and
 * nothing else. Files are named where they really are, because git does not
 * add through a linked directory, and not at all inside another repository.
 * A directory, or its `spell-*` files, is named as one only when everything
 * git tracks or would add there is one of those files: a file of the
 * operator's, edited, unedited or deleted, rules it out.
 */
export async function stageHint(
  targetDir: string,
  files: readonly string[],
  inGitRepository: boolean,
): Promise<StageHint> {
  // Init refuses a link that leaves targetDir, so every real path is inside it.
  const root = resolveRealPath(targetDir);
  const written = new Set(
    files.map((file) => relative(root, resolveRealPath(join(targetDir, file))).split(sep).join("/")),
  );
  const repositories = await nestedRepositories(root, written, inGitRepository);
  const nested = [...written].filter((file) => repositories.some((repository) => file.startsWith(`${repository}/`)));
  const installed = new Set([...written].filter((file) => !nested.includes(file)));
  const ignored = new Set<string>();
  const present: string[] = [];
  if (inGitRepository) {
    // Tracked files count too: git refuses one named inside an ignored directory.
    for (const scope of ["--others", "--cached"]) {
      const listed = await listFiles(targetDir, [scope, "--ignored", "--exclude-standard", "--", ...installed]);
      for (const file of listed) ignored.add(file);
    }
    present.push(...(await listFiles(targetDir, ["--cached", "--others", "--exclude-standard", "--", ...TREES])));
  } else {
    for (const tree of TREES) {
      if (await fileExists(join(targetDir, tree))) {
        present.push(...(await listDirectoryFiles(join(targetDir, tree), tree)));
      }
    }
  }

  const onlyInstalled = (prefix: string) =>
    present.every((file) => !file.startsWith(prefix) || installed.has(file)) &&
    ![...ignored].some((file) => file.startsWith(prefix));
  const groups = TREES.flatMap((tree) => {
    if (onlyInstalled(`${tree}/`)) return [{ prefix: `${tree}/`, arg: tree }];
    // The operator's own files sit beside the spells: name those by pattern.
    if (onlyInstalled(`${tree}/spell-`)) return [{ prefix: `${tree}/spell-`, arg: `${tree}/spell-*` }];
    return [];
  });

  const args = new Set<string>();
  for (const file of installed) {
    if (ignored.has(file)) continue;
    const group = groups.find((g) => file.startsWith(g.prefix));
    // A literal pathspec: custom agent names may contain git wildcard characters.
    args.add(quote(group?.arg ?? (/^[a-zA-Z0-9_./-]+$/.test(file) ? file : `:(literal)${file}`)));
  }
  return { args: [...args], ignored: [...ignored], nested };
}
