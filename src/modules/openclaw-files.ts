/**
 * The files agent setup writes into OpenClaw workspaces, and which of the
 * ones already there it may replace.
 *
 * The workspaces are in the home directory: outside Git, so an overwrite
 * cannot be undone, and shared by every repository on the machine, so what
 * Arcane wrote is recorded beside them and not in one repository's
 * `.arcane.json`. The rule is ARC-038's: write what is absent or still as
 * Arcane wrote it, leave everything else.
 */

import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { AgentDefinition } from "../types.js";
import type { KeptAgentFile } from "./agent-generator.js";
import { loadAgentDefinition } from "./agent-loader.js";
import { applyArcanosNames, applyGenericNames } from "./naming.js";
import {
  fileMatchesHash,
  hashContent,
  validateRealTargetDirectory,
  validateRealTargetFile,
} from "./copier.js";

/** At the workspace root: path under it to the SHA-256 of what Arcane wrote. */
export const OPENCLAW_RECORD_FILE = ".arcane-agent-files.json";

// ─── Content renderers ───────────────────────────────────────────────────────

function renderIdentity(def: AgentDefinition, name: string): string {
  const mottosLine =
    def.persona.catchphrases && def.persona.catchphrases.length > 0
      ? `\n## Mottos\n\n${def.persona.catchphrases.map((c) => `- "${c}"`).join("\n")}\n`
      : "";
  return `# ${name} — ${def.role}

## Role

${def.persona.description.trim()}

## Category

${def.category}
${mottosLine}`;
}

function renderSoul(def: AgentDefinition, name: string): string {
  const rules = def.persona.behavioral_rules.map((r) => `- ${r}`).join("\n");
  return `# ${name} — Behavioral Directives

## Rules

${rules}

## Autonomy

- **Default Power Level:** ${def.autonomy.default_power_level}
- **Exec Allowed:** ${def.autonomy.exec_allowed ? "Yes" : "No"}
`;
}

function renderTools(def: AgentDefinition, name: string): string {
  const allowed = def.tools.allowed.map((t) => `- \`${t}\``).join("\n");
  const denied = def.tools.denied.map((t) => `- \`${t}\``).join("\n");
  return `# ${name} — Tool Capabilities

## Allowed

${allowed}

## Denied

${denied}
`;
}

/** The files `spell agents sync` writes into each OpenClaw workspace. */
const RENDERERS = {
  "IDENTITY.md": renderIdentity,
  "SOUL.md": renderSoul,
  "TOOLS.md": renderTools,
} as const;

type WorkspaceFile = keyof typeof RENDERERS;

const WORKSPACE_FILES = Object.keys(RENDERERS) as WorkspaceFile[];

// ─── What is already there ───────────────────────────────────────────────────

/**
 * True when `content` is exactly what Arcane renders for one of these
 * definitions, under the name this agent has or one Arcane itself gives the
 * role. Such a file can be rendered again, so replacing it loses nothing. It
 * is how a file written before the record is recognized. Any other name in
 * the heading is someone's rename, and is kept.
 */
function isUneditedRender(
  file: WorkspaceFile,
  content: string,
  name: string,
  definitions: readonly AgentDefinition[],
): boolean {
  const found = hashContent(content);
  return definitions.some((def) =>
    [name, ...namesArcaneGives(def.id)].some(
      (candidate) => hashContent(RENDERERS[file](def, candidate)) === found,
    ),
  );
}

/** The arcanos and generic names for a role, and the role id an unnamed entry shows. */
function namesArcaneGives(role: string): string[] {
  return [...applyArcanosNames([role]), ...applyGenericNames([role])].map((named) => named.name).concat(role);
}

async function bundledDefinitions(assetsDir: string): Promise<AgentDefinition[]> {
  const directory = join(assetsDir, "agents");
  const entries = await readdir(directory).catch(() => [] as string[]);
  const loaded = await Promise.allSettled(
    entries
      .filter((entry) => entry.endsWith(".yaml"))
      .map((entry) => loadAgentDefinition(directory, entry.slice(0, -".yaml".length))),
  );
  return loaded.flatMap((result) => (result.status === "fulfilled" ? [result.value] : []));
}

/**
 * `current` is byte for byte what would be written, `ours` is something else
 * Arcane wrote and nobody has touched.
 */
type FileState = "absent" | "current" | "ours" | "edited" | "unrecorded";

