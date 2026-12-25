/**
 * Shared TypeScript interfaces for the Arcane CLI.
 * No runtime code — types and interfaces only.
 */

export interface InstalledComponent {
  name: string;
  files: string[];
  installedVersion: string;
  /**
   * SHA-256 hex digest of each file's content, keyed by its entry in
   * `files`, recorded at the point the file is written (ARC-038 decision 1).
   * `spell update` compares a file's current on-disk hash against this
   * record to distinguish "untouched since install" (safe to overwrite)
   * from "operator edited it" (needs a three-way merge, not a silent
   * overwrite). Optional and per-file rather than required: an install or a
   * file written before this field existed simply has no entry, and update
   * falls back to the pre-ARC-038 unconditional-overwrite behavior for it --
   * this field protects edits made after it starts being recorded, not
   * retroactively.
   */
  fileHashes?: Record<string, string>;
}

/**
 * Where an Arcane install lives (ARC-045 decision 3 / CS-04). `"repo"` is a
 * repository's own install -- the only kind that existed before 1.1.0, and
 * still the default. `"user"` is the per-user tier: one store at `~/.arcane/`
 * holding canonical spells for every repository on the machine, with
 * generated client shims fanned out to each client's home-directory
 * discovery root (see `src/modules/user-tier.ts`). A machine-wide (all-users)
 * scope is deliberately not modeled -- it needs elevated write access, which
 * agent-policies.md forbids agents (features/codex-support/PRD.md, Won't Have).
 */
export type InstallScope = "repo" | "user";

