import type { Profile, RegistryComponent, ProfileDefinition, RegistryRetirement } from "../types.js";
import { PROFILE_CONFIGS } from "../config/profiles.js";

export class ComponentNotFoundError extends Error {
  constructor(name: string, available: string[]) {
    super(
      `Component "${name}" not found. Available components: ${available.join(", ")}`,
    );
    this.name = "ComponentNotFoundError";
  }
}

// ─── Component definitions ───────────────────────────────────────────────────
// File paths are relative to src/assets/ (source) / dist/assets/ (published).

const COMPONENTS: RegistryComponent[] = [
  // Governance
  {
    name: "git-conventions",
    description: "Git branching, commit message, and PR conventions",
    files: [".arcane/governance/git-conventions.md"],
  },
  {
    name: "testing-standards",
    description: "Testing framework selection, coverage thresholds, and CI gates",
    files: [".arcane/governance/testing-standards.md"],
  },
  {
    name: "framework-decisions",
    description: "Offline reference for legacy framework ADR citations",
    files: [".arcane/governance/framework-decisions.md"],
  },
  {
    name: "decision-documentation-standard",
    description: "ADR format and decision-logging conventions",
    files: [".arcane/governance/decision-documentation-standard.md"],
  },
  {
    name: "agent-work-queue-model",
    description: "Work queue model for AI agent task assignment and tracking",
    files: [".arcane/governance/agent-work-queue-model.md"],
  },
  {
    name: "naming-conventions",
    description: "Machine, agent, and service naming rules (three-tier model)",
    files: [".arcane/governance/naming-conventions.md"],
  },
  {
    name: "agent-policies",
    description: "Agent autonomy levels, power levels, and operational constraints",
    files: [".arcane/governance/agent-policies.md"],
  },
  {
    name: "threat-model",
    description: "Security threat model covering STRIDE categories and mitigations",
    files: [".arcane/governance/threat-model.md"],
  },
  {
    name: "security-review-contract",
    description: "Reviewer prompt and answer schema for automated pull request security reviews",
    files: [
      ".arcane/security/review-prompt.md", ".arcane/security/review-answer.schema.json",
      ".arcane/security/local-review-prompt.md", ".arcane/security/local-review-answer.schema.json",
    ],
  },
  {
    name: "hardening-checklist",
    description: "Production hardening checklist for infrastructure and agents",
    files: [".arcane/governance/hardening-checklist.md"],
  },
  {
    name: "authentication-strategy",
    description: "Authentication patterns, token management, and identity strategy",
    files: [".arcane/governance/authentication-strategy.md"],
  },
  {
    name: "new-business-setup",
    description: "Step-by-step playbook for bootstrapping a new business unit",
    files: [".arcane/governance/new-business-setup.md"],
  },
  {
    name: "agent-approved-paths",
    description: "Approved repository paths and access boundaries for agents",
    files: [".arcane/governance/agent-approved-paths.md"],
  },
  {
    name: "portable-bootstrap",
    description: "Portable AI context bootstrap for onboarding new AI clients",
    files: [".arcane/governance/portable-bootstrap.md"],
  },
  // Governance — methodology
  {
    name: "development-methodology",
    description: "Spell Loop development methodology",
    files: [".arcane/governance/development-methodology.md"],
  },
  {
    name: "cicd-standards",
    description: "CI/CD pipeline standards and quality gates",
    files: [".arcane/governance/cicd-standards.md"],
  },
  {
    name: "poc-management-pattern",
    description: "POC lifecycle management pattern",
    files: [".arcane/governance/poc-management-pattern.md"],
  },
  {
    name: "product-excellence-standards",
    description: "Product quality gate standards and spell-enchant requirements",
    files: [".arcane/governance/product-excellence-standards.md"],
  },
  {
    name: "spell-authoring-standards",
    description: "Spell Quality Rubric — the authoring bar for spell prompts (8 dimensions)",
    files: [".arcane/governance/spell-authoring-standards.md"],
  },
  {
    name: "rca-process-standard",
    description: "Root cause analysis process standard",
    files: [".arcane/governance/rca-process-standard.md"],
  },
  {
    name: "universal-agent-rules",
    description: "Universal rules for all AI agents operating in any Arcane-managed repo",
    files: [".arcane/governance/universal-agent-rules.md"],
  },
  // VS Code Copilot instructions — installed to .github/instructions/
  {
    name: "agent-output-instructions",
    description: "Copilot enforcement rules: PR link format, merge strategy, and branch naming",
    files: [".github/instructions/agent-output.instructions.md"],
  },
  // Repository baseline files (EF-10 + EF-17). skipExisting: these are
  // user-owned once written -- a repo with its own .gitattributes has an
  // intentional policy Arcane must not overwrite. Sources are stored under a
  // non-dotfile path and mapped via sourceOverrides; see RegistryComponent.
  {
    name: "docs-baseline",
    description: "Ignore baseline for document repositories (.gitignore)",
    files: [".gitignore"],
    sourceOverrides: {
      ".gitignore": "docs-baseline/gitignore",
    },
    skipExisting: true,
    initOnly: true,
  },
  // Split out of docs-baseline so every profile ships it (#281, PRD D-09);
  // same asset source. See COMPONENT_FILE_MOVES for manifests written before.
  {
    name: "line-ending-baseline",
    description: "Line-ending and binary-format baseline (.gitattributes): text normalizes to LF, binary formats are never rewritten",
    files: [".gitattributes"],
    sourceOverrides: {
      ".gitattributes": "docs-baseline/gitattributes",
    },
    skipExisting: true,
    initOnly: true,
  },
  // NOTE: the `mcp-config-template` component (`.mcp.json`, BC-22/I12) was
  // retired on 2026-10-02 -- see REGISTRY_RETIREMENTS. A root .mcp.json is
  // live MCP config that clients execute, and the `full` profile's "*" put
  // its example server in every full-profile repo (#328).
  {
    name: "records-conventions",
    description: "Supersession, tombstone, and retention conventions for records repositories",
    files: [".arcane/governance/records-conventions.md"],
  },
  {
    name: "external-verification-standards",
    description: "Rules for confirming a write took effect in a system you don't control — consoles, pipelines, DNS, deployed endpoints",
    files: [".arcane/governance/external-verification-standards.md"],
  },
  {
    name: "web-discoverability-standards",
    description: "Search-engine and AI-assistant discoverability rules for web properties",
    files: [".arcane/governance/web-discoverability-standards.md"],
  },
  {
    name: "mobile-release-standards",
    description: "Durable App Store / Google Play console and release-track facts consumed by spell-eas-store-deploy",
    files: [".arcane/governance/mobile-release-standards.md"],
  },
  {
    name: "compliance-standards",
    description: "GDPR/CCPA/SOC 2/HIPAA obligations and a tiered applicability guide, consumed by spell-compliance",
    files: [".arcane/governance/compliance-standards.md"],
  },
  // ─── Spells ────────────────────────────────────────────────────────────────
  // Split from the former monolithic `spell-prompts` + `claude-commands` pair
  // so a profile can select spells by capability (see ARC-0NN). Grouping lives
  // here and only here -- every spell file stays flat on disk; the one
  // sanctioned relocation is ARC-045's canonical move (CS-03).
  //
  // Each component carries, per spell, the canonical source and ALL THREE
  // generated client shims (ARC-045 / CS-03): the client-neutral source
  // (.arcane/spells/*.md, always listed first), the Copilot prompt shim
  // (.github/prompts/*.prompt.md), the Claude Code command stub
  // (.claude/commands/*.md), and the Codex skill (.agents/skills/*/SKILL.md,
  // CS-01). They are never independently selectable -- every profile that
  // wanted one always wanted the others -- and pairing them here makes it
  // structurally impossible for a spell's source and its shims to drift
  // apart across profiles.
  {
    name: "spells-session",
    description: "Session lifecycle — open, close, commit, status, version",
    files: [
      ".arcane/spells/spell-open-session.md",
      ".github/prompts/spell-open-session.prompt.md",
      ".claude/commands/spell-open-session.md",
      ".agents/skills/spell-open-session/SKILL.md",
      ".arcane/spells/spell-close-session.md",
      ".github/prompts/spell-close-session.prompt.md",
      ".claude/commands/spell-close-session.md",
      ".agents/skills/spell-close-session/SKILL.md",
      ".arcane/spells/spell-commit-work.md",
      ".github/prompts/spell-commit-work.prompt.md",
      ".claude/commands/spell-commit-work.md",
      ".agents/skills/spell-commit-work/SKILL.md",
      ".arcane/spells/spell-status.md",
      ".github/prompts/spell-status.prompt.md",
      ".claude/commands/spell-status.md",
      ".agents/skills/spell-status/SKILL.md",
      ".arcane/spells/spell-arcane-version.md",
      ".github/prompts/spell-arcane-version.prompt.md",
      ".claude/commands/spell-arcane-version.md",
      ".agents/skills/spell-arcane-version/SKILL.md",
    ],
  },
  {
    name: "spells-capture",
    description: "Idea, todo, feedback and explanation capture",
    files: [
      ".arcane/spells/spell-save-idea.md",
      ".github/prompts/spell-save-idea.prompt.md",
      ".claude/commands/spell-save-idea.md",
      ".agents/skills/spell-save-idea/SKILL.md",
      ".arcane/spells/spell-todo.md",
      ".github/prompts/spell-todo.prompt.md",
      ".claude/commands/spell-todo.md",
      ".agents/skills/spell-todo/SKILL.md",
      ".arcane/spells/spell-feedback.md",
      ".github/prompts/spell-feedback.prompt.md",
      ".claude/commands/spell-feedback.md",
      ".agents/skills/spell-feedback/SKILL.md",
      ".arcane/spells/spell-suggest-feature.md",
      ".github/prompts/spell-suggest-feature.prompt.md",
      ".claude/commands/spell-suggest-feature.md",
      ".agents/skills/spell-suggest-feature/SKILL.md",
      ".arcane/spells/spell-document.md",
      ".github/prompts/spell-document.prompt.md",
      ".claude/commands/spell-document.md",
      ".agents/skills/spell-document/SKILL.md",
      ".arcane/spells/spell-verification-ledger.md",
      ".github/prompts/spell-verification-ledger.prompt.md",
      ".claude/commands/spell-verification-ledger.md",
      ".agents/skills/spell-verification-ledger/SKILL.md",
      ".arcane/spells/spell-brainstorm.md",
      ".github/prompts/spell-brainstorm.prompt.md",
      ".claude/commands/spell-brainstorm.md",
      ".agents/skills/spell-brainstorm/SKILL.md",
      ".arcane/spells/spell-explain-concept.md",
      ".github/prompts/spell-explain-concept.prompt.md",
      ".claude/commands/spell-explain-concept.md",
      ".agents/skills/spell-explain-concept/SKILL.md",
    ],
  },
  {
    name: "spells-delivery",
    description: "Pull-request lifecycle — open a PR, sync a stale one, respond to review feedback",
    files: [
      ".arcane/spells/spell-create-pull-request.md",
      ".github/prompts/spell-create-pull-request.prompt.md",
      ".claude/commands/spell-create-pull-request.md",
      ".agents/skills/spell-create-pull-request/SKILL.md",
      ".arcane/spells/spell-sync-pull-request.md",
      ".github/prompts/spell-sync-pull-request.prompt.md",
      ".claude/commands/spell-sync-pull-request.md",
      ".agents/skills/spell-sync-pull-request/SKILL.md",
      ".arcane/spells/spell-address-review.md",
      ".github/prompts/spell-address-review.prompt.md",
      ".claude/commands/spell-address-review.md",
      ".agents/skills/spell-address-review/SKILL.md",
    ],
  },
  {
    name: "spells-review",
    description: "Adversarial code review — requires source and tests, so excluded from docs-only profiles",
    files: [
      ".arcane/spells/spell-review.md",
      ".github/prompts/spell-review.prompt.md",
      ".claude/commands/spell-review.md",
      ".agents/skills/spell-review/SKILL.md",
      ".arcane/spells/spell-review-batch.md",
      ".github/prompts/spell-review-batch.prompt.md",
      ".claude/commands/spell-review-batch.md",
      ".agents/skills/spell-review-batch/SKILL.md",
    ],
  },
  {
    name: "spells-planning",
    description: "PRD, architecture, scoping and product review",
    files: [
      ".arcane/spells/spell-plan.md",
      ".github/prompts/spell-plan.prompt.md",
      ".claude/commands/spell-plan.md",
      ".agents/skills/spell-plan/SKILL.md",
      ".arcane/spells/spell-architect.md",
      ".github/prompts/spell-architect.prompt.md",
      ".claude/commands/spell-architect.md",
      ".agents/skills/spell-architect/SKILL.md",
      ".arcane/spells/spell-scope.md",
      ".github/prompts/spell-scope.prompt.md",
      ".claude/commands/spell-scope.md",
      ".agents/skills/spell-scope/SKILL.md",
      ".arcane/spells/spell-product-review.md",
      ".github/prompts/spell-product-review.prompt.md",
      ".claude/commands/spell-product-review.md",
      ".agents/skills/spell-product-review/SKILL.md",
    ],
  },
  {
    name: "spells-build",
    description: "Code and product delivery — implementation, tests, stack experts, release, deployment, asset tooling",
    files: [
      ".arcane/spells/spell-implement.md",
      ".github/prompts/spell-implement.prompt.md",
      ".claude/commands/spell-implement.md",
      ".agents/skills/spell-implement/SKILL.md",
      ".arcane/spells/spell-test.md",
      ".github/prompts/spell-test.prompt.md",
      ".claude/commands/spell-test.md",
      ".agents/skills/spell-test/SKILL.md",
      ".arcane/spells/spell-unattended-run.md",
      ".github/prompts/spell-unattended-run.prompt.md",
      ".claude/commands/spell-unattended-run.md",
      ".agents/skills/spell-unattended-run/SKILL.md",
      ".arcane/spells/spell-full-cycle.md",
      ".github/prompts/spell-full-cycle.prompt.md",
      ".claude/commands/spell-full-cycle.md",
      ".agents/skills/spell-full-cycle/SKILL.md",
      ".arcane/spells/spell-bug.md",
      ".github/prompts/spell-bug.prompt.md",
      ".claude/commands/spell-bug.md",
      ".agents/skills/spell-bug/SKILL.md",
      ".arcane/spells/spell-bump.md",
      ".github/prompts/spell-bump.prompt.md",
      ".claude/commands/spell-bump.md",
      ".agents/skills/spell-bump/SKILL.md",
      ".arcane/spells/spell-dotnet-expert.md",
      ".github/prompts/spell-dotnet-expert.prompt.md",
      ".claude/commands/spell-dotnet-expert.md",
      ".agents/skills/spell-dotnet-expert/SKILL.md",
      ".arcane/spells/spell-security-review.md",
      ".github/prompts/spell-security-review.prompt.md",
      ".claude/commands/spell-security-review.md",
      ".agents/skills/spell-security-review/SKILL.md",
      ".arcane/spells/spell-ship.md",
      ".github/prompts/spell-ship.prompt.md",
      ".claude/commands/spell-ship.md",
      ".agents/skills/spell-ship/SKILL.md",
      ".arcane/spells/spell-enchant.md",
      ".github/prompts/spell-enchant.prompt.md",
      ".claude/commands/spell-enchant.md",
      ".agents/skills/spell-enchant/SKILL.md",
      ".arcane/spells/spell-generate-bot-icons.md",
      ".github/prompts/spell-generate-bot-icons.prompt.md",
      ".claude/commands/spell-generate-bot-icons.md",
      ".agents/skills/spell-generate-bot-icons/SKILL.md",
      ".arcane/spells/spell-make-discoverable.md",
      ".github/prompts/spell-make-discoverable.prompt.md",
      ".claude/commands/spell-make-discoverable.md",
      ".agents/skills/spell-make-discoverable/SKILL.md",
      ".arcane/spells/spell-scry.md",
      ".github/prompts/spell-scry.prompt.md",
      ".claude/commands/spell-scry.md",
      ".agents/skills/spell-scry/SKILL.md",
      ".arcane/spells/spell-eas-store-deploy.md",
      ".github/prompts/spell-eas-store-deploy.prompt.md",
      ".claude/commands/spell-eas-store-deploy.md",
      ".agents/skills/spell-eas-store-deploy/SKILL.md",
      ".arcane/spells/spell-compliance.md",
      ".github/prompts/spell-compliance.prompt.md",
      ".claude/commands/spell-compliance.md",
      ".agents/skills/spell-compliance/SKILL.md",
      ".arcane/spells/spell-app-store-accounts.md",
      ".github/prompts/spell-app-store-accounts.prompt.md",
      ".claude/commands/spell-app-store-accounts.md",
      ".agents/skills/spell-app-store-accounts/SKILL.md",
      ".arcane/spells/spell-parallel-workers.md",
      ".github/prompts/spell-parallel-workers.prompt.md",
      ".claude/commands/spell-parallel-workers.md",
      ".agents/skills/spell-parallel-workers/SKILL.md",
      ".arcane/spells/spell-security-setup.md",
      ".github/prompts/spell-security-setup.prompt.md",
      ".claude/commands/spell-security-setup.md",
      ".agents/skills/spell-security-setup/SKILL.md",
    ],
    // spell-make-discoverable cites the first two for every EV-/WD- rationale;
    // spell-eas-store-deploy and spell-compliance consume the last two
    // (spell-app-store-accounts cites mobile-release-standards' MR-11 as well).
    requires: [
      "external-verification-standards",
      "web-discoverability-standards",
      "mobile-release-standards",
      "compliance-standards",
    ],
  },
  {
    name: "spells-docs",
    description: "Documentation and records workflows — adopt an existing document tree",
    files: [
      ".arcane/spells/spell-adopt-docs.md",
      ".github/prompts/spell-adopt-docs.prompt.md",
      ".claude/commands/spell-adopt-docs.md",
      ".agents/skills/spell-adopt-docs/SKILL.md",
    ],
  },
  {
    name: "spells-venture",
    description: "Venture registration and placement",
    files: [
      ".arcane/spells/spell-summon-venture.md",
      ".github/prompts/spell-summon-venture.prompt.md",
      ".claude/commands/spell-summon-venture.md",
      ".agents/skills/spell-summon-venture/SKILL.md",
      ".arcane/spells/spell-place-venture.md",
      ".github/prompts/spell-place-venture.prompt.md",
      ".claude/commands/spell-place-venture.md",
      ".agents/skills/spell-place-venture/SKILL.md",
      ".arcane/spells/spell-manifest.md",
      ".github/prompts/spell-manifest.prompt.md",
      ".claude/commands/spell-manifest.md",
      ".agents/skills/spell-manifest/SKILL.md",
    ],
  },
  {
    name: "spells-meta",
    description: "Arcane-about-Arcane — presentation and documentation drift detection",
    files: [
      ".arcane/spells/spell-present-arcane.md",
      ".github/prompts/spell-present-arcane.prompt.md",
      ".claude/commands/spell-present-arcane.md",
      ".agents/skills/spell-present-arcane/SKILL.md",
      ".arcane/spells/spell-check-drift.md",
      ".github/prompts/spell-check-drift.prompt.md",
      ".claude/commands/spell-check-drift.md",
      ".agents/skills/spell-check-drift/SKILL.md",
    ],
  },
  // Templates
  {
    name: "venture-template",
    description: "Starter template for a new business venture folder — overview plus idea/todo books",
    files: [
      ".arcane/templates/venture-template/overview.md",
      ".arcane/templates/venture-template/IDEAS.md",
      ".arcane/templates/venture-template/TODO.md",
    ],
  },
  // Session continuity — files required for spell-close-session / spell-open-session
  {
    name: "session-continuity",
    description: "Install-once project orientation and session lifecycle files",
    skipExisting: true,
    files: [
      "README.md",
      "project.md",
      "TODO.md",
      "DECISIONS.md",
      "ai-context/system-prompt-context.md",
      "journal/.gitkeep",
    ],
  },
  // Agent definitions
  // NOTE: the full portable agent system is managed by `spell agents init` / sync / list.
  // This component only installs the policy reference template for governance-only setups.
  {
    name: "agent-definitions",
    description: "Agent policy reference template (for governance-only setups — use `spell agents init` for the full agent system)",
    files: [".arcane/agents/agent-policies-template.md"],
  },
  // NOTE: the static `agent-files` component was retired — `.github/agents/*.agent.md`
  // files are generated per-roster by `spell agents init` / `spell agents sync`, so
  // installing a fixed-name set via `spell init` shipped stale names and collided
  // with the generated output.
];

