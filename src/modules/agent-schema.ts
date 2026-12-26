import type { AgentDefinition, AgentRoster } from "../types.js";
import { parseRef } from "./agent-ref.js";

/** The newest roster version this CLI reads and the one its writers produce (ARC-059 decision 4). */
export const CURRENT_ROSTER_SCHEMA_VERSION = 3;
/** A v3 slug: lowercase letters, digits and single interior hyphens. It becomes a file name. */
export const ROSTER_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ALIAS_CONTEXTS = new Set(["openclaw", "slug"]);
const BINDINGS = new Set(["owned", "shared"]);
const REVISION_PATTERN = /^sha256:[0-9a-f]{64}$/;
const POWER_LEVELS = new Set([
  "Spectator",
  "Apprentice",
  "Wizard",
  "Sorcerer",
  "Magus",
  "Archmage",
]);
const AGENT_CATEGORIES = new Set([
  "engineering",
  "operations",
  "quality",
  "research",
]);
const NAMING_STRATEGIES = new Set(["arcanos", "generic", "random", "custom"]);
const AGENT_PROFILES = new Set(["base", "full", "custom"]);

type RecordValue = Record<string, unknown>;

export class AgentConfigValidationError extends Error {
  constructor(source: string, issues: string[]) {
    super(`Invalid agent configuration in ${source}:\n- ${issues.join("\n- ")}`);
    this.name = "AgentConfigValidationError";
  }
}

