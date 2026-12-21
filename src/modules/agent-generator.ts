/**
 * Agent generator — multi-client fan-out engine.
 *
 * Reads canonical agent definitions and an agent roster, then generates
 * client-specific instruction files for each enabled AI client:
 *   - OpenClaw: IDENTITY.md, SOUL.md, TOOLS.md per agent workspace
 *   - Copilot:  .github/agents/{name}.agent.md per agent
 *   - Claude:   CLAUDE.md  ← arcane marker merge
 *   - Codex:    AGENTS.md  ← arcane marker merge
 *
 * Each L1 merge (CLAUDE.md, AGENTS.md, .github/copilot-instructions.md) also
 * injects a static intent→spell routing table ahead of the roster table,
 * independent of whether any roster entries resolved — the routing guidance
 * ("if a spell exists for this workflow, invoke it") applies with or without
 * agent personas configured.
 *
 * NOTE: openclaw.json is NEVER modified directly — a patch file is generated
 * at .arcane/generated/openclaw-roster.json for the user to apply manually.
 */

import type { Dirent } from "node:fs";
import { writeFile, mkdir, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { homedir } from "node:os";
import type {
  AgentDefinition,
  AgentRoster,
  AgentRosterEntry,
  AgentSyncOptions,
} from "../types.js";
import { mergeIntoFile } from "./merger.js";
import {
  fileMatchesHash,
  hashContent,
  validateRealTargetDirectory,
  validateRealTargetFile,
} from "./copier.js";

/** The files `spell agents sync` writes into each OpenClaw workspace. */
const OPENCLAW_WORKSPACE_FILES = ["IDENTITY.md", "SOUL.md", "TOOLS.md"] as const;
import { loadAgentDefinition, loadRoster, projectAgentsDir } from "./agent-loader.js";
import { userAgentFanoutPath, type FanoutFile } from "./user-tier.js";

// ─── Resolved entry (definition + roster entry joined) ───────────────────────

interface ResolvedEntry {
  entry: AgentRosterEntry;
  def: AgentDefinition;
  displayName: string;
}

/** Joins each roster entry to its definition: the project's, else the packaged one. */
async function resolveRosterEntries(
  roster: AgentRoster,
  projectDefs: string,
  bundledDefs: string | undefined,
): Promise<{ resolved: ResolvedEntry[]; missing: string[] }> {
  const resolved: ResolvedEntry[] = [];
  const missing: string[] = [];
  for (const entry of roster.roster) {
    let def: AgentDefinition;
    try {
      // Prefer the project's customized version
      def = await loadAgentDefinition(projectDefs, entry.definition);
    } catch {
      try {
        // Fall back to bundled template
        if (bundledDefs === undefined) throw new Error("no packaged definitions");
        def = await loadAgentDefinition(bundledDefs, entry.definition);
      } catch {
        missing.push(entry.definition);
        continue;
      }
    }
    resolved.push({
      entry,
      def,
      displayName: entry.name ?? entry.definition,
    });
  }
  return { resolved, missing };
}

/** Lowercase, spaces → hyphens (e.g. "QA Lead" → "qa-lead"). */
function agentSlug(displayName: string): string {
  return displayName.toLowerCase().replace(/\s+/g, "-");
}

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

/**
 * The user tier's agent file. Same body as the repository tier's, one field
 * different: `description`.
 *
 * That field does two jobs at once here. VS Code shows it as the picker's
 * subtitle; Claude Code READS it to decide whether to hand work to this
 * subagent on its own. Twelve personas installed once per machine become
 * visible in every project on that machine, including ones with nothing to do
 * with Arcane, so the wording says plainly that the persona is something you
 * ask for by name rather than something to route work to (ARC-047, amended --
 * an operator who wants automatic delegation changes this one line).
 */
export function renderUserTierAgent(def: AgentDefinition, name: string): string {
  // The persona description is hard-wrapped YAML prose. Taking its first
  // LINE cuts mid-sentence ("...and system design. Reviews"); collapse the
  // wrapping first, then take the first whole sentence.
  const collapsed = def.persona.description.replace(/\s+/g, " ").trim();
  const firstSentence = /^.*?[.!?](?=\s|$)/.exec(collapsed)?.[0] ?? def.role;
  // Everything after the rendered frontmatter block, kept verbatim: only
  // the description differs between the two tiers.
  const repoFile = renderCopilotAgent(def, name);
  const body = repoFile.slice(repoFile.indexOf("---", 3) + 3);
  return `---
name: ${name}
description: ${def.role}. ${firstSentence} Use only when explicitly asked for ${name} by name; do not delegate to this persona automatically.
---${body}`;
}

export function renderCopilotAgent(def: AgentDefinition, name: string): string {
  const firstLine = def.persona.description.split("\n")[0]?.trim() ?? def.role;
  const rules = def.persona.behavioral_rules.map((r) => `- ${r}`).join("\n");
  const personalityBlock = def.persona.personality
    ? `\n## Personality\n\n${def.persona.personality.trim()}\n`
    : "";
  const voiceBlock = def.persona.voice
    ? `\n## Voice\n\n${def.persona.voice.trim()}\n`
    : "";
  const mottosBlock =
    def.persona.catchphrases && def.persona.catchphrases.length > 0
      ? `\n## Mottos\n\n${def.persona.catchphrases.map((c) => `- "${c}"`).join("\n")}\n`
      : "";
  return `---
name: ${name}
description: ${def.role} — ${firstLine}
---
${mottosBlock}
## Role

${def.persona.description.trim()}
${personalityBlock}${voiceBlock}
## Behavioral Rules

${rules}

## Tools

**Allowed:** ${def.tools.allowed.join(", ")}
**Denied:** ${def.tools.denied.join(", ")}
`;
}

/**
 * The routing block every client instruction file carries. For a repository
 * that takes its spells from the user tier (`spell_scope: "user"`, ARC-045
 * decision 4) it also says what to do when a spell does not resolve: stop and
 * name `spell init --user`, never improvise (#359) -- without it, a machine
 * with no `~/.arcane` left agents routing to spells that resolved to nothing.
 */
export function renderSpellRoutingSection(spellScope?: "repo" | "user"): string {
  const userTierRule =
    spellScope === "user"
      ? `
This repository takes its spells from the user tier (\`~/.arcane\`), not from files it carries. If a spell named here does not resolve for your client, stop and say that \`spell init --user\` is needed on this machine; do not improvise the workflow from general knowledge.
`
      : "";
  return `## Spell Routing

| When you're about to... | Invoke |
|---|---|
| Commit work | \`spell-commit-work\` |
| Open a session | \`spell-open-session\` |
| Close a session | \`spell-close-session\` |
| Open a pull request | \`spell-create-pull-request\` |
| Ship a feature end-to-end | \`spell-full-cycle\` |
| Fix a bug | \`spell-bug\` |
| Review code or a PR | \`spell-review\` |

If a spell exists for the workflow you are about to perform, invoke it — do not improvise the workflow from general knowledge, even when the user doesn't name the spell.
${userTierRule}`;
}

/**
 * The branch-naming rule, read from its one source: the ARC-039 fragment
 * `.arcane/spells/_fragments/branch-naming.md` in the bundled assets. Every
 * client instruction file carries it so an assistant names the branch of a
 * worktree or a parallel agent by the rule instead of accepting a generated
 * one (TODO.md "Claude Code worktree branches bypass Arcane's branch-naming
 * standard"). A bundle without the fragment (older assets) gets no section,
 * never a throw.
 */
async function loadBranchNamingFragment(assetsDir: string): Promise<string | null> {
  try {
    const fragment = await readFile(
      join(assetsDir, ".arcane", "spells", "_fragments", "branch-naming.md"),
      "utf8",
    );
    return fragment.trim();
  } catch {
    return null;
  }
}

function renderBranchNamingSection(fragment: string | null): string {
  if (fragment === null) return "";
  return `## Branch Naming

${fragment}

`;
}

function renderAgentRosterSection(entries: ResolvedEntry[]): string {
  const rows = entries
    .map(({ def, displayName }) =>
      `| **${displayName}** | ${def.role} | ${def.category} |`,
    )
    .join("\n");

  return `## Agent Roster

| Agent | Role | Category |
|-------|------|----------|
${rows}
`;
}

// ─── Existing repository agent files ─────────────────────────────────────────

/** Why `spell agents` or `spell uninstall` left a repository agent file as it was. */
export type KeptAgentFileReason = "unrecorded" | "edited" | "link";

export const KEPT_AGENT_FILE_REASONS: Readonly<Record<KeptAgentFileReason, string>> = {
  unrecorded: "Arcane has no record of writing it",
  edited: "edited since Arcane wrote it",
  link: "it is a link",
};

export interface KeptAgentFile {
  /** Repository-relative POSIX path. */
  path: string;
  reason: KeptAgentFileReason;
}

/**
 * True when `content` has the layout `renderCopilotAgent` writes for this
 * persona, ending at its Tools block. It is how an install made before the
 * `agentFiles` record is recognized; the role text is not compared, so a file
 * rendered from an earlier definition still counts.
 */
function isRenderedAgent(content: string, name: string): boolean {
  const text = content.replace(/\r\n?/g, "\n");
  return (
    text.startsWith(`---\nname: ${name}\ndescription: `) &&
    text.includes("\n## Role\n") &&
    text.includes("\n## Behavioral Rules\n") &&
    /\n## Tools\n\n\*\*Allowed:\*\*[^\n]*\n\*\*Denied:\*\*[^\n]*\n*$/.test(text)
  );
}

/**
 * What to do with the repository agent file at `target`, under ARC-038 as the
 * user tier applies it to its fan-out: write what is absent or still as Arcane
 * wrote it, leave everything else.
 */
async function planAgentFile(
  target: string,
  content: string,
  name: string,
  recorded: string | undefined,
  adoptRendered: boolean,
): Promise<"write" | "unchanged" | KeptAgentFileReason> {
  let existing: string;
  try {
    existing = await readFile(target, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return "write";
    throw err;
  }
  // Identical to what would be written: nothing to lose by calling it ours.
  if (hashContent(existing) === hashContent(content)) return "unchanged";
  if (recorded !== undefined) return (await fileMatchesHash(target, recorded)) ? "write" : "edited";
  return adoptRendered && isRenderedAgent(existing, name) ? "write" : "unrecorded";
}

// ─── Removing repository agent files ─────────────────────────────────────────

export const REPO_AGENTS_DIR = ".github/agents";

export interface AgentRemovalPlan {
  /** Repository-relative paths of the agent files that are Arcane's and unchanged. */
  remove: string[];
  /** Everything else in the directory. A folder ends in "/". */
  keep: KeptAgentFile[];
}

/** True for an agent file in the repository's own `.github/agents`. */
export function isRepoAgentFile(file: string): boolean {
  return /^\.github\/agents\/[^/\\]+\.agent\.md$/.test(file);
}

/** Path → hash of the agent file each rostered persona renders to today. */
async function renderedAgentHashes(
  targetDir: string,
  assetsDir: string | undefined,
): Promise<Map<string, string>> {
  let roster: AgentRoster;
  try {
    roster = await loadRoster(targetDir, "repo");
  } catch {
    return new Map(); // no roster, or one that cannot be read: it proves nothing
  }
  const { resolved } = await resolveRosterEntries(
    roster,
    projectAgentsDir(targetDir, "repo"),
    assetsDir === undefined ? undefined : join(assetsDir, "agents"),
  );
  return new Map(
    resolved
      .filter(({ def }) => def.clients.copilot?.agent_file)
      .map(({ def, displayName }) => [
        `${REPO_AGENTS_DIR}/${agentSlug(displayName)}.agent.md`,
        hashContent(renderCopilotAgent(def, displayName)),
      ]),
  );
}

/**
 * What `spell uninstall` may delete from `.github/agents`: an `.agent.md` file
 * that still matches the hash recorded for it, or is identical to what the
 * roster renders now. Arcane's format alone proves nothing here, because an
 * edit made inside it would be deleted. So an install with no record keeps a
 * file rendered from an earlier definition or version.
 */
export async function planAgentRemoval(
  targetDir: string,
  assetsDir: string | undefined,
  recorded: Record<string, string>,
): Promise<AgentRemovalPlan> {
  const plan: AgentRemovalPlan = { remove: [], keep: [] };
  let entries: Dirent[];
  try {
    entries = await readdir(join(targetDir, REPO_AGENTS_DIR), { withFileTypes: true });
  } catch (err) {
    const { code } = err as NodeJS.ErrnoException;
    if (code === "ENOENT" || code === "ENOTDIR") return plan;
    throw err;
  }
  const rendered = await renderedAgentHashes(targetDir, assetsDir);
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const path = `${REPO_AGENTS_DIR}/${entry.name}`;
    const record = recorded[path];
    if (entry.isFile() && entry.name.endsWith(".agent.md")) {
      const absolute = join(targetDir, path);
      if (
        hashContent(await readFile(absolute)) === rendered.get(path) ||
        (record !== undefined && (await fileMatchesHash(absolute, record)))
      ) {
        plan.remove.push(path);
        continue;
      }
    }
    // A link is the project's own arrangement, whatever it points at.
    const reason = entry.isSymbolicLink() ? "link" : record === undefined ? "unrecorded" : "edited";
    plan.keep.push({ path: entry.isDirectory() ? `${path}/` : path, reason });
  }
  return plan;
}

// ─── Sync result ─────────────────────────────────────────────────────────────

export interface SyncResult {
  repoFiles: string[];
  synced: string[];
  skipped: string[];
  /**
   * True when a rostered role's definition could not be loaded from either
   * the project or bundled source (the mobile-dev bug class: a malformed
   * template silently dropped from the roster with a zero exit code).
   * Distinct from an openclaw-workspace write failure, which is an I/O
   * problem, not a role-resolution failure, and does not set this.
   */
  hasUnresolvedRoles: boolean;
  /**
   * User-tier runs only: the agent files rendered for the home fan-out,
   * unwritten. The caller reconciles them against the store manifest's
   * `fanout` record so an operator's edit survives (CS-06 / ARC-047).
   */
  userAgentFiles: FanoutFile[];
  /**
   * Opted-out repositories only: `.github/agents` files still on disk that
   * this run did not write and will not delete. They are not manifest-tracked
   * by any component, so there is no recorded hash to prove one untouched --
   * they are named for the operator to remove, never removed here.
   */
  unmanagedAgentFiles: string[];
  /** Repository agent files left as they were: not written by Arcane, or edited since. */
  keptAgentFiles: KeptAgentFile[];
  /**
   * The manifest's `agentFiles` record as it should now read. Undefined when
   * this run wrote no repository agent files (dry run, user tier, opted out,
   * `--no-copilot`), so the caller leaves the record alone.
   */
  agentFileHashes?: Record<string, string>;
}

// ─── Main sync function ───────────────────────────────────────────────────────

/**
 * Generates all client-specific output files from the agent roster and definitions.
 *
 * @param targetDir   Root of the consuming repo (where .arcane/ lives)
 * @param assetsDir   Path to bundled assets (used as fallback for definitions not yet in project)
 * @param roster      Parsed agent roster (from .arcane/agents.yaml)
 * @param options     Sync options (dry-run, client filters)
 */
/**
 * The `.agent.md` files already sitting in a repository's agent directory.
 * Used only to report what an opted-out repository still carries; a missing
 * or unreadable directory is simply "none".
 */
async function existingAgentFiles(agentsDir: string): Promise<string[]> {
  try {
    const entries = await readdir(agentsDir);
    return entries
      .filter((name) => name.endsWith(".agent.md"))
      .sort()
      .map((name) => `.github/agents/${name}`);
  } catch {
    return [];
  }
}

export async function syncAgents(
  targetDir: string,
  assetsDir: string,
  roster: AgentRoster,
  options: AgentSyncOptions = {},
): Promise<SyncResult> {
  const repoFiles: string[] = [];
  const synced: string[] = [];
  const skipped: string[] = [];
  const branchNaming = renderBranchNamingSection(await loadBranchNamingFragment(assetsDir));

  // CS-06 / ARC-047. Two independent axes, deliberately not one flag:
  //   `scope`      -- is THIS run writing the user tier's own agent files?
  //   `spellScope` -- does this REPOSITORY take its client files from the
  //                   user tier, and therefore write no `.github/agents`?
  const userTier = options.scope === "user";
  const repoOptedOut = !userTier && options.spellScope === "user";
  const userAgentFiles: FanoutFile[] = [];
  const unmanagedAgentFiles: string[] = [];
  const keptAgentFiles: KeptAgentFile[] = [];
  let agentFileHashes: Record<string, string> | undefined;

  // ── Load all definitions ──────────────────────────────────────────────────
  // When the roster came from the user tier, its definition files come with
  // it: an operator who customized a role in the store should see that
  // customization, not the vendor default (CS-06 follow-up / ARC-045 d6).
  const projectDefs = options.definitionsDir ?? projectAgentsDir(targetDir, userTier ? "user" : "repo");
  const bundledDefs = join(assetsDir, "agents");

  const { resolved, missing } = await resolveRosterEntries(roster, projectDefs, bundledDefs);
  skipped.push(...missing.map((definition) => `${definition} (definition not found)`));
  const hasUnresolvedRoles = missing.length > 0;

  // ── OpenClaw output ──────────────────────────────────────────────────────
  // Never at the user tier: OpenClaw workspaces already live under
  // `~/.openclaw` and are home-scoped by construction, so there is no
  // per-folder duplication for a tier to solve and nothing to move.
  if (!userTier && roster.openclaw.enabled && options.openclaw !== false) {
    const openclawRoot = roster.openclaw.workspace_root.replace(
      /^~/,
      homedir(),
    );

    for (const { entry, def, displayName } of resolved) {
      if (!def.clients.openclaw) continue;

      const workspaceName =
        entry.id === "main" ? "workspace" : `workspace-${entry.id}`;
      const workspaceDir = join(openclawRoot, workspaceName);

      // The roster restricts workspace_root and the id when it loads; a link
      // inside the OpenClaw home is checked here, before anything is created
      // (TODO.md, "writers outside `copier.ts` follow a symlink at the file
      // itself").
      if (!options.dryRun) {
        validateRealTargetDirectory(openclawRoot, workspaceName);
        for (const file of OPENCLAW_WORKSPACE_FILES) {
          validateRealTargetFile(openclawRoot, `${workspaceName}/${file}`);
        }
      }

      try {
        if (!options.dryRun) {
          await mkdir(workspaceDir, { recursive: true });
          await writeFile(
            join(workspaceDir, "IDENTITY.md"),
            renderIdentity(def, displayName),
            "utf8",
          );
          await writeFile(
            join(workspaceDir, "SOUL.md"),
            renderSoul(def, displayName),
            "utf8",
          );
          await writeFile(
            join(workspaceDir, "TOOLS.md"),
            renderTools(def, displayName),
            "utf8",
          );
        } else {
          console.log(`  [dry-run] Would write: ${workspaceDir}/IDENTITY.md`);
          console.log(`  [dry-run] Would write: ${workspaceDir}/SOUL.md`);
          console.log(`  [dry-run] Would write: ${workspaceDir}/TOOLS.md`);
        }
        synced.push(`openclaw:${entry.id}:IDENTITY+SOUL+TOOLS`);
      } catch {
        skipped.push(`openclaw:${entry.id} (workspace not accessible)`);
      }
    }

    // Generate openclaw-roster.json patch — never modifies openclaw.json directly
    const patch = {
      $comment:
        "Apply this to your openclaw.json agents section. " +
        "Do not edit manually — regenerated by `spell agents sync`.",
      agents: resolved.map(({ entry, def }) => ({
        id: entry.id,
        identity: {
          name: entry.name ?? entry.definition,
          ...(entry.epithet ? { epithet: entry.epithet } : {}),
          role: def.role,
        },
      })),
    };

    const generatedDir = join(targetDir, ".arcane", "generated");
    if (!options.dryRun) {
      // Checked before the mkdir, which would create the directory wherever
      // a linked .arcane points (TODO.md, decided 2026-10-22).
      validateRealTargetDirectory(targetDir, ".arcane/generated");
      validateRealTargetFile(targetDir, ".arcane/generated/openclaw-roster.json");
      await mkdir(generatedDir, { recursive: true });
      await writeFile(
        join(generatedDir, "openclaw-roster.json"),
        JSON.stringify(patch, null, 2) + "\n",
        "utf8",
      );
      repoFiles.push(".arcane/generated/openclaw-roster.json");
    } else {
      console.log(
        "  [dry-run] Would write: .arcane/generated/openclaw-roster.json",
      );
    }
    synced.push("openclaw-roster.json");
  }

  // ── Copilot output ───────────────────────────────────────────────────────
  if (options.copilot !== false) {
    const agentsDir = join(targetDir, ".github", "agents");

    // An opted-out repository still needs `.github` to exist, because the
    // copilot-instructions merge below writes into it and used to rely on
    // this mkdir creating the parent as a side effect.
    if (!options.dryRun && !userTier) {
      // Checked before the mkdir, which would create the directory wherever
      // a linked .github points (TODO.md, decided 2026-10-22).
      validateRealTargetDirectory(targetDir, repoOptedOut ? ".github" : ".github/agents");
      await mkdir(repoOptedOut ? join(targetDir, ".github") : agentsDir, { recursive: true });
    }

    const hashes = { ...options.recordedAgentFiles };

    for (const { def, displayName } of resolved) {
      if (!def.clients.copilot?.agent_file) continue;
      const slug = agentSlug(displayName);
      const fileName = `${slug}.agent.md`;
      const content = userTier
        ? renderUserTierAgent(def, displayName)
        : renderCopilotAgent(def, displayName);

      // The user tier renders the same bytes to a home-relative path and
      // hands them back rather than writing them here: the write goes through
      // the fan-out reconcile, so an operator's edit to one of these files is
      // recognized and left alone (ARC-038, as applied by CS-04).
      if (userTier) {
        const relativePath = userAgentFanoutPath(slug);
        userAgentFiles.push({ relativePath, client: "copilot-agents", content });
        synced.push(`~/${relativePath}`);
        continue;
      }

      // This repository takes its client files from the user tier, so it
      // gains no agent file of its own -- writing one would add a second
      // picker entry beside the tier's, not replace it.
      if (repoOptedOut) continue;

      const agentFile = `.github/agents/${fileName}`;
      // The file name comes from the roster, which is repository content: a
      // name that walks out of the repository is refused before it is read.
      if (!options.dryRun) validateRealTargetFile(targetDir, agentFile);
      const plan = await planAgentFile(
        join(agentsDir, fileName),
        content,
        displayName,
        hashes[agentFile],
        options.adoptRenderedAgentFiles === true,
      );
      if (plan === "unrecorded" || plan === "edited") {
        keptAgentFiles.push({ path: agentFile, reason: plan });
        continue;
      }

      if (!options.dryRun) {
        if (plan === "write") await writeFile(join(agentsDir, fileName), content, "utf8");
        hashes[agentFile] = hashContent(content);
        repoFiles.push(agentFile);
      } else if (plan === "write") {
        console.log(`  [dry-run] Would write: ${agentFile}`);
      }
      synced.push(agentFile);
    }

    // An adopting run that could not render every role keeps no record, so the
    // next run still recognizes the file of the role it missed.
    const missedAdoption = options.adoptRenderedAgentFiles === true && hasUnresolvedRoles;
    if (!userTier && !repoOptedOut && !options.dryRun && !missedAdoption) agentFileHashes = hashes;

    if (repoOptedOut) {
      unmanagedAgentFiles.push(...(await existingAgentFiles(agentsDir)));
    }

    // Merge spell routing + roster into copilot-instructions.md. Repository
    // continuity content, not a client discovery surface: it stays in an
    // opted-out repository (ARC-045 decision 5) and is never written at the
    // user tier, which has no repository to describe.
    if (!userTier) {
      const copilotSection = `${renderSpellRoutingSection(options.spellScope)}\n${branchNaming}${renderAgentRosterSection(resolved)}`;
      const copilotMerged = await mergeIntoFile(
        targetDir,
        ".github/copilot-instructions.md",
        copilotSection,
        { force: true, dryRun: options.dryRun },
      );
      if (copilotMerged) {
        synced.push(".github/copilot-instructions.md (agents section)");
        if (!options.dryRun) repoFiles.push(".github/copilot-instructions.md");
      }
    }
  }

  const result = (): SyncResult => ({
    repoFiles,
    synced,
    skipped,
    hasUnresolvedRoles,
    userAgentFiles,
    unmanagedAgentFiles,
    keptAgentFiles,
    ...(agentFileHashes === undefined ? {} : { agentFileHashes }),
  });

  if (userTier) return result();

  // ── Claude output ────────────────────────────────────────────────────────
  if (options.claude !== false) {
    const claudeSection = `${renderSpellRoutingSection(options.spellScope)}\n${branchNaming}${renderAgentRosterSection(resolved)}`;
    const claudeMerged = await mergeIntoFile(
      targetDir,
      "CLAUDE.md",
      claudeSection,
      { force: true, dryRun: options.dryRun },
    );
    if (claudeMerged) {
      synced.push("CLAUDE.md (agents section)");
      if (!options.dryRun) repoFiles.push("CLAUDE.md");
    }
  }

  // ── Codex output ─────────────────────────────────────────────────────────
  if (options.codex !== false) {
    const codexSection = `${renderSpellRoutingSection(options.spellScope)}\n${branchNaming}${renderAgentRosterSection(resolved)}`;
    const codexMerged = await mergeIntoFile(
      targetDir,
      "AGENTS.md",
      codexSection,
      { force: true, dryRun: options.dryRun },
    );
    if (codexMerged) {
      synced.push("AGENTS.md (agents section)");
      if (!options.dryRun) repoFiles.push("AGENTS.md");
    }
  }

  return result();
}