// ─── Profile map (derived from config) ───────────────────────────────────────

function buildProfileMap(): Record<Profile, string[]> {
  const allNames = COMPONENTS.map((c) => c.name);
  const map = {} as Record<Profile, string[]>;
  for (const config of PROFILE_CONFIGS) {
    map[config.id] = config.components === "*" ? allNames : config.components;
  }
  return map;
}

const PROFILE_MAP = buildProfileMap();

// ─── API ──────────────────────────────────────────────────────────────────────

const componentIndex = new Map(COMPONENTS.map((c) => [c.name, c]));

/**
 * Returns a component by name.
 * Throws ComponentNotFoundError if not found.
 */
/** Names of the capability-scoped spell components, derived not hand-listed. */
export const SPELL_COMPONENT_NAMES: string[] = COMPONENTS.map((c) => c.name).filter((n) =>
  n.startsWith("spells-"),
);

/**
 * The exact set of components that reconstitutes what the retired monolithic
 * `spell-prompts` / `claude-commands` pair used to install.
 *
 * **Deliberately a frozen literal, not derived from `SPELL_COMPONENT_NAMES`.**
 * Deriving it would mean every future `spells-*` group silently joins this
 * list, so a legacy install would be handed brand-new spells it never had —
 * and a test asserting `migration === SPELL_COMPONENT_NAMES` would be
 * self-referential, passing while the behaviour changed underneath it. This
 * list describes history: what the old monolith contained, as of the 0.18.0
 * split. It must not grow.
 */
