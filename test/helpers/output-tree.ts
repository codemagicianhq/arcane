import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

/**
 * Every file under `root`, as a sorted `relative/path → contents` map, for
 * comparing two rendered output trees path for path and byte for byte.
 */
export async function readTree(root: string): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  async function walk(dir: string, prefix: string): Promise<void> {
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      const rel = prefix === "" ? entry.name : `${prefix}/${entry.name}`;
      if (entry.isDirectory()) await walk(join(dir, entry.name), rel);
      else out[rel] = (await readFile(join(dir, entry.name))).toString("base64");
    }
  }
  await walk(root, "");
  return out;
}
