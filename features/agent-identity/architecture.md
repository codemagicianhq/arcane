# Architecture — Agent identity (roster v3, the migration, and the identity export)

Source: [PRD.md](PRD.md) (AI-01 to AI-16). Decision implemented:
[ARC-059 — Agent Identity: Opaque Typed References, Roster v3 by Write Path Only, and a Neutral Identity Export](../../DECISIONS.md#arc-059--agent-identity-opaque-typed-references-roster-v3-by-write-path-only-and-a-neutral-identity-export)
(Accepted 2026-11-04). Written 2026-12-25 against `main` at `f3cf7c4` (arcane-cli 1.35.1).
Stories: [stories.json](stories.json) (ID-01 to ID-13).

## Overview

Roster v3 is added as a third accepted version of one loader, not as a second model: an entry
either carries the v2 `id` or the v3 identity fields, and two small accessors answer the only two
questions an output asks ("what is this entry's file key?" and "what is its OpenClaw id?"). A v2
roster therefore renders exactly as it does today, a v3 roster renders from `slug` and the
`openclaw` alias, and the migration's whole job is to choose those two values so the answers do
not change. The migration is a pure function over the YAML document model, called from
`spell agents sync` and nowhere else; every reader stays a reader.

## What was read in the tree (2026-12-25)

Each row was checked in the checkout, not inferred.

| Fact | Where | Consequence |
| --- | --- | --- |
| AI-01 is built: `mintAgentRef`, `mintTemplateRef`, `parseRef`, UUIDv7 over `node:crypto`, with tests. | `src/modules/agent-ref.ts`, `test/agent-ref.test.ts` | No story for AI-01. ID-09 adds one exported pattern for the scanner. |
| AI-12 is done: ARC-059 is Accepted. | `DECISIONS.md:93`, `DECISIONS.md:3706` | No story for AI-12. |
| The loader refuses `schema_version: 3`. | `src/modules/agent-schema.ts:3`, the check at `:219` | ID-01. |
| The Copilot and user-tier agent files are named from the **display name's** slug, not from `id`. `id` names only the OpenClaw workspace and the patch entry. | `src/modules/agent-generator.ts:84-86`, `:535`, `:472`, `:487` | The PRD's "set `slug` to the v2 `id`" keeps paths only when `id` equals the name's slug. See D2. |
| `spell agents init` derives `id` as the name lowercased with whitespace turned into hyphens, so a custom name such as "Dr. Strange" yields `dr.-strange`. | `src/modules/agents.ts:361` | A v2 value can fall outside the v3 slug characters `[a-z0-9-]`. See D2. |
| `resolveRoster` returns `{ roster, definitionsDir, fromUserTier }`; `origin` and `definition_revision` are computed in the state collector. | `src/modules/agents.ts:88-119`, `src/modules/state/agents.ts:55-71` | ID-03 moves the computation into `resolveRoster` (AI-07). |
| The presence channel reads the roster through one seam with a `TODO(agent-identity AI-02, AI-07)`. | `src/modules/presence/agent.ts:12-14`, `TODO.md:48` | ID-03 replaces `v2Profiles` and closes that TODO item. |
| The state schema is at `1.0.0`, `agents.schema` is the constant `roster-v2`, and there is no `capabilities` key. | `src/modules/state/types.ts:15`, `src/assets/schemas/state.schema.json:346` | ID-08. |
| The denylist scan strips `{PLACEHOLDER}` tokens from a line before matching. | `src/modules/denylist-scan.ts:61` | ID-09 adds the reference strip at the same line. |
| This repository has no `.arcane/agents.yaml`; its twelve `.github/agents/*.agent.md` files are committed. | `ls .arcane`, `ls .github/agents` | The migration is exercised on fixtures, not on this repository. |
| Baseline before any change: 3406 passed, 1 failed, 81 skipped. The failure is `test/presence-client.test.ts:49` (an EPERM case), and this container runs as root. | `npx vitest run`, 2026-12-25 | Pre-existing and unrelated; not fixed here. The cause (root can signal any pid) is an inference, not checked. |

## Decisions

### D1 — One entry type, two accessors (AI-02, AI-04)

- **Options:** (A) normalize a v2 roster into the v3 shape at load; (B) a second v3 type and
  parallel code paths; (C) one entry type where `id` is v2-only and the identity fields are
  v3-only, read through two accessors.
- **Decision:** C. New module `src/modules/agent-identity.ts` exports `entryFileKey(entry)` (v3:
  `slug`; v2: the display name's slug, today's rule) and `entryOpenClawId(entry)` (v3: the
  `openclaw` alias, else `slug`; v2: `id`). Every output reads those two and nothing else.
- **Rationale:** A would have a reader invent a slug for a v2 roster, which is one step from
  minting on read (rejected by ARC-059). B doubles the generator. C makes "a v2 roster loads and
  renders exactly as before" true by construction.
- **ADR:** ARC-059 decisions 4 and 7.

### D2 — What the migration puts in `slug` (AI-03, AI-04) — **decided by the operator, 2026-12-25: A**

- **Options:** (A) `slug` is the display name's slug, and the v2 `id` is recorded as an
  `openclaw` alias whenever it differs; (B) `slug` is the v2 `id` as ARC-059 decision 5 words it;
  (C) refuse a roster where the two differ.
- **Decision:** A, chosen by the operator on 2026-12-25 from these three options.
- **Rationale:** A is the PRD's own `main` rule applied to every entry. It is the only option
  under which AI-04's "same paths, same bytes" holds for a hand-edited roster, because both
  current keys survive: the file key as `slug`, the workspace key as the alias. For a roster
  `spell agents init` wrote, A and B give identical results. A's cost: it changes the letter of
  ARC-059 decision 5, so the record is amended in the same pull request, and two entries with one
  display name are refused (they overwrite one file today).
- **A value that is not `[a-z0-9-]`** is refused with the entry named and the value shown. The PRD
  fixes the character set and offers no fallback; sanitizing silently would move a file. This is
  the author's reading, stated to the operator, not a decision the operator made.
- **ADR:** amends ARC-059 decision 5 (the amendment is drafted in ID-13 for the operator to accept with the pull request).

### D3 — The migration is a pure function over the YAML document (AI-03, AI-05)

- **Decision:** `src/modules/agent-migrate.ts` exports
  `planRosterMigration(text, { mint, templateRefs })`, returning either
  `{ kind: "migrated", text, minted }` or `{ kind: "refused", issues }`. It uses `yaml`'s
  `parseDocument`, edits nodes in place (the `id` pair becomes `slug` where it stood, `ref` goes
  first, `aliases`, `derived_from` and `binding` are appended), sets `schema_version: 3`, and
  restores CRLF line endings when the input had them. It performs no I/O and takes its minter as
  an argument, so tests are deterministic.
- `runAgentsSync` calls it only for the roster its own scope owns. A repository run that borrowed
  the user tier's roster renders it as v2 and prints one line naming `spell agents sync --user`:
  a repository command does not rewrite a file in the home directory.
- Order in `sync`: plan, refuse or print what was minted, write through `validateRealTargetFile`
  (repository scope; the user store follows its links, as `init` does), reload, render.
  `--dry-run` prints the plan and the rewritten roster and writes nothing; the references it
  shows are discarded, and the output says so.
- **ADR:** ARC-059 decision 5, ARC-057.

### D4 — Loader rules for v3 (AI-02)

- `ref` must parse as an agent reference; `slug` must match `^[a-z0-9]+(-[a-z0-9]+)*$`; `aliases`
  entries are `{ value, context }` with `context` in `openclaw | slug`; `binding` is
  `owned | shared`; `derived_from` is `{ template, revision }` with `revision` a `sha256:` hash or
  `null`. A v3 entry carrying `id` is refused. Duplicate `ref` and duplicate `slug` are hard
  errors naming both entries.
- Added beyond the PRD's list: two v3 entries that resolve to one OpenClaw workspace name are a
  hard error. It is the same silent-overwrite class the PRD's problem statement names, one
  directory over.
- `shared` loads and renders; no writer in this release produces it.

### D5 — What `init` writes (AI-03, AI-05)

- `slug` is the name lowercased, with every run of characters outside `[a-z0-9]` turned into one
  hyphen and the ends trimmed; an empty result falls back to the definition id; a collision takes
  a numeric suffix. The orchestrator gets `{ value: "main", context: "openclaw" }`.
- `derived_from.revision` is the hash of the bundled file as copied.

### D6 — Provenance at resolution (AI-07)

- `resolveRoster` gains `origin`, `profiles` (one per entry: the entry's identity plus
  `definition_revision`) and `warnings`. `fromUserTier` stays for its callers. The state collector
  and the presence seam read `profiles`; neither hashes a file itself.

### D7 — The export (AI-06, AI-08)

- `STATE_SCHEMA_VERSION` becomes `1.1.0`. Entries gain `ref`, `slug`, `aliases`, `derived_from`,
  `binding` after `definition_revision`. The existing required `id` stays: on a v3 roster it
  carries the OpenClaw id (`entryOpenClawId`), which is what the field has always meant.
- `capabilities` is a required top-level key placed immediately before `warnings`; `actions` is
  an array whose items are the enum `open | resume | instruct`.

### D8 — Scanner exemption (AI-10)

- `agent-ref.ts` exports a global pattern for a well-formed reference (registered type, version 7
  UUID). `denylist-scan.ts` strips matches beside the placeholder strip.

## Component diagram

```mermaid
flowchart LR
  subgraph write["Write paths"]
    init["spell agents init"]
    sync["spell agents sync"]
  end
  subgraph read["Read paths (never mint)"]
    list["spell agents list"]
    state["spell state --json"]
    presence["spell presence report"]
  end
  ref["agent-ref.ts"]
  migrate["agent-migrate.ts"]
  schema["agent-schema.ts (v1, v2, v3)"]
  identity["agent-identity.ts (file key, OpenClaw id)"]
  resolve["resolveRoster (origin, profiles)"]
  gen["agent-generator.ts"]
  init --> ref
  sync --> migrate --> ref
  init --> schema
  sync --> resolve --> schema
  resolve --> identity
  sync --> gen --> identity
  list --> schema
  state --> resolve
  presence --> resolve
```

## Data flow — `spell agents sync` on a v2 roster

```mermaid
sequenceDiagram
  participant O as Operator
  participant S as spell agents sync
  participant M as planRosterMigration
  participant F as .arcane/agents.yaml
  participant G as syncAgents
  O->>S: spell agents sync
  S->>F: read text
  S->>M: text, minter, template references
  alt slugs collide or a value is not a slug
    M-->>S: refused, entries named
    S-->>O: error, exit 1, nothing written
  else
    M-->>S: migrated text, minted list
    S-->>O: print what was minted
    S->>F: write (real-path checked), unless --dry-run
    S->>G: render from slug and alias
    G-->>O: same paths and bytes as the v2 run
  end
```

## Testing strategy

Vitest, as the repository uses throughout. The three criteria this work is judged on each have a
named test:

- **Identical output after migration:** `test/agent-migrate-parity.test.ts` renders a v2 fixture,
  migrates it, renders again into a second directory, and compares the full path set and every
  file's bytes, the OpenClaw workspaces and patch included. It runs for an `init`-shaped roster
  and for one whose `id` differs from its name.
- **Duplicates refused:** `test/agent-schema.test.ts` (v3 duplicate `slug`, duplicate `ref`) and
  `test/agent-migrate.test.ts` (a v2 roster that would collide, both entries named, file
  byte-identical afterwards).
- **A rename keeps its path:** `test/agent-migrate-parity.test.ts` changes `name` on a v3 roster
  and asserts the path set is unchanged and the file's content differs.

Also: comment and key-order preservation, CRLF round-trip, `--dry-run` writes nothing, read-only
commands leave a v2 file byte-identical, twelve distinct template references, the schema tests of
AI-06 and AI-08, the scanner cases of AI-10. No coverage threshold is lowered.

## Security considerations

- A `slug` becomes a file name; the v3 pattern admits no separator, dot or control character, so
  it is stricter than the v2 path-segment check it replaces. An `openclaw` alias value passes the
  existing path-segment check, since it names a directory.
- The roster write goes through the real-path check (ARC-057). No new write location, no network,
  no new dependency. A reference carries nothing about a machine or an owner (ARC-059 decision 2).

## Implementation notes

- Reviewable steps: one commit per story, in story order; each leaves the suite green.
- Requirement map: AI-02 → ID-01; AI-05 → ID-02, ID-05, ID-06; AI-07 → ID-03; AI-04 → ID-04,
  ID-07; AI-03 → ID-05, ID-06; AI-06 and AI-08 → ID-08; AI-10 → ID-09; AI-09 → ID-10; AI-11 →
  ID-11; AI-14 → ID-12; AI-13 → ID-13. AI-01 and AI-12 were already done. AI-15 and AI-16 are
  Won't Have.
- `stories.json` uses the key `stories`, as every other feature in this repository does.

## Related

- [[features/agent-identity/PRD|Agent identity PRD]] — the requirements this designs against.
- [[DECISIONS#ARC-059|ARC-059 — Agent Identity]] — the decision record it implements.