const LEGACY_MONOLITH_REPLACEMENTS = [
  "spells-session",
  "spells-capture",
  "spells-delivery",
  "spells-review",
  "spells-planning",
  "spells-build",
  "spells-venture",
  "spells-meta",
] as const;

/**
 * Components that no longer exist under their old name, mapped to the set that
 * replaces them.
 *
 * `spell-prompts` and `claude-commands` were one monolithic pair holding all 34
 * spells in each client format. Both map to the same replacements, because
 * those components now carry every format of every spell (the canonical source and its three client shims) — so a manifest
 * listing either legacy name (or both, which every profile that had one did)
 * converges on the same result. Callers must dedupe.
 *
 * Without this, `spell update` would hit `ComponentNotFoundError` for the
 * legacy names, print "not in registry — skipping", preserve the dead entry,
 * and silently never update that repo's spells again.
 *
 * Null-prototype so a manifest component named `constructor` or `toString`
 * can't resolve to an inherited function and blow up the lookup.
 */
export const LEGACY_COMPONENT_MIGRATIONS: Readonly<Record<string, readonly string[]>> =
  Object.assign(Object.create(null) as Record<string, readonly string[]>, {
    "spell-prompts": LEGACY_MONOLITH_REPLACEMENTS,
    "claude-commands": LEGACY_MONOLITH_REPLACEMENTS,
  });

