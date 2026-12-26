/**
 * The roster v2 → v3 migration (ARC-059 decision 5, as amended 2026-12-25;
 * features/agent-identity/architecture.md D2 and D3).
 *
 * A pure function: text in, text out, no I/O, and the minter is an argument.
 * `spell agents sync` is its only caller, because that is the one write path
 * an existing roster has; no reader ever calls it, so no reader ever mints.
 *
 * What it decides, per entry:
 *
 * - `slug` is the display name's slug, the key the entry's agent file has
 *   always been named from (`agent-identity.ts`, `displayNameSlug`).
 * - The v2 `id`, the key its OpenClaw workspace has always been named from,
 *   becomes an `openclaw` alias whenever it differs from the slug. `main` on
 *   the orchestrator is the common case, not a special one.
 *
 * Both keys survive, so the migrated roster renders the paths and bytes it
 * rendered as v2. Nothing is renamed and nothing is repaired: a roster whose
 * entries would share a slug or a workspace name, or whose name does not
 * make a valid slug, is refused with the entries named, and the file is left
 * as it was.
 *
 * The rewrite edits the YAML document model in place, so the operator's
 * comments and key order survive: `id` becomes `slug` where it stood, `ref`
 * is added first, and `derived_from`, `aliases` and `binding` are appended.
 */

import { isMap, isScalar, isSeq, parseDocument, type Document, type YAMLMap } from "yaml";
import { displayNameSlug } from "./agent-identity.js";
import { CURRENT_ROSTER_SCHEMA_VERSION, ROSTER_SLUG_PATTERN } from "./agent-schema.js";

export interface MintedEntry {
  /** Position in the roster, from 0. */
  index: number;
  name: string;
  definition: string;
  ref: string;
  slug: string;
  /** The v2 id kept as an `openclaw` alias, when it differs from the slug. */
  openclawAlias: string | null;
  /** The bundled template recorded as lineage, when the definition id matches one. */
  template: string | null;
}

export type MigrationPlan =
  | { kind: "current" }
  | { kind: "migrated"; text: string; minted: MintedEntry[] }
  | { kind: "refused"; issues: string[] };

export interface MigrationDeps {
  /** Mints one agent reference per call. */
  mint: () => string;
  /** Bundled templates by definition id (`loadBundledTemplates`). */
  templates: ReadonlyMap<string, { ref: string }>;
}

interface Candidate {
  index: number;
  map: YAMLMap;
  label: string;
  name: string;
  definition: string;
  id: string;
  slug: string;
  validSlug: boolean;
}

/** The keys the migration adds to an entry. */
const IDENTITY_KEYS = ["ref", "slug", "aliases", "derived_from", "binding"] as const;

const text = (value: unknown): string | null => (typeof value === "string" && value.length > 0 ? value : null);

/** `roster[2] "Merlin" (id: merlin)`: how an entry is named in a refusal. */
function describe(index: number, name: string, id: string): string {
  return `roster[${index}] "${name}" (id: ${id})`;
}

function findDuplicates(candidates: Candidate[], key: (c: Candidate) => string, what: string, issues: string[]): void {
  const groups = new Map<string, Candidate[]>();
  for (const candidate of candidates) {
    const value = key(candidate);
    groups.set(value, [...(groups.get(value) ?? []), candidate]);
  }
  for (const [value, group] of groups) {
    if (group.length < 2) continue;
    issues.push(`${group.map((c) => c.label).join(" and ")} would share the ${what} "${value}"`);
  }
}

/**
 * Plans the rewrite of a roster file's text. `current` when the roster is
 * already version 3 or newer; `refused` when it cannot be migrated without
 * renaming something; `migrated` with the new text otherwise. The caller has
 * already loaded the roster through `validateAgentRoster`, so a v2 entry is
 * known to have a string `definition` and `id`.
 */