export interface ArcaneManifest {
  version: string;
  profile: Profile;
  installedAt: string;
  components: InstalledComponent[];
  selfHosted?: boolean;
  /**
   * Which tier this manifest describes. Absent means `"repo"`, so every
   * manifest written before 1.1.0 keeps its meaning unchanged; only
   * `spell init --user` writes `"user"`, into `~/.arcane/.arcane.json`.
   */
  scope?: InstallScope;
  /**
   * User tier only: the client files the fan-out wrote outside the store,
   * keyed by home-relative POSIX path (`.agents/skills/<id>/SKILL.md`,
   * `.claude/commands/<id>.md`) with the SHA-256 of the content Arcane
   * wrote -- `fileHashes`' rule, applied to files that live outside any
   * Arcane target directory. A later `update`/`uninstall --user` deletes or
   * rewrites only a file whose content still matches its entry; an edited
   * file is kept and reported, and a same-named file with no entry was never
   * Arcane's and is never claimed.
   */
  fanout?: Record<string, string>;
  /**
   * Repository tier only: the `.github/agents` files `spell agents init|sync`
   * wrote, keyed by repository-relative POSIX path with the SHA-256 of the
   * content -- `fanout`'s rule for the files ARC-047 renders into the
   * repository. A file whose content no longer matches its entry, or that has
   * none, is the operator's and is not overwritten (ARC-038). Absent until a
   * run has rendered agent files; empty when it wrote none of them.
   */
  agentFiles?: Record<string, string>;
  /**
   * Repository tier only (ARC-045 decision 4 / CS-05): where THIS repository
   * gets its spells. Absent means `"repo"` -- the repository carries its own
   * canonical spells and generated client shims, which is what every install
   * before 1.2.0 does and still the default. `"user"` opts the repository
   * out: the `spells-*` components install nothing here and every client
   * reads the machine-wide store instead (`spell init --user`), so one
   * workspace holding several Arcane repositories shows one set of
   * `/spell-*` entries rather than one per folder.
   *
   * Distinct from `scope` above, and deliberately so: `scope` says what a
   * manifest IS (a repository install, or the user store itself), while this
   * says where a repository takes its spells FROM. The store never carries
   * it -- the store is the thing being pointed at. Governance, continuity
   * files and repository configuration never move tier (ARC-045 decision 5).
   */
  spell_scope?: InstallScope;
  /**
   * USER STORE ONLY. The answer `spell init` should pre-select for its
   * spell-scope question in a NEW repository on this machine (ARC-048).
   *
   * A preference, never a default: it changes which answer is highlighted for
   * someone who is being asked and can say no. It is read only at `init`
   * time, so no existing repository's manifest is ever rewritten by setting
   * it, and a repository with no `spell_scope` field still means "repo"
   * permanently -- that is the part this deliberately does NOT change.
   */
  default_spell_scope?: InstallScope;
  /** Optional repository-owned commit attribution convention (#450). */
  attribution_convention?: { author: "operator"; trailers: Record<string, string> };
  tracking_mode?: TrackingMode;
  external_provider?: ExternalProvider | null;
  /**
   * Declares this repo as a hub that manages other ventures (idea books,
   * spell-manifest promotion, venture registry). Absent means "consumer" —
   * the default for every install. Never inferred from repo content (e.g.
   * a `ventures/` directory or a particular repository name). Venture spells
   * check the declared role before writing hub records. Only an explicit
   * operator answer to the hub question or retrofit wizard sets this role.
   */
  role?: HubRole;
  /**
   * Directory holding venture/business folders in a hub repo. Defaults to
   * "ventures" when `role` is "hub" and this is unset.
   */
  business_root?: string;
  /**
   * Directory holding this repository's own subject matter, when the repo IS
   * one subject rather than a portfolio of ventures (EF-07). Independent of
   * `business_root` and may coexist with it; where both apply to a shared
   * document, the subject root wins.
   *
   * `"."` is a supported value meaning the repository root itself is the
   * subject tree — documents sit alongside Arcane's own files rather than
   * under a wrapper directory. That matters for adoption: an existing archive
   * can come under governance without being restructured first.
   *
   * `null` means "asked, and this repo has no single subject root" (a
   * portfolio) — distinct from `undefined`, which means the question has
   * never been put to the operator. Same asked-but-none semantics
   * `external_provider: null` already carries.
   */
  subject_root?: string | null;
  /**
   * Whether this repository's contents are sensitive by default (EF-12).
   * `"sensitive"` switches agents to reference-not-transcribe behaviour: cite
   * document paths rather than copying contents into journals, decisions, or
   * commit messages, and retain no screenshots of them.
   *
   * Declared once for the whole repository rather than inferred per file —
   * content-based sensitivity detection is unreliable for general documents
   * (see the docs-mode PRD's rejection of scanning as a primary mechanism).
   */
  content_sensitivity?: ContentSensitivity;
  /**
   * Whether this repository may push to a remote (EF-09).
   *
   * - `"open"` (default, and the value every existing install behaves as)
   *   — no change from today.
   * - `"guarded"` — no technical control installed, but the operator is
   *   reminded that this repository was flagged as sensitive.
   * - `"blocked"` — a pre-push hook and a disabled push URL, so an accidental
   *   `git push` fails. Not tamper-proof by design: the threat modelled is an
   *   accidental push, not a determined operator (see features/push-safety/PRD.md).
   *
   * Reversed only by `spell unblock-push`, never as a side effect of another
   * command.
   */
  push_policy?: PushPolicy;
  /**
   * ISO timestamp of the last `spell unblock-push`. Present only if a block
   * was ever lifted -- the PRD requires the change be a visible, recorded
   * event rather than a silent flag flip.
   */
  push_policy_unblocked_at?: string;
  /**
   * Repository-relative path prefixes to exclude from the secrets/org-leak
   * scan (ARC-037). Matched as a literal substring against the file's
   * repo-relative path -- the same semantics `SCAN_EXCLUDED_PREFIXES` already
   * used before this field existed, not a glob. Use sparingly: an exclusion
   * is a scan blind spot for that path, not a suppression of one confirmed
   * false positive elsewhere in the same file.
   */
  secretsScanExcludePrefixes?: string[];
  /**
   * The vocabulary `spell-save-idea` draws an idea's `[#tag]` from (PRD D-10,
   * #261). `"extend"` adds `tags` to the default vocabulary; `"replace"` uses
   * `tags` alone. Absent means today's free-form inference. Set by hand --
   * there is no retrofit question for it.
   */
  idea_tags?: IdeaTags;
  /**
   * Where `spell-todo --prune` moves checked TODO items (#415). Absent means
   * `DONE.md` beside the TODO book; a string is a path relative to the TODO
   * book's directory; `false` opts out, and `--prune` deletes checked items
   * instead of moving them. The done book is append-only. Set by hand --
   * there is no retrofit question for it.
   */
  todo_done_book?: string | false;
}

