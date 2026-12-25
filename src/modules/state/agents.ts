/**
 * The agents section (PRD ST-12, architecture D10): the effective roster
 * after precedence resolution -- the repository's roster wins; the opted-in
 * user tier applies only when the repository has none (ARC-047, as
 * `resolveRoster` already implements it) -- with provenance on every entry:
 * `origin` and `definition_revision`, the hash of the role definition file,
 * both read from `resolveRoster` (ARC-059 decision 8), never computed here.
 *
 * `schema` says which roster shape is on disk. Under `roster-v3` each entry
 * carries its own `ref`, `slug`, `aliases`, `derived_from` and `binding`;
 * under `roster-v2` those keys are null (`aliases`: []), because the export
 * never mints (state schema 1.1.0, ARC-059 decision 9). `id` keeps its
 * meaning in both: the OpenClaw agent id.
 *
 * A missing roster is null. A malformed roster propagates
 * `AgentConfigValidationError`: the command prints the loader's message and
 * exits 1 (PRD ST-12, architecture D12).
 */

import { AgentRosterNotFoundError } from "../agent-loader.js";
import { entryOpenClawId } from "../agent-identity.js";
import { resolveRoster } from "../agents.js";
import type { AgentEntry, AgentsSection } from "./types.js";

export interface CollectAgentsOptions {
  /** The home the user-tier store sits under; tests point it at a temp directory. */
  homeDir?: string;
}

export interface CollectAgentsResult {
  /** Null when no roster applies to this repository. */
  agents: AgentsSection | null;
  warnings: string[];
}

export async function collectAgents(targetDir: string, options: CollectAgentsOptions = {}): Promise<CollectAgentsResult> {
  let resolved;
  try {
    resolved = await resolveRoster(targetDir, "repo", options.homeDir);
  } catch (error) {
    if (error instanceof AgentRosterNotFoundError) return { agents: null, warnings: [] };
    throw error;
  }

  const warnings: string[] = [];
  const entries: AgentEntry[] = [];
  for (const { entry, origin, definition_revision } of resolved.profiles) {
    if (definition_revision === null) {
      warnings.push(`agents: the definition file for "${entry.definition}" (${entryOpenClawId(entry)}) is missing from its definitions directory; definition_revision is null`);
    }
    entries.push({
      definition: entry.definition,
      name: entry.name,
      id: entryOpenClawId(entry),
      epithet: entry.epithet ?? null,
      origin,
      definition_revision,
      ref: entry.ref ?? null,
      slug: entry.slug ?? null,
      aliases: (entry.aliases ?? []).map((alias) => ({ value: alias.value, context: alias.context })),
      derived_from: entry.derived_from ? { template: entry.derived_from.template, revision: entry.derived_from.revision } : null,
      binding: entry.binding ?? null,
      ...(entry.accent && { accent: { primary: entry.accent.primary, secondary: entry.accent.secondary } }),
    });
  }

  return {
    agents: {
      schema: resolved.roster.schema_version >= 3 ? "roster-v3" : "roster-v2",
      naming_strategy: resolved.roster.naming_strategy,
      agent_profile: resolved.roster.agent_profile,
      entries,
    },
    warnings,
  };
}
