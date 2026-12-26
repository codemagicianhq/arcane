/**
 * The roster seam (ARC-060 decisions 4 and 13; architecture D7, D9).
 *
 * The only presence file that touches a roster. It works on resolved
 * profiles, the shape the agent-identity PRD's AI-07 gives `resolveRoster`,
 * from one provider: `resolveRoster`, which applies the roster precedence and
 * computes `origin` and `definition_revision` (ARC-059 decision 8).
 *
 * - On a v3 roster a profile carries the entry's own `ref`, `slug` and
 *   `aliases`, so `--agent main` resolves through the `openclaw` alias.
 * - On a v2 roster `slug` is the entry's v2 `id`, `ref` is null and `aliases`
 *   is [] (ARC-060 decision 13). A reader never mints a reference and never
 *   writes a roster (ARC-059 decision 5).
 *
 * No roster, a roster the loader refuses, an unmatched `--agent` and an
 * ambiguous one all yield the null block: the reporter never fails a spell
 * over a roster, and an identity is never guessed.
 */

import { entryOpenClawId } from "../agent-identity.js";
import { resolveRoster } from "../agents.js";
import { nullAgentBlock, type AgentAlias, type AgentBlock } from "./types.js";

export interface ResolvedProfile {
  ref: string | null;
  slug: string;
  name: string | null;
  origin: "repo" | "user";
  definition_revision: string | null;
  aliases: AgentAlias[];
  /** The role definition id, e.g. "orchestrator". */
  definition: string;
}

export type ProfileProvider = (targetDir: string) => Promise<ResolvedProfile[]>;

export interface AgentDeps {
  profiles?: ProfileProvider;
  /** The home the user-tier store sits under; tests point it elsewhere. */
  homeDir?: string;
}

/** Profiles from the resolved roster, v2 or v3. Empty when no roster applies or it cannot be loaded. */
export async function rosterProfiles(targetDir: string, homeDir?: string): Promise<ResolvedProfile[]> {
  try {
    const { profiles } = await resolveRoster(targetDir, "repo", homeDir);
    return profiles.map(({ entry, origin, definition_revision }) => ({
      ref: entry.ref ?? null,
      slug: entry.slug ?? entryOpenClawId(entry),
      name: entry.name,
      origin,
      definition_revision,
      aliases: (entry.aliases ?? []).map((a) => ({ value: a.value, context: a.context })),
      definition: entry.definition,
    }));
  } catch {
    return [];
  }
}

/** A slug first; then exactly one profile holding an alias of that value, in any context. */
export function matchAgent(profiles: ResolvedProfile[], value: string): ResolvedProfile | null {
  const bySlug = profiles.filter((p) => p.slug === value);
  if (bySlug.length === 1) return bySlug[0] ?? null;
  if (bySlug.length > 1) return null;
  const byAlias = profiles.filter((p) => p.aliases.some((a) => a.value === value));
  return byAlias.length === 1 ? (byAlias[0] ?? null) : null;
}

/** ARC-060 decision 4: the roster's single orchestrator entry, else nobody. */
export function defaultAgent(profiles: ResolvedProfile[]): ResolvedProfile | null {
  const orchestrators = profiles.filter((p) => p.definition === "orchestrator");
  return orchestrators.length === 1 ? (orchestrators[0] ?? null) : null;
}

export function toAgentBlock(profile: ResolvedProfile | null): AgentBlock {
  if (profile === null) return nullAgentBlock();
  return {
    ref: profile.ref,
    slug: profile.slug,
    name: profile.name,
    origin: profile.origin,
    definition_revision: profile.definition_revision,
    aliases: profile.aliases.map((a) => ({ value: a.value, context: a.context })),
  };
}

export async function resolveSessionAgent(targetDir: string, agentFlag: string | undefined, deps: AgentDeps = {}): Promise<AgentBlock> {
  const provider = deps.profiles ?? ((dir: string) => rosterProfiles(dir, deps.homeDir));
  let profiles: ResolvedProfile[];
  try {
    profiles = await provider(targetDir);
  } catch {
    return nullAgentBlock();
  }
  return toAgentBlock(agentFlag === undefined ? defaultAgent(profiles) : matchAgent(profiles, agentFlag));
}