export interface IdeaTags {
  mode: "extend" | "replace";
  tags: string[];
}

export type HubRole = "hub" | "consumer";

export type ContentSensitivity = "standard" | "sensitive";

export type PushPolicy = "open" | "guarded" | "blocked";

export type TrackingMode = "internal" | "external";
/**
 * ARC-011's already-shipped vocabulary (spell-open-session.prompt.md,
 * spell-plan.prompt.md) plus `"github"` (ARC-032 implementation note,
 * 2026-08-31, BC-09). Not "azure-devops"/"gitlab" -- those were never used
 * anywhere. `"github"` was also removed once before, by ARC-032 itself, for
 * that same reason -- but this addition is not a reversion of that fix:
 * ARC-032 dropped it because nothing read or wrote it; this one exists
 * because `spell-bug`/`spell-plan`/`spell-scope`/`spell-suggest-feature`/
 * `spell-full-cycle` now have a real, working `gh issue` branch that does.
 */
export type ExternalProvider = "ado" | "github" | "jira" | "other";

export interface RegistryComponent {
  name: string;
  description: string;
  files: string[];
  /**
   * Directories to copy recursively (relative to assets root → target root).
   * Each entry is a path like ".github/agents" — the entire directory
   * tree is copied, preserving structure. (Spells are file-listed, not
   * directory-copied: `.arcane/spells/_fragments/` must never ship.)
   */
  directories?: string[];
  /**
   * When true, the files are the operator's: created when absent, and never
   * overwritten once present, by any command, `--force` included (ARC-019).
   * Used for project documents and ignore rules (TODO.md, .gitignore).
   */
  skipExisting?: boolean;
  /**
   * When true, `spell update` never CREATES this component's files — it
   * reports them as missing instead. `init` and `add` install normally.
   *
   * For files whose mere appearance changes how Git treats an existing
   * repository: dropping a `.gitattributes` carrying `text=auto eol=lf` into a
   * live repo triggers a renormalization that can touch every tracked file.
   * That is a legitimate thing for an operator to choose, and an illegitimate
   * thing to do to them silently during a routine version upgrade (EF-17).
   */
  initOnly?: boolean;
  /**
   * Maps an installed path (as it appears in `files`, and therefore in the
   * manifest) to a different path under the assets root to copy it FROM.
   *
   * Needed for files whose installed name is a dotfile that must not exist as
   * a dotfile inside the package itself: a nested `.gitignore` shipped in an
   * npm tarball can silently exclude sibling files from the published package,
   * and a nested `.gitattributes` would apply its rules to Arcane's own source
   * tree. Storing the target path in `files` keeps uninstall correct, since
   * the manifest records what actually landed in the repository.
   */
  sourceOverrides?: Record<string, string>;
  /**
   * Other components this one's content cites and works best with -- e.g. a
   * spell that defers its rationale to a governance doc. Never installed
   * automatically: `spell doctor` and `spell update` report a missing one,
   * with its `spell add` line.
   */
  requires?: string[];
}

/**
 * A spell or component that no longer exists under its old name (#279).
 * `spell update` names it, with its successors and reason, whenever a
 * manifest still tracks it -- so nobody has to guess what replaced it.
 */
export interface RegistryRetirement {
  /** The old spell id (`spell-*`) or registry component name. */
  name: string;
  kind: "spell" | "component";
  /** What replaces it; empty when it was retired outright. */
  successors: readonly string[];
  /** One line: why it changed, and where the record is. */
  reason: string;
  /**
   * The component's files were the operator's from the moment they were
   * written (`skipExisting` while it shipped). On retirement, `spell update`
   * releases an edited or never-hashed copy from tracking instead of
   * reporting it as an orphan on every run; an untouched copy keeps the
   * ordinary orphan path, so `--prune` can still remove it (#328).
   */
  userOwned?: boolean;
}

export type Profile = "full" | "lite" | "governance-only" | "methodology" | "docs";