async function fileState(
  file: WorkspaceFile,
  target: string,
  content: string,
  name: string,
  recorded: string | undefined,
  definitions: () => Promise<AgentDefinition[]>,
): Promise<FileState> {
  let existing: string;
  try {
    existing = await readFile(target, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return "absent";
    throw err;
  }
  if (hashContent(existing) === hashContent(content)) return "current";
  if (recorded !== undefined && (await fileMatchesHash(target, recorded))) return "ours";
  // Asked even of a recorded file: an older CLI, run from another repository,
  // rewrites these without updating the record.
  if (isUneditedRender(file, existing, name, await definitions())) return "ours";
  return recorded === undefined ? "unrecorded" : "edited";
}

/** A record that is absent or cannot be read records nothing. */
async function readRecord(path: string): Promise<Record<string, string>> {
  try {
    const { files } = JSON.parse(await readFile(path, "utf8")) as { files?: Record<string, unknown> };
    return Object.fromEntries(
      Object.entries(files ?? {}).filter((entry): entry is [string, string] => typeof entry[1] === "string"),
    );
  } catch {
    return {};
  }
}

function renderRecord(files: Record<string, string>): string {
  const sorted = Object.fromEntries(Object.entries(files).sort(([a], [b]) => (a < b ? -1 : 1)));
  return `${JSON.stringify(
    {
      $comment:
        "What `spell agents` wrote into these workspaces. A file that no longer matches " +
        "its entry is yours, and is left alone.",
      files: sorted,
    },
    null,
    2,
  )}\n`;
}

// ─── Sync ────────────────────────────────────────────────────────────────────

export interface OpenClawSync {
  synced: string[];
  skipped: string[];
  kept: KeptAgentFile[];
  /** Workspaces that got no persona because nothing they hold is as Arcane wrote it. */
  heldWorkspaces: string[];
}

export async function syncOpenClawWorkspaces(options: {
  /** The workspace root, with `~` expanded. */
  root: string;
  /** The same root as the roster spells it, for messages. */
  displayRoot: string;
  agents: ReadonlyArray<{ id: string; name: string; def: AgentDefinition }>;
  assetsDir: string;
  dryRun?: boolean;
}): Promise<OpenClawSync> {
  const { root, displayRoot, agents, assetsDir, dryRun } = options;
  const outcome: OpenClawSync = { synced: [], skipped: [], kept: [], heldWorkspaces: [] };

  const recordPath = join(root, OPENCLAW_RECORD_FILE);
  if (!dryRun) validateRealTargetFile(root, OPENCLAW_RECORD_FILE);
  const record = await readRecord(recordPath);
  let savedRecord = renderRecord(record);

  // Read only if a file needs them: one that is neither current nor as recorded.
  let known: Promise<AgentDefinition[]> | undefined;
  const definitions = () =>
    (known ??= bundledDefinitions(assetsDir).then((bundled) => [...agents.map((a) => a.def), ...bundled]));

  for (const { id, name, def } of agents) {
    const workspace = id === "main" ? "workspace" : `workspace-${id}`;
    const workspaceDir = join(root, workspace);

    // The roster restricts workspace_root and the id when it loads; a link
    // inside the OpenClaw home is checked here, before anything is created
    // (TODO.md, "writers outside `copier.ts` follow a symlink at the file
    // itself").
    if (!dryRun) {
      validateRealTargetDirectory(root, workspace);
      for (const file of WORKSPACE_FILES) validateRealTargetFile(root, `${workspace}/${file}`);
    }

    try {
      const files = await Promise.all(
        WORKSPACE_FILES.map(async (file) => {
          const key = `${workspace}/${file}`;
          const content = RENDERERS[file](def, name);
          const state = await fileState(file, join(workspaceDir, file), content, name, record[key], definitions);
          return { file, key, content, state };
        }),
      );

      // A workspace holding someone else's persona and nothing that is still
      // Arcane's gets none of the three: adding the other two would half
      // rename the agent that is there. What the record says was once written
      // here does not count, since the workspace may have been recreated.
      const held =
        files.some(({ state }) => state === "edited" || state === "unrecorded") &&
        !files.some(({ state }) => state === "current" || state === "ours");
      if (held) outcome.heldWorkspaces.push(`${displayRoot}/${workspace}`);

      const owned: string[] = [];
      for (const { file, key, content, state } of files) {
        if (state === "edited" || state === "unrecorded") {
          outcome.kept.push({ path: `${displayRoot}/${workspace}/${file}`, reason: state });
          continue;
        }
        if (held) continue;
        if (state !== "current") {
          if (dryRun) {
            console.log(`  [dry-run] Would write: ${displayRoot}/${workspace}/${file}`);
          } else {
            await mkdir(workspaceDir, { recursive: true });
            await writeFile(join(workspaceDir, file), content, "utf8");
          }
        }
        record[key] = hashContent(content);
        owned.push(file.replace(/\.md$/, ""));
      }
      if (owned.length > 0) outcome.synced.push(`openclaw:${id}:${owned.join("+")}`);
    } catch {
      outcome.skipped.push(`openclaw:${id} (workspace not accessible)`);
    }

    // Saved as each workspace finishes, so a later refusal loses nothing.
    const rendered = renderRecord(record);
    if (!dryRun && rendered !== savedRecord) {
      try {
        await mkdir(root, { recursive: true });
        await writeFile(recordPath, rendered, "utf8");
        savedRecord = rendered;
      } catch {
        outcome.skipped.push(`openclaw:${id} (${OPENCLAW_RECORD_FILE} not writable)`);
      }
    }
  }

  return outcome;
}