function isRecord(value: unknown): value is RecordValue {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requireRecord(
  value: unknown,
  path: string,
  issues: string[],
): RecordValue | undefined {
  if (!isRecord(value)) {
    issues.push(`${path} must be an object`);
    return undefined;
  }
  return value;
}

function requireString(value: unknown, path: string, issues: string[]) {
  if (typeof value !== "string" || value.trim().length === 0) {
    issues.push(`${path} must be a non-empty string`);
  }
}

function requireBoolean(value: unknown, path: string, issues: string[]) {
  if (typeof value !== "boolean") issues.push(`${path} must be a boolean`);
}

function requireStringArray(value: unknown, path: string, issues: string[]) {
  if (!Array.isArray(value) || value.some((entry) => typeof entry !== "string")) {
    issues.push(`${path} must be an array of strings`);
  }
}

function requireEnum(
  value: unknown,
  allowed: Set<string>,
  path: string,
  issues: string[],
) {
  if (typeof value !== "string" || !allowed.has(value)) {
    issues.push(`${path} must be one of: ${[...allowed].join(", ")}`);
  }
}

function validateOptionalClient(
  clients: RecordValue,
  key: string,
  property: string,
  expected: "string" | "boolean",
  issues: string[],
) {
  if (clients[key] === undefined) return;
  const client = requireRecord(clients[key], `clients.${key}`, issues);
  if (!client) return;
  if (expected === "string") {
    requireString(client[property], `clients.${key}.${property}`, issues);
  } else {
    requireBoolean(client[property], `clients.${key}.${property}`, issues);
  }
}

export function validateAgentDefinition(
  value: unknown,
  source: string,
): AgentDefinition {
  const issues: string[] = [];
  const definition = requireRecord(value, "definition", issues);
  if (!definition) throw new AgentConfigValidationError(source, issues);

  requireString(definition.id, "id", issues);
  if (definition.template_ref !== undefined) {
    const template = parseRef(definition.template_ref, "template");
    if (!template.ok) issues.push(`template_ref is not a template reference: ${template.reason}`);
  }
  requireString(definition.role, "role", issues);
  requireEnum(definition.category, AGENT_CATEGORIES, "category", issues);

  const persona = requireRecord(definition.persona, "persona", issues);
  if (persona) {
    requireString(persona.description, "persona.description", issues);
    requireStringArray(persona.behavioral_rules, "persona.behavioral_rules", issues);
    for (const key of ["personality", "voice", "visual_description"] as const) {
      if (persona[key] !== undefined) requireString(persona[key], `persona.${key}`, issues);
    }
    if (persona.catchphrases !== undefined) {
      requireStringArray(persona.catchphrases, "persona.catchphrases", issues);
    }
  }

  const model = requireRecord(definition.model, "model", issues);
  if (model) {
    requireString(model.primary, "model.primary", issues);
    requireStringArray(model.fallback, "model.fallback", issues);
  }

  const tools = requireRecord(definition.tools, "tools", issues);
  if (tools) {
    requireStringArray(tools.allowed, "tools.allowed", issues);
    requireStringArray(tools.denied, "tools.denied", issues);
  }

  const autonomy = requireRecord(definition.autonomy, "autonomy", issues);
  if (autonomy) {
    requireEnum(
      autonomy.default_power_level,
      POWER_LEVELS,
      "autonomy.default_power_level",
      issues,
    );
    requireBoolean(autonomy.exec_allowed, "autonomy.exec_allowed", issues);
  }

  const spawn = requireRecord(definition.spawn, "spawn", issues);
  if (spawn) {
    requireBoolean(spawn.can_spawn, "spawn.can_spawn", issues);
    requireStringArray(spawn.spawnable_by, "spawn.spawnable_by", issues);
  }

  const clients = requireRecord(definition.clients, "clients", issues);
  if (clients) {
    validateOptionalClient(clients, "openclaw", "workspace_prefix", "string", issues);
    validateOptionalClient(clients, "copilot", "agent_file", "boolean", issues);
    validateOptionalClient(clients, "claude", "include_in_instructions", "boolean", issues);
    validateOptionalClient(clients, "codex", "include_in_agents_md", "boolean", issues);
  }

  if (issues.length > 0) throw new AgentConfigValidationError(source, issues);
  return definition as unknown as AgentDefinition;
}

/** A C0 control character or DEL: a newline in a roster value is rendered unescaped into appended files. */
function hasControlCharacter(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

/** Where every roster's OpenClaw workspaces live: the default root, or a folder inside it. */
export const OPENCLAW_HOME = "~/.openclaw";

/**
 * A roster value that becomes one file or directory name (`name` ->
 * `.github/agents/<slug>.agent.md`, `id` -> `workspace-<id>`): a string with
 * no control character, no path separator, and not `.` or `..`. `agents.yaml`
 * is repository content, so these are refused when it loads rather than at
 * each write (TODO.md, "roster names, ids and the OpenClaw root ... become
 * file paths unchecked").
 */
function requirePathSegment(value: unknown, field: string, issues: string[]): void {
  if (typeof value !== "string") {
    requireString(value, field, issues);
    return;
  }
  const trimmed = value.trim();
  if (trimmed === "" || trimmed === "." || trimmed === "..") {
    issues.push(`${field} must name something other than "${value}"`);
  } else if (hasControlCharacter(value)) {
    issues.push(`${field} must not contain a control character such as a newline`);
  } else if (/[\\/]/.test(value)) {
    issues.push(`${field} must not contain "/" or "\\"; it becomes a file name`);
  }
}

/** `~/.openclaw` or a folder inside it, spelled with forward slashes and no `.` or `..` segment (operator decision 2026-11-04). */
function requireOpenClawRoot(value: unknown, field: string, issues: string[]): void {
  if (typeof value !== "string") {
    requireString(value, field, issues);
    return;
  }
  const segments = value.split("/");
  const insideHome =
    (value === OPENCLAW_HOME || value.startsWith(`${OPENCLAW_HOME}/`)) &&
    !hasControlCharacter(value) &&
    !value.includes("\\") &&
    !segments.slice(2).some((s) => s === "." || s === "..");
  if (!insideHome) {
    issues.push(`${field} must be "${OPENCLAW_HOME}" or a folder inside it, not "${value}"`);
  }
}

/** The identity fields of one roster v3 entry (ARC-059 decision 4). */
function validateIdentityFields(item: RecordValue, index: number, issues: string[]): void {
  const at = `roster[${index}]`;
  if (item.id !== undefined) {
    issues.push(`${at}.id is not a roster v3 field; v3 uses slug, with the OpenClaw id as an alias`);
  }

  const ref = parseRef(item.ref, "agent");
  if (!ref.ok) issues.push(`${at}.ref is not an agent reference: ${ref.reason}`);

  if (typeof item.slug !== "string" || !ROSTER_SLUG_PATTERN.test(item.slug)) {
    issues.push(`${at}.slug must be lowercase letters, digits and single hyphens (it becomes a file name)`);
  }

  if (!Array.isArray(item.aliases)) {
    issues.push(`${at}.aliases must be an array`);
  } else {
    item.aliases.forEach((alias, aliasIndex) => {
      const field = `${at}.aliases[${aliasIndex}]`;
      const record = requireRecord(alias, field, issues);
      if (!record) return;
      if (typeof record.context !== "string" || !ALIAS_CONTEXTS.has(record.context)) {
        issues.push(`${field}.context must be one of: ${[...ALIAS_CONTEXTS].join(", ")}`);
      }
      // An openclaw alias names a workspace directory, a slug alias a former file name.
      requirePathSegment(record.value, `${field}.value`, issues);
    });
    const openclaw = item.aliases.filter((a) => isRecord(a) && a.context === "openclaw");
    if (openclaw.length > 1) issues.push(`${at}.aliases must hold at most one openclaw alias`);
  }

  if (typeof item.binding !== "string" || !BINDINGS.has(item.binding)) {
    issues.push(`${at}.binding must be one of: ${[...BINDINGS].join(", ")}`);
  }

  if (item.derived_from !== undefined) {
    const field = `${at}.derived_from`;
    const derived = requireRecord(item.derived_from, field, issues);
    if (derived) {
      const template = parseRef(derived.template, "template");
      if (!template.ok) issues.push(`${field}.template is not a template reference: ${template.reason}`);
      if (derived.revision !== null && (typeof derived.revision !== "string" || !REVISION_PATTERN.test(derived.revision))) {
        issues.push(`${field}.revision must be "sha256:" followed by 64 hex digits, or null`);
      }
    }
  }
}

/** The OpenClaw workspace key of a v3 record: its openclaw alias, else its slug. */
function openClawKey(item: RecordValue): unknown {
  const alias = Array.isArray(item.aliases)
    ? item.aliases.find((a) => isRecord(a) && a.context === "openclaw")
    : undefined;
  return isRecord(alias) ? alias.value : item.slug;
}

/**
 * No two v3 entries share a reference, a slug or an OpenClaw workspace name.
 * Each would have one entry silently overwrite another's output, the failure
 * ARC-059 exists to end, so each is a hard error naming both entries.
 */
function requireUniqueIdentities(entries: unknown[], issues: string[]): void {
  const checks: Array<[string, (item: RecordValue) => unknown]> = [
    ["ref", (item) => item.ref],
    ["slug", (item) => item.slug],
    ["OpenClaw workspace name", openClawKey],
  ];
  for (const [label, read] of checks) {
    const seen = new Map<string, number>();
    entries.forEach((entry, index) => {
      if (!isRecord(entry)) return;
      const value = read(entry);
      if (typeof value !== "string" || value === "") return;
      const first = seen.get(value);
      if (first === undefined) seen.set(value, index);
      else issues.push(`roster[${index}] and roster[${first}] have the same ${label} "${value}"`);
    });
  }
}

export function validateAgentRoster(value: unknown, source: string): AgentRoster {
  const issues: string[] = [];
  const parsed = requireRecord(value, "roster", issues);
  if (!parsed) throw new AgentConfigValidationError(source, issues);

  const version = parsed.schema_version;
  if (!Number.isInteger(version)) {
    throw new AgentConfigValidationError(source, [
      "schema_version must be an integer; run \"spell agents init\" with a compatible Arcane CLI",
    ]);
  }
  if ((version as number) > CURRENT_ROSTER_SCHEMA_VERSION) {
    throw new AgentConfigValidationError(source, [
      `schema_version ${version} is newer than supported version ${CURRENT_ROSTER_SCHEMA_VERSION}; upgrade Arcane before reading this roster`,
    ]);
  }
  if ((version as number) < 1) {
    throw new AgentConfigValidationError(source, [
      `schema_version ${version} is unsupported; supported versions are 1, 2 and ${CURRENT_ROSTER_SCHEMA_VERSION}`,
    ]);
  }

  // Version 1 has always been read as version 2: the two differ in nothing the loader checks.
  const roster = version === 1 ? { ...parsed, schema_version: 2 } : parsed;
  const v3 = version === 3;
  requireEnum(roster.naming_strategy, NAMING_STRATEGIES, "naming_strategy", issues);
  requireEnum(roster.agent_profile, AGENT_PROFILES, "agent_profile", issues);

  const openclaw = requireRecord(roster.openclaw, "openclaw", issues);
  if (openclaw) {
    requireBoolean(openclaw.enabled, "openclaw.enabled", issues);
    requireOpenClawRoot(openclaw.workspace_root, "openclaw.workspace_root", issues);
  }

  if (!Array.isArray(roster.roster)) {
    issues.push("roster must be an array");
  } else {
    roster.roster.forEach((entry, index) => {
      const item = requireRecord(entry, `roster[${index}]`, issues);
      if (!item) return;
      requireString(item.definition, `roster[${index}].definition`, issues);
      if (item.name !== null) requirePathSegment(item.name, `roster[${index}].name`, issues);
      if (v3) validateIdentityFields(item, index, issues);
      else requirePathSegment(item.id, `roster[${index}].id`, issues);
      if (item.accent !== undefined) {
        const field = `roster[${index}].accent`;
        const accent = requireRecord(item.accent, field, issues);
        if (accent) {
          for (const key of ["primary", "secondary"] as const) {
            const color = accent[key];
            if (typeof color !== "string" || !/^#[0-9a-f]{6}$/i.test(color)) {
              issues.push(`${field}.${key} must be a six-digit hex color such as "#336699"`);
            }
          }
        }
      }
      if (item.epithet !== undefined) {
        requireString(item.epithet, `roster[${index}].epithet`, issues);
        // Rendered beside the name in the same appended roster section.
        if (typeof item.epithet === "string" && hasControlCharacter(item.epithet)) {
          issues.push(`roster[${index}].epithet must not contain a control character such as a newline`);
        }
      }
    });
    if (v3) requireUniqueIdentities(roster.roster, issues);
  }

  if (issues.length > 0) throw new AgentConfigValidationError(source, issues);
  return roster as unknown as AgentRoster;
}