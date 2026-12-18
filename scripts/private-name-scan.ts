/**
 * Private names (ARC-031/041) need broader coverage than the generic text
 * scanner. Inspect names as well as contents, without exposing either the
 * matched term or an offending path in a public build log.
 */
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { lstat, readdir, readFile, readlink } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { DenylistFinding, DenylistRule } from "../src/modules/denylist-scan.js";

const generated = ["node_modules", "dist", "coverage", ".vitest", ".claude/worktrees"];

function git(root: string, args: string[]): Buffer {
  try {
    // Keep GIT_INDEX_FILE: a hook can run against a temporary commit index.
    return execFileSync("git", args, {
      cwd: root, stdio: ["ignore", "pipe", "pipe"], maxBuffer: 128 * 1024 * 1024,
    });
  } catch {
    // Git's stderr can include a private path. Never turn an error into a pass.
    throw new Error("Private-name scan could not read the Git index or a staged object.");
  }
}

function inspect(
  path: string, data: Buffer, rules: DenylistRule[],
): DenylistFinding[] {
  const pathRule = rules.find((rule) => rule.pattern.test(path));
  if (pathRule) return [{ file: "[private path]", line: 0, rule: pathRule.label }];

  // Unusual Git names must not inject lines or terminal escapes in diagnostics.
  const file = JSON.stringify(path).slice(1, -1);
  const findings: DenylistFinding[] = [];
  const bom = data.length >= 2 ? data.readUInt16BE(0) : 0;
  const text = bom === 0xfeff ? new TextDecoder("utf-16be").decode(data)
    : bom === 0xfffe ? data.toString("utf16le")
    : data.toString("utf8");
  // Match printable literals regardless of extension, including embedded text
  // in assets. Keep the documented placeholder exemption for content only.
  for (const [index, line] of text.split("\n").entries()) {
    const searchable = line.replace(/\{[A-Z][A-Z0-9_]*\}/g, " ");
    const rule = rules.find((candidate) => candidate.pattern.test(searchable));
    if (rule) findings.push({ file, line: index + 1, rule: rule.label });
  }
  return findings;
}

/** Inspect exactly what will be committed, even after a partial stage. */
export function scanPrivateIndex(root: string, rules: DenylistRule[]): DenylistFinding[] {
  if (!rules.length) return [];
  // A rename is a deletion plus an addition. With -z the header and new path
  // are separate fields, including when the path itself contains a newline.
  const fields = git(root, [
    "diff", "--cached", "--raw", "-z", "--no-abbrev", "--no-renames", "--no-ext-diff",
    "--no-color", "--diff-filter=ACMT",
  ]).toString().split("\0");
  const findings: DenylistFinding[] = [];
  for (let i = 0; i < fields.length - 1; i += 2) {
    const [, mode, , oid] = fields[i].split(" ");
    // Gitlinks record a commit. Check the path without entering a submodule.
    const data = mode === "160000" ? Buffer.alloc(0) : git(root, ["cat-file", "blob", oid]);
    for (const finding of inspect(fields[i + 1], data, rules)) findings.push(finding);
  }
  return findings;
}

/** Source archives and isolated build fixtures have no Git inventory. */
async function exportedPaths(root: string, dir = ""): Promise<string[]> {
  const paths: string[] = [];
  for (const entry of await readdir(join(root, dir), { withFileTypes: true })) {
    if (entry.name === ".git") continue;
    const path = dir ? dir + "/" + entry.name : entry.name;
    if (entry.isDirectory()) {
      if (generated.some((d) => path === d || path.endsWith("/" + d))) continue;
      if (existsSync(join(root, path, ".git"))) continue;
      for (const child of await exportedPaths(root, path)) paths.push(child);
    } else if (entry.isFile() || entry.isSymbolicLink()) {
      paths.push(path);
    }
  }
  return paths;
}

/**
 * Inspect the build inputs on disk, including unstaged edits. Git supplies
 * the paths, including force-added files even under ignored directories.
 * No extension filter and no blanket exclusion of client configuration.
 */
export async function scanPrivateRepository(root: string, rules: DenylistRule[]): Promise<DenylistFinding[]> {
  if (!rules.length) return [];
  const checkout = existsSync(join(root, ".git"));
  const paths = checkout ? git(root, [
    "ls-files", "-z", "--cached", "--others", "--exclude-standard",
    ...generated.map((dir) => `--exclude=${dir}/`),
  ]).toString().split("\0") : await exportedPaths(root).catch(() => {
    throw new Error("Private-name scan could not list the source tree.");
  });

  // A directory tracked in Git may have been replaced locally by a link.
  // Never traverse that link. A tracked link itself contains its target name.
  const directories = new Set(["."]);
  async function checkDirectory(dir: string): Promise<void> {
    if (directories.has(dir)) return;
    await checkDirectory(dirname(dir));
    if (!(await lstat(join(root, dir))).isDirectory()) throw new Error("Unexpected link");
    directories.add(dir);
  }

  const findings: DenylistFinding[] = [];
  for (const path of paths) {
    if (!path || path.endsWith("/")) continue;
    const absolute = join(root, path);
    let data: Buffer;
    try {
      await checkDirectory(dirname(path));
      const entry = await lstat(absolute);
      if (entry.isSymbolicLink()) data = await readlink(absolute, { encoding: "buffer" });
      else if (entry.isFile()) data = await readFile(absolute);
      else data = Buffer.alloc(0); // Path only for submodules and special files.
    } catch (error) {
      // A sparse checkout may lack a tracked file. Check its index entry
      // rather than silently losing coverage. Never print a raw path on error.
      if (!checkout || (error as NodeJS.ErrnoException).code !== "ENOENT") {
        throw new Error("Private-name scan could not read all source files.");
      }
      data = git(root, ["cat-file", "blob", ":" + path]);
    }
    for (const finding of inspect(path, data, rules)) findings.push(finding);
  }
  return findings;
}