/**
 * Spells and components renamed or retired since they first shipped (#279,
 * PRD D-15). Report-only: `spell update` explains an entry a manifest still
 * tracks, and deletes nothing beyond what its orphan handling already does.
 * Describes history, so entries are only ever added.
 */
export const REGISTRY_RETIREMENTS: readonly RegistryRetirement[] = [
  {
    name: "spell-bootstrap-business",
    kind: "spell",
    successors: ["spell-summon-venture"],
    reason:
      "renamed in 0.16.0 with no alias (ARC-008 precedent) — it became a hub-gated venture creator with per-venture books and a registry entry",
  },
  {
    name: "spell-assess",
    kind: "spell",
    successors: ["spell-scope"],
    reason: "renamed to name its outcome, epic scoping and sequencing (ARC-007); no alias (ARC-008)",
  },
  {
    name: "agent-files",
    kind: "component",
    successors: [],
    reason:
      "`.github/agents/*.agent.md` files are rendered per roster by `spell agents init` / `spell agents sync` (ARC-047), which a fixed-path component cannot do",
  },
  {
    name: "mcp-config-template",
    kind: "component",
    successors: [],
    userOwned: true,
    reason:
      "retired 2026-10-02 (#328): a root .mcp.json is live MCP config that clients execute, and the `full` profile installed its example server everywhere; set per-server timeouts in your own .mcp.json, which `spell doctor` checks",
  },
  {
    name: "spell-prompts",
    kind: "component",
    successors: LEGACY_MONOLITH_REPLACEMENTS,
    reason: "split in 0.18.0 into capability-scoped spells-* components; `spell update` migrates the entry itself",
  },
  {
    name: "claude-commands",
    kind: "component",
    successors: LEGACY_MONOLITH_REPLACEMENTS,
    reason: "split in 0.18.0 into capability-scoped spells-* components; `spell update` migrates the entry itself",
  },
];