export function planRosterMigration(source: string, deps: MigrationDeps): MigrationPlan {
  const doc: Document = parseDocument(source);
  if (doc.errors.length > 0) {
    return { kind: "refused", issues: [`the roster is not valid YAML: ${doc.errors[0]?.message ?? "parse error"}`] };
  }
  const version = doc.get("schema_version");
  if (typeof version === "number" && version >= CURRENT_ROSTER_SCHEMA_VERSION) return { kind: "current" };

  const roster = doc.get("roster", true);
  if (!isSeq(roster)) return { kind: "refused", issues: ["roster must be a sequence"] };

  const issues: string[] = [];
  const candidates: Candidate[] = [];
  roster.items.forEach((item, index) => {
    if (!isMap(item)) {
      issues.push(`roster[${index}] must be a mapping`);
      return;
    }
    const definition = text(item.get("definition"));
    const id = text(item.get("id"));
    if (definition === null || id === null) {
      issues.push(`roster[${index}] must have a definition and an id`);
      return;
    }
    const name = text(item.get("name")) ?? definition;
    const label = describe(index, name, id);
    // A version 2 loader accepts keys it does not know, so an entry may already
    // carry one of the keys this rewrite adds. Writing a second would make the
    // file invalid YAML, and guessing which value the operator meant is not ours to do.
    const taken = IDENTITY_KEYS.filter((key) => item.has(key));
    if (taken.length > 0) {
      issues.push(
        `${label}: it already has ${taken.map((key) => `\`${key}\``).join(", ")}, which a version 2 entry does not use ` +
          "and the migration writes itself. Remove it, then sync again",
      );
    }
    const slug = displayNameSlug(name);
    const validSlug = ROSTER_SLUG_PATTERN.test(slug);
    if (!validSlug) {
      issues.push(
        `${label}: its agent file is named "${slug}", which is not a valid slug ` +
          "(lowercase letters, digits and single hyphens). Change the name, move the file it renders to, then sync again",
      );
    }
    candidates.push({ index, map: item, label, name, definition, id, slug, validSlug });
  });

  // Every problem is reported in one run: an entry refused for its own slug still counts in the workspace check.
  findDuplicates(candidates.filter((c) => c.validSlug), (c) => c.slug, "slug", issues);
  findDuplicates(candidates, (c) => c.id, "OpenClaw workspace name", issues);
  if (issues.length > 0) return { kind: "refused", issues };

  const minted: MintedEntry[] = [];
  for (const candidate of candidates) {
    const { map, slug, id, definition } = candidate;
    const ref = deps.mint();
    const template = deps.templates.get(definition)?.ref ?? null;
    const openclawAlias = id === slug ? null : id;

    // `id` becomes `slug` where it stood, keeping any comment on either node.
    const idPair = map.items.find((pair) => isScalar(pair.key) && pair.key.value === "id");
    // The value is a scalar: an entry whose `id` is not a string was refused above.
    if (idPair && isScalar(idPair.key) && isScalar(idPair.value)) {
      idPair.key.value = "slug";
      idPair.value.value = slug;
    }

    // `ref` goes first. A comment above the entry belongs to the entry's node in
    // the YAML document model, not to its first key, so it stays above the entry.
    const refPair = doc.createPair("ref", ref);
    map.items.unshift(refPair);

    if (template !== null) map.items.push(doc.createPair("derived_from", { template, revision: null }));
    map.items.push(doc.createPair("aliases", openclawAlias === null ? [] : [{ value: openclawAlias, context: "openclaw" }]));
    map.items.push(doc.createPair("binding", "owned"));

    minted.push({ index: candidate.index, name: candidate.name, definition, ref, slug, openclawAlias, template });
  }

  const versionNode = doc.get("schema_version", true);
  if (isScalar(versionNode)) versionNode.value = CURRENT_ROSTER_SCHEMA_VERSION;
  else doc.set("schema_version", CURRENT_ROSTER_SCHEMA_VERSION);

  // No folding of long lines, and a roster written with unindented sequences keeps them.
  let output = doc.toString({ lineWidth: 0, indentSeq: !/^[A-Za-z_]+:[ \t]*\r?\n-[ \t]/m.test(source) });
  if (source.includes("\r\n")) output = output.replace(/\r?\n/g, "\r\n");
  return { kind: "migrated", text: output, minted };
}
