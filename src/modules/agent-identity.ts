/**
 * The two questions every agent output asks of a roster entry (ARC-059
 * decision 7; features/agent-identity/architecture.md D1).
 *
 * A v1/v2 entry answers them the way it always has: its agent file is named
 * from its display name and its OpenClaw workspace from `id`. A v3 entry
 * answers from `slug` and its `openclaw` alias. Nothing else in the CLI reads
 * `id` or `slug` to build a path, so a v2 roster renders as it did before v3
 * existed, and a migration keeps a roster's paths by choosing the slug and
 * the alias, not by special-casing an output.
 */

import type { AgentAlias, AgentRosterEntry } from "../types.js";

/** Lowercase, whitespace runs to hyphens (e.g. "QA Lead" → "qa-lead"): the v2 file-name rule. */
export function displayNameSlug(displayName: string): string {
  return displayName.toLowerCase().replace(/\s+/g, "-");
}

/** True for a roster v3 entry. */
export function hasIdentity(entry: AgentRosterEntry): boolean {
  return entry.slug !== undefined;
}

/** The entry's `openclaw` alias, if it has one. */
export function openClawAlias(entry: AgentRosterEntry): AgentAlias | undefined {
  return entry.aliases?.find((alias) => alias.context === "openclaw");
}

/** The key the Copilot and user-tier agent files are named from. */
export function entryFileKey(entry: AgentRosterEntry): string {
  return entry.slug ?? displayNameSlug(entry.name ?? entry.definition);
}

/** The OpenClaw agent id: the workspace is `workspace-<id>` and the patch entry carries it. */
export function entryOpenClawId(entry: AgentRosterEntry): string {
  if (entry.slug !== undefined) return openClawAlias(entry)?.value ?? entry.slug;
  // The loader requires `id` on every v1/v2 entry.
  return entry.id as string;
}