export interface ProfileDefinition {
  id: Profile;
  displayName: string;
  description: string;
  /** Names of the components included in this profile (expanded — no wildcards). */
  components: string[];
}

/**
 * Raw answers to the manifest questions, as passed on the command line
 * (`--role`, `--tracking-mode`, ...; PRD D-02). Unvalidated strings: hub.ts's
 * resolveManifestFlags validates them with the manifest's own validators.
 */
export interface ManifestFlags {
  role?: string;
  trackingMode?: string;
  externalProvider?: string;
  contentSensitivity?: string;
  pushPolicy?: string;
  subjectRoot?: string;
}

export interface SpellInitOptions {
  profile?: Profile;
  force?: boolean;
  dryRun?: boolean;
  /** Install the per-user tier at `~/.arcane` instead of a repository (CS-04). */
  user?: boolean;
  /** Preset answers to the manifest questions (PRD D-02). */
  manifestFlags?: ManifestFlags;
}

export interface SpellAddOptions {
  force?: boolean;
  dryRun?: boolean;
}

export interface SpellUpdateOptions {
  dryRun?: boolean;
  /** Delete orphaned managed files (TODO.md T10 / ARC-038), hash-checked so an edited file is reported, never silently destroyed. */
  prune?: boolean;
  /** Update the per-user tier at `~/.arcane` instead of a repository (CS-04). */
  user?: boolean;
  /**
   * Record the answer `spell init` should pre-select for its spell-scope
   * question in NEW repositories on this machine (ARC-048). `--user` only:
   * the preference lives in the store, not in any repository.
   */
  defaultScope?: InstallScope;
  /** Preset answers to the retrofit questions (PRD D-02). */
  manifestFlags?: ManifestFlags;
  /** Install every newly available component without asking (R-293b, ARC-052). Repository scope only. */
  addNew?: boolean;
}

export interface VersionCheckResult {
  current: string;
  latest: string | null;
  updateAvailable: boolean;
  error?: string;
}

// ─── Agent system types ───────────────────────────────────────────────────────

export type NamingStrategy = "arcanos" | "generic" | "random" | "custom";
export type AgentProfileId = "base" | "full" | "custom";
export type PowerLevel =
  | "Spectator"
  | "Apprentice"
  | "Wizard"
  | "Sorcerer"
  | "Magus"
  | "Archmage";
export type AgentCategory =
  | "engineering"
  | "operations"
  | "quality"
  | "research";

export interface AgentModelConfig {
  primary: string;
  fallback: string[];
}

export interface AgentToolConfig {
  allowed: string[];
  denied: string[];
}

export interface AgentAutonomyConfig {
  default_power_level: PowerLevel;
  exec_allowed: boolean;
}

export interface AgentSpawnConfig {
  can_spawn: boolean;
  spawnable_by: string[];
}

export interface AgentClientConfig {
  openclaw?: { workspace_prefix: string };
  copilot?: { agent_file: boolean };
  claude?: { include_in_instructions: boolean };
  codex?: { include_in_agents_md: boolean };
}

export interface AgentPersona {
  description: string;
  behavioral_rules: string[];
  personality?: string;
  voice?: string;
  visual_description?: string;
  catchphrases?: string[];
}

export interface AgentDefinition {
  id: string;
  /** `arcane:template:<uuid>`: the bundled template's own reference (ARC-059 decision 6). Absent on a custom definition. */
  template_ref?: string;
  role: string;
  category: AgentCategory;
  persona: AgentPersona;
  model: AgentModelConfig;
  tools: AgentToolConfig;
  autonomy: AgentAutonomyConfig;
  spawn: AgentSpawnConfig;
  clients: AgentClientConfig;
}

export interface AgentAccent {
  /** Opaque six-digit hex color, including the leading #. */
  primary: string;
  secondary: string;
}

/** Where an alias is meaningful: a harness id, or a slug the entry used to have (ARC-059 decision 3). */
export type AgentAliasContext = "openclaw" | "slug";

export interface AgentAlias {
  value: string;
  context: AgentAliasContext;
}

/** The template an entry was installed from; `revision` is null when it was not recorded. */
export interface AgentDerivedFrom {
  template: string;
  revision: string | null;
}