/**
 * Files that moved from one live component to another. A manifest written
 * before the move still lists them under `from`, where the registry no longer
 * ships them -- so `spell update` would call them orphans. `update` re-homes
 * them under `to` before doing anything else, keeping their recorded hashes,
 * so a file is neither orphaned nor copied a second time.
 */
export const COMPONENT_FILE_MOVES: readonly { from: string; to: string; files: readonly string[] }[] = [
  { from: "docs-baseline", to: "line-ending-baseline", files: [".gitattributes"] },
];

export function getComponent(name: string): RegistryComponent {
  const component = componentIndex.get(name);
  if (!component) {
    throw new ComponentNotFoundError(name, Array.from(componentIndex.keys()));
  }
  return component;
}

/**
 * Returns all components for the given profile.
 */
export function getProfile(profile: Profile): RegistryComponent[] {
  return PROFILE_MAP[profile].map((name) => getComponent(name));
}

/**
 * Returns all registered components.
 */
export function getAllComponents(): RegistryComponent[] {
  return [...COMPONENTS];
}

/**
 * Returns all profile definitions with their component lists expanded.
 * Profiles are sourced from src/config/profiles.ts.
 */
export function listProfiles(): ProfileDefinition[] {
  const allNames = COMPONENTS.map((c) => c.name);
  return PROFILE_CONFIGS.map((config) => ({
    id: config.id,
    displayName: config.displayName,
    description: config.description,
    components:
      config.components === "*" ? [...allNames] : [...config.components],
  }));
}