export type AgentBinding = "owned" | "shared";

/**
 * One roster entry. A v1 or v2 entry carries `id` and none of the identity
 * fields; a v3 entry carries `ref`, `slug`, `aliases` and `binding` and never
 * `id` (ARC-059 decision 4). Outputs read neither directly: they ask
 * `entryFileKey` and `entryOpenClawId` (`agent-identity.ts`).
 */
export interface AgentRosterEntry {
  /** Role ID from the canonical definition (e.g. "fullstack-dev") */
  definition: string;
  /** Assigned display name (null until naming strategy is applied) */
  name: string | null;
  /** Roster v1/v2 only: the OpenClaw agent ID (e.g. "lafayette", "main" for the orchestrator). */
  id?: string;
  /** Roster v3: `arcane:agent:<uuid>`, unique in the roster. */
  ref?: string;
  /** Roster v3: the stable key output files are named from, unique in the roster. */
  slug?: string;
  /** Roster v3: context-qualified aliases. */
  aliases?: AgentAlias[];
  /** Roster v3, optional: template lineage. */
  derived_from?: AgentDerivedFrom;
  /** Roster v3: `owned`; `shared` is reserved and written by nothing in this release. */
  binding?: AgentBinding;
  /** Naming-strategy-bound epithet (e.g. "the Archmage") — present only for arcanos naming. */
  epithet?: string;
  accent?: AgentAccent;
}

export interface OpenClawAgentConfig {
  enabled: boolean;
  /** Path to OpenClaw workspace root — supports ~ expansion */
  workspace_root: string;
}

export interface AgentRoster {
  schema_version: number;
  naming_strategy: NamingStrategy;
  agent_profile: AgentProfileId;
  openclaw: OpenClawAgentConfig;
  roster: AgentRosterEntry[];
}

export interface AgentSyncOptions {
  dryRun?: boolean;
  force?: boolean;
  /** If false, skip OpenClaw output. Defaults to true. */
  openclaw?: boolean;
  /** If false, skip Copilot output. Defaults to true. */
  copilot?: boolean;
  /** If false, skip Claude output. Defaults to true. */
  claude?: boolean;
  /** If false, skip Codex output. Defaults to true. */
  codex?: boolean;
  /**
   * Which tier this run writes (CS-06 / ARC-047). `"user"` renders the agent
   * files to the home fan-out and writes no marker merges and no OpenClaw
   * workspaces; absent or `"repo"` is today's behavior.
   */
  scope?: InstallScope;
  /**
   * The REPOSITORY's `spell_scope`, when this is a repo-tier run. `"user"`
   * means the repository takes its client files from the user tier, so it
   * receives no `.github/agents` files -- its roster tables still merge.
   */
  spellScope?: InstallScope;
  /**
   * Where per-role definition files are read from, preferred over the bundled
   * assets. Set when a repository's roster came from the user tier instead of
   * from itself, so the store's customized roles travel with it.
   */
  definitionsDir?: string;
  /** The manifest's `agentFiles` record, when it keeps one. */
  recordedAgentFiles?: Record<string, string>;
}

export interface AgentInitOptions {
  profile?: AgentProfileId;
  naming?: NamingStrategy;
  dryRun?: boolean;
  force?: boolean;
  /** Which tier to initialize: the user tier's store, or this repository. */
  scope?: InstallScope;
}

// ─── Delegation records (BC-19: solo-operator mode, no roster required) ──────

export type DelegationStatus = "active" | "revoked";

/**
 * A single standing-authority grant, recorded explicitly instead of living as
 * ad hoc prose. Parallel to agent-policies.md's roster-based power-level
 * matrix, for repos with no installed .arcane/agents.yaml roster at all.
 */
export interface Delegation {
  id: string;
  grantedBy: string;
  grantedAt: string;
  scope: string;
  permittedActions: string[];
  excludedActions: string[];
  status: DelegationStatus;
  /** How to revoke this specific grant -- always a git-native action. */
  revocation: string;
}

export interface DelegationsFile {
  delegations: Delegation[];
  /** Temporary records are validated separately; legacy entries never grant run authority. */
  runGrants?: import("./modules/run-grants.js").RunGrant[];
}
