---
title: Arcane Framework — Architecture Decision Records
audience: both
status: active
tags: [decisions, ARC, framework, arcane]
last_updated: 2026-12-24
---

# Arcane Framework — Architecture Decision Records (ARC)

> Full operational history for framework decisions is maintained in the operator's private records.

Framework-level decisions for the Arcane SDLC methodology: the spell library, CLI distribution, agent system, and governance templates.

> **Curated public subset.** This is the public Arcane framework decision record. It contains only decisions about Arcane itself (the spell loop, CLI, agent system, distribution, and governance standards). Deployment- and org-specific decisions are maintained separately in the framework author's private operations repository and are intentionally not reproduced here, so gaps in the numbering are expected.

## Numbering Convention

Arcane framework decisions use the `ARC-NNN` prefix (three digits, zero-padded). Prior framework decisions predate the `ARC-NNN` sequence and are listed in the [Cross-Reference Index](#cross-reference-index---framework-adrs) below under their original `ADR-NNN` numbers.

## Pending ADR Candidates

### Phase contributor provenance separate from commit authorship

**Filed:** 2026-09-12. **Status:** Pending design; not an accepted policy or a numbered ADR.

Suggested title: **Record phase contributors separately from Git commit authorship.** Decide where the canonical phase-contributor record lives and how PR summaries and optional structured commit trailers consume it. The record should explain which runtime and resolved persona handled each phase, what it was responsible for, and what evidence supports the result, without claiming unexecuted work or turning every participant into a commit author. Resolve the trade-off between a PR-only summary and a committed record referenced by trailers, including updates after review or release, backward compatibility, and public-metadata privacy. Keep the existing `Agent`/`Persona`/`Role` meanings intact.

Execution and acceptance criteria are tracked in [TODO.md — Agent Delegation and Phase Attribution](TODO.md#agent-delegation-and-phase-attribution). This candidate complements [ARC-047](#arc-047--agents-are-roster-rendered-not-registry-distributed-and-get-a-user-tier) and the [Agent Attribution Model](.arcane/governance/git-conventions.md#agent-attribution-model); it does not change either one. Assign an ADR number when the design is drafted, not at idea intake.

## Table of Contents

| ARC                                                                                                | Title                                                                          | Date       | Status     |
| -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ---------- | ---------- |
| [ARC-001](#arc-001--framework--operations-separation-dual-prefix-adr-strategy-and-content-ownership)          | Arcane / Ops Separation: Dual-Prefix ADR Strategy and Content Ownership        | 2026-05-04 | Accepted   |
| [ARC-002](#arc-002--distribute-vs-code-agent-mode-files-via-spell-init)                            | Distribute VS Code Agent Mode Files via spell init                             | 2026-05-14 | Superseded |
| [ARC-003](#arc-003--agent-persona-schema-v2-and-operations-comms-persona-replacement)              | Agent Persona Schema v2 and Operations-Comms Persona Replacement               | 2026-05-18 | Accepted   |
| [ARC-004](#arc-004--image-prompt-asset-ownership-model)                                            | Image-Prompt Asset Ownership Model                                             | 2026-05-19 | Accepted   |
| [ARC-005](#arc-005--session-handoff-prompt-automatic-continuation-context)                         | Session Handoff Prompt: Automatic Continuation Context                         | 2026-05-25 | Accepted   |
| [ARC-006](#arc-006--arcane-self-installs-via-spell-init-dogfooding)                                | Arcane Self-Installs via spell init (Dogfooding)                               | 2026-05-26 | Superseded |
| [ARC-007](#arc-007--rename-spell-assess-to-spell-scope-and-add-spell-brainstorm)                   | Rename spell-assess to spell-scope and add spell-brainstorm                    | 2026-06-06 | Accepted   |
| [ARC-008](#arc-008--clean-break-for-spell-assess-removal-no-compatibility-alias)                   | Clean Break for spell-assess Removal: No Compatibility Alias                   | 2026-06-06 | Accepted   |
| [ARC-009](#arc-009--session-naming-and-pr-lifecycle-reliability-policy)                            | Session Naming and PR Lifecycle Reliability Policy                             | 2026-06-07 | Accepted   |
| [ARC-010](#arc-010--terminal-safe-cli-banner-animation-strategy)                                   | Terminal-Safe CLI Banner Animation Strategy                                    | 2026-06-07 | Accepted   |
| [ARC-011](#arc-011--optional-external-tracking-mode-with-process-template-aware-ado-mapping)       | Optional External Tracking Mode with Process-Template-Aware ADO Mapping        | 2026-06-08 | Accepted   |
| [ARC-012](#arc-012--generated-distributable-artifacts-require-a-parity-guard)                      | Generated Distributable Artifacts Require a Parity Guard                       | 2026-06-20 | Accepted   |
| [ARC-013](#arc-013--review-and-drift-quality-gate-philosophy-coverage-mandate-over-finding-quotas) | Review and Drift Quality-Gate Philosophy: Coverage Mandate over Finding Quotas | 2026-06-22 | Accepted   |
| [ARC-014](#arc-014--spell-authoring-standards-a-quality-rubric-for-spell-prompts)                  | Spell Authoring Standards: A Quality Rubric for Spell Prompts                  | 2026-06-22 | Accepted   |
| [ARC-015](#arc-015--public-naming-architecture-brand-package-and-binary-with-arcane-alias)         | Public Naming Architecture: Brand, Package, and Binary (with `arcane` alias)   | 2026-06-23 | Accepted   |
| [ARC-016](#arc-016--public-repository-model-fresh-start-build-in-public-with-an-org-leak-gate)     | Public Repository Model: Fresh-Start Build-in-Public with an Org-Leak Gate     | 2026-06-24 | Accepted   |
| [ARC-017](#arc-017--enforce-pre-pr-rebase-for-agent-initiated-pull-requests)                       | Enforce Pre-PR Rebase for Agent-Initiated Pull Requests                        | 2026-07-05 | Accepted   |
| [ARC-018](#arc-018--track-claude-code-preview-launch-config-in-source-control)                     | Track Claude Code Preview Launch Config in Source Control                      | 2026-07-11 | Accepted   |
| [ARC-019](#arc-019--repository-document-ownership-and-path-model)                                  | Repository Document Ownership and Path Model                                   | 2026-07-31 | Accepted   |
| [ARC-020](#arc-020--canonical-repository-configuration-schema)                                     | Canonical Repository Configuration Schema                                      | 2026-07-31 | Proposed   |
| [ARC-021](#arc-021--vendored-framework-content-attribution)                                        | Vendored Framework Content Attribution                                         | 2026-07-31 | Accepted   |
| [ARC-022](#arc-022--fail-safe-ci-path-filter-policy)                                               | Fail-Safe CI Path-Filter Policy                                                | 2026-07-31 | Accepted   |
| [ARC-023](#arc-023--normative-controls-require-inline-enforcement-contracts)                       | Normative Controls Require Inline Enforcement Contracts                        | 2026-07-31 | Accepted   |
| [ARC-024](#arc-024--confirmed-severity-must-have-operational-consequences)                         | Confirmed Severity Must Have Operational Consequences                          | 2026-07-31 | Accepted   |
| [ARC-025](#arc-025--pin-publish-tooling-to-the-supported-node-runtime)                             | Pin Publish Tooling to the Supported Node Runtime                              | 2026-08-01 | Accepted   |
| [ARC-026](#arc-026--explicit-self-hosted-manifest-and-authoritative-root-validation)               | Explicit Self-Hosted Manifest and Authoritative Root Validation                | 2026-08-02 | Accepted   |
| [ARC-027](#arc-027--registry-driven-self-host-parity-guard)                                        | Registry-Driven Self-Host Parity Guard                                         | 2026-08-02 | Accepted   |
| [ARC-028](#arc-028--concurrency-and-isolation-model-for-parallel-work)                             | Concurrency and Isolation Model for Parallel Work                              | 2026-08-15 | Accepted   |
| [ARC-029](#arc-029--best-practice-first-solution-selection-standard)                               | Best-Practice-First Solution Selection Standard                                | 2026-08-15 | Accepted   |
| [ARC-030](#arc-030--venture-idea-lifecycle-hub-role-registry-and-spell-manifest-promotion)         | Venture Idea Lifecycle: Hub Role, Registry, and `spell-manifest` Promotion      | 2026-08-21 | Accepted   |
| [ARC-031](#arc-031--fictional-venture-names-for-examples-and-a-repository-wide-privacy-gate)       | Fictional Venture Names for Examples, and a Repository-Wide Privacy Gate       | 2026-08-22 | Accepted   |
| [ARC-032](#arc-032--persisted-tracking-configuration-tracking_mode-and-external_provider-in-the-manifest) | Persisted Tracking Configuration: tracking_mode and external_provider in the Manifest | 2026-08-22 | Accepted   |
| [ARC-033](#arc-033--docs-mode-subject-root-content-sensitivity-and-capability-scoped-spell-components) | Docs Mode: Subject Root, Content Sensitivity, and Capability-Scoped Spell Components | 2026-08-23 | Accepted   |
| [ARC-034](#arc-034--push-safety-for-sensitive-repositories)                                        | Push Safety for Sensitive Repositories                                        | 2026-08-23 | Accepted   |
| [ARC-035](#arc-035--auto-merge-requires-a-clear-review-round)                                      | Auto-Merge Requires a Clear Review Round                                       | 2026-08-25 | Accepted   |
| [ARC-036](#arc-036--generated-state-diagrams-deterministic-mermaid-for-computed-spell-state)       | Generated State Diagrams: Deterministic Mermaid for Computed Spell State       | 2026-08-30 | Accepted   |
| [ARC-037](#arc-037--secret-and-org-leak-detection-pre-commit-scan-plus-repository-wide-ci-backstop) | Secret and Org-Leak Detection: Pre-Commit Scan Plus Repository-Wide CI Backstop | 2026-08-31 | Accepted   |
| [ARC-038](#arc-038--content-preserving-updates-and-vendor-neutral-governance-content) | Content-Preserving Updates and Vendor-Neutral Governance Content | 2026-08-31 | Accepted   |
| [ARC-039](#arc-039--build-time-spell-compiler-generated-client-stubs-and-shared-prose-fragments) | Build-Time Spell Compiler: Generated Client Stubs and Shared Prose Fragments | 2026-08-31 | Accepted   |
| [ARC-040](#arc-040--session-handoff-durability-pointer-never-sole-carrier) | Session Handoff Durability: Pointer, Never Sole Carrier | 2026-08-31 | Accepted   |
| [ARC-041](#arc-041--a-local-out-of-repo-supply-channel-for-the-org-token-privacy-denylist) | A Local, Out-of-Repo Supply Channel for the Org-Token Privacy Denylist | 2026-09-02 | Accepted   |
| [ARC-042](#arc-042--show-report-compiled-template-distribution-model-and-program-decisions) | Show Report: Compiled-Template Distribution Model and Program Decisions | 2026-09-03 | Accepted   |
| [ARC-043](#arc-043--show-report-rows-carry-no-emoji-category-selects-the-mark) | Show Report Rows Carry No Emoji: Category Selects the Mark | 2026-09-03 | Accepted   |
| [ARC-044](#arc-044--client-architecture-files-first-state-contract-and-a-local-presence-channel) | Client Architecture: Files-First State Contract and a Local Presence Channel | 2026-09-06 | Accepted   |
| [ARC-045](#arc-045--one-spell-source-thin-client-shims-and-a-user-level-install-tier) | One Spell Source, Thin Client Shims, and a User-Level Install Tier | 2026-09-09 | Accepted   |
| [ARC-046](#arc-046--restore-based-spell-delivery-no-go-for-now-mechanism-retained) | Restore-Based Spell Delivery: No-Go for Now, Mechanism Retained | 2026-09-10 | Accepted   |
| [ARC-047](#arc-047--agents-are-roster-rendered-not-registry-distributed-and-get-a-user-tier) | Agents Are Roster-Rendered, Not Registry-Distributed, and Get a User Tier | 2026-09-11 | Accepted   |
| [ARC-048](#arc-048--an-absent-spell_scope-means-repo-permanently-new-repositories-may-be-pre-selected) | An Absent `spell_scope` Means `repo`, Permanently; New Repositories May Be Pre-Selected | 2026-09-11 | Accepted   |
| [ARC-049](#arc-049--enforcing-a-recorded-push-policy-after-init) | Enforcing a Recorded Push Policy After Init | 2026-09-27 | Accepted   |
| [ARC-050](#arc-050--decision-number-allocation-across-parallel-sessions) | Decision-Number Allocation Across Parallel Sessions | 2026-09-27 | Accepted   |
| [ARC-051](#arc-051--placeholder-taxonomy-for-governance-documents) | Placeholder Taxonomy for Governance Documents | 2026-09-27 | Accepted   |
| [ARC-052](#arc-052--spell-update-installs-the-requires-prerequisites-of-installed-components) | `spell update` Installs the `requires` Prerequisites of Installed Components | 2026-09-29 | Accepted   |
| [ARC-053](#arc-053--branch-naming-one-rule-per-actor-written-once) | Branch Naming: One Rule per Actor, Written Once | 2026-10-06 | Accepted |
| [ARC-054](#arc-054--sign-in-from-the-cli-standard-openid-client-keychain-first-storage-split-session-token) | Sign-In from the CLI: Standard OpenID Client, Keychain-First Storage, Split Session Token | 2026-10-05 | Accepted |
| [ARC-055](#arc-055--sign-in-result-pages-vendored-gate-pages-inlined-art-and-fonts-hash-only-policy) | Sign-In Result Pages: Vendored Gate Pages, Inlined Art and Fonts, Hash-Only Policy | 2026-10-12 | Accepted |
| [ARC-056](#arc-056--the-macos-fixture-job-is-a-required-check) | The macOS Fixture Job Is a Required Check | 2026-10-12 | Accepted |
| [ARC-057](#arc-057--managed-paths-stay-inside-the-target-directory-by-real-path) | Managed Paths Stay Inside the Target Directory by Real Path | 2026-10-22 | Accepted |
| [ARC-058](#arc-058--readme-demos-are-generated-from-the-built-cli-as-animated-svg) | README Demos Are Generated From the Built CLI, as Animated SVG | 2026-11-03 | Accepted |
| [ARC-059](#arc-059--agent-identity-opaque-typed-references-roster-v3-by-write-path-only-and-a-neutral-identity-export) | Agent Identity: Opaque Typed References, Roster v3 by Write Path Only, and a Neutral Identity Export | 2026-11-04 | Accepted |
| [ARC-060](#arc-060--the-presence-channel-one-package-behind-spell-presence-a-loopback-contract-checkout-keyed-sessions-and-a-prompt-driven-reporting-convention) | The Presence Channel: One Package Behind `spell presence`, a Loopback Contract, Checkout-Keyed Sessions, and a Prompt-Driven Reporting Convention | 2026-11-04 | Accepted |
| [ARC-061](#arc-061--scoped-temporary-run-grants-unattended-preflight-and-authority-accounting) | Scoped Temporary Run Grants, Unattended Preflight, and Authority Accounting | 2026-11-05 | Accepted |
| [ARC-062](#arc-062--repository-declared-commit-attribution) | Repository-Declared Commit Attribution | 2026-11-06 | Accepted |
| [ARC-063](#arc-063--unattended-run-entry-point) | Unattended Run Entry Point | 2026-11-06 | Accepted |
| [ARC-064](#arc-064--interactive-pull-request-sign-off-and-terminal-run-grants) | Interactive Pull Request Sign-Off and Terminal Run Grants | 2026-11-18 | Accepted |
| [ARC-065](#arc-065--pr-security-readiness-applies-once-a-project-sets-it-up) | PR Security Readiness Applies Once a Project Sets It Up | 2026-12-24 | Accepted |
| [ARC-066](#arc-066--the-security-gate-runs-in-a-trusted-hosted-workflow-and-setup-is-guided-one-step-at-a-time) | The Security Gate Runs in a Trusted Hosted Workflow, and Setup Is Guided One Step at a Time | 2027-01-01 | Accepted |
| [ARC-067](#arc-067--the-security-review-runs-inside-the-trusted-workflow-with-one-secret) | The Security Review Runs Inside the Trusted Workflow, With One Secret | 2027-01-01 | Accepted |
| [ARC-068](#arc-068--the-public-review-ledger-counts-only-records-that-need-no-review-of-their-own) | The Public Review Ledger: Counts-Only Records That Need No Review of Their Own | 2026-12-29 | Accepted |
| [ARC-069](#arc-069--an-advisory-feed-may-be-approved-by-two-agreeing-collections) | An Advisory Feed May Be Approved by Two Agreeing Collections | 2026-12-30 | Accepted |
| [ARC-071](#arc-071--a-change-to-the-ci-definition-needs-the-maintainers-approval) | A Change to the CI Definition Needs the Maintainer's Approval | 2026-12-30 | Accepted |

---

## ARC-001 — Framework / Operations Separation: Dual-Prefix ADR Strategy and Content Ownership

**Date:** 2026-05-04
**Status:** Accepted

**Context:**

The Arcane framework's methodology content (spell prompts, governance templates, agent definitions) was initially hosted inside a private operations repository because no external consumers existed (ADR-038). As Arcane began to be installed across multiple downstream repos, that repository became an implicit distribution point for content that belongs in the published npm package.

The operations repo had a single `ADR-NNN` sequence mixing framework decisions and deployment-specific decisions.

**Decision:**

1. **Arcane gets its own `ARC-NNN` decision sequence** starting with this entry (ARC-001). Framework decisions going forward are recorded here.
2. **No renumbering of existing framework ADRs.** Prior framework `ADR-NNN` entries keep their numbers. Renaming would break wiki-links across consumer repos, agent-instruction files, and cross-repo references.
3. **Prior framework ADRs are soft-extracted:** they stay where they were recorded with their original numbers and receive a `See also: ARC-NNN` cross-reference when a corresponding ARC entry exists.
4. **Content ownership going forward:**
   - Spell prompts, governance templates, agent YAML templates → `arcane/src/assets/` (distributed via CLI)
   - Deployment-specific policies and operational docs → private operations repo (not in arcane)
   - The operations repo becomes a consumer of Arcane via `spell init`, not a host of framework content
5. **Arcane's sole methodology is the Spell Loop.** The four layers are: Spells, Governance, Agents, CLI. Users who want additional methodology tools (e.g., BMAD) install them independently.
6. **Migration scope:** move framework governance files into `arcane/src/assets/.arcane/governance/` and bump the Arcane CLI version accordingly.

**Reasoning:**

- Spell prompts and governance templates are the Arcane product, not deployment docs. They belong in the package.
- The dual-prefix strategy (ARC-NNN vs ADR-NNN) gives Arcane a clean, authoritative history without breaking anything in downstream repos.
- The operations repo as a consumer (not host) aligns with the framework-as-product intent (ADR-061).
- One tool, one methodology (Spell Loop) reduces cognitive load for users. Third-party methodology tools are out of scope.

**Rejected alternatives:**

- **Renumber framework ADRs into ARC-NNN** — breaks all existing wiki-links across repos. High cost, zero benefit.
- **Leave everything in the operations repo** — contradicts ADR-061; violates separation now that external consumers exist.

---

## Cross-Reference Index — Framework ADRs

These ADRs were recorded before the ARC-NNN sequence existed. They document framework-level decisions and are listed here for discoverability; they retain their original ADR numbers. (Deployment- and org-specific ADRs from the same original sequence are intentionally omitted from this public record.)

| ADR     | Title                                                                                       | Framework Area                                 |
| ------- | ------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| ADR-002 | Documentation in Markdown + Git                                                             | Docs standard                                  |
| ADR-005 | Naming convention: machines get iconic names, agents get persona + role                     | Agent naming                                   |
| ADR-011 | Troubleshooting standard: Symptom / Cause / Fix / Verify / Prevention                       | Runbook format                                 |
| ADR-013 | Git Workflow — Conventional Commits + Trunk-Based Development                               | Git conventions                                |
| ADR-018 | Documentation readability standard: Executive Summary in operational docs                   | Docs standard                                  |
| ADR-019 | Custom Prompt Naming: spell- Prefix for the Spell Prompt Library                            | Spell naming                                   |
| ADR-020 | Session Prompt Naming: Open/Close Pairing                                                   | Spell naming                                   |
| ADR-023 | Mermaid for All Diagrams and Flow Charts in Documentation                                   | Docs standard                                  |
| ADR-028 | Agent Git Attribution Model: Per-Agent Author Identity with Commit Trailers                 | Agent convention                               |
| ADR-029 | Canonical Commit Metadata Schema for Agent Analytics                                        | Agent convention                               |
| ADR-030 | Canonical Agent Git Identity Domain                                                         | Agent identity                                 |
| ADR-031 | Agent Roster Overhaul: Role Consolidation and Thematic Naming                               | Agent roster                                   |
| ADR-032 | Agent Autonomy Redesign: Gamified Power Levels with Context-Dependent Assignment            | Autonomy model                                 |
| ADR-034 | Actionable Recommendation Guardrails                                                        | Recommendation safety                          |
| ADR-038 | Separation-Ready Framework: Keep Reusable Components In-Repo Until External Consumer Exists | Extraction boundary — **fulfilled by ARC-001** |
| ADR-048 | Code Versus Docs Branch Policy                                                              | Git and PR policy                              |
| ADR-049 | Spell Loop: Autonomous Implementation Loop + Structured Planning + Spell System             | Core methodology                               |
| ADR-050 | Testing Standards: Framework Selection and Coverage Policy                                  | Testing policy                                 |
| ADR-051 | Infrastructure Agent Ownership                                                              | Agent responsibility                           |
| ADR-052 | Product Excellence Standards and spell-enchant PRD Quality Enhancement                      | Quality gates                                  |
| ADR-054 | Feature Folder Convention: Per-Repo Spell Artifact Persistence                              | Project structure                              |
| ADR-061 | Arcane Framework Identity: Name, 4-Layer Architecture                                       | Core framework identity                        |
| ADR-062 | npm CLI as Governance Package Distribution Format                                           | Distribution format                            |
| ADR-068 | Root Cause Analysis Standard                                                                | Governance improvement                         |
| ADR-073 | Portable Agent Identity System: YAML Canonical Definitions with Multi-Client Fan-Out        | Agent system                                   |

---

## ARC-002 — Distribute VS Code Agent Mode Files via spell init

**Date:** 2026-05-14
**Status:** Superseded by [ARC-047](#arc-047--agents-are-roster-rendered-not-registry-distributed-and-get-a-user-tier) (2026-09-11)

> **Superseded.** The `agent-files` component this ADR registers was retired before this
> repository's public history begins, leaving only a code comment as the record; ARC-047 puts the
> reasoning on the record and replaces this decision. Kept for its context section, which describes
> the serialization bug ARC-012's parity guard now prevents.

**Context:**

The `@codemagician/arcane` CLI distributes spell prompts and governance templates to consumer repos via `spell init` / `spell update`. However, the `.github/agents/*.agent.md` files — which VS Code Copilot reads to surface named agent modes (Kellar, Merlin, Lafayette, etc.) in the chat UI — were absent from the asset distribution. Consumer repos that ran `spell init` got spells and governance but no agents appeared in VS Code.

A working reference implementation of all 12 agent files existed in a consumer repo. A corrected set (with the `[object Object]` serialization bug fixed in the mobile-dev agent file) was also verified in another consumer repo.

**Problem with the bug:** An earlier version of the agent generation tooling serialized a JavaScript object reference instead of a string in the mobile-dev agent file's description field, producing the literal text `[object Object]`. This was caught during the consumer-repo verification pass and corrected before committing to arcane assets.

**Decision:**

1. Add 12 `*.agent.md` files to `src/assets/.github/agents/` — one per Arcane persona: Kellar, Merlin, Lafayette, Lince, Prospero, Adelaide, Mercurio, Alexander, Circe, Bess, Iris, Custodio.
2. Register a new `agent-files` component in `registry.ts` listing all 12 file paths.
3. Include `agent-files` in the `lite` and `methodology` profiles (in addition to `full`, which already uses `*`). This ensures agents appear in VS Code even for lightweight installs.
4. The `governance-only` profile deliberately excludes `agent-files` — that profile is for standards-only setups where agent tooling is not needed.
5. No changes to `scripts/copy-assets.ts` are required — the script already performs a recursive directory copy of all `src/assets/` content, so `.github/agents/` is handled automatically.
6. Version bumped from `0.4.0` → `0.4.1` (semver patch — additive, no breaking changes to existing consumers).

**Consequences:**

- Running `spell init` or `spell update` with any profile except `governance-only` will now install the 12 agent files into `.github/agents/` of the consumer repo.
- VS Code Copilot will surface named agent modes immediately after `spell init` completes.
- Consumer repos that previously ran `spell init` must run `spell update` to receive the agent files retroactively.

---

## ARC-003 — Agent Persona Schema v2 and Operations-Comms Persona Replacement

**Date:** 2026-05-18
**Status:** Accepted

**Context:**

The initial agent YAML schema (v1) supported only two persona fields: `description` (string) and `behavioral_rules` (string[]). This was sufficient for functional agent behavior but provided no structured metadata for avatar consistency, voice calibration, or published roster documentation. As Arcane moves toward a public GitHub release, the agent roster needs richer identity metadata.

Additionally, the original `operations-comms` persona had been chosen for a specific co-owner comms use case at a venture. That use case was deferred, and the role was generalized to operational communications across all projects — making a more tactically precise persona more appropriate.

**Decision:**

1. **Schema v2:** Add four optional fields to the `AgentPersona` TypeScript interface and YAML schema:
   - `personality?: string` — short personality summary for tone calibration
   - `voice?: string` — communication style descriptor
   - `visual_description?: string` — physical appearance for avatar generation consistency (not rendered into agent output files)
   - `catchphrase?: string` — signature one-liner, rendered into IDENTITY.md (as a Motto) and Copilot `.agent.md` files
2. **All 12 agent YAML files** updated with all four new fields.
3. **Render updates:** `renderIdentity()` emits catchphrase as a `## Motto` block. `renderCopilotAgent()` emits personality, voice, and catchphrase. `visual_description` is intentionally excluded from rendered output — it is metadata for image generation, not agent behavior.
4. **The `operations-comms` persona is replaced.** A tactical, economical, zero-noise persona better matches the generalized ops-comms role; the original persona moved to a standby pool for potential future re-activation (the standby pool has since been retired).
5. **The roster name map** in `naming.ts` updated to assign the replacement persona name to `operations-comms`.
6. **Version bumped** from `0.4.3` → `0.5.0` (minor — additive schema fields, new persona metadata, one persona replacement; no breaking changes for existing consumers).

**Consequences:**

- Consumer repos running `spell update` will receive updated agent YAML files with the new persona fields.
- The `operations-comms` agent will use the replacement persona name in all generated outputs (VS Code agent mode, IDENTITY.md, etc.).
- The `AgentPersona` interface is backward-compatible — all new fields are optional, and the YAML loader already accepts extra fields without validation errors.
- Avatar images for agents using `visual_description` can be generated independently using the field content as a prompt seed.

**Addendum (2026-05-19) — Governance source remediation (v0.5.2):**

Initial ARC-003 implementation updated agent YAMLs, `naming.ts`, and `naming-conventions.md` but left 6 governance/prompt source files unremediated. Completed in v0.5.2:

- `src/assets/.arcane/agents/agent-policies-template.md` — 13 prior-persona references → replacement persona
- `src/assets/.arcane/governance/agent-policies.md` — 13 prior-persona references → replacement persona
- `src/assets/.arcane/governance/agent-approved-paths.md` — prior-persona workspace paths → replacement persona
- `src/assets/.arcane/governance/git-conventions.md` — prior-persona email row → replacement persona (date 2026-05-18)
- `src/assets/.arcane/governance/hardening-checklist.md` — prior persona in exec-deny list → replacement persona
- `src/assets/.github/prompts/spell-present-arcane.prompt.md` — prior persona in agent lineup → replacement persona
- Mermaid diagram node color updated from the prior persona's purple (`#5a2d5c`) to the replacement persona's palette (`#1a1a1a/#00ff41`)

---

## ARC-004 — Image-Prompt Asset Ownership Model

**Date:** 2026-05-19
**Status:** Accepted

**Context:**

Agent visual identity requires three types of assets: (1) text generation prompts, (2) profile picture PNGs, and (3) full-body PNGs. Before this ADR all three were scattered across repos. As arcane becomes a distributable npm package with a versioned agent roster, the generation prompts need a stable, versioned home separate from deployment-specific operational content.

A replacement prompt set had already been created, but those prompts used a different aesthetic (fantasy/character-faithful) inconsistent with all previously generated images; the originals lived outside the framework repo.

**Decision:**

1. **Text generation prompts** (profile picture, palette, negative prompts, safe versions) → `arcane/src/assets/.arcane/image-prompts/<agent>-image-prompt.md`. One file per agent, with standardized structure: Character Notes, Palette hex table, Safe Version, Negative Prompts, explicit ethnicity declaration.
2. These files are **reference/generation artifacts only** — not registered in `registry.ts`, not distributed via `spell init`. They version alongside the agent roster.
3. **Profile picture PNGs** live in their primary downstream consumer (the application that renders avatars), not in the framework package.
4. **Full-body prompts** (`full-body-prompts.md`) are application-specific wallpaper content and remain outside the framework — not framework-generic content.
5. Any pre-existing scattered prompt files are superseded by the arcane image-prompt files.

**Consequences:**

- All 12 agent image-prompt files now live in `arcane/src/assets/.arcane/image-prompts/` with the canonical photorealistic cinematic style, enhanced with explicit ethnicity, safe versions, and negative prompts.
- The replacement operations-comms persona (ARC-003) has a net-new image-prompt file; corresponding PNGs must be generated by the downstream consumer.
- Future persona additions must include a corresponding `<agent>-image-prompt.md` file.
- The full-body prompts file remains outside arcane scope.

---

## ARC-005 — Session Handoff Prompt: Automatic Continuation Context

**Date:** 2026-05-25
**Status:** Accepted
**Amended by:** [ARC-040](#arc-040--session-handoff-durability-pointer-never-sole-carrier) (corrects the field count to eight — EF-21 added `Pending Verification` without amending this record — and adds the durability guarantee: task-bearing handoff content must also live on a tracked surface, not only in this ephemeral block)

**Context:**

The `spell close session` → `spell open session` loop is designed to preserve continuity across chat resets. Close-session captures _state_ (journal, TODO, decisions, system-prompt-context) but not the **precise continuation point** — the exact task in progress, last concrete step, and next action. Open-session reconstructs context from scratch by reading all docs and inferring priorities, producing correct-but-broad output rather than a surgical "resume here" kickstart. Users have been bridging this gap by manually writing a handoff note at the end of each close-session.

**Decision:**

1. **`spell-close-session` gains Step 5b:** After updating `system-prompt-context.md`, the agent generates a `## Next Session Handoff` block and writes it into `ai-context/system-prompt-context.md`. The block contains seven fields: Active task, Last completed step, Next concrete action, Active files, Branch, Blockers, Notes. The block is overwritten each close-session.
2. **`spell-open-session` gains Handoff Detection:** Before the workspace scan, the agent checks `system-prompt-context.md` for a `## Next Session Handoff` section. If present and unconsumed, it is surfaced as `## Picking Up From Last Session` at the top of output, and its `Next concrete action` field seeds the `## Next Session Plan`. The block is then marked consumed (`> ✓ Consumed: YYYY-MM-DD`) in the file.
3. **No new files.** The handoff block lives inside the existing `ai-context/system-prompt-context.md` file, which open-session already reads. No new file in consuming repos, no CLI source changes.
4. **Version bump:** `0.5.x` → `0.6.0` (minor — new capability distributed to consuming repos via `spell update`).

**Reasoning:**

- Zero-friction session continuation is a core Arcane promise. Manual handoff notes are friction the system should absorb.
- Using the existing `system-prompt-context.md` requires no changes to open-session's file reading list and no new files in consuming repos.
- The consumed-marker pattern (`> ✓ Consumed: YYYY-MM-DD`) preserves the handoff text in git history while making its lifecycle state machine-readable.
- Keeping the block in `system-prompt-context.md` rather than a dedicated file avoids registry and distribution complexity.

**Rejected alternatives:**

- **Dedicated `ai-context/handoff.md`** — requires open-session prompt update to add the file to its read list, plus a new file in every consuming repo. Same outcome, more surface area.
- **Separate `spell handoff` command** — adds user-facing friction; the user must remember to run it. Close-session should generate it automatically.
- **Richer `### Carry Forward` in journal** — journal is an archive, not live state. Open-session would need perfect date-ordered journal parsing to reliably find the most recent carry-forward. Fragile at scale.

---

## ARC-006 — Arcane Self-Installs via spell init (Dogfooding)

**Date:** 2026-05-26
**Status:** Superseded by [ARC-027](#arc-027--registry-driven-self-host-parity-guard)

> This decision remains visible as historical context. ARC-027 replaces its non-executable claim that `spell update` refreshes the root dogfood copies after each release. Its rejected alternatives, especially the symlink analysis, remain applicable.

**Context:**

The arcane source repo (`@codemagician/arcane`) distributes governance templates, spell prompts, agent definitions, and Claude commands to consumer repos via `spell init`. Until this date, the arcane repo itself did not run `spell init` — it held the source assets in `src/assets/` but did not install its own governance tooling at the repo root. The repo relied on `CLAUDE.md` and `DECISIONS.md` for documentation hygiene but lacked the full consumer artifact tree (`.arcane/governance/`, `.github/prompts/`, `.github/agents/`, `.claude/commands/`).

**Decision:**

1. **Run `spell init` inside the arcane source repo** and commit all installed consumer artifacts.
2. **Accept the source/installed duality permanently:** `src/assets/.github/prompts/` (source of truth for what gets shipped) and `.github/prompts/` (installed copy from the currently published version) coexist in the same repo. These serve different purposes and do not conflict.
3. **No publish impact.** `package.json` declares `"files": ["dist/"]`; consumer artifacts in `.arcane/`, `.claude/`, `.github/`, and `AGENTS.md` are excluded from the npm package automatically.
4. **No test impact.** Vitest scans `test/*.test.ts` only. Build script (`copy-assets.ts`) operates on `src/assets/` exclusively.
5. **Drift between source and installed is expected and intentional.** Installed files reflect the last published version. After each release, run `spell update` in the arcane repo to self-update the installed consumer copies.
6. **Create `journal/` and `ai-context/` directories** in the arcane repo to fully participate in the session lifecycle managed by its own spell system.

**Reasoning:**

- Dogfooding forces discovery of real usability issues in arcane's own tooling. If arcane's governance docs or spells are confusing when applied to arcane itself, they will be confusing for other consumers.
- The source/installed duality is a natural consequence of any package that installs content into its own repo. The critical constraint — that only `dist/` is published — is already enforced by `package.json`.
- Creating `journal/` and `ai-context/` turns arcane into a first-class spell-governed repo, making `spell close session` and `spell open session` usable in arcane development sessions.

**Rejected alternatives:**

- **Do not commit installed files; add them to `.gitignore`** — loses the governance content for anyone cloning the repo, and means arcane does not benefit from its own tooling. Contradicts the dogfooding intent.
- **Keep a single copy by symlinking `src/assets/` to `.github/prompts/`** — symlinks are fragile on Windows, break the copier module's path traversal logic, and would make `spell update` overwrite source files with published content.

---

## ARC-007 — Rename spell-assess to spell-scope and add spell-brainstorm

**Date:** 2026-06-06
**Status:** Accepted

**Context:**

The spell previously named `spell-assess` was responsible for scoping large PRDs into epic-level execution plans. In practice, "assess" read as a generic evaluation step and was less explicit than the actual outcome (scope decomposition and sequencing). During Phase 0A work, the team also identified a gap before formal planning: a divergent ideation stage for ambiguous problem spaces.

The session delivered two concrete changes: renaming `spell-assess` to `spell-scope`, and introducing a new `spell-brainstorm` prompt and corresponding Claude command wrappers. All related registry and governance references were updated in source assets and dogfood-installed copies.

**Decision:**

1. Rename `spell-assess` to `spell-scope` across prompt files, Claude command wrappers, registry entries, and governance references.
2. Add `spell-brainstorm` as a first-class spell prompt and Claude command wrapper in both dogfood and `src/assets/` copies.
3. Register `spell-brainstorm` in distribution manifests (`registry.ts`, `curate-assets.ts`) and update spell counts accordingly.
4. Keep compatibility alias handling as a follow-on Phase 0B decision (not part of this change set).

**Reasoning:**

- `spell-scope` is semantically aligned with the spell's primary output (`execution-plan.md` with scoped epics and dependency order).
- Adding `spell-brainstorm` captures divergent exploration as an explicit, reusable step rather than ad-hoc chat behavior.
- Updating both installed and source asset trees preserves arcane dogfooding integrity and avoids registry/test drift.

**Rejected alternatives:**

- **Keep `spell-assess` as the canonical name** — rejected because it obscures the spell's specific purpose and prolongs naming ambiguity.
- **Ship `spell-brainstorm` without registration** — rejected because unregistered prompts are not distributable via `spell init`/`spell update`.
- **Implement compatibility alias in the same commit** — deferred to Phase 0B to keep Phase 0A atomic and low risk.

---

## ARC-008 — Clean Break for spell-assess Removal: No Compatibility Alias

**Date:** 2026-06-06
**Status:** Accepted

**Context:**

ARC-007 (Phase 0A) renamed `spell-assess` to `spell-scope` and explicitly deferred the compatibility alias question to Phase 0B. The question was whether consumers that reference `spell-assess` in scripts, docs, or muscle memory need a deprecation alias, a warning redirect, or nothing at all.

At time of decision, Arcane has a single active maintainer (the framework author). No external consumers or CI pipelines reference `spell-assess` by name. The rename was already executed atomically across all source and dogfood assets in commit `a237640`.

**Decision:**

1. **No compatibility alias or deprecation shim** for `spell-assess`. The name is fully retired.
2. The historical reference in `spell-scope.prompt.md` line 12 ("Formerly `spell-assess`.") is retained as documentation context for anyone reading prompt history.
3. If future consumers surface confusion, a one-line CLI warning can be added at that time — but YAGNI applies today.

**Reasoning:**

- Single-operator use means zero migration burden.
- Adding an alias introduces dead code paths and test surface for a scenario with no current users.
- The journal and ARC-007 provide full audit trail of the rename for anyone who encounters the old name in git history.

**Rejected alternatives:**

- **Add a CLI alias that prints a deprecation warning** — rejected as unnecessary complexity for a zero-consumer scenario.
- **Keep both names permanently** — rejected because dual naming creates ambiguity about which spell is canonical.

---

## ARC-009 — Session Naming and PR Lifecycle Reliability Policy

**Date:** 2026-06-07
**Status:** Accepted

**Context:**

During a consumer-repo PR lifecycle and follow-up Arcane hardening work, repeated failures surfaced in session naming and closeout workflows:

- Session names defaulted to generic/random values (for example, `Open session`, adjective-noun slugs), reducing traceability.
- PR automation guidance diverged between GitHub and Azure DevOps and omitted idempotent handling for reviewer/vote/merge edge cases.
- Worktree-backed sessions caused local branch deletion failures during cleanup.
- Merge strategy guidance was inconsistent across docs.

Arcane needed one policy baseline that consumers can apply deterministically across toolchains.

**Decision:**

1. Require deterministic, human-meaningful session naming in `spell-open-session` outputs via a mandatory `Suggested Session Name` field.
2. Disallow generic session names when focus or next-action context is available; derive names from focus argument or top recommended action.
3. Include optional copy-paste branch helper output (`sessions/YYYY-MM-DD-<topic-slug>`) in open-session guidance.
4. Standardize `spell-commit-work` PR lifecycle logic with explicit GitHub vs Azure DevOps decision trees.
5. Require idempotent reviewer assignment and policy-aware self-approval behavior (self-approve when allowed; require additional human approver when blocked by policy).
6. Require completion with source-branch deletion enabled and squash disabled by default.
7. Allow only two merge strategies by default: **Merge (no fast forward)** or **Rebase and fast-forward**. Squash is disallowed.
8. Require troubleshooting guidance for reviewer already assigned, vote API/policy quirks, remote branch already deleted, and worktree-attached local branch deletion failures.

**Reasoning:**

- Deterministic naming improves handoff quality, branch discoverability, and auditability across sessions.
- Explicit platform branching removes ambiguous automation paths and reduces environment-specific breakage.
- Idempotent PR steps make repeated runs safe in partial-failure scenarios.
- Worktree-aware cleanup prevents false failures in modern multi-worktree workflows.
- Restricting merge strategies protects commit metadata quality while preserving team flexibility between merge commits and rebase workflows.

**Rejected alternatives:**

- **Keep rebase-only merge policy** — rejected because some groups require explicit merge commits for review traceability.
- **Allow squash by default** — rejected because it loses per-commit attribution and weakens granular rollback.
- **Rely on one platform path (ADO-only or GitHub-only)** — rejected because Arcane consumers operate across both hosts.

---

## ARC-010 — Terminal-Safe CLI Banner Animation Strategy

**Date:** 2026-06-07
**Status:** Accepted

**Context:**

The bare `spell` command introduced animated banner rendering to improve first-run experience. Initial implementation used full-frame multi-line cursor rewrite effects. In practice, this produced inconsistent output across terminals, including partial glyph rendering ("sliver" artifacts), repeated flicker patterns, and abrupt handoff into help text.

Because Arcane is used in mixed terminal environments (Windows Terminal variants, integrated terminals, and non-interactive shell contexts), banner animation must prioritize compatibility and graceful degradation over effect complexity.

**Decision:**

1. Keep the ARCANE block logo and gradient styling as the canonical visual identity.
2. Use terminal-safe animation primitives for bare `spell`:
   - short single-line prelude animation (`\r` + clear-line),
   - line-by-line logo reveal,
   - line-by-line help reveal for smooth post-logo transition.
3. Keep static fallback behavior for non-interactive outputs (`TERM=dumb`, CI, or explicit animation disable).
4. Avoid full-screen multi-line cursor rewrite effects for default CLI execution.

**Reasoning:**

- Terminal-safe primitives have materially lower rendering variance across host shells.
- Progressive reveal keeps motion and polish without sacrificing legibility.
- Non-interactive fallback prevents noisy escape-sequence output in logs/automation.
- The approach balances user-visible quality with predictable portability.

**Rejected alternatives:**

- **Full-frame radar/glitch rewrite as default** — rejected due to rendering instability across terminals.
- **Disable animation entirely** — rejected because users explicitly wanted motion and improved visual identity.

---

## ARC-011 — Optional External Tracking Mode with Process-Template-Aware ADO Mapping

**Date:** 2026-06-08
**Status:** Accepted

**Context:**

Arcane spell flows had implicit Azure DevOps coupling. In practice, epic-level work items were sometimes created with incorrect types (for example, `Feature` where `Epic` was expected) because flows assumed static mappings instead of reading process-template capabilities. The framework also lacked a first-class "internal-only" tracking path, forcing external tracker assumptions even when users wanted PRD/file-based tracking only.

This caused inconsistency between process templates, hierarchy drift in external trackers, and extra operator friction in sessions that did not need external tooling.

**Decision:**

1. Add explicit tracking configuration to spell flow guidance:
   - `tracking_mode: internal | external`
   - `external_provider: ado | jira | other`
2. Make external tracking optional; internal tracking is a supported first-class mode.
3. Preserve backward compatibility by defaulting to `external + ado` only when existing ADO context is already present.
4. Require ADO mode to resolve process template and available work item types before creating/mapping hierarchy items.
5. Standardize fallback mapping by logical hierarchy level:
   - Epic-level: `Epic → Feature → User Story → Issue`
   - Feature-level: `Feature → User Story → Issue`
   - Story-level: `User Story → Issue → Task`
   - Task-level: `Task → Issue`
   - Defect-level: `Bug → Issue → Task`
6. Require explicit linkage fallback behavior when native parent/child relationships are not allowed by the selected process template:
   - Attempt native hierarchy links first.
   - If rejected, use `Related` links and preserve logical level tags (`[EPIC]`, `[FEATURE]`, etc.).
7. Add explicit TODO placeholders for provider-specific automation beyond ADO (`jira`, `other`) until those mappings are defined.

**Reasoning:**

- Optional tracking mode reduces unnecessary coupling and supports file-first workflows without losing compatibility for existing ADO users.
- Process-template-aware mapping prevents invalid assumptions about work item type availability.
- Explicit fallback/linkage rules preserve hierarchy intent even when template constraints block native parent/child links.
- Provider TODO placeholders make scope boundaries explicit and avoid pretending unsupported providers are automated.

**Rejected alternatives:**

- **Keep ADO mandatory across spell flows** — rejected because it blocks internal-only workflows and increases session setup overhead.
- **Use static hardcoded ADO type mapping without template discovery** — rejected because process-template variance causes incorrect type selection and broken hierarchies.
- **Enable Jira/other automation immediately without formal mapping specs** — rejected because behavior would be inconsistent and difficult to validate.

## ARC-012 — Generated Distributable Artifacts Require a Parity Guard

**Date:** 2026-06-20
**Status:** Accepted

**Context:**

The agent instruction files at `src/assets/.github/agents/*.agent.md` are rendered from YAML personas (`src/assets/agents/*.yaml`) by `src/modules/agent-generator.ts`, then committed into the distributable. When [ARC-003](#arc-003--agent-persona-schema-v2-and-operations-comms-persona-replacement) (Persona Schema v2) landed on 2026-05-18 (commit `c7586d2`), the generator and YAMLs were updated to emit `## Mottos`/`## Personality`/`## Voice`, but the committed distributable copies were last regenerated 2026-05-14 and were never refreshed. Every consumer installing any release since then received agent files missing their persona sections.

The dogfood root copies (`.github/agents/`) _were_ regenerated on 2026-05-26, so local dogfooding looked correct and masked the drift. The full test suite (337 tests) passed throughout because no test asserts that the committed distributable matches generator output. The bug surfaced ~5 weeks later only because a session manually diffed the two trees.

**Decision:**

1. Treat regeneration of committed generated artifacts as a **required step** whenever the generator (`agent-generator.ts`) or any source persona YAML changes — the same way a `src/assets/` change requires a version bump.
2. Add a **parity test** that renders each agent from its YAML via the current generator and asserts byte-equality with the committed `src/assets/.github/agents/*.agent.md`. Drift must fail CI, not ship silently.
3. Apply the same principle to any future committed generated distributable artifact (not only agent files).

**Reasoning:**

- Committed generated files cannot be trusted to stay current through manual discipline alone; a guard converts a silent, weeks-long drift into an immediate, local test failure.
- Dogfood copies are a poor proxy for the distributable — they are regenerated on a different cadence and can mask staleness in the shipped artifact.
- A render-and-compare test is cheap, deterministic, and directly encodes the contract "the shipped file is what the generator produces."

**Rejected alternatives:**

- **Rely on documentation/process discipline to regenerate manually** — rejected; this is exactly what failed for ~5 weeks.
- **Stop committing rendered agent files and render them at build time** — viable but larger in scope (changes the registry/copy-assets model and how `dist/assets` is produced); deferred in favor of the lower-risk parity guard.
- **Generate agent files at `spell init`/`spell update` time on the consumer** — rejected for now because it moves render logic and YAML inputs into every consumer install and changes the distribution contract.

## ARC-013 — Review and Drift Quality-Gate Philosophy: Coverage Mandate over Finding Quotas

**Date:** 2026-06-22
**Status:** Accepted

**Context:**

`spell-review` previously mandated a **minimum of three findings** per review. In practice a finding
quota incentivizes manufacturing low-value or theoretical findings to satisfy the count — which
directly contradicts the spell's own "don't cry wolf" rule (only flag real, exploitable issues). On a
small or clean diff, a genuine review may legitimately produce zero findings.

Separately, `spell-check-drift` **auto-applied fixes by default**. A drift check is a diagnostic;
mutating the workspace as a side effect of running it is surprising and can entangle unrelated changes.

**Decision:**

1. Replace the minimum-finding-count quota in `spell-review` with a **dimension-coverage mandate**: the
   reviewer must explicitly address each lens — correctness, security, performance, tests,
   naming/clarity, architecture — and report "no issues" for any lens that is clean. **Zero findings is
   a valid outcome.** Operationalized via a PASS/WARN/FAIL coverage-summary table.
2. `spell-check-drift` is **report-only by default**; mechanical fixes are gated behind an explicit
   `--fix` flag.

**Reasoning:**

- Mandating _coverage of effort_ (every lens considered) instead of a _count of findings_ keeps reviews
  high-signal and removes the incentive to fabricate. It guards against both lazy reviews (a lens
  skipped) and noisy ones (findings invented to hit a quota).
- A diagnostic should not silently change state. Making the fix opt-in keeps the default safe and
  composable (e.g. runnable inside `spell-open-session` without side effects).

**Rejected alternatives:**

- **Keep the minimum-3 quota** — rejected; it manufactures noise and erodes trust in the review.
- **Drop the quota with no replacement** — rejected; without a coverage requirement a review can be
  lazily shallow. The coverage mandate preserves rigor without forcing a count.
- **Keep drift auto-fix as the default** — rejected; surprising mutation during a diagnostic. The
  `--fix` flag preserves the capability without making it the default.

## ARC-014 — Spell Authoring Standards: A Quality Rubric for Spell Prompts

**Date:** 2026-06-22
**Status:** Accepted

**Context:**

The spell library grew to 33 prompts over many dogfooding iterations with no defined quality bar for a
_spell prompt_ itself. `product-excellence-standards.md` and `spell-enchant` grade PRDs/products, not
prompts. An audit of the older spells found recurring weaknesses: org-specific hardcoding (OSS-blocking),
context-file assumptions with no fallback, missing edge/failure cases, weak cross-references,
underspecified outputs, and ADO tracking logic copy-pasted across several spells. Without a rubric, an
"elevation" pass has nothing consistent to elevate toward, and quality drifts spell-to-spell.

**Decision:**

1. Adopt a **Spell Quality Rubric** with eight dimensions (front-matter & invocation contract;
   distributability; context-file robustness; workflow completeness; output & acceptance spec;
   cross-references; input validation & safety; conciseness & non-duplication), scored
   Bronze/Silver/Gold with **overall = weakest dimension**.
2. **Distributability (D2)** and **Safety (D7)** are **hard gates** (must be ≥ Silver). A Bronze on D2
   is OSS-blocking.
3. Authoring target is **Silver overall, Gold on D2** — Gold-everywhere is explicitly _not_ required,
   to prevent bloat of mature spells.
4. Record the rubric as a governance doc `spell-authoring-standards.md` (`audience: contributor`),
   wired into the `methodology`, `governance-only`, and `full` profiles. It is an authoring-time
   standard and is **not** read at runtime by the spells it grades.
5. Add a build-time **org-token lint** over `*.prompt.md` (staged warn → fail) that operationalizes D2
   and folds in the open-source-readiness goal.

**Reasoning:**

- A weakest-link score keeps a spell honest: a great workflow with no safety rail is not a good spell.
- A Silver target (not Gold) raises the floor across the library without padding spells that are
  already fit for purpose.
- A governance doc plus a lint makes the bar durable and enforced, not a one-off pass.

**Rejected alternatives:**

- **Extend product-excellence-standards.md** — rejected; it grades product UX/accessibility/performance,
  a different domain from prompt quality. Mixing them muddies both.
- **Reuse spell-enchant** — rejected; it is PRD-specific by design (research/marketing lenses, PRD scorecard)
  and cannot grade a prompt file.
- **Ad-hoc elevation with no standard** — rejected; quality would drift spell-to-spell and the bar would
  be lost for future spells.

---

## ARC-015 — Public Naming Architecture: Brand, Package, and Binary (with `arcane` alias)

**Date:** 2026-06-23
**Status:** Accepted — **amended 2026-06-24** (public npm package name)
**Related:** [[DECISIONS#ARC-001|ARC-001]], [[DECISIONS#ARC-016|ARC-016]]

> **Note (2026-06-24): the public npm package name is `arcane-cli` (unscoped).** An initial reading assumed the `@codemagician` scope was claimable on public npm; it is not — both the bare `arcane` name (owned by another project, v2.0.6) and the `@codemagician` scope are taken. With "just `arcane`" impossible, the realistic options were the scoped `@codemagicianhq/arcane` (keeps the literal name `arcane` but buries it behind an unfamiliar scope) or an unscoped `arcane-*`. We briefly chose `arcane-framework`, then reconsidered: the `-framework` suffix reads like the product's _actual name_ ("is it Arcane or Arcane Framework?") and caused real confusion in review. **`arcane-cli` avoids that** — `-cli` is a universally understood "command-line tool" marker (cf. `firebase-tools` → `firebase`, `@angular/cli` → `ng`), the most-adopted CLIs are short and unscoped, and no npm org is required. The product remains **Arcane**, the GitHub repo is `codemagicianhq/arcane`, and the binary is `spell` (+ `arcane` alias): install with `npm i -g arcane-cli`, then run `arcane init`. Nothing was lost — the package had not been published to public npm.

**Context:**

The public open-source launch (Commercialization Plan, Phase 1) forces a final lock on Arcane's
public name surfaces before the GitHub repo and public npm package exist. Three surfaces were in play
and their relationship was a live question: the **brand** is _Arcane_, the **CLI
binary** is `spell`, and the **npm package** name was not yet locked. The open question was whether the
brand≠binary split is correct, and whether the binary should be renamed to `arcane` before going public.

Verified facts: bare `arcane` is taken on public npm (v2.0.6) and the `@codemagician` scope is
unavailable; `arcane-cli`, `arcane-framework`, and `@arcane/cli` are free; `spell-cli` is taken.
`package.json` `bin` maps only `spell`. `src/index.ts` hardcodes `.name("spell")` for help output.

**Decision:**

1. **Three name surfaces, each named by its own convention — the brand≠binary split is intentional and kept:**
   - **Brand / product:** `Arcane`
   - **npm package:** `arcane-cli` (unscoped — `-cli` marks a command-line tool)
   - **CLI binary (primary):** `spell` (named for the action — "cast a spell")
2. **Add `arcane` as an alias binary** alongside `spell` (`package.json` `bin` maps both to `dist/index.js`).
   Both `spell …` and `arcane …` invoke the CLI. This closes the discoverability gap (hear "Arcane,"
   reach for `arcane`) without disturbing the `spell` metaphor.
3. **GitHub org: `codemagicianhq`**, repo: `arcane` → `github.com/codemagicianhq/arcane` (created
   2026-06-24). `codemagician` was taken; `codemagicianhq` keeps the brand string with a clean,
   suffix-free public handle. The org is an umbrella for multiple public products (Arcane and, later,
   `{PRODUCT_SLUG}`).
4. **README leads with `spell`** (ties to the Spell Loop) and documents `arcane` as an equivalent alias.
5. **Follow-up (non-blocking):** make the commander program name dynamic (derive from invoked binary
   basename) so `arcane --help` prints `Usage: arcane …` instead of `Usage: spell …`. Deferred because it
   touches help output asserted by tests; tracked in TODO.

**Reasoning:**

- Brand≠binary is the prevailing pattern, not an anomaly: `@angular/cli` → `ng`, GitHub → `gh`,
  Kubernetes → `kubectl`. The package is named for the product; the binary is the verb.
- `spell` is load-bearing, not incidental: the methodology is the **Spell Loop** and the entire prompt
  library is `spell-*` (`spell-plan`, `spell-architect`, `spell-ship`). Renaming the binary to `arcane`
  would orphan that vocabulary and force an identity-level rewrite of the methodology name and ~33 prompts
  immediately before launch — high risk, and it discards the metaphor that makes Arcane memorable.
- The alias gives the discoverability upside of `arcane` at ~zero cost and zero migration.
- An unscoped `arcane-cli` needs no npm org and reads as "the Arcane CLI," matching the most-adopted
  CLI packages; the scoped `@codemagicianhq/arcane` would bury the name behind an unfamiliar scope.
- Stars accrue to the **repo**, not the org, so a "product-focused org" yields no real discovery benefit;
  an umbrella `codemagicianhq` org is the correct home for a multi-product portfolio.

**Rejected alternatives:**

- **Rename the binary `spell` → `arcane`** — orphans the Spell Loop methodology and `spell-*` prompt
  library; an identity rewrite the week before launch. Rejected.
- **Scoped `@codemagicianhq/arcane`** — keeps the literal name `arcane` but buries it behind an
  unfamiliar scope and needs an npm org. Rejected in favor of the unscoped `arcane-cli`.
- **Unscoped `arcane-framework`** — the `-framework` suffix reads like the product's _actual name_
  ("is it Arcane or Arcane Framework?") and caused confusion in review. Rejected.
- **GitHub org `arcane-framework` or `arcane-dev`** — makes the org synonymous with one product, which
  becomes awkward when `{PRODUCT_SLUG}` and future products ship publicly. Rejected in favor of the
  `codemagicianhq` umbrella.

---

## ARC-016 — Public Repository Model: Fresh-Start Build-in-Public with an Org-Leak Gate

**Date:** 2026-06-24
**Status:** Accepted
**Related:** [[DECISIONS#ARC-015|ARC-015]], [[DECISIONS#ARC-001|ARC-001]]

**Context:**

Preparing the public GitHub repo (`github.com/codemagicianhq/arcane`) surfaced that the OSS-readiness
cleanup of `src/assets/` was not enough: the repo root also carried operator-specific data in the
dogfood install (`.arcane/`, `.github/`, `.claude/` — stale pre-cleanup copies), the development
`journal/`, `ai-context/`, and internal planning docs. The question was whether to scrub and publish that
history or exclude it — complicated by a genuine desire to "build in public" and dogfood Arcane
transparently.

Two clarifying facts resolved it: (1) Arcane's journals are almost entirely **framework-dev** content
(CLI, spells, dogfooding) — any sensitive business strategy lives in a separate private operations repo,
not here; (2) there is currently **no automated guard** that prevents deployment-specific tokens from
being committed (only a build-time secrets scan in `copy-assets.ts`).

**Decision:**

1. **Fresh-start the public repo at the launch version.** The public GitHub repo begins with a single
   clean initial commit of a curated subset (framework source, tests, scripts, config, `LICENSE`, a
   public `README`, scaffolding, and the resynced clean dogfood install). Pre-launch git history and the
   private development `journal/` / `ai-context/` are **not** published — they remain in the private Azure
   DevOps repo (preserved, not deleted; may also be copied to `ops`).
2. **Build forward in public from commit #1.** From launch onward, Arcane development happens in the open
   (`spell-open-session` → work → `spell-close-session` → public journal entry), so users watch the
   framework build itself with its own methodology. New journals are written public-aware and clean by
   default.
3. **Ship an org-leak gate as the enabling guard (and inaugural public feature).** A configurable
   org-token denylist (org names, ventures, machines, usernames, ADO URLs) in `.arcane.json`, surfaced as
   a `spell check-leaks` command + a pre-commit hook + a CI gate. It both fixes the recurrence root cause
   and becomes a selling point: _Arcane won't let you accidentally publish your org's private data._
   Detailed design is deferred to its own ARC when built; tracked in TODO.
4. **MIT licensing and the brand boundary.** The code ships MIT (liability disclaimer + attribution; ARC
   reaffirms ADR-061). The MIT grant covers the code, **not** the "Arcane" name — brand/trademark is a
   separate, optional concern noted for later, and does not block the launch.

**Reasoning:**

- A fresh start is cheaper, lower-risk, and cleaner than scrubbing ~10 historical journals by hand, and a
  single clean initial commit means the public git log never contains the pre-cleanup instance data.
- Build-in-public is on-brand for a methodology framework and is _safe specifically for Arcane_ because
  its journals are framework-dev, not business strategy.
- The leak gate converts "build in public" from a risky one-time manual scrub into a repeatable,
  automated discipline — and is itself a compelling product feature.
- No data is lost: the private Azure DevOps repo retains full history.

**Rejected alternatives:**

- **Scrub and publish the historical journals** — high manual effort, real residual-leak risk, and it
  publishes the messy pre-cleanup history. Rejected in favor of a fresh start + forward-only public dev.
- **Exclude journals permanently / never build in public** — forgoes the dogfooding transparency that is
  a genuine marketing and credibility asset for a methodology framework. Rejected.
- **Publish the whole repo as-is** — leaks operator data via the stale dogfood install, journals, and
  internal docs. Rejected.
- **`spell`-only, no alias** — leaves the hear-"Arcane"/type-`spell` discoverability gap unaddressed for
  no good reason given the alias is one line. Rejected.

---

## ARC-017 — Enforce Pre-PR Rebase for Agent-Initiated Pull Requests

**Date:** 2026-07-05
**Status:** Accepted
**Related:** [ARC-009](#arc-009--session-naming-and-pr-lifecycle-reliability-policy), [ARC-014](#arc-014--spell-authoring-standards-a-quality-rubric-for-spell-prompts)

**Context:**

Git conventions have long required a "sync with main before opening a PR" rebase, and `spell-create-pull-request` encodes that check as Step 0.6. However, the rule was framed as a _spell_ responsibility rather than an _agent_ responsibility, so agents that shell out to `az repos pr create` or `gh pr create` directly (bypassing the spell) skipped the rebase entirely. This just caused a real merge conflict on `arcane-website` PR #499, wasting reviewer time and eroding trust that agent-created PRs are safe to merge.

**Decision:**

The pre-PR rebase is now an **explicit, agent-level, mandatory guard**, independent of which tool opens the PR. Governance and spell prompts have been hardened accordingly:

1. `src/assets/.arcane/governance/git-conventions.md` — new `### 🛑 Agent-mandatory pre-PR guard` subsection at the top of "PR Standards", with the exact required sequence (`git fetch origin && git rebase origin/<target-branch>`) and explicit language that raw `az repos pr create` / `gh pr create` / MCP tools are **not** an escape hatch. The existing "Pre-PR sync" table row and Agent Workflow step 3 now reference the callout.
2. `src/assets/.github/prompts/spell-create-pull-request.prompt.md` — Step 0 opens with a boxed **🛑 AGENT-MANDATORY PRE-PR CHECKLIST**; Step 0.6 was rewritten to require `git rebase` (previously used `git merge`) and to state that the guard applies to any PR-creation path.
3. `src/assets/.github/prompts/spell-commit-work.prompt.md` — the PR-creation step (9) now begins with a mandatory rebase substep (9b) that runs _before_ either the GitHub or Azure DevOps flow, with subsequent substeps renumbered.

**Consequences:**

- Positive: Reviewers should no longer receive agent-created PRs with resolvable-but-unresolved conflicts. The rule is discoverable from any of three converging paths (governance doc, either spell), so an agent reading any one of them will find it.
- Positive: Bypassing the spell is now explicitly framed as a governance violation, giving humans clear grounds to reject a PR and re-run.
- Neutral: No CI/hook enforcement yet — this is a documentation and prompt-level hardening. A pre-receive hook or CI gate that rejects PR branches that are behind target is a future option (tracked informally; may become a follow-up ARC).
- Propagation: Consumer repos pick up the hardened prompts and governance file the next time they run the standard sync flow. No consumer-repo changes were made in this ADR — arcane framework only.

---

## ARC-018 — Track Claude Code Preview Launch Config in Source Control

**Date:** 2026-07-11
**Status:** Superseded — 2026-12-12. Keep the maintainer-only preview config local.

**Context:**

Claude Code's preview tooling reads this file to start development servers. The original config assumed a specific maintainer workspace layout.

**Decision:**

Historically, the repository tracked the launch config for preview tooling. The public contributor setup now uses the commands documented in the README. Keep any workspace-specific preview configuration in an ignored local file.

**Reasoning:**

- The file contains no secrets or machine-specific absolute paths — only relative `--prefix` paths and ports.
- Committing it saves every future session (human or agent) from re-deriving the same preview setup, in line with this repo's "reproducible by design" philosophy.
- The original decision treated the workspace layout as a prerequisite. The current public setup starts from a standalone clone.

**Rejected alternatives:**

- **Leave it untracked / add to `.gitignore`** — treats it like personal IDE state when it's actually shared project config with no secrets in it. Forces every session to rebuild it from memory.

---

## ARC-019 — Repository Document Ownership and Path Model

**Date:** 2026-07-31
**Status:** Accepted 2026-08-02
**Intake:** [EF-02](docs/intake/batch-001/EF-02.md)

**Context:**

Arcane installs governance under `.arcane/governance/`, while many canonical spells read root-level `governance/`, `agents/`, `security/`, and `playbooks/` paths. Other spells use the installed dotted paths. Consumers therefore cannot tell whether `.arcane/` is the editable project instance or a vendored template for a second operator-owned layer.

**Decision:**

1. Use one framework-governance layer at `.arcane/governance/`. Every spell references that installed path; Arcane does not scaffold a duplicate root `governance/` tree.
2. Keep project-owned orientation and continuity at the repository root (`README.md`, `project.md`, `TODO.md`, `DECISIONS.md`) and in `ai-context/` / `journal/`. These files are install-once and preserved when present.
3. Put additive operator/domain documents at explicit paths such as `docs/`, `security/`, `infrastructure/`, or a configured business root. Template statements that a filled-in instance belongs in an ops repo refer to operator data, not a second copy of every framework standard.
4. Publish a discoverable "Where Documents Live" section in portable bootstrap and mechanically reject spell links to the nonexistent un-dotted governance layer.

**Reasoning:**

One model must control installation and spell lookup. A second complete governance tree would recreate the same two-copy drift failure that ARC-027 now prevents inside the source repository.

**Open follow-up — managed-standard overrides:**

The single-layer model does not yet let an operator override a shipped standard safely. Editing `.arcane/governance/git-conventions.md` can be overwritten by `arcane update`; this is the EF-25 failure class applied to managed governance content. Additive project documents are unaffected. The override/customization model remains open in the [vendor-neutral customization backlog](TODO.md) filed 2026-07-14 and must define precedence and update-safe ownership before Arcane claims managed standards are customizable.

**Rejected alternatives:**

- **Continue mixed dotted and un-dotted references with fallbacks** — rejected because graceful fallback masks missing canonical inputs and makes behavior differ by spell.
- **Scaffold two complete governance layers** — rejected because duplicated standards create independent update paths and repeat the drift class addressed by ARC-027.

**Amendment (2026-12-21), for the operator to accept with the change that carries it:** decision 2's
"preserved when present" holds under `--force` as well, and covers every `skipExisting` component, so
`.gitignore` and `.gitattributes` too. `spell init --force` and `spell add --force` replace Arcane's
own files only. The rule sits in `planComponentInstall`, which both commands use, so neither can
override it. Replacing such a file also recorded it as Arcane's, and `spell uninstall` deletes what
the manifest lists. This reverses the `--force` part of the 1.10.0 install plan
([D2](features/upstream-intake-wave-2026-09-28/epic-2-install-half/architecture.md)), whose stated
reason was to match `spell init`.

---

## ARC-020 — Canonical Repository Configuration Schema

**Date:** 2026-07-31
**Status:** Proposed
**Intake:** [EF-14](docs/intake/batch-001/EF-14.md)
**Amended by:** [ARC-030](#arc-030--venture-idea-lifecycle-hub-role-registry-and-spell-manifest-promotion) (resolved inline-vs-separate-file for venture/portfolio data -- chose separate, `{business_root}/registry.json`), [ARC-032](#arc-032--persisted-tracking-configuration-tracking_mode-and-external_provider-in-the-manifest) (resolved the same question for `tracking_mode`/`external_provider` -- chose inline, matching `profile`), [ARC-033](#arc-033--docs-mode-subject-root-content-sensitivity-and-capability-scoped-spell-components) (resolved it again for `subject_root`/`content_sensitivity` -- inline, same contract). The broader schema (operator identity, provider coordinates, repository lists) remains open below.

**Context:**

Spells read operator identity, subject/business roots, tracking mode/provider, provider coordinates, and repository lists from `.arcane.json`, but the manifest schema contains none of those fields. EF-14 deliberately merges three submissions because independent field patches would create incompatible configuration shapes.

**Proposed decision:**

Define one versioned, published repository-configuration schema covering operator identity references, subject/business roots, tracking configuration, provider coordinates, and configured repositories. Init writes it once; update backfills schema changes without overwriting user values; unconfigured required values produce visible drift rather than silent inference.

The final decision must settle whether user-owned configuration remains inside `.arcane.json` or moves to a separate file with an independent update lifecycle. Secrets are prohibited from either location.

**Reasoning:**

Persistent framework inputs need one upgrade-safe source of truth. Repeated prompts and ambient ADO inference are not persistence mechanisms.

**Rejected alternatives:**

- **Add `operatorDomain`, `businessRoot`, and tracker fields independently** — rejected because three local fixes would encode three ownership and migration models.

---

## ARC-021 — Vendored Framework Content Attribution

**Date:** 2026-07-31
**Status:** Accepted
**Intake:** [EF-15](docs/intake/batch-001/EF-15.md)

**Context:**

The attribution model distinguishes human and agent-produced content but does not classify files copied from the Arcane package. Every initial scaffold and managed update therefore requires an undocumented authorship judgment.

**Decision:**

1. Define Arcane-vendored scaffold and managed-update content as a third provenance class.
2. Do not invent an Arcane email identity. A vendor-only repository action uses the operator's normal Git author/committer identity with required `Vendor: arcane-cli` provenance.
3. Include `Vendor-Version` only when it is derived programmatically at commit time from the installed CLI. `arcane --version` / `spell --version` reads that installed package's `package.json`; never type, remember, or infer the value. If resolution fails, omit the trailer and report incomplete provenance.
4. Partition mixed vendored, human, and agent work under EF-16 before concern grouping so one commit never attributes operator customizations to the package or vendored content to an agent.

**Reasoning:**

Git's author field records who performed the repository action; the vendor trailers record who produced the copied content. This preserves queryable package provenance without fabricating an identity. Programmatic version derivation applies the same evidence standard as model-source metadata.

**Rejected alternatives:**

- **Keep human-as-author as an undocumented default** — rejected because every deployment rediscovers the same evidentiary choice.
- **Create an Arcane vendor email identity** — rejected because copied package provenance is not a person/tool mailbox and would fabricate identity metadata.
- **Type `Vendor-Version` manually** — rejected because a plausible hand-entered version becomes unverifiable and stale within one release.

---

## ARC-022 — Fail-Safe CI Path-Filter Policy

**Date:** 2026-07-31
**Status:** Accepted (2026-08-22)
**Intake:** [EF-22](docs/intake/batch-001/EF-22.md)

**Context:**

The Node.js pipeline template has no path filter, while .NET and Terraform templates use include-only filters that can silently omit new code locations. Arcane also produces routine docs-only commits, so the current guidance wastes constrained CI capacity while leaving a fail-open expansion hazard.

**Proposed decision:**

Base CI skipping only on changed paths, never commit message, author, or branch-name metadata. Prefer narrow exclusions for known inert documentation locations so new code paths fail safe by running CI. Pipeline definitions, manifests, lockfiles, scripts, migrations, containers, and infrastructure remain triggering inputs. Provider branch-policy filters must be documented and tested alongside YAML triggers.

Acceptance requires fixtures for docs-only, code-only, mixed, new-directory, and pipeline-definition changes.

**Reasoning:**

Wasteful-but-safe is preferable to silently shipping a new code directory without validation. Commit messages are attacker-controlled metadata and cannot be a trust signal.

**Rejected alternatives:**

- **Use `[skip ci]` or a `docs(...)` commit prefix** — rejected as a security bypass primitive.
- **Maintain include lists of known code directories** — rejected because new code locations fail open.

---

## ARC-023 — Normative Controls Require Inline Enforcement Contracts

**Date:** 2026-07-31
**Status:** Accepted
**Intake:** [EF-24](docs/intake/batch-001/EF-24.md)

**Context:**

External intake batch 001 found repeated cases where Arcane states configurability, preservation, validation, consent, or authorization requirements without a working mechanism. The audit itself reproduced the problem when a structured consent question received a synthetic host response while the operator was available, and the workflow initially treated tool completion as authoritative.

**Decision:**

Every normative rule in shipped governance, prompts, and instructions declares one primary enforcement mode at the rule itself:

1. **Executable check** — code or tests deterministically enforce the invariant.
2. **Structured spell gate** — the workflow requires an observable state or authenticated operator response before proceeding.
3. **Verified external platform policy** — another system enforces the rule and Arcane verifies that policy exists and matches declared configuration.
4. **Explicitly advisory prose** — guidance intentionally depends on judgment, says that it is advisory, and does not claim mechanical enforcement.

Enforcement declarations are inline or immediately adjacent. A separate registry is prohibited because it can drift from the rules it describes.

Implementation includes a retroactive pass over every existing normative statement. Each rule must be classified in place; non-advisory mechanisms must be verified; honest advisory downgrades are required where no gate is intended; and discrepancies are filed independently. EF-25 through EF-29 remain separate concrete bugs.

EF-24 is complete only when no shipped normative statement remains unclassified, every non-advisory rule has a verified owner/mechanism, every advisory rule is visibly labeled, and the retroactive inventory records a zero-unclassified result.

Structured consent gates fail closed. A timeout, cancellation, absence signal, delegated response, or host-generated fallback is not operator consent and must not be interpreted as approval or disposition.

**Reasoning:**

Colocating mode and rule prevents a second source of truth. The advisory mode preserves valuable guidance without pretending it is a gate. Retroactive classification turns the decision into bounded implementation work and exposes existing control drift rather than binding only future prose.

**Rejected alternatives:**

- **Central enforcement registry** — rejected because it can drift independently from the controls it classifies.
- **Require every rule to be executable** — rejected because sound advisory guidance would be deleted or mechanized beyond what the framework can safely enforce.
- **Apply the rule only to future governance** — rejected because current unclassified controls are the demonstrated risk and would leave this ADR unwired.

---

## ARC-024 — Confirmed Severity Must Have Operational Consequences

**Date:** 2026-07-31
**Status:** Accepted — 2026-08-01
**Intake:** [EF-30](docs/intake/batch-001/EF-30.md)
**Related:** [ARC-035](#arc-035--auto-merge-requires-a-clear-review-round) (adjacent, not superseded — this is a queue gate over filed, severity-tagged records; ARC-035 is a merge-time gate over in-flight review state that never touches the incident queue)

**Context:**

Commit `5bc1b72` filed a field-confirmed data-loss bug on 2026-07-14 with complete root cause, affected files, ownership semantics, and a regression test. A second unrelated deployment independently rediscovered the identical defect 17 days later and added no technical information. The bug remained unfixed while routine backlog work continued.

The TODO audit found nine open source-confirmed, accepted-but-unimplemented, or directly observed defects including the data-loss item. Eight others were already open; the oldest defect filing was 21 days old, and ARC-012's underlying accepted guard was 41 days old. None of the pre-batch entries had operational severity metadata. At least three other items are now independently classified High.

Recording severity therefore has no defined consequence. "DATA LOSS" is an emphatic phrase in an ordinary checkbox, not a state transition, release constraint, ownership assignment, response deadline, or explicit risk decision.

**Decision:**

Adopt a machine-readable incident-severity lifecycle for confirmed defects using these two enforcement mechanisms:

1. A release gate for unresolved Critical/High data-integrity or security defects.
2. A `doctor`/build check that verifies the queue and enforces that release gate.

A maintainer may explicitly defer an otherwise blocking defect with exactly one dated line:

`Deferred <date> — known open, accepting the risk.`

Missing severity on a confirmed data-integrity/security defect fails closed. Research uncertainty remains distinguishable from source-confirmed behavior.

Implementation includes retroactive classification and disposition of the current defect inventory. Acceptance evidence must show that the chosen mechanism would have escalated EF-25 when it was first filed on 2026-07-14. A future-only policy is insufficient.

**Reasoning:**

Detection succeeded twice; prioritization failed. A severity label that does not alter workflow is another declared control without wiring. Machine-readable state and an explicit release/risk consequence turn detection into action while preserving a deliberate escape hatch for a solo maintainer.

**Rejected alternatives:**

- **Rely on emphatic wording in TODO items** — rejected because "confirmed — DATA LOSS" remained an ordinary peer for 17 days.
- **Treat every open bug as release-blocking** — rejected because unverified research and low-impact defects need different handling.
- **Bind only future defects** — rejected because the existing confirmed backlog is the demonstrated exposure and must be classified retroactively.
- **Severity-ordered queue with explicit owner and response deadline** — rejected for this single-maintainer project. Assigning every incident back to the sole maintainer adds ceremony that will be skipped; a skipped control is worse than no control. A future maintainer with a team may revisit ownership and deadlines when they produce real routing value.
- **Multi-field risk-acceptance record** — rejected because requiring scope, exposure, mitigation, review date, and release effect makes routine deferral too expensive. The control's value is the deliberate, dated act of accepting known risk; by the third deferral, a longer form would be skipped and recreate the unwired-policy failure ARC-023 prohibits.

---

## ARC-025 — Pin Publish Tooling to the Supported Node Runtime

**Date:** 2026-08-01
**Status:** Accepted

**Context:**

The publish workflow ran on Node 20 but installed `npm@latest`. When npm 12 became the latest release, the workflow failed before publication because npm 12 requires a newer Node runtime. Trusted publishing itself was healthy; the failure was caused by an unbounded tool-version dependency.

**Decision:**

Pin the publish workflow to npm 11 while CI and publish jobs use Node 20, and retain a manual workflow-dispatch path for recovery after a release has already been created. Validate the workflow with a regression test covering both invariants.

**Reasoning:**

The publish tool must remain compatible with the declared runtime and should not change major versions implicitly during a release. Manual dispatch provides a bounded recovery path without recreating tags or changing package contents. The fix was verified by a successful OIDC publication of `arcane-cli@0.15.0`.

**Rejected alternatives:**

- **Install `npm@latest`** — rejected because an external major-version change broke the Node 20 release path.
- **Upgrade the workflow runtime immediately** — rejected because it expands release risk and is unrelated to the package publication contract.
- **Republish by creating another release tag** — rejected because the existing release was valid; only the workflow toolchain needed correction.

---

## ARC-026 — Explicit Self-Hosted Manifest and Authoritative Root Validation

**Date:** 2026-08-02
**Status:** Accepted

**Context:**

The Arcane source repository dogfoods its own installed governance files, but the generated root `.arcane.json` is intentionally gitignored because it represents installed-target state. Without a committed source-tree marker, `doctor` reported the framework repository as uninitialized. A broad fallback would also risk hiding a malformed generated root manifest behind a valid source manifest.

**Decision:**

1. Commit `src/assets/.arcane.json` as the source repository's explicit self-hosting manifest with `selfHosted: true`, `tracking_mode: "internal"`, and `external_provider: null`.
2. Keep the generated root `.arcane.json` ignored; add only a negation rule for the committed source manifest.
3. Make `doctor` prefer the root manifest and use the source manifest only when the root manifest is absent. Invalid root JSON remains a failure and must never be masked by fallback.
4. Type tracker settings as manifest fields, including a nullable external provider for internal tracking.

**Reasoning:**

An explicit marker makes the narrow self-hosting exemption auditable and keeps source truth separate from generated consumer state. Root-first resolution preserves the installed repository contract, while refusing fallback on parse errors prevents a broken generated configuration from appearing healthy.

**Rejected alternatives:**

- **Treat every source manifest as self-hosted** — rejected because an unmarked or externally tracked source tree should not receive an implicit exemption.
- **Fall back after any root-manifest error** — rejected because malformed root JSON must remain visible and actionable.
- **Commit the generated root manifest** — rejected because it conflates installed-target state with framework source truth and changes the existing ignore contract.

---

## ARC-027 — Registry-Driven Self-Host Parity Guard

**Date:** 2026-08-02
**Status:** Accepted
**Supersedes:** [ARC-006](#arc-006--arcane-self-installs-via-spell-init-dogfooding)

**Context:**

ARC-006 assumed the Arcane source repository could refresh its installed dogfood copies by running `spell update` after each release. That path cannot execute: the generated root `.arcane.json` is deliberately ignored, while `update.ts` requires that root manifest and iterates only `manifest.components`. Six root files consequently accumulated real content drift after the `0.15.0` and `0.15.1` merges, including a PR spell that instructed merge where canonical governance required rebase.

Raw byte comparison also obscured the defect. It initially reported 38 differing files although only 6 had substantive content changes; the rest were line-ending-only differences. A permanently red parity check would be ignored just like a permanently failing health check.

**Decision:**

1. Treat registered files under root `.github/`, `.arcane/`, and `.claude/` as **generated dogfood output**. `src/assets/` is canonical. Contributors edit canonical sources only; `npm run fix:self-host-parity` is the sole supported writer for generated root copies.
2. Derive parity scope from `src/modules/registry.ts`. Do not maintain a second file list. Exclude `skipExisting` components because they are explicitly user-owned.
3. Compare canonical and generated content after normalizing `CRLF` and lone `CR` to `LF`. Line-ending-only differences are clean and must not fail the gate.
4. Provide a dedicated `--check` mode that never writes and exits nonzero for missing or substantively drifted generated files. CI runs this check as a required step; it is a failure gate, not a warning.
5. Provide a dedicated `--fix` mode that copies canonical content to missing or substantively drifted generated paths. Do not add self-host behavior to the consumer update command.
6. Require negative regression coverage: create real root drift and assert the exact CI command fails. A clean-state-only test is insufficient evidence; this is the fourth observed recurrence of EF-26's inert-control lesson.
7. Keep active tracking provenance accurate: internal tracking is operator-selected and session-scoped because no root `.arcane.json` or active PRD persists it. ARC-026's `src/assets/.arcane.json` is a self-hosted doctor marker, not active repository configuration; persistent tracking remains EF-14's unresolved scope.

**Reasoning:**

- Registry-derived scope makes the existing installation contract the single source of truth.
- A dedicated command separates source-repository generation from consumer update semantics.
- EOL normalization preserves signal on Windows and Linux without weakening substantive comparison.
- A negative fixture proves the gate detects the failure it exists to prevent.
- Declaring root copies generated removes ambiguous ownership and prevents well-intentioned direct edits.

**Rejected alternatives:**

- **Commit a special root self-host manifest and reuse `spell update`** — rejected because it creates a second manifest model and conflicts with the deliberate root-manifest ignore contract preserved by ARC-026.
- **Add a self-host branch to `update.ts`** — rejected because `update.ts` is the consumer command that only days earlier shipped the EF-25 data-loss bug. Adding repository-specific behavior to that highest-risk write path immediately after remediation expands its blast radius without need.
- **Maintain a separate parity file list** — rejected because it would drift independently from the registry, recreating the same defect at a new layer.
- **Fail on raw byte differences** — rejected because checkout-dependent line endings make the gate permanently red and train maintainers to ignore it.
- **Use symlinks instead of generated copies** — remains rejected for the Windows and copier-path reasons preserved in ARC-006. This repository's own local `.git/config` sets `core.symlinks=false`, so the rejection is a demonstrated constraint of the maintainer's actual environment, not merely a judgment call about symlink fragility — modern Windows symlink support does not apply here because it is disabled, not absent.

---

## ARC-028 — Concurrency and Isolation Model for Parallel Work

**Date:** 2026-08-15
**Status:** Accepted (2026-08-24 — naming resolved, see item 10)
**Intake:** [EF-33](docs/intake/batch-001/EF-33.md)

**Context:**

One working tree supports one thing at a time. On 2026-07-10 a live session had its branch switched underneath it mid-run by another actor glancing at `main` from a second terminal — the session recovered via reflog, and the incident chartered this record's research spike (TODO: "Concurrency model: parallel work for solo operators"). The same shared-tree configuration also produced a second incident class: files parked at the repository root by one session were swept into an unrelated pull request by a co-tenant session.

Parallelism evidence exists on both sides. A 2026-07-17 dogfooding run executed four epics as separate `spell-full-cycle` invocations — three in parallel isolated worktrees — against one consumer repo: two epics independently claimed the same DB-migration sequence number and two added conflicting imports to the same file region, all surfacing only at human merge review. A 2026-07-22 re-run of three invocations strictly serialized in one workspace produced zero cross-run collisions and zero migration incidents.

Worktrees carry their own recorded hazards. All linked worktrees share one physical `.git/config`: a test fixture's `git init` inherited `GIT_DIR` and contaminated the shared config, flipping `core.bare` and overwriting identity (journal 2026-08-03). And a repository read through a cross-filesystem mount honestly reported eight healthy linked worktrees as `prunable` — a `git worktree prune` from that vantage point would have deregistered all of them with no warning ([EF-33](docs/intake/batch-001/EF-33.md)).

A prior decision in the operator's private operations records (ADR-058) selected per-agent **full clones** for autonomous daemon fleets, rejecting worktrees there because shared `.git` state raises lock-contention risk under concurrent unattended cron auto-pulls. That rejection is scoped to the daemon topology; it says nothing about interactive sessions.

A 2026-08-14 live observation supplied the missing positive evidence: two concurrent interactive sessions ran against one repo, one in the primary checkout and one in a linked worktree. The worktree session could neither see nor disturb the primary's pre-existing uncommitted files; git itself refused to check the same branch out twice; and the merge path (topic branch → PR gate) was identical from both. While drafting this very record, the source repository's primary checkout was found occupied by another active session (staged changes on its own session branch) — the drafting session applied rule R3 below and proceeded in a fresh linked worktree without touching the primary.

Finally, the concept has no name. Four colliding "workspace" terms are in circulation (git worktree · VS Code workspace · Codespaces · OpenClaw workspace), the cockpit must be able to render N concurrent sessions as a control center, and the model must pass the brother test — a non-technical user should never fear the button. Per the spike charter, this ADR proposes the model before any implementation.

**Decision:**

1. **Three isolation primitives, five decision inputs.** Every unit of work runs in exactly one of: the **primary checkout**, a **linked worktree**, or a **full clone**. The primitive is selected from: purpose (produce work vs. manage repo state), concurrent-actor count, task footprint overlap, autonomy level (interactive vs. unattended), and local-state needs (visibility of uncommitted state; untracked tooling such as `node_modules`/`.env`).
2. **R1 — Repo-state management runs in the primary checkout only.** Reconciling uncommitted files, branch pruning, fast-forwarding `main`, releases, and worktree lifecycle operations are primary-checkout work. This explicitly includes local `--ff-only` self-merge of `main`: a linked worktree cannot hold `main` while the primary does, so from any other primitive, self-merge (where power level permits it) goes through the platform's PR merge instead of a local fast-forward.
3. **R2 — A solo session defaults to the primary checkout on a session branch.** The zero-friction path stays the do-nothing path: one actor, one checkout, standard session-branch discipline, no new tooling.
4. **R3 — Every additional concurrent interactive session gets its own linked worktree.** At most one actor occupies the primary checkout at a time. Never switch or delete a branch attached to another worktree; git's refusal to double-checkout a branch is the enforcement, not an obstacle.
5. **R4 — Overlapping footprints serialize.** Parallel tasks that touch the same files or shared sequences (DB migration numbers, generated indexes) must not run in parallel isolation: run them sequentially in one workspace, or re-scope them to disjoint footprints first. Isolation hides collisions until merge review; serialization is the safe default until re-derivation tooling (fresh-pull sequence re-derivation, shared numbering locks) exists.
6. **R5 — Autonomous daemons with unattended automated git operations use full clones.** This upholds the private ADR-058 decision within its scope: cron-driven fleets contend on shared `.git` state, and clone isolation also contains blast radius.
7. **R6 — Delegation states the primitive.** When the orchestrator delegates work, the delegation message must name the isolation primitive for the task, extending the existing rule that delegation must name the target repo.
8. **R7 — Hazard rails.** All linked worktrees share one physical `.git` and `.git/config`: treat config-mutating operations as fleet-wide. Any `git worktree prune`, `worktree remove`, `gc`, or branch deletion requires a same-vantage-point existence check first (adopting EF-33's proposed rule — a path that resolves as dead through a mount may be alive). A branch attached to an active worktree cannot be locally deleted — skip local delete, use remote delete + prune. A fresh worktree contains no untracked tooling state; budget for re-install in code repos.
9. **R8 — The primitive never changes governance.** Topic branch, attribution, and PR gate are identical from every primitive. The existing "return to `main` after merge" convention is hereby scoped to the primary checkout: a worktree session ends with push → PR → worktree removal (performed from the primary vantage point per R7), not with a checkout of `main`.
10. **Naming.** The chosen Arcane word names the **product-level container concept** — the isolated parallel-session unit that the cockpit renders — and never replaces git vocabulary in technical payloads ("worktree" remains the correct term for the git primitive). Live four-check results (who coined it · estate activity · same-audience claims · first association):

    | Candidate | Four-check result | Verdict |
    |---|---|---|
    | **Wing** | Common English; no estate. **Same-audience conflict: Wingware's Wing Python IDE — active commercial developer IDE, now shipping AI-assisted development.** | Kill-leaning |
    | **Parlor** | Common English; parlor magic is public-domain stage-magic vocabulary. Two small active tech products (Parlor.fm social app; Parlor customer-collaboration SaaS) — adjacent, no giant, neither in agent/CLI tooling. | Viable, with disclosure |
    | **Séance** | French common noun — literally "a sitting/session," etymologically exact. Séance lore ties to the roster (Bess). **Adjacent AI claim: "Seance AI" (AE Studio), a consumer talk-to-the-departed product.** Occult first-association and the diacritic (CLI: `seance`) are brother-test considerations. | Viable, with flags |
    | **Cabinet** | Spirit cabinet (Davenport Brothers, 1850s) is public-domain stage-magic lore. Active claims are out-of-space (woodworking CAD cluster; Microsoft's dormant `.cab` archive format). **Internal collision: the File Cabinet UI concept already planned for the cockpit.** | Viable, with internal-collision flag |
    | **Chamber** (operator's pick, 2026-08-23, four-check run same day) | Common English; no estate. **Trademark clear** — no live US class 9/42 mark for software named Chamber; the only class 042 hit (CHAMBEROCITY, reg. 4888952) is chamber-of-commerce membership software. **Same-audience collision, three live claims:** OpenChamber (openchamber.dev, 9.1k★/953 forks, MIT) is "an agentic development environment" whose unit of isolated work is literally called a *Session*; cirruslabs/chamber (AGPL) runs Claude/Codex agents in isolated Tart VMs — semantically identical to the proposed meaning, and Cirrus Labs is now OpenAI-adjacent; Chamber (YC W26, usechamber.io) is "the AIOps Agent for ML Teams". **First association** is segmentio/chamber, the AWS Parameter Store secrets CLI (2.6k★, v3.0, live), then OpenChamber, then "echo chamber" — which names the exact failure mode an isolated workspace already worries about. | **Kill** |

    Fresh candidates surfaced by that run, for the next pick: **Grotto** (cleanest of everything checked — no developer tool, package or CLI found under the name; spatial, oracular, instantly comprehensible), **Cloister** (semantically the most exact of the whole set: a cloister *is* separate cells where individual work happens undisturbed; only two tiny collisions), **Vestry**, **Oratory**. Avoid **Sanctum** (Laravel Sanctum, an EDR, a VPN daemon, the MIT Sanctum processor), **Crucible** (Atlassian), **Alcove** (an AI-agent context tool), **Sigil** (EPUB editor), and **Enclave** — for developers that means SGX/confidential-computing hardware-isolated memory, a term-of-art collision that would actively mislead.

    **Caveat on the trademark column, recorded rather than implied:** these are search-derived findings. TSDR, Justia, uspto.report and TMview all blocked direct fetch (403/404/ECONNRESET) during the run. They support "no obvious registered mark and no enforcement culture"; they are not a clearance search and not legal advice. Whichever word is finally picked carries the same caveat.

    Prior kills for the record: Backstage (Spotify OSS developer portal), Vault (HashiCorp), Studio (saturated), Stage/Staging (collides with git/deploy vocabulary), Chamber (OpenChamber, segmentio/chamber, Chamber YC W26 — see the table). Chamber was picked on condition of clearing the four-check and did not clear it; the check worked as intended.

    **Selection: `session workspace` — picked 2026-08-24.** The vetted lore candidates were never needed, because the Naming Test settles the question one step earlier: *a universe name has to be earned by the absence of an established industry term*, and no such absence exists here. Four independent tools already call this concept a workspace (git worktree · VS Code workspace · Codespaces · OpenClaw workspace). That convergence is evidence the word is **right**, not evidence it is unavailable — overloading is not absence. The concept therefore takes **no lore word at all**. This is the first ARC naming decision to resolve that way, and it is the Naming Test working as designed rather than an exception to it.

    **Why qualified rather than bare.** A check run at pick time found `workspace` already load-bearing inside Arcane in two other senses: (i) the **agent sandbox root** (`workspace-{agent}`) in [agent-approved-paths.md](.arcane/governance/agent-approved-paths.md) and [agent-policies.md](.arcane/governance/agent-policies.md) — a permissions boundary, not a session container; and (ii) **`openclaw.workspace_root` / `openclaw.workspace_prefix`**, validated schema fields in `src/types.ts` and `src/modules/agent-schema.ts` that consumers already set — meaning Arcane itself ships one of the four colliding meanings this record exists to disambiguate. Taking the bare word would have used one noun for three things: the same internal-collision class that flagged Cabinet against the cockpit's File Cabinet, and it would have reproduced the ambiguity rather than ended it. **`session workspace`** keeps the industry term's near-zero teaching cost, composes with vocabulary Arcane already owns (`spell-open-session` / `spell-close-session`), and requires no rename and no schema change.

    **Usage rule.** `session workspace` is the product-level noun: **one session workspace = one instance of one isolation primitive**, which is what the cockpit renders as a tile. Shorten to `workspace` only where the surrounding context is unambiguously about sessions — never in the same passage as an agent sandbox root or an OpenClaw field. Technical payloads are unchanged: `worktree`, `primary checkout` and `clone` remain the correct terms for the git primitives, per this item's opening rule. The full-clone corollary is now moot — with no lore word in play, a daemon clone is a session workspace like any other, and the naming standard's "the more autonomous the tool, the more boring its name" is satisfied by construction.

    **Four-check disposition, recorded rather than skipped:** a generic industry term cannot be appropriated from a coiner, so checks 1–3 (who coined it · estate still trading · same-audience claim) do not bind, and the trademark caveat above is moot for a generic term. Check 4 (first association) does bind, and its answer is known and accepted: the first association *is* the overloaded set. That is precisely why the qualifier is mandatory rather than stylistic.
11. **Follow-up scope — explicitly not executed by this record:** (a) ~~governance wording updates~~ **shipped** — the working-tree dimension went into agent-policies' Multi-Agent Concurrency Rules 2026-08-22 (rule 8), and 2026-08-23 completed the rest: git-conventions' session-branch close, docs-workflow ff-merge (both the merge step and its ff-only recovery), Magus+ self-merge, Post-Merge Cleanup, and the ADO cleanup block are each scoped to the primary checkout per R1/R8, with the linked-worktree path spelled out alongside — **and so is `agent-policies.md`'s own near-duplicate of the Agent Workflow**, which a first pass left contradicting `git-conventions.md` on the same question; (b) ~~spell updates~~ **shipped 2026-08-23** — `spell-open-session` selects and states the isolation primitive before the Mutation Guard writes anything, `spell-close-session` forks its step 10 on the primitive and never checks out trunk from a worktree, `spell-full-cycle` requires a footprint comparison before running epics concurrently per R4, and `spell-implement`/`spell-full-cycle`/`spell-ship`'s trunk-sync and cleanup steps are scoped too;

    **Two corrections on the record, because the first pass claimed completion it had not achieved.** It was site-list-driven where it had to be search-driven, and shipped green while three spells still carried an unconditional `git checkout main` — one of them in a file the same commit edited. A repository-wide check now fails if any distributed prompt or governance document contains a trunk checkout without primitive scoping nearby, so the next pass that misses a site fails in CI rather than in a consuming repository. Separately, the primitive detection first written as `git rev-parse --git-common-dir` vs `--git-dir` was **wrong**: `--git-dir` returns an absolute path while `--git-common-dir` stays relative whenever the process is below the repository root, so it reported the primary checkout as a linked worktree from any subdirectory. Both calls now pass `--path-format=absolute`, verified from the repository root, a subdirectory, and a real worktree.

    The refusals the worktree rules lean on are also **conditional, not universal**: they hold when a working tree actually holds trunk. A bare repository with worktrees attached — one bare clone plus one worktree per agent, a normal fleet layout — usually has no such checkout, and there `git switch <trunk>` and `git branch -d` both succeed. The prompts now establish that from `git worktree list` rather than asserting the failure unconditionally, and name the bare repository itself as the removal vantage point instead of a "primary checkout" that does not exist; (c) the cockpit rendering contract for N session containers — **out of scope for this repository**, it belongs to the cockpit and operations repositories; (d) ~~EF-33 rails implementation (flips EF-33 `deferred → shipped`)~~ **shipped 2026-08-22** — R7's same-vantage-point check is now documented in git-conventions.md and railed into `spell-commit-work`/`spell-close-session`/`spell-ship`'s branch-deletion steps and `spell-open-session`'s worktree/stale-branch reads; [EF-33](docs/intake/batch-001/EF-33.md) flipped to `shipped`; (e) ~~naming rollout~~ **shipped 2026-08-24** — the concept is a **session workspace**, resolved by the Naming Test rather than by the four-check (see item 10); `git-conventions.md` carries the definition at the point a reader first meets the primitives, and the mechanical instructions keep their git vocabulary unchanged by design. **This ADR is now Accepted. Everything this repository owns is done — (a), (b), (d) and (e) are complete, and (c) is not ours.**

    The three git refusals these rules lean on were verified directly rather than assumed, since the spell text now instructs agents not to work around them: `git checkout main` from a linked worktree gives `fatal: 'main' is already used by worktree at <path>`; `git branch -d <branch>` gives `error: cannot delete branch '<branch>' used by worktree at <path>`, from the primary checkout **and** from inside the worktree itself.

**Reasoning:**

- **The model is evidence-shaped, not aesthetic.** Every rule maps to a recorded incident: R1/R3 to the 2026-07-10 branch-switch and root-sweep incidents, R4 to the 2026-07-17 collision vs. 2026-07-22 zero-collision pair, R5 to the private ADR-058 lock-contention finding, R7 to the shared-config contamination and EF-33 near-miss, R8 to the 2026-08-14 observation that the PR gate is primitive-independent.
- **The brother test is satisfied by construction.** The default (R2) is the do-nothing path; every escalation is additive and reversible, and the scariest operations (prune, remove, config mutation) are fenced behind R7's explicit checks.
- **The cockpit gets a clean rendering contract:** one **session workspace** = one primitive instance; the primary checkout is simply the session workspace that also holds repo-state authority.
- **Enforcement is free where possible.** Git already refuses double-checkout of a branch and already blocks deletion of worktree-attached branches — the model treats those refusals as guardrails to lean on rather than errors to work around.

**Rejected alternatives:**

- **Plain branches in one shared tree for concurrent actors** — rejected: this is the exact configuration that produced the 2026-07-10 branch-switch and root-sweep incident class.
- **Full clones for interactive sessions** — rejected: heavyweight (no shared object store, duplicated tooling state, slower spin-up), and the private ADR-058 rationale for clones is scoped to unattended daemon fleets, not interactive work.
- **Worktree-always, no primary default** — rejected: violates the near-zero-friction constraint for solo operators, and forfeits the primary checkout's unique visibility into pre-existing uncommitted state (the 2026-08-14 observation).
- **An Arcane-native virtual workspace layer** — rejected: nothing ships today; delegation itself is still persona roleplay in practice (no runtime agent registry), so building a novel isolation layer would stack an unproven abstraction on an unshipped one. Build on git primitives every tool already understands.
- **Coordination locks to keep overlapping-footprint work parallel** — rejected: the 2026-07-17 vs. 2026-07-22 evidence says serialization, not added machinery, is the safe default until re-derivation tooling exists.

---

## ARC-029 — Best-Practice-First Solution Selection Standard

**Date:** 2026-08-15
**Status:** Accepted (2026-09-01, operator accept call — [OPERATOR-QUEUE.md Q-004](docs/plans/become-current/OPERATOR-QUEUE.md#q-004--acceptreviserreject-adr-arc-029-best-practice-first-solution-selection))
**Intake:** [EF-34](docs/intake/batch-001/EF-34.md)

**Context:**

Twice in one incident chain, expedience silently displaced correctness. First, the 2026-08-03 contamination firings were closed with a journal-documented `--no-verify` workaround instead of a root-cause fix — the expedient path became institutional practice, unfiled and unfixed, until the class fired a third time (EF-34). Second, while scoping that fix on 2026-08-15, the drafting agent recommended the minimal option (scrub hook environment only) over the community-standard hook shape (fast pre-commit; full suite on pre-push) — not because the minimal option was better, but because it was the smallest diff and avoided a workflow change the operator had not yet approved. The operator caught it only by explicitly asking "what does the community actually do?"

Existing governance covers fragments of this but not the principle: universal-agent-rules rule 4 ("no fix-it-later shortcuts") forbids deferring work but says nothing about which solution to choose; rule 15 / ADR-034 mandates verified information and flagged trade-offs, but only for purchase-class recommendations; the operations-side "pause-before-pivot" concept ("ensure the RIGHT tool is used, not just any working one") captures the spirit but was never promoted into distributed governance. No rule tells an agent that "smaller change" and "avoids needing approval" are not reasons to recommend a worse solution.

**Decision:**

1. **Correctness precedence.** When candidate solutions differ in quality, the default choice is the solution that is correct for the problem and recognized as standard practice by the relevant community — never the easiest, fastest, or smallest-diff option on those grounds alone. Expedience is legitimate only as an explicitly labeled stopgap with a queued follow-up to the correct solution.
2. **Recommendation contract (enforcement contract, per ARC-023).** Whenever an agent presents options or makes a recommendation, it must identify which option is the community-standard / best-practice choice — verified live when checkable (extending ADR-034's verification mandate from purchases to engineering decisions), never asserted from memory. If the agent recommends a different option, it must state the justification explicitly. "Smaller diff," "faster to implement," and "avoids needing human approval" are not justifications — they are signals to ask the human.
3. **The absent-human rule.** The absence of a human approver never downgrades the target solution. If the correct solution exceeds the agent's power level, scope, or session mandate, the agent queues it (TODO / intake finding / work item) and either halts or applies a clearly labeled interim measure that links to the queued item. An unlabeled stopgap that persists is a governance violation, not a solution.
4. **Not gold-plating.** "Correct" means fit for the problem as the community would recognize it — not maximal. Scope discipline (YAGNI, the brother test) still applies. This standard governs the quality of the chosen solution, not its size; invoking it to justify over-engineering inverts its intent.
5. **Follow-up scope — explicitly not executed by this record:** (a) add the rule to `universal-agent-rules.md` (new Solution Selection section) and a one-line echo in `portable-bootstrap.md`; (b) add recommendation-contract language to the option-presenting spells (`spell-plan`, `spell-architect`, `spell-review`); each touches `src/assets/` → version bump + parity regeneration. `product-excellence-standards.md` is not the home — it scores product quality, not agent conduct.

**Reasoning:**

- **The rule would have fired on its own motivating incident.** Under decision 2, the 2026-08-15 hook recommendation would have been forced to read "community standard is the pre-push shape; I am recommending the minimal option only because it is the smallest change" — surfacing the trade-off immediately instead of after operator cross-examination.
- **A bare principle would be an inert control.** Per ARC-023 and the EF-24 lesson, the standard ships with a checkable contract (best-practice option named, deviation justified) that reviewers and spells can verify mechanically, not an aspiration.
- **It closes the loop that produced EF-34.** The `--no-verify` culture was expedience institutionalized by the absent-human path: the workaround was applied when no fix session was convenient, never labeled as a stopgap, and never queued. Decision 3 makes that sequence a named violation.

**Rejected alternatives:**

- **Aspirational statement without an enforcement contract** — rejected: inert control (ARC-023, EF-24); the repository already had the spirit of this rule in scattered fragments and it failed to prevent the motivating incident.
- **Always choose the most thorough solution** — rejected: inverts into gold-plating and violates the brother test; decision 4 exists precisely to block this reading.
- **Ban stopgaps entirely** — rejected: labeled, queued stopgaps are legitimate under real constraints; the violation is the unlabeled stopgap that quietly becomes permanent.
- **Fold into ADR-034's recommendation guardrails** — rejected: ADR-034 is scoped to spending and irreversible-action recommendations with a confirmation-gate mechanism; solution selection applies to every engineering choice and needs its own contract.

---

## ARC-030 — Venture Idea Lifecycle: Hub Role, Registry, and `spell-manifest` Promotion

**Date:** 2026-08-21
**Status:** Accepted
**Related:** [ARC-011](#arc-011--optional-external-tracking-mode-with-process-template-aware-ado-mapping) (tracking mode — promotion respects it), [ARC-016](#arc-016--public-repository-model-fresh-start-build-in-public-with-an-org-leak-gate) (build-in-public — extended from org identifiers to idea content), [ARC-008](#arc-008--clean-break-for-spell-assess-removal-no-compatibility-alias) (clean-break rename precedent, applied to `spell-bootstrap-business`)
**Amends:** [ARC-020](#arc-020--canonical-repository-configuration-schema) (see Relationship to ARC-020 below)

**Context:**

An operator running Arcane across a private governance-hub repo (holding per-venture folders under `ventures/`) and several downstream consumer repos had no mechanism for capturing venture-level ideas anywhere but an overloaded hub `TODO.md`, no way to distinguish which repo was "the hub" versus an ordinary consumer, and no path for an idea captured hub-side to land in a real consumer repo without either manual copy-paste or accidentally leaking one venture's existence into another's repo. Idea-stage ventures (no code repo yet) had no capture surface at all. Separately, the operator is building Arcane itself in public while running private venture strategy through the same tool — any mechanism that captures private ideas needed an explicit, stated disclosure boundary, not a silently-discovered one.

**Decision:**

**1. Hub role — explicit, CLI-asked, never inferred.** `ArcaneManifest` gains `role?: "hub" | "consumer"` (absent = consumer, the default for every existing install) and `business_root?: string` (default `"ventures"`). `role` is never inferred from repo content — a `ventures/` directory existing proves nothing, since `spell-summon-venture`/`spell-bootstrap-business` already create that directory in ordinary consumer repos too. It is set by explicit operator answer only: `spell init` asks once on interactive installs (skipped for scripted/`--profile` installs, matching every other interactive init step); `spell update` runs a **general retrofit mechanism** (`src/modules/hub.ts`'s `MANIFEST_RETROFITS` registry) that asks about any manifest field the installed version predates, once, and is designed for future fields to register against — not a one-off for `role`. Both paths write the answer explicitly (`role: "consumer"` is a real written value, not an absent field) so a later retrofit run can tell "asked and declined" apart from "predates this feature."

**2. Venture registry — a separate file, hub-owned, never installed.** `{business_root}/registry.json` is the single source of truth for the venture portfolio: per venture, `name`, `aliases` (natural-phrase resolution — every venture-targeted spell resolves exact slug → alias → closest match offered, **never guessed**), `status` (`idea|active|paused|archived`), `visibility` (`public|private`), `ownership` (`llc|co-venture|personal`), `tracking` (`ado|github|none` + optional coordinates), and `repos[]` (remote, default flag, per-machine `clones` paths — `remote: null` is legal, for a deliberately local-only repo with no remote at all). It is never touched by `spell update` and never distributed — it is pure operator/portfolio data, structurally incapable of being treated as framework content.

**3. Two-tier idea/todo books.** The existing repo-root `IDEAS.md` inbox (`spell-save-idea`) is unchanged and remains repo-scoped everywhere. In a hub, venture-targeted phrasing ("save this idea for ordo", "add a todo for ordo") routes instead to `{business_root}/<slug>/IDEAS.md` / `TODO.md` — created from the venture-template stubs (now shipped alongside `overview.md`) on first use. `spell-todo` gains `--sweep` (report open-item counts across every book, hub or consumer). Venture-targeting phrasing is refused outright in a consumer repo, with the sibling's name stripped before any local fallback write — a consumer repo must never contain another venture's name, even by accident.

**4. `spell-manifest` — hub-gated promotion.** A new spell triages `status: new` book entries in batch (list, select by number/range, route) to one of: a consumer repo's `IDEAS.md`, a PRD scaffold, a tracker item (ADO or GitHub, works without a local clone), a demoted todo, another venture's book, drop, or public disclosure. Landing downstream always precedes marking the hub entry promoted (`<!-- status: promoted → <dest> DATE -->`), and a duplicate-guard content-grep makes a re-run or interrupted batch safe.

**5. Disclosure is keyed off destination *visibility*, never destination *type*.** A GitHub issue filed on a public repo is exactly as much a disclosure as an entry in that repo's public `IDEAS.md` — both require the same gate. The gate is per-entry, never covered by a batch `all`/`go` confirmation, and requires the literal word `disclose` after the exact outbound text is shown. This is the mechanism that resolves the build-in-public tension directly: hub books are private-by-default incubation **even for ventures whose own repo is public** (including Arcane itself); promotion to a public destination is a deliberate, visible act, not a side effect of having saved an idea. A repo's first-ever disclosure offers to add a standing boundary statement to its public `IDEAS.md` header — *"build-in-public covers source, decisions, and the accepted roadmap; idea incubation is curated and lands here when committed"* — so the policy is declared publicly, not discovered.

**6. Leak scanning is deliberately asymmetric.** Before any write to a consumer or public destination, outbound text is scanned for every other venture's slug/aliases, hub path fragments, machine names (`registry.json`'s `clones` keys), and the org-token denylist — hub-side, at promotion time, because only the hub holds the full sibling list. `spell-check-drift` gains a mirrored but *structural* check for the other direction: a non-hub repo containing `ventures/*/IDEAS.md`, `ventures/*/TODO.md`, or `ventures/registry.json` at all is **Critical**, checked by file existence only. A consumer repo cannot safely hold a content-level version of this check, because the sibling-name list it would need is exactly the thing that must never reach a consumer — the asymmetry is the design, not a gap.

**7. Arcane itself is not a sibling — the one deliberate carve-out.** The never-reference-a-sibling rule continues to protect the hub and every other venture, but a consumer repo may reference Arcane, because it is the installed, publicly-homed dependency every consumer already visibly depends on (`.arcane.json`, the spell prompts themselves, the public GitHub repo) — filing feedback about it is no different from filing an issue against any tool in use. `spell-feedback` gains an upstream-routing step: substantial feedback items additionally classify as framework-shaped (belongs in Arcane) versus repo-local; framework-shaped items are genericized (venture names, org tokens, machine names, hub paths stripped) and offered as a GitHub issue on `codemagicianhq/arcane`, gated by the same literal-`disclose` discipline as `spell-manifest`. Unauthenticated/offline/declined queues (`<!-- upstream: queued -->`) rather than blocking; `spell-feedback --flush` re-offers queued items. This spell never reads `ventures/registry.json` and never writes to a hub book — framework lessons and venture ideas stay on genuinely separate channels; the shared discipline is the disclosure gate, not the destination.

**8. `spell-bootstrap-business` → `spell-summon-venture`, clean break.** Re-imagined as a hub-gated, one-move venture creator: folder, `overview.md`/`config.md`/`legal.md` (existing behavior, preserved), the two new books, and a `ventures/registry.json` entry, in one operation. No compatibility alias, per ARC-008's precedent — the install base is small enough that the rename cost is low and a stale alias would be actively misleading (the old spell's behavior — no hub gate, no books, no registry — no longer exists to alias to).

**Relationship to ARC-020:** ARC-020 (Proposed, not yet Accepted) left open "whether user-owned configuration remains inside `.arcane.json` or moves to a separate file with an independent update lifecycle." This decision resolves that question **for venture/portfolio data specifically**: it lives in `{business_root}/registry.json`, never inside `.arcane.json`, never distributed. ARC-020's broader question (operator identity, tracking provider, repository lists in general) remains open; this ARC does not presume to answer it, only to establish that at least one class of user-owned data is correctly modeled as a separate, hub-owned file rather than a manifest field.

**Reasoning:**

- Explicit-only role assignment is the same discipline as every other structural gate in this codebase (ARC-023): a silently-inferred hub status would be exactly the kind of unenforced control ARC-023/ARC-024 exist to prevent, and — concretely — would let a consumer repo's ordinary `ventures/` folder (created by this very spell, in the old model) accidentally unlock hub-only behavior.
- A general retrofit mechanism rather than a one-off `role` migration means the *next* manifest field addition doesn't need to reinvent this — it registers a `ManifestRetrofit` and inherits the same once-only, explicit-write behavior.
- Disclosure-by-visibility (not by destination type) is the detail that actually makes the build-in-public boundary trustworthy: a narrower rule keyed only on "writing to `IDEAS.md`" would have let a tracker item on a public repo slip through ungated.
- The asymmetric leak-scan is not a compromise — a symmetric version would require shipping the sibling-name list to every consumer, which is precisely the leak the whole design exists to prevent.

**Rejected alternatives:**

- **Infer hub status from a `ventures/` directory existing** — rejected: that directory is legitimately created in ordinary consumer repos by this same spell; content-based inference would make hub-gated behavior unlockable by accident.
- **Put the venture registry inside `.arcane.json`** — rejected: bloats a framework-managed file with pure operator data, and — per ARC-020's own open question — is exactly the "inline" option that a separate-file model resolves more cleanly for this data class.
- **Symmetric leak scanning (give consumers their own sibling-checking logic)** — rejected: requires distributing the sibling-name list to every consumer, defeating the purpose.
- **A consumer→consumer idea-promotion path** — rejected as unneeded scope: the only cross-repo path this design supports is hub→consumer (via `spell-manifest`) and consumer→Arcane (via `spell-feedback`'s upstream routing); nothing here lets one venture's consumer repo write into another's.
- **Alias for `spell-bootstrap-business`** — rejected per ARC-008 precedent: the renamed spell's behavior changed substantively (hub gate, books, registry), so an alias would silently promise old, no-longer-true behavior.

---

## ARC-031 — Fictional Venture Names for Examples, and a Repository-Wide Privacy Gate

**Date:** 2026-08-22
**Status:** Accepted
**Related:** [ARC-014](#arc-014--spell-authoring-standards-a-quality-rubric-for-spell-prompts) (decision 5's org-token gate — this widens its surface and splits its purpose), [ARC-016](#arc-016--public-repository-model-fresh-start-build-in-public-with-an-org-leak-gate) (build-in-public leak gate), [ARC-030](#arc-030--venture-idea-lifecycle-hub-role-registry-and-spell-manifest-promotion) (the venture examples this governs)

**Context:**

Arcane is a methodology framework, so almost every spell prompt, governance doc, and decision record carries a **worked example** — and examples about venture management have to name ventures. With no designated fictional set, each new example invents its own, and the path of least resistance is to reach for a real name because it reads as realistic. A real name written into a spell prompt is then copied verbatim into `dist/assets/` and published in the npm tarball.

The existing org-token gate (ARC-014) was built for a related but *different* problem — **portability**: a distributed spell that hardcodes the maintainer's organization is not reusable by anyone else. It scanned exactly the surface that concern required, `src/assets/.github/prompts`. That surface is too narrow for a **privacy** concern: a real organization name reached a published release through a decision record and a test fixture, neither of which the gate looked at.

The two concerns also need different token sets. "Code Magician" and `codemagicianhq` legitimately appear throughout this repository — it *is* Code Magician's repository, named in `package.json`, `LICENSE`, and `README.md`. They simply must not be baked into distributed spells. A private venture name has no such carve-out: it belongs nowhere, in any file.

**Decision:**

**1. A canonical fictional venture family — the "Three Frontiers" set.** Every example that needs a venture name uses one of:

| Role | Name | Slug | Aliases | Fictional business |
| --- | --- | --- | --- | --- |
| Primary | Ordovica | `ordovica` | `ordo`, `ord` | Deep-earth geothermal and critical-mineral recovery |
| Sibling | Tidewright | `tidewright` | `tide`, `tw` | Tidal energy; autonomous coastal-infrastructure repair |
| Sibling | Overshore | `overshore` | `over`, `osh` | Orbital manufacturing in vacuum and microgravity |

Three, not one, because several examples show *lists* of ventures — closest-match suggestions, portfolio registries, multi-book sweeps. The premise (a post-AI physical economy where energy, atoms and orbit stayed scarce) exists only to keep additions coherent; it carries no product meaning and readers never need to know it.

**2. The org-token gate splits into two layers with distinct surfaces.**

- **Portability layer** — package-derived tokens (author, repository owner) scanned across `src/assets/.github/prompts`, exactly as ARC-014 defined. Unchanged.
- **Privacy layer** — a denylist of real venture, customer, and machine names, scanned across the **whole repository**: docs, decision records, tests, workflows, source. Generated and vendored trees (`node_modules`, `dist`, `coverage`, `.git`) are skipped.

Findings from both are merged and deduplicated by `file:line`; either layer fails the build.

**3. The denylist lives in a CI secret, never in the repository.** `ARCANE_ORG_TOKENS` is supplied to the build from `secrets.ARCANE_ORG_TOKENS`. Committing the list of names-that-must-not-appear would itself publish them — the enforcement is public and auditable, the list is not. With the secret unset (local builds, forks, contributors) the privacy layer is inert and costs nothing, so no contributor is blocked by a list they cannot see.

**4. Adding a name to the fictional universe requires clearing a screening checklist** — npm registry, GitHub org namespace, company and trademark records, **and game/product/fiction listings**, plus no offensive or awkward reading in English or Spanish, no collision with code vocabulary (`node`, `null`, `main`), and no resemblance to any real venture. Candidates during this research passed a company search and were still real products; registry checks alone cleared names with four real companies behind them.

**5. Fictional names must read corporate, not mystical.** An entire early shortlist was rejected because an elemental-fantasy register collides with Arcane's own branding — a reader could not tell a fictional venture from a framework concept. The placeholder reads as a company precisely because Arcane does not.

**Reasoning:**

- A designated set converts an unbounded judgment call ("is this example name safe?") into a lookup. Judgment fails under time pressure; lookups do not.
- Splitting the layers is what makes a repository-wide scan viable at all. A single merged token set applied everywhere would flag hundreds of legitimate mentions of the maintainer's own name and be switched off within a day — a gate that cries wolf is worse than no gate.
- Keeping the denylist in a secret resolves the obvious paradox of a privacy control that would otherwise have to enumerate the private data in public.
- The precedent is well-established: Microsoft legally cleared Contoso, Fabrikam, and Northwind Traders for fictitious use rather than inventing names ad hoc, and moved to a frontier-era name (Zava) in Dec 2025 as the older set began to read as dated.

**Rejected alternatives:**

- **A documented rule ("never use real names in examples") with no mechanical gate** — rejected: the rule already existed in spirit and did not hold. Controls that depend on remembering are not controls (ARC-023).
- **Commit the denylist to the repository** — rejected: publishes the exact names it exists to protect.
- **Scan the whole repository with the merged token set** — rejected: the maintainer's own name appears legitimately throughout its own repository; this fails the build on `README.md` and `LICENSE`.
- **One fictional venture instead of three** — rejected: examples that demonstrate alias resolution, closest-match suggestions, and portfolio sweeps are incoherent with a single name.
- **Generic placeholders (`example-venture`, `acme`) instead of a named universe** — rejected: real examples read better and are easier to follow, `acme` is heavily overloaded, and a distinctive slug is far easier to grep for when auditing whether an example leaked.

---

## ARC-032 — Persisted Tracking Configuration: `tracking_mode` and `external_provider` in the Manifest

**Date:** 2026-08-22
**Status:** Accepted
**Related:** [ARC-011](#arc-011--optional-external-tracking-mode-with-process-template-aware-ado-mapping) (defined the `tracking_mode`/`external_provider` vocabulary this decision persists), [ARC-030](#arc-030--venture-idea-lifecycle-hub-role-registry-and-spell-manifest-promotion) (built the `MANIFEST_RETROFITS` mechanism this decision extends, and set the Accepted-while-amending-a-Proposed-ADR precedent this decision follows)
**Amends:** [ARC-020](#arc-020--canonical-repository-configuration-schema) (see Relationship to ARC-020 below)
**Intake:** [EF-14](docs/intake/batch-001/EF-14.md)

**Context:**

ARC-011 defined `tracking_mode`/`external_provider` as spell-flow-guidance concepts but never gave
them a storage location — every session and every `spell-plan` run asks again, or silently infers
from ADO context. `.arcane.json` already persists one directly analogous repo-level decision,
`profile`, chosen once at init and reused everywhere. EF-14 asked for the same treatment.

ARC-020 (Proposed) would eventually settle this as part of a full repository-configuration schema,
but that schema's own scope — operator identity, business roots, provider coordinates, repository
lists — and its central open question (inline in `.arcane.json` versus a separate file) are far
broader than these two fields need to wait for.

**Decision:**

1. `tracking_mode` (`internal | external`) and `external_provider` (`ado | jira | other`) persist
   in `.arcane.json`, using exactly `profile`'s contract: chosen once (at `spell init`, or via
   `spell update`'s retrofit wizard for installs that predate the field), never silently
   overwritten, read by spells instead of re-asked.
2. `governance-only`/`methodology` profiles — no code, no CI, no artifact production — default to
   `tracking_mode: internal, external_provider: null` without a question, even under a scripted
   `--profile` install (a deterministic default has nothing for non-interactive mode to skip).
   `full`/`lite` ask once, interactively only.
3. Question wording states the actual choice — "Track work in this repo (TODO.md / PRDs)" vs.
   "Track work in an external tracker (Azure DevOps / Jira / other)" — replacing the bare
   `internal`/`external` tokens that field-tested as ambiguous with repository visibility.
4. `ExternalProvider`'s TypeScript union is corrected to `"ado" | "jira" | "other"` — the values
   ARC-011 and both consuming spells have always actually used. It had drifted to
   `"azure-devops" | "github" | "gitlab" | "jira"`, values nothing in the codebase ever wrote or
   read.
5. `readManifest` rejects an unsupported `tracking_mode`/`external_provider` value instead of
   silently accepting it — a new `ManifestInvalidFieldError`, distinct from the existing
   `ManifestCorruptError` (which means "not valid JSON at all").

**Relationship to ARC-020:** ARC-020 (Proposed, not yet Accepted) left open "whether user-owned
configuration remains inside `.arcane.json` or moves to a separate file with an independent update
lifecycle." ARC-030 already resolved that question for one data class — the venture registry — by
choosing a separate file, precisely because that data is a growing, multi-entry, operationally
independent dataset. `tracking_mode`/`external_provider` are the opposite shape: two small,
session-independent scalar choices, the same shape `profile` already is. This decision resolves
the inline-versus-separate-file question for **this** data class by choosing inline, matching
`profile`'s existing, working precedent — not by generalizing a rule from ARC-030's registry
decision, which was correct for a different shape of data. ARC-020's broader scope (operator
identity, provider coordinates, repository lists in general) remains open; this ARC does not
presume to answer it, only to add a second data point (alongside ARC-030's) showing that the right
storage model depends on what the data actually looks like, not a single blanket answer.

**Reasoning:**

- `profile` is a proven precedent: chosen once, persisted, read everywhere, never re-asked. Two
  more fields of the identical shape get the identical treatment rather than inventing a new
  pattern.
- `MANIFEST_RETROFITS` already exists and already generalizes past its original single field
  (ARC-030's own stated intent: "future manifest fields register a retrofit here instead of
  leaving older installs permanently unset"). Registering one more entry is the mechanism working
  as designed, not scope creep.
- Correcting `ExternalProvider`'s type to match what ARC-011 and both prompts actually use closes
  a real, silent gap: the type could never have caught a typo in the values the codebase actually
  reads and writes, because none of its allowed values were the real ones.

**Rejected alternatives:**

- **Wait for ARC-020's full schema before persisting anything** — rejected: ARC-030 already
  established that a scoped, incremental field addition is preferable to blocking on a
  broad-scope ADR with a genuinely open architectural fork; repeating that wait here would leave
  EF-14's defect live for no reason tied to this specific field pair.
- **Flip ARC-020 itself to Accepted** — rejected: ARC-020's own text has an explicit, unresolved
  question this decision does not answer for the general case. Flipping it would misrepresent that
  question as settled.
- **A single combined question merging profile and tracking-mode selection (EF-04's proposal)** —
  rejected as out of scope here: EF-04 is docs-mode work, not yet actioned. This decision keeps
  the two as sequential, separate questions and leaves EF-04's deeper UX unification for later.

**Implementation note (2026-08-31, BC-09):**

- **`ExternalProvider` extended to `"ado" | "github" | "jira" | "other"`, adding back a value
  decision 4 above deliberately removed.** This is not a reversion of that correction. Decision 4
  dropped `"github"` (along with `"azure-devops"`/`"gitlab"`) because nothing in the codebase read
  or wrote it — a value sitting in the type with zero consuming code path, exactly the drift the
  correction existed to close. This addition is different in kind: `spell-bug`, `spell-plan`,
  `spell-scope`, `spell-suggest-feature`, and `spell-full-cycle` now have a real `gh issue`
  branch — creation, fetch, and close-out commands, verified against the live `gh` CLI's actual
  flags before being written into shipped prompts rather than assumed — so `external_provider:
  github` has genuine, working behavior behind it from the moment it ships, not a placeholder
  value waiting for a future implementation the way the removed `"github"` always had been.
- **`readManifest`'s rejection behavior (decision 5) is unchanged in shape, only in its accepted
  set:** `VALID_EXTERNAL_PROVIDERS` in `src/modules/manifest.ts` gained `"github"`; an unsupported
  value still throws `ManifestInvalidFieldError`, not silently accepted, exactly as decision 5
  specified — this extension adds one more valid value, it does not loosen the validation itself.
- **GitHub Issues has no configurable work-item-type hierarchy the way ADO's process templates
  do**, so its governance treatment (`development-methodology.md` → GitHub Issues Conventions) is
  necessarily a different shape from the ADO section it sits beside: labels substitute for types,
  and a body task-list substitutes for native parent/child linkage — documented as a substitute,
  not represented as equivalent, so a reader doesn't mistake the checkbox convention for something
  the platform itself enforces.

---

## ARC-033 — Docs Mode: Subject Root, Content Sensitivity, and Capability-Scoped Spell Components

**Date:** 2026-08-23
**Status:** Accepted
**Amends:** [ARC-020](#arc-020--canonical-repository-configuration-schema) (third slice — see Relationship to ARC-020)
**Related:** [ARC-030](#arc-030--venture-idea-lifecycle-hub-role-registry-and-spell-manifest-promotion), [ARC-032](#arc-032--persisted-tracking-configuration-tracking_mode-and-external_provider-in-the-manifest) (the persist-once contract this reuses), [ARC-019](#arc-019--repository-document-ownership-and-path-model) (document ownership)
**Intake:** [EF-03](docs/intake/batch-001/EF-03.md), [EF-04](docs/intake/batch-001/EF-04.md), [EF-07](docs/intake/batch-001/EF-07.md), [EF-10](docs/intake/batch-001/EF-10.md), [EF-11](docs/intake/batch-001/EF-11.md), [EF-12](docs/intake/batch-001/EF-12.md)

**Context:**

Arcane's governance has acknowledged documentation-only repositories since ADR-048 (`cicd-standards.md` carries a docs-only branch-policy exception), but nothing executable expressed that: there was no docs profile, no way to describe a repository that IS one subject rather than a portfolio of ventures, no records conventions, no line-ending baseline for consuming repositories, and no instruction telling agents to reference rather than transcribe sensitive documents. Six batch-001 findings describe facets of the same gap; the accepted docs-mode PRD unified them, and this record captures the decisions that PRD deferred to implementation.

One structural obstacle blocked all of it: every spell shipped inside a single `spell-prompts` component (plus `claude-commands` for the Claude wrappers). Because a profile selects whole components, "session and planning spells without implementation and deployment spells" was inexpressible.

**Decision:**

1. **Spell components are capability-scoped.** Split into `spells-session`, `spells-capture`, `spells-delivery`, `spells-review`, `spells-planning`, `spells-build`, `spells-venture`, `spells-meta`, `spells-docs`. Grouping lives in the registry only — **no spell file is renamed or moved**, and every file stays flat in `.github/prompts/` and `.claude/commands/`.

2. **Each component carries both client formats of its spells.** The Copilot prompt and the Claude wrapper for one spell are never independently selectable — every profile that took one always took the other — and pairing them makes divergence across profiles structurally impossible.

3. **Legacy manifests migrate deterministically, against a frozen list.** `spell-prompts`/`claude-commands` map to the eight groups that reconstitute what the monolith held, written as a literal — *not* derived from the live set of `spells-*` components. A derived list would silently hand every future group to legacy installs, and a test asserting migration-equals-derived-list could never fail.

4. **`profile: docs` is a fifth preset**, not a composition UX. Named presets stay the single init question; composition lives in the registry and in `spell add`.

5. **`subject_root` describes a single-subject repository.** Independent of `business_root` and may coexist with it; where both apply to a shared document, the subject root wins. **`"."` is supported** and means the repository root itself is the subject tree — the decision that lets an existing archive come under governance without being restructured first. `null` records "asked, no single subject root" distinctly from `undefined` ("never asked"), the same asked-but-none semantics `external_provider: null` already carries.

6. **`content_sensitivity` is declared once per repository**, not inferred per file. `"sensitive"` switches agents to reference-not-transcribe: cite paths, never contents, in journals, decisions, commits and PRs; retain no screenshots of repository contents; sanitized summaries are permitted only where they carry no recoverable detail. This is a governance default constraining what agents *write down* — not an access control, and not a substitute for repository permissions.

7. **Superseded records stay in place with a tombstone**, rather than moving to an archive directory. Moving breaks every existing link, and the reader most likely to arrive at an outdated document is exactly the one who must be told where to go instead. Deletion is a separate explicit decision from supersession, and Arcane ships **no retention schedule** — periods are jurisdiction- and contract-specific, and a framework default would be guesswork wearing the costume of a standard.

8. **The docs profile emits a line-ending and binary-format baseline** (`.gitattributes`/`.gitignore`) as `skipExisting` user-owned files: a repository with its own already has an intentional policy. `spell update` reports a missing baseline and never renormalizes an existing repository, because renormalization produces a large intentional diff that must be an operator's choice. Git LFS is documented as an opt-in decision, not configured by default.

9. **The docs-repo PR contradiction resolves toward the docs-only exception.** `git-conventions.md`'s policy table said docs repos require a PR while `cicd-standards.md` recorded ADR-048's exception; the exception governs, and the table is corrected.

**Relationship to ARC-020:** this is the third slice, following the pattern ARC-030 and ARC-032 established. ARC-020 (still Proposed) left open whether user-owned configuration lives inside `.arcane.json` or in a separate file. `subject_root` and `content_sensitivity` are the same shape as `profile` and `tracking_mode` — small, session-independent scalar choices — so they go inline, on the identical ask-once/retrofit/never-overwrite contract. ARC-020's broader scope (operator identity, provider coordinates, repository lists) remains open; three data points now show that the right storage model follows the shape of the data rather than one blanket answer.

**Reasoning:**

- Capability grouping was the minimum change that made a docs profile expressible. File-level subtraction would have added a second, subtractive selection mechanism to reason about; full composition would have turned "what profile is this repo?" from a one-word answer into a set, rippling through every downstream branch that reads it.
- Root-as-subject is what makes adoption non-destructive. Requiring a named subdirectory would force exactly the repositories docs mode exists to welcome into a history-churning restructure before they could adopt anything.
- Declaring sensitivity per repository rather than detecting it per file follows the reasoning ARC-022 applied to CI path filters: content-based classification of general documents has no reliable signature, so it degrades into a hand-maintained list that fails silently.
- Retaining superseded documents in place is the same principle as never breaking a published URL. The tombstone is for the reader who arrives by a stale link — the one person a move guarantees you cannot reach.

**Rejected alternatives:**

- **Profile composition as the init UX** — rejected: it needs the same registry split underneath, but the manifest field becomes a set and every profile-branching consumer must handle combinations. Presets keep the simple front door; `spell add` already covers unusual mixes.
- **A universal archive directory for superseded records** — rejected: breaks inbound links, splits file history across a rename, and imposes a layout on subjects whose organisation is determined elsewhere.
- **Shipping a default retention schedule** — rejected as guesswork presented as a standard. Absence of a known period is recorded as "unknown, therefore do not delete", not as "no obligation".
- **Deriving the legacy migration list from the live `spells-*` set** — rejected after adversarial review: future groups would ride into legacy installs silently, behind a self-referential test that could not detect it.
- **Storing the `.gitattributes`/`.gitignore` sources as real dotfiles inside the package** — rejected: a nested `.gitignore` in an npm tarball can exclude sibling files from the published package, and a nested `.gitattributes` would apply its rules to Arcane's own source tree. Sources are stored under a plain path and mapped to their installed dotfile name.
- **Keeping `spell-review` in the docs profile** — rejected during review: its own workflow validates that new code has corresponding tests, which a docs repository has neither of. Code review became its own component rather than being quietly retained.

---

## ARC-034 — Push Safety for Sensitive Repositories

**Date:** 2026-08-23
**Status:** Accepted
**Related:** [ARC-032](#arc-032--persisted-tracking-configuration-tracking_mode-and-external_provider-in-the-manifest), [ARC-033](#arc-033--docs-mode-subject-root-content-sensitivity-and-capability-scoped-spell-components) (the persist-once manifest contract this reuses; `content_sensitivity` is the adjacent, distinct concern)
**Intake:** [EF-09](docs/intake/batch-001/EF-09.md)
**Design:** [features/push-safety/PRD.md](features/push-safety/PRD.md), accepted by the operator 2026-08-23
**Amended by:** [ARC-049](#arc-049--enforcing-a-recorded-push-policy-after-init) (decisions 4 and 7 — a recorded policy gains an enforcement command and a visible notice; `guarded` becomes visible where pushes happen)

**Context:**

A repository holding sensitive material has no protection against one accidental `git push` publishing its entire history. Deleting the content later does not undo it: it remains in history, in any clone already taken, and in the remote's own backups. Arcane's registry had no hook, push guard, or sensitive-repository component of any kind, and `git-conventions.md` unconditionally assumed a push/PR flow.

**Decision:**

1. **`push_policy: "open" | "guarded" | "blocked"`** on the manifest, on the same ask-once/retrofit/never-silently-overwrite contract as `profile` and `tracking_mode`. Default `"open"` — strictly additive, so every existing repository behaves exactly as before.

2. **`"blocked"` installs two layered controls.** A `pre-push` hook, and a sentinel push URL on **every** configured remote — not just `origin`, since a repository commonly also has an `upstream` or `backup`, and protecting one in particular protects nothing in particular. Both layers are needed, and they cover each other's blind spot: `git push --no-verify` skips hooks entirely, so only the URL catches it; `git push <url>` and pushes to a second remote never consult the first remote's URL, so only the hook catches those. Verified empirically in review: **for a remote this repository can actually cover, with the hook installed at the repository root**, no single bypass gets through — only combining a hook bypass and a remote bypass in one command does, which is the determined-operator case this does not claim to stop. Two qualifiers are load-bearing, and both were learned by having the unqualified claim disproved: the remote must exist when the policy is applied, and its push URL must not be configured outside this repository. `remote.<name>.pushurl` is multivalued and git collects values across system, global and local scope, so a local write **adds** to git's list and cannot subtract an outside value — and the outside value sorts first, meaning git delivers the push and only then fails on the sentinel. A repository in that state cannot be covered from inside itself, so applying the policy **refuses for that remote and says why**, rather than writing a sentinel that makes it look covered. The fetch URL is deliberately untouched, so a blocked repository can still pull.

   **Known gap, stated rather than glossed:** the URL layer applies only to remotes that exist when the policy is applied. A remote added *later* is covered by the hook alone, which `--no-verify` skips. `init` warns about this explicitly when no remote is configured, and `doctor` reports any remote whose push URL is still live — reading the **effective** URLs across every config scope, not just this repository's. Reading only local scope was itself a defect: it reported a repository fully covered while a globally-configured push URL delivered the history on `--no-verify` alone.

   **The hook is installed at the repository root and `core.hooksPath` is written as an ABSOLUTE path.** Both were learned the hard way. `core.hooksPath` is shared config, but `.arcane/hooks/` is an untracked directory that exists only where it was created, and git resolves a *relative* hooks path against each worktree's own top level — so every linked worktree had the config and no hook, and `git push <url>` walked out in one ordinary command. That is the case ARC-028 R3 makes routine, so the control was missing exactly where this framework tells people to work. Separately, `--is-inside-work-tree` is true from any subdirectory, so initialising inside a monorepo package installed the hook somewhere repository-wide config would never resolve to, and disabled the repository's real `.git/hooks` as collateral. The install path is now anchored on `--git-common-dir`, which is identical from every worktree.

   **R7's collision guard also covers git's default hooks directory.** It originally looked only for a competing `core.hooksPath`, which misses the commonest case of all: a repository with ordinary `.git/hooks/*` and no config key to collide with had every hook silently switched off — §3's own stated rationale, defeated by the one route the guard was not watching.

   **The recovery record lives inside the remote's own config section** (`remote.<name>.arcaneOriginalPushUrl`), not in a flat `arcane.originalPushUrl.<name>` key. Review broke the flat scheme three ways against real repositories, each of which silently left remotes pushable in a repository the operator had been told was blocked: `my_remote` is a legal remote name but an illegal trailing config key, so git errored and aborted the loop before reaching later remotes; trailing key segments are case-insensitive, so `origin` and `Origin` collided and restore pointed one remote at the other's URL; and `git remote rename` orphaned the record entirely. A `remote.<name>.*` subsection has none of those properties — git accepts any legal remote name, subsection names are case-sensitive, and `remote rename` moves the whole section including keys git has never heard of. Application is also per-remote fault-isolated now: one remote that cannot be covered is reported, never allowed to abandon the rest.

3. **Installation refuses rather than clobbering an existing `core.hooksPath`, at any scope.** That config is a single exclusive slot: Git reads one hooks directory, never several. Pointing it at Arcane's would silently disable whatever hook manager already owns it. This is not hypothetical — Arcane's own repository uses `.husky/_` to run lint, typecheck and the full suite, so a naive install would have turned that off while appearing to add protection.

   The effective value is read with `git config --get`, which respects local > global > system precedence. An earlier implementation read `--local --get` and was therefore blind to a **global** `core.hooksPath` — the standard way organisations deploy pre-commit and corporate hook managers. Because a local value overrides a global one, that version reported "installed" while silently disabling the org's hooks: precisely the harm this rule exists to prevent, reached through the rule itself. Caught in adversarial review against a real global config.

   **Deviation from the accepted PRD, recorded rather than silent:** R2 says the hook ships "via a new registry component". It is instead embedded in `src/modules/push-safety.ts`. A registry file would be user-deletable, would flow through self-host parity, and would leave the config pointing at a hook that no longer exists — the failure mode §5 exists to detect. Embedding makes the hook body a property of the installed CLI version instead.

4. **`"guarded"` installs nothing** but reports through `doctor` — and reports **regardless of remote state**. An earlier draft only reported when no remote was configured, which would have silenced the reminder the instant any remote was added, including a wrong one, making `"guarded"` behave identically to `"open"` exactly when it mattered.

5. **`doctor` verifies enforcement, not just declaration.** A manifest saying `"blocked"` while the hook or push URL is absent is reported as *"declared but not enforced — the manifest claims a protection this repository does not have."* A control that is only asserted is worse than none, because it is trusted.

   That means checking the hook **file exists**, not merely that `core.hooksPath` points at Arcane's directory. An earlier implementation checked only the config, so deleting the hook file left `doctor` reporting the hook as present while real pushes succeeded — a declaration check wearing an enforcement check's name, in the one place whose entire purpose is the distinction. Likewise, a `blocked` repository with no remote is **not** reported as fully protected: there is no push URL in place, and saying otherwise would be the same false confidence in a different spot.

6. **Unblocking is its own command, never a side effect.** `spell unblock-push` requires an interactive TTY, requires the repository name typed back, records `push_policy: "open"` with a timestamp, and offers no "just this once" mode — the manifest must never describe a protection the repository no longer has.

   **`spell uninstall` therefore refuses on a blocked repository** rather than either ignoring the block or quietly lifting it. Review found that uninstall deleted `.arcane.json` while leaving the hook and the sentinel URLs in force: the repository could not push, and `unblock-push` — the only supported way out — no longer recognised it, so recovery meant hand-editing git config after being told "Uninstalled". Silently unblocking instead would have handed any script the bypass this rule exists to deny, since `uninstall --yes` is non-interactive. Refusing preserves both properties: the operator runs `unblock-push` deliberately, then uninstalls.

7. **The retrofit records the choice but installs nothing.** Unlike `init`, a `spell update` that learns a repository should be blocked does not start blocking it mid-workflow; `doctor` reports the gap instead.

**Reasoning — and what this deliberately does not claim:**

The threat modelled is an **accidental** push: the wrong remote, muscle memory from another repository, an unsupervised agent, a misconfigured job. It is *not* a determined operator, and the PRD is explicit that nothing Arcane ships from a local CLI could be. Both controls are trivially reversible by anyone who decides to reverse them, and `core.hooksPath` does not travel to a fresh clone.

Saying so plainly is part of the decision. A control that is believed to be stronger than it is produces exactly the behaviour it was meant to prevent — someone relies on it and stops being careful. The PRD's comparison of six mechanisms found that only platform-side controls (a remote that does not exist, or one that rejects the push) survive a deliberate client-side bypass, and those are outside what this CLI can configure or verify.

The typed-repository-name confirmation is scoped honestly for the same reason: it guards a human against unblocking the wrong repository. It is **not** agent-resistance — anything that can read `.arcane.json` can read the name back. The interactive-TTY requirement is the actual bar against a scripted actor, and it is not absolute either, since a pseudo-TTY defeats it.

**Open questions (unresolved, carried from the PRD):**

- Whether an interactive-TTY requirement is sufficient agent-resistance for the unblock path, or whether that needs an out-of-band channel the local process cannot read back.
- Whether `push_policy` should ever be settable per-directory rather than per-repository.
- Whether non-CLI Git clients (GitHub Desktop, editor integrations) honour `core.hooksPath` hooks identically. Assumed yes, since hooks are a Git-level mechanism, but unverified — flagged rather than asserted.

**Rejected alternatives:**

- **A hook alone** — rejected: `--no-verify` skips it entirely, so it would fail against the single most likely bypass, which is not even deliberate.
- **Encryption at rest** — rejected as the primary mechanism: it changes what a push *exposes*, not whether one happens, and does not satisfy an operator who wants no push event at all.
- **Content scanning to decide what may be pushed** — rejected for the reason ARC-022 rejected it for CI filters: general documents have no reliable signature, so it degrades into a hand-maintained list that fails silently.
- **A "just this once" override** — rejected: it would leave the manifest asserting `"blocked"` while a push went through, which is precisely the false-confidence failure this ADR exists to avoid.
- **Blocking on the retrofit path too** — rejected: an upgrade should not begin blocking pushes in a repository someone is mid-workflow in.

---

## ARC-035 — Auto-Merge Requires a Clear Review Round

**Date:** 2026-08-25
**Status:** Accepted
**Related:** [ARC-023](#arc-023--normative-controls-require-inline-enforcement-contracts) (the enforcement-mode taxonomy this decision's rules are classified against), [ARC-024](#arc-024--confirmed-severity-must-have-operational-consequences) (adjacent, not superseded — a filed-severity release gate vs. this decision's in-flight-review merge gate), [ARC-034](#arc-034--push-safety-for-sensitive-repositories) (the pre-push hook this extends), [ARC-009](#arc-009--session-naming-and-pr-lifecycle-reliability-policy) (the merge-strategy ruleset this shares)
**Intake:** [EF-36](docs/intake/batch-001/EF-36.md)

**Context:**

Auto-merge is enabled on the sole condition "CI is green," which says nothing about whether a review round is still open on the same PR. This is not hypothetical: it fired once, closing a PR mid-round, and the fix for the finding that round had just surfaced landed on the now-dead branch and never reached `main` — `0.20.0` shipped to npm with a HIGH defect live (PR #63, 2026-08-23).

Verified live against the actual platform state on 2026-08-25, not assumed: the `protect main` ruleset (`gh api repos/codemagicianhq/arcane/rulesets/18841659`) has `required_approving_review_count: 0` and `required_reviewers: []`. Separately, a grep across every `.github/prompts/*.prompt.md` and `.arcane/governance/*.md` file found zero uses of `gh pr review`, `REQUEST_CHANGES`, or `reviewDecision` — no spell in this repository (`spell-review`, `code-review`, `spell-create-pull-request`) ever posts a formal review or vote. `code-review --comment` posts inline PR comments, which do not participate in GitHub's mergeability calculation. So the actual gap is stronger than "auto-merge ignores an open round": **there is currently no review-state signal reaching the platform's merge logic at all** — nothing to ignore.

[ARC-024](#arc-024--confirmed-severity-must-have-operational-consequences) does not cover this, checked against the implementation rather than the decision text: `src/modules/incident-gate.ts` gates on records in the incident queue that already carry a `severity` field. A finding raised inside an open review round, before anyone has filed it, does not exist in that queue yet.

**Decision:**

1. **Auto-merge is narrowed, not removed.** `allow_auto_merge` stays available — the skip-and-continue property it was chosen for (D8, 2026-08-23) is real and worth keeping for routine changes. What changes is eligibility: CI-green is necessary but no longer sufficient. **Enforcement: verified external platform policy** (ARC-023 mode 3) — a new required status check, added to the `protect main` ruleset's `required_status_checks` alongside the two that already exist (`Lint, typecheck, test, build`; `PR branch is rebased on target`).

2. **The new check (`Review round clear`, `scripts/check-review-round.ts`, matching the `check-*.ts` naming already used for `check-distributed-adr-references.ts`/`check-version-bump.ts`) reads PR review state, not approval count.** It fails only while the PR has an outstanding `CHANGES_REQUESTED` review that has not been superseded or dismissed; a PR with no reviews at all passes, preserving today's zero-friction path for changes nobody reviews formally. **Deliberately not `required_approving_review_count`.** GitHub does not let a PR author approve their own pull request, and in this repository the author and the only available human reviewer are routinely the same identity — there is no second GitHub account in play. Requiring an approval would make every PR permanently unmergeable without an admin bypass, and this ruleset already has `current_user_can_bypass: "never"`. Gating on the *absence of an active objection* rather than *presence of an approval* avoids that trap while still closing the gap PR #63 exposed. **Enforcement: executable check** (ARC-023 mode 1).

3. **`spell-review` and `code-review`'s adversarial-round conclusion must post that formal state**, not only a chat summary: `gh pr review --request-changes` when the round ends with a confirmed blocker still outstanding; the reviewing pass explicitly dismisses or supersedes that review once the blocker is fixed and re-verified, rather than leaving it stale (`dismiss_stale_reviews_on_push` is `false` on this ruleset, so a later push does not clear it automatically — closing the round is a deliberate step, matching the discipline this repository already applies to closing everything else). ADO's equivalent (`az repos pr set-vote --vote reject`) is not new machinery — it is the same primitive `spell-commit-work.prompt.md`'s self-approval step already uses for the *author* side; this extends it to the *reviewer* side. **Enforcement: structured spell gate** (ARC-023 mode 2) for the posting behavior, backed by the executable check in (2) for the merge-time consequence.

4. **The silent stranded-commit mode is made loud by extending [ARC-034](#arc-034--push-safety-for-sensitive-repositories)'s existing pre-push hook**, not by adding a second, competing hook: before accepting a push, check whether the current branch's associated PR (`gh pr view --json state`) is already `CLOSED` or `MERGED`, and warn — loudly, not blocking, since pushing to a branch behind a closed PR is sometimes intentional — rather than accepting the push into a void with no error at all, which is what turned this from a process gap into a shipped defect the first time. **Enforcement: executable check** (ARC-023 mode 1).

5. **Unchanged: the authorization gate in `spell-create-pull-request.md#authorization-gate:40`.** That gate decides whether an *agent* is permitted to request auto-merge at a given power level. This decision governs a different question — whether the *platform* honors that request once made — and the two compose: an agent still needs power-level authorization to ask for auto-merge, and the platform now additionally withholds it while a round is open, regardless of who asked.

6. **A new record (ARC-035), not an amendment to ARC-024.** The mechanisms do not overlap: ARC-024 is a queue gate over filed, severity-tagged records; this is a merge-time gate over review state that never touches the incident queue. `Related:` link added in both directions.

**Reasoning:**

This is the third confirmed instance, on this repository alone, of governance declared in prose with nothing checking whether the platform actually enforces it — the ADO branch-policy gap (2026-08-21) and this same ruleset's `allowed_merge_methods`/`required_linear_history` contradiction (2026-08-24/25) are the first two, both recorded under `TODO.md`'s `doctor`/`ward` item. `required_approving_review_count: 0` with zero spells ever posting a review is a fourth data point for the same pattern, found by this ADR's own verification pass rather than assumed from the finding's original framing.

Binding the check continuously (a required status check re-evaluated on every push and review event) rather than only at the moment auto-merge is requested matters because of how PR #63 actually failed: the round opened *after* the PR had already looked clean, not before. A merge-time-only check would have passed at request time and missed the same failure.

**Open questions (unresolved, carried forward for implementation):**

- **Needs empirical verification before implementation, not assumed:** whether GitHub allows a PR author to submit `--request-changes` on their own pull request. The restriction I'm confident about is narrower and specific — authors cannot `--approve` their own PR — but this design never asks for an approval, only for the ability to request changes, which is believed unrestricted for authors but has not been tested against a live PR.
- Exact dismissal/supersession mechanics when a round clears — who or what calls `gh pr review --dismiss`, and how the reviewing pass confirms the fix it's approving is the fix that was actually requested — needs to be spec'd during implementation.
- ADO-side equivalent of the new required check (a build-validation policy reading vote state) is unspecified here; the GitHub half is concrete, the ADO half needs its own pass before this is portable in practice, not just in principle.
- Whether an ad-hoc, human-run round that never goes through `spell-review`/`code-review` (a quick pairing session, a comment-only look) should have any way to signal "hold off" without posting a formal review — currently out of scope; falls back to no signal, same as today.

**Rejected alternatives:**

- **`required_approving_review_count: 1`** — rejected: GitHub blocks self-approval, this is a solo-operator repository where author and reviewer are usually the same identity, and the ruleset's `current_user_can_bypass: "never"` removes the admin-override escape hatch. Would make every PR unmergeable, not safer.
- **An Arcane-owned label convention** (`review:open`/`review:clear`, gating a required check that reads the label instead of review state) — considered as the portable, self-controlled alternative EF-36's own open questions raised. Rejected as primary: it invents and has to maintain new machinery when a real, established provider primitive (PR review state) already exists and needs only a required-check wrapper, not a whole new signal. Noted rather than dismissed, since it may still be the right answer for the ad-hoc-round gap above.
- **Removing auto-merge entirely** — rejected: throws away the skip-and-continue property D8 was chosen for, over-correcting a gap that a narrower, still-automatic-when-safe control closes without reintroducing manual-merge friction for routine changes.
- **Binding the check only at the moment auto-merge is requested** — rejected: does not cover PR #63's actual failure shape, where the round opened after the PR already looked mergeable.

**Implementation note (2026-08-31, BC-01):**

- **Decisions 1-3 and 6 shipped as specified**: `scripts/check-review-round.ts` (decision 2), the `Review round clear` CI job gated to `pull_request` events (decision 1), and formal round-state posting added to `spell-review.prompt.md` step 10 and `spell-review-batch.prompt.md` step 2.4 (decision 3) — resolving open question 2 above: the reviewing pass finds the blocking review's ID via `gh api .../reviews --jq 'select(.state=="CHANGES_REQUESTED")'` and dismisses it with `PUT .../reviews/{id}/dismissals` (`event=DISMISS`, a `message` naming the fix commit), verified against GitHub's REST docs before being written into the shipped prompt rather than assumed from memory.
- **Decision 4 shipped only for this repository's own `.husky/pre-push`, not for the "shipped `HOOK_BODY`" consumer path the decision text named.** Checked against `src/modules/push-safety.ts ("arcane: push blocked (push_policy: blocked). Run 'spell unblock-push' to undo.")` before implementing, not assumed from the decision's phrasing: `HOOK_BODY` installs exclusively for `.arcane.json`'s `push_policy: "blocked"` tier (a narrow, opt-in "this history must never reach a remote" control for sensitive repos) and unconditionally `exit 1`s on every push — there is no branch inside it a "warn, don't block" closed-PR check could reach without either being dead code (the block already fires first, regardless) or misapplied scope creep (folding a general PR-hygiene warning into a hook whose repos may not even use a normal PR workflow). Separately, Arcane ships **no** general-purpose pre-push hook to `guarded`/`open` policy repos at all (confirmed: no `src/assets/.husky/`) — and this repository itself is `open` policy, meaning the actual PR #63 incident happened on exactly the tier decision 4's named vehicle cannot reach. Consumer-facing coverage of decision 4 remains a real, open gap, tracked as a new item at `TODO.md` (added same date) rather than silently claimed done.
- **Empirical test (open question 1) result: authors CANNOT self-request-changes on GitHub.** Run live against this epic's own PR ([#88](https://github.com/codemagicianhq/arcane/pull/88)), not assumed: `gh pr review 88 --request-changes` as the PR author failed with `GraphQL: Review Can not request changes on your own pull request (addPullRequestReview)` — no review object was created (`gh api .../pulls/88/reviews` returned `[]` immediately after). This settles the open question the other direction from what decision 3's text guessed ("believed unrestricted for authors but... not tested") — the restriction is the same as self-approval, just previously untested. **Consequence, per step 1's own instruction to note it and continue:** in a solo-operator repository where the author and the only human reviewer are routinely the same GitHub identity, `spell-review`'s decision-3 posting step will hit this exact error whenever it runs under the author's own account — the check in decision 2 still functions correctly for genuinely reviewer-posted state (a second collaborator or a distinct bot/service identity), but self-review can never produce the formal blocking signal the merge gate reads. `spell-review.prompt.md` step 10 now names this failure mode explicitly rather than leaving an agent to hit an unexplained GraphQL error.

---

## ARC-036 — Generated State Diagrams: Deterministic Mermaid for Computed Spell State

**Date:** 2026-08-30
**Status:** Accepted
**Verified:** [journal/2026-08-30-generated-state-diagrams.md](journal/2026-08-30-generated-state-diagrams.md)
**Related:** [ARC-023](#arc-023--normative-controls-require-inline-enforcement-contracts) (enforcement mode for the prompt-template rules), [ARC-032](#arc-032--persisted-tracking-configuration-tracking_mode-and-external_provider-in-the-manifest) (the `external_provider` key that tracker-aware fencing reads)
**PRD:** [features/generated-state-diagrams/PRD.md](features/generated-state-diagrams/PRD.md)

**Context:** Spells already compute state — version-drift readings, branch/PR topology, pipeline stage — and report it as prose. Rule 8 (`universal-agent-rules.md ("Use Mermaid for diagrams"):36`) mandates Mermaid only for explanatory flow/architecture/sequence diagrams; nothing covers machine-derived state, so each spell would invent its own shape or none: the two-axis version check emits prose warnings, and `spell status` never compares the manifest version to the CLI's at all.

**Decision:** Spell output describing computed state emits a deterministic, data-derived Mermaid diagram under one named convention — **generated state diagrams** — an additive extension of rule 8, with an applicability guard keeping one-line, speed-rule, and single-reading outputs diagram-free.

**Reasoning:**

- The values are already computed — a string template adds no model judgment and no new failure mode.
- Markdown-native: ~~renders in VS Code chat, GitHub, and Obsidian~~ **(overstated — corrected 2026-09-27, see the rendering matrix below)**; degrades to readable fenced source in terminals; ADO wikis take the `:::mermaid` fence, keyed to `external_provider` (ARC-032).
- One referenced convention beats per-spell prescriptions (spell-authoring-standards D8); the guard preserves `spell-explain-concept`'s "don't use diagrams for simple definitions" restraint.
- Differentiator: no other AI dev framework auto-visualizes its own governance, version, or session state.

**Naming impact:** "generated state diagrams" — repo grep clean: no prior use of the phrase, no spell or doc collision, and clearly distinct from rule 8's explanatory-diagram mandate.

**Rejected alternatives:**

- Model-authored diagrams per spell — non-deterministic, drift-prone, and restates rule 8 across 36 files instead of referencing one convention.
- Rendered images/SVG or a rendering service — breaks the markdown-native, no-lock-in pillar.

**Correction (2026-09-27, [#270](https://github.com/codemagicianhq/arcane/issues/270); Upstream Intake 2026-09 UP-01):**
the reasoning bullet above claimed rendering on surfaces nobody had observed. Where a fenced
` ```mermaid ` block actually renders, stated only as strongly as the evidence allows:

| Surface | What a fenced block shows | Evidence |
|---|---|---|
| Claude app, following a Claude Code cloud session | Raw text, with a copy button | **Verified** 2026-09-27 — observed by the operator ([OPERATOR-QUEUE.md Q-005](docs/plans/upstream-intake-2026-09/OPERATOR-QUEUE.md#q-005--probe-does-fenced-mermaid-render-in-claude-codes-chat-pane-270)) |
| Claude Code chat pane (IDE extension / CLI) | Raw text | Reported by #270; not observed here |
| VS Code Copilot Chat | Rendered | Claimed by the original bullet; **unverified** |
| GitHub markdown (files, PRs, issues) | Rendered | Documented by GitHub ("Creating diagrams"); not observed in this correction |
| Obsidian | Rendered | Claimed by the original bullet; **unverified** |
| Terminal | Readable fenced source | By construction — the block is plain text |
| Azure DevOps wiki | Rendered via `:::mermaid` | Claimed by the original bullet; **unverified** |

**The decision itself is unchanged.** Fenced Mermaid remains the only emission; no spell routes a
diagram to a client-specific widget or artifact, because that would bind every diagram-emitting spell
to one client's tools (PRD decision D-07,
[features/upstream-intake-2026-09/PRD.md](features/upstream-intake-2026-09/PRD.md#decisions-recommended-defaults--operator-accepts-or-overrides-in-prd-review)).
Where a surface shows raw text, the "degrades to readable fenced source" property is what the reader
gets — which is why every generated diagram must stay readable as source. Cells marked unverified
become verified only by a recorded observation, never by restating this table.

---

## ARC-037 — Secret and Org-Leak Detection: Pre-Commit Scan Plus Repository-Wide CI Backstop

**Date:** 2026-08-31
**Status:** Accepted (2026-09-01, operator accept call — [OPERATOR-QUEUE.md Q-006](docs/plans/become-current/OPERATOR-QUEUE.md#q-006--acceptreviserreject-adr-arc-037-secret-and-org-leak-detection)). Implementation: BC-30.
**Related:** [ARC-016](#arc-016--public-repository-model-fresh-start-build-in-public-with-an-org-leak-gate) (decision 3's org-leak gate, partially unbuilt — audited and disposed of below), [ARC-034](#arc-034--push-safety-for-sensitive-repositories) (its pre-push hook is examined as a candidate bind point and ruled out, not extended)
**Intake:** [EF-35](docs/intake/batch-001/EF-35.md)

**Context:**

EF-35 found that Arcane's secret-handling policy is documented in five governance files but checked
nowhere, and that `threat-model.md` overclaimed "Mitigated" for credential exposure as a result (that
overclaim was corrected the same day EF-35 was filed; this ADR is only about the missing detection
mechanism EF-35 deferred). EF-35's own research method — searching the repository for the names of
well-known third-party scanners (`gitleaks`, `trufflehog`, `detect-secrets`, `git-secrets`,
`secretlint`, `ggshield`) — found none and concluded no scanner exists "anywhere."

**That conclusion needs correcting before this ADR can settle anything.** `scripts/copy-assets.ts`
has run a homegrown, regex-based secrets scanner (`SECRETS_PATTERNS` — API keys, Bearer tokens, PEM
headers, Slack tokens, AWS access key IDs, GitHub PATs, OpenAI-style keys) since this repository's
very first public commit (`07b98a0`, predating EF-35's 2026-08-23 filing by roughly two months). It
runs inside `copyDir`, which `npm run build` calls, which CI's `Lint, typecheck, test, build` job
runs as a required check on every PR. EF-35's search terms — all third-party tool *names* — could not
find in-house scanning code with no such name attached; that is a real gap in EF-35's methodology, not
a fabrication, and it does not survive independent verification. **The corrected gap is narrower than
EF-35 stated:** this scanner's bind point is `npm run build`, and its scope is *only* files being
copied from `src/assets/` to `dist/assets/` — it protects the shipped product's asset tree from
carrying a secret, and does nothing for the rest of this repository (`src/`, `test/`, `scripts/`,
governance docs, `journal/`), and nothing for any consumer repository at all, ever, at any point.
That is the actual hole EF-35's Impact section describes.

Separately, [ARC-016](#arc-016--public-repository-model-fresh-start-build-in-public-with-an-org-leak-gate)
decision 3 (2026-06-24) mandated an **org-token** leak gate — a narrower concern than general secrets
(org names, venture names, machine names, ADO URLs, not credentials) — as three deliverables: a
`spell check-leaks` command, a pre-commit hook, and a CI gate. Audited against current `HEAD`: the CI
gate shipped (`scripts/org-token-lint.ts`, wired into the same `npm run build` path as the secrets
scanner above — this piece of ARC-016 is **done**, not a gap, correcting PLAN.md's "unbuilt" framing
for this specific piece). The command and the pre-commit hook were never built: no `spell check-leaks`
exists in `src/index.ts`'s command list, and `.husky/pre-commit` runs `npm run lint && npm run
typecheck` only (confirmed directly, not inferred).

**Decision:**

1. **Bind point: pre-commit, as a third step in the existing `.husky/pre-commit` script** — not a
   separate hook file, and not ARC-034's pre-push hook. EF-35's own reasoning already ranks pre-commit
   highest ("the only point where remediation is still free"); once a secret is committed, remediation
   means rotating the credential, not editing history. Extending the existing hook script (after
   `lint && typecheck`) reuses the install/collision-guard machinery already proven for that hook
   rather than inventing a second one.
2. **ARC-034's pre-push hook is ruled out as a bind point, not merely deprioritized.** Checked directly
   against `src/modules/push-safety.ts ("arcane: push blocked (push_policy: blocked). Run 'spell unblock-push' to undo.")`: `HOOK_BODY` is a static, unconditional `exit 1`, installed
   only for the `push_policy: "blocked"` tier — the minority of repositories (confirmed this session:
   `guarded`/`open` repos, including this one, get no shipped pre-push hook of any kind). There is no
   branch inside an unconditional block a scan step could reach without either being dead code (the
   block already fires first) or changing what an already-shipped, tested hook does. Secret-scanning
   needs its own bind point, independent of `push_policy` — the same missing primitive a still-open
   TODO.md item (`ARC-035` decision 4's closed-PR push warning) separately needs for an unrelated
   reason; BC-30's implementation should build one shared, `push_policy`-independent hook-install path
   rather than two.
3. **CI backstop: widen the existing scanner's scope from `src/assets/`-only to repository-wide,**
   mirroring how `scanRepository`/`resolvePrivateTokens` already does a full-tree walk for the *private*
   org-token denylist in the same file. This is a scope change to an already-shipped, already-required
   check, not a new gate — it catches anything that bypasses the new pre-commit hook (`--no-verify`,
   a client that doesn't run hooks, a direct API commit) before merge.
4. **Self-host and shipped parity, both required, as two separate deliverables.** (a) This repository's
   own `.husky/pre-commit` gains the scan step directly (self-host fix, no new distributable content).
   (b) Arcane currently ships **no** `.husky/` hooks to consumers at all (`src/assets/.husky/` does not
   exist — confirmed this session investigating a different, related gap). A consumer-facing pre-commit
   hook installer is new distributable content, not a self-host-only patch; skipping it would leave
   every consumer repository exactly as unprotected as EF-35's Impact section describes today.
5. **False-positive posture: extend `copy-assets.ts`'s existing (currently empty)
   `SCAN_EXCLUDED_PREFIXES` mechanism into an `.arcane.json`-configurable field** (exact name/shape
   left to BC-30) rather than inventing a parallel allowlist format. This is not a hypothetical
   concern: `test/copy-assets.test.ts ("still blocks on a secrets-pattern violation via the underlying copyDir")` already commits a literal API-key-shaped fixture string
   to test that `SECRETS_PATTERNS` fires correctly — the exact self-referential collision EF-35's
   proposed-fix point 4 warned about, confirmed to already exist in this repository's own test suite,
   which decision 3's repository-wide widening would trip the moment it ships without an allowlist.
   (PLAN.md's BC-10 route cites `org-token-lint.test.ts` for this concern; the actual fixture lives in
   `copy-assets.test.ts` — corrected here rather than perpetuated.)
6. **Bypass posture: `--no-verify` defeats pre-commit hooks by design, and this ADR does not pretend
   otherwise.** ARC-034's push-safety achieves `--no-verify`-resistance through a disabled push URL —
   a mechanism that works *because* push-safety's desired end state is binary ("block every push").
   Secret-scanning has no equivalent: it must let non-secret commits through, so there is no "disable
   everything" fallback to borrow. Decision 3's CI backstop is the real defense-in-depth here — it
   inspects pushed content independently of whatever happened to local hooks — and this is stated
   plainly rather than presenting the pre-commit hook as tamper-proof, which it is not and cannot be.
7. **ARC-016's three unbuilt-or-partial deliverables, disposed of individually:**
   - **CI gate — already done**, per the Context section above. No further action; PLAN.md/TODO.md
     framing that treats this as outstanding should be corrected when this ADR is implemented.
   - **Pre-commit hook — absorbed**, not built separately. The single new pre-commit step (decision 1)
     runs both the org-token check (already-existing `scanRepository`/`resolvePrivateTokens` logic) and
     the generic-secrets check (`SECRETS_PATTERNS`) together, rather than shipping two independent
     hook mechanisms for two related leak classes.
   - **`spell check-leaks` standalone command — retired as originally specified.** A dedicated
     top-level command duplicates what becomes continuous, hook-driven protection once decisions 1–4
     ship. An on-demand equivalent (for a manual check outside the commit path — e.g. auditing history
     already in the repo) fits better as a mode of `spell doctor`, which already exists for
     "check my environment" queries, than as new top-level CLI surface.
8. **Scanner choice: extend the existing in-house `SECRETS_PATTERNS` regex engine; do not adopt an
   external tool (gitleaks, trufflehog, or similar).** Arcane distributes as a single `npm install`;
   the leading third-party scanners ship as standalone non-npm binaries requiring a separate install
   step (`brew`, `curl`, `go install`). Requiring that for a *mandatory* pre-commit dependency conflicts
   with the zero-extra-install distribution model every other Arcane capability follows. The existing
   patterns already cover the highest-value common credential shapes and are already exercised by
   `test/copy-assets.test.ts`.

**Open questions (deferred to BC-30's implementation, not blocking acceptance of the shape above):**

- Exact `.arcane.json` field name and match semantics for the new exclude-list (literal prefix match,
  mirroring `SCAN_EXCLUDED_PREFIXES` exactly, or glob support).
- Whether the widened repository-wide CI scan should also become its own named required status check
  (the way `Review round clear` is one, per ARC-035) or remain folded into the existing build job.
- Whether detection should be mandatory for every Arcane-managed repository or opt-in on the same axis
  as `content_sensitivity`/`push_policy` (EF-35's own first open question — a genuine operator-facing
  policy call this ADR does not presume to resolve).
- Whether GitHub's native secret scanning + push protection (already enabled operationally on this
  repository, per TODO.md's EF-35 entry) should reduce `doctor`'s scope to "report whether the
  platform feature is on" for GitHub-hosted repos specifically, alongside the portable scanner above.

**Reasoning:**

- Pre-commit is the only bind point where remediation is still free (EF-35's own framing); CI is the
  only bind point that cannot be locally bypassed. Using both, and explicitly not the third candidate
  (ARC-034's pre-push hook, mechanically unusable here), covers the two properties that actually matter
  without inventing a third redundant check.
- Reusing and widening two already-shipped, already-tested mechanisms (`SECRETS_PATTERNS`,
  `scanRepository`) is smaller and lower-risk than introducing new scanning logic or a new dependency,
  and inherits their existing test coverage rather than starting from zero.
- Naming the bypass limitation explicitly (decision 6) is consistent with how ARC-034 itself describes
  its own hook as "deliberately not tamper-proof" rather than overclaiming — the same discipline EF-35
  criticized `threat-model.md` for lacking should apply to this ADR's own claims about itself.

**Rejected alternatives:**

- **Extend ARC-034's pre-push hook to also scan for secrets** — ruled out mechanically (decision 2),
  not merely deprioritized: the hook's unconditional block and narrow `push_policy: "blocked"`-only
  installation leave no reachable branch for a conditional scan step.
- **Adopt gitleaks or trufflehog as the scanning engine** — rejected: both ship as external binaries,
  conflicting with Arcane's single-`npm-install` distribution model for a capability meant to be
  mandatory (decision 8). Worth revisiting only if the in-house pattern set proves insufficient in
  practice, which has not been observed.
- **Wait for ARC-020's full repository-configuration schema before adding an `.arcane.json` field** —
  rejected using ARC-032's own precedent: a small, scoped field (the exclude-list) does not need to
  wait for a broader, still-open schema decision.
- **Keep `spell check-leaks` as its own top-level command, as ARC-016 originally specified** —
  rejected: once detection is continuous (pre-commit + CI), a separate on-demand command duplicates
  coverage the hook already provides for the common case; the genuinely different use case (auditing
  content already committed, outside the commit path) fits `spell doctor` better than a new verb.

---

## ARC-038 — Content-Preserving Updates and Vendor-Neutral Governance Content

**Date:** 2026-08-31
**Status:** Accepted (2026-09-01, operator accept call — [OPERATOR-QUEUE.md Q-007](docs/plans/become-current/OPERATOR-QUEUE.md#q-007--acceptreviserreject-adr-arc-038-content-preserving-updates-and-vendor-neutral-governance-content)). Implementation: BC-31.
**Related:** [ARC-019](#arc-019--repository-document-ownership-and-path-model) (its own "Open follow-up" section names the override-model gap this ADR closes), [ARC-020](#arc-020--canonical-repository-configuration-schema) (examined as a candidate to subsume — see Decision 4: it is not), [ARC-011](#arc-011--optional-external-tracking-mode-with-process-template-aware-ado-mapping)/[ARC-032](#arc-032--persisted-tracking-configuration-tracking_mode-and-external_provider-in-the-manifest) (the `external_provider` pattern this ADR's vendor-neutral-content decision reuses, not reinvents)
**Sources:** TODO.md's vendor-neutral-customization backlog item (filed 2026-07-14) — a research spike per that item's own instruction, not a straight-to-implementation route

**Context:**

This item bundles three related but distinct asks, filed together on 2026-07-14: (a) an override/
customization model for shipped governance content that survives `spell update`; (b) a vendor-neutral
core for `naming-conventions.md` plus pluggable vendor profiles (Azure/AWS/GCP/Netlify/Vercel); (c) a
structural home for vendor-specific standards distinct from that neutral core.

**(a) is real and current, checked directly against `src/commands/update.ts`.** Every file in an
installed component is either fully preserved (`component.skipExisting: true` — used today only for
`.gitattributes`/`.gitignore`, a deliberate whole-file, install-once model) or unconditionally
overwritten via `copyFile(..., { force: true })`. There is no per-file record of what shipped versus
what an operator later edited, so editing even one line of, say, `.arcane/governance/git-conventions.md`
and later running `spell update` silently discards that edit with no distinction from a file nobody
ever touched. This is exactly the gap [ARC-019](#arc-019--repository-document-ownership-and-path-model)'s
own "Open follow-up" section named and left open: "The single-layer model does not yet let an operator
override a shipped standard safely... must define precedence and update-safe ownership before Arcane
claims managed standards are customizable."

**(b)'s specific premise does not hold today, checked directly rather than assumed.** A full-text
search of `src/assets/.arcane/governance/naming-conventions.md` for `Azure`, `CAF`, `GoDaddy`, or any
cloud-resource-naming term returns nothing. The file's actual scope, confirmed by its section headings,
is agent/persona naming (Machines, AI Agents, the Arcanos roster, Power Levels) — unrelated to cloud
resource naming entirely. Either this content was removed during the repository's public-readiness
passes sometime after 2026-07-14 (ARC-016's org-leak gate, ARC-031's privacy gate, and the fictional-
venture-name convention are the likely vehicles, all landing well after this item was filed), or the
original filing simply named the wrong file. Either way, treating `naming-conventions.md` as needing a
vendor-neutral/pluggable split today would be solving a problem that no longer exists there.

**The underlying concern in (b) is not stale — it just lives somewhere else, confirmed by search.**
`src/assets/.arcane/governance/cicd-standards.md` is thoroughly Azure-DevOps-specific: a section titled
literally "Branch Policies (Azure DevOps)", three full `azure-pipelines*.yml` templates, Azure
Pipelines' own skip-CI syntax (`[skip azurepipelines]` etc.) documented as platform knowledge, and an
operational checklist scoped explicitly to "Azure DevOps organizations" and "Azure Functions, App
Service" deployments. This is real, current, substantial vendor lock-in in shipped governance — just
in a CI/CD standards file, not a naming-conventions file.

**Decision:**

1. **Override model: per-file content hashing plus an npm-history-backed three-way merge**, generalizing
   `skipExisting`'s existing binary, component-level flag into a precise, per-file, content-aware one.
   `ArcaneManifest`'s `InstalledComponent` gains a hash (SHA-256, algorithm to be pinned at
   implementation) recorded per file at the point it is written. On `spell update`, for each file:
   compare its current on-disk hash to the recorded one.
   - **Match (untouched since install):** overwrite unconditionally, exactly like today — this is the
     common case and should stay as cheap as it is now.
   - **Differ (operator has edited it):** do not silently discard the edit. Fetch the exact
     previously-installed version's content — `manifest.version` already records which published
     version was last installed, and that exact `src/assets/` tree is permanently retrievable from the
     npm registry (`npm view arcane-cli@<version>` / a registry tarball fetch) — as the three-way
     merge's common ancestor: old-vendor-version vs. operator's-current-content vs. new-vendor-version.
     Auto-merge non-overlapping changes; write standard conflict markers into the file for genuine
     collisions, the same shape `copier`'s regenerate-old/diff/regenerate-new/merge approach uses (see
     the prior-art research this spike drew on), reusing npm's own permanent version history instead of
     vendoring a second copy of every past release.
   - `skipExisting` components (`.gitattributes`/`.gitignore`) keep their current, simpler whole-file
     behavior unchanged — they are meant to be the operator's from the moment they are written, never
     re-templated, and do not need merge machinery.
2. **Vendor-neutral CI/CD standards, applying an already-proven pattern rather than inventing one.**
   Split `cicd-standards.md` into a vendor-neutral core (branch-policy principles, PR requirements,
   the *concept* of CI-skip semantics) and a provider-specific profile carrying today's Azure DevOps
   content (pipeline YAML templates, ADO's specific skip-CI syntax, the ADO-scoped operational
   checklist). This is not a new architecture: it is the identical shape `development-methodology.md`
   already uses successfully for tracking providers (Process-Template-Aware ADO Hierarchy Rules
   alongside GitHub Issues Conventions, from BC-09/ARC-032) and the identical shape `ExternalProvider`
   itself already resolves through (ARC-011, ARC-032, BC-09). A future GitHub-Actions- or
   GitLab-CI-specific profile can be added the same way, without touching the core.
   **`naming-conventions.md` needs no change under this decision** — see Context; the premise that
   motivated naming it does not hold today.
3. **Home for vendor-specific standards: no new mechanism — apply spell-authoring-standards.md's
   existing D2 gate to vendor coupling, not only org coupling.** D2 ("Distributability / no
   org-coupling") already forbids baking a specific organization into shipped content; this decision
   extends that same bar, and the same remediation shape (a neutral core + resolved-per-provider
   detail), to a specific *vendor/platform* the way decision 2 demonstrates concretely for CI/CD. No
   separate "vendor-specific standards directory" is introduced — the pattern is the split itself,
   applied wherever a future governance doc risks the same coupling.
4. **ARC-020's remainder is not subsumed by this ADR — correcting an assumption already on record.**
   OPERATOR-QUEUE.md's Q-005 anticipated that this ADR "will subsume or close ARC-020's open
   remainder (operator identity, provider coordinates, repository lists)." Checked directly: those
   three items are manifest **data fields** (what values `.arcane.json` stores for a given operator/
   repo), while this ADR's decisions 1–3 are about **governance-content architecture** (how shipped
   docs avoid vendor lock-in and survive updates without clobbering edits) — a different axis, not a
   subset or superset relationship. This ADR closes ARC-019's follow-up and the real half of the
   2026-07-14 backlog item; it does not touch operator identity, provider coordinates, or repository
   lists at all. ARC-020's remainder should be closed the same way ARC-030/032/033 already closed
   their own pieces of it — one more scoped amendment per field group, when a concrete epic needs one,
   not by waiting for this ADR to have covered it by accident. Q-005 is updated to reflect this rather
   than left to imply a closure that did not happen.

**Open questions (deferred to BC-31's implementation, not blocking acceptance of the shape above):**

- Exact hash algorithm and manifest field shape for per-file content hashes (this ADR specifies the
  mechanism, not the byte format).
- Conflict-marker UX when the three-way merge finds a genuine collision: does `spell update` stop and
  report the file, or complete the update and list conflicted files at the end?
- Whether the npm-registry fetch for the merge base should be cached locally (repeat updates across
  many repos re-fetching the same historical version) and where that cache would live.
- Exact split point and file names for `cicd-standards.md`'s core/profile division — this ADR settles
  that a split happens and mirrors an existing pattern, not the specific new file names.

**Reasoning:**

- A per-file hash is the minimum information needed to distinguish "never touched" from "customized,"
  and is the stated prerequisite IDEAS.md's own prior-art research (I14) already identified for either
  a merge path or honest drift detection — this decision follows that research rather than
  re-deriving it.
- Using npm's own registry as the historical-version store avoids inventing new vendoring
  infrastructure: every past release is already a permanent, fetchable artifact there, which is
  exactly what a three-way merge's common ancestor needs.
- Reusing the `external_provider`/per-provider-section pattern for CI/CD content (decision 2) is
  smaller and more consistent than a bespoke plugin system: it is the same shape this repository has
  now shipped twice (ARC-011/032 for tracking, BC-09 for issue tracking) and proven to work.
- Verifying (b)'s premise before acting on it — rather than trusting a six-week-old backlog item's
  file citation — surfaced that the real instance had moved; fixing the *name* the backlog item still
  used instead of the *actual* current violation would have looked like progress while leaving the
  substantial, real Azure lock-in in `cicd-standards.md` completely untouched.

**Rejected alternatives:**

- **Angular `ng update`-style versioned migration schematics** instead of a hash-detect-plus-merge
  approach — rejected: requires hand-authoring an imperative transform for every future change to
  every governed file, an ongoing authoring burden with no natural end, versus a generic diff/merge
  mechanism that works unchanged as new versions ship.
- **Treat `naming-conventions.md` as still needing the vendor-neutral split**, per the original 2026-07-14
  filing — rejected after direct verification found no vendor-specific content there today; acting on
  a stale citation without checking it would have been effort spent on an already-solved problem.
- **Vendor a second, permanent copy of every past `src/assets/` release** for the merge base — rejected:
  npm's registry already is that permanent store; duplicating it adds storage and a second source of
  truth for no benefit over fetching on demand.
- **Accept Q-005's pre-written assumption that this ADR subsumes ARC-020's remainder** without checking
  it — rejected once decision 4's direct comparison showed the two scopes don't actually overlap;
  presenting a false subsumption would have left `operator identity`/`provider coordinates`/`repository
  lists` looking resolved when nothing in this ADR touches them.

**Amendment (2026-12-21, uninstall), for the operator to accept with the change that carries it:**
decision 1's rule, never silently discard an edit, binds `spell uninstall` too. A listed file is
deleted only while it matches its recorded hash. With no record, one of Arcane's own files goes only
when identical to the packaged one, and a `skipExisting` file never does: an older `update` or
`--force` could list a file the project wrote. `spell update` now carries a preserved file's hash
forward. The definitions and roster that `spell agents` writes have no record, so a definition goes
only when identical to the packaged one and the roster always stays; `.github/agents` follows
ARC-047's amendment of the same date. Not chosen: git as the witness, as `update --prune` uses it,
because an edit made before the first commit passes it; and new hash records for the roster and
definitions, which would let an untouched roster go, left to a later change.

---

## ARC-039 — Build-Time Spell Compiler: Generated Client Stubs and Shared Prose Fragments

**Date:** 2026-08-31
**Status:** Accepted (2026-09-01, operator accept call — [OPERATOR-QUEUE.md Q-008](docs/plans/become-current/OPERATOR-QUEUE.md#q-008--acceptreviserreject-adr-arc-039-build-time-spell-compiler)). Implementation: BC-32.
**Related:** [ARC-027](#arc-027--registry-driven-self-host-parity-guard) (the parity model this ADR adds a third axis to, not replaces), [ARC-023](#arc-023--normative-controls-require-inline-enforcement-contracts) (EF-24's actually-shipped fix — this ADR is a related but distinct architectural direction for the same underlying problem class, not a re-litigation of EF-24, which is already closed)
**Sources:** IDEAS.md:13 (I5, 2026-08-02, "spell compiler, not spell runtime") and IDEAS.md:23 (I15, 2026-08-21, dual-copy elimination) — a research-first route, not straight to implementation

**Context:**

I5 proposed that the CLI become a spell *compiler*: `spell render <name>` would print a fully resolved
prompt to stdout, with `/spell-*` becoming a thin shim, and render-time injection of `.arcane.json`
config, governance paths, business/subject roots, and validated roster identity structurally
preventing an agent from fabricating those values. I5 itself named the central risk: `spell-authoring-
standards.md`'s D2 Gold bar requires a spell to work in a vanilla repo with no Arcane context files
present, and baking repo-specific runtime values into rendered text cannot satisfy that when the values
don't exist yet. I15 gave a concrete driver: "66 hand-maintained files" (33 `.claude/commands/spell-
*.md` + 33 `.github/prompts/spell-*.prompt.md`) that ARC-027's parity guard never compares against each
other — it keeps each client format in lockstep with its own `src/assets/` source, but does nothing
about the two client formats drifting from *each other*.

**I15's own premise needs correcting before design starts, checked directly rather than assumed.**
Every `.claude/commands/spell-*.md` file inspected (all 36 present today, not 33 — the count grew since
I15 was written) is exactly 9 lines and already a thin shim: a one-line title, two boilerplate sentences
naming the spell, and a literal Claude Code `@`-file-inclusion directive
(`@.github/prompts/spell-<name>.prompt.md`) that pulls the real workflow content in at invocation time.
**These are not two independently-maintained full copies — the body already lives in exactly one place,
and Claude Code's own include mechanism already prevents body-content drift.** The actual, narrower gap
is that these 36 near-identical stub files are still individually hand-authored rather than generated,
so a typo, a stale title after a rename, or an inconsistent pointer path is possible — a real but much
smaller problem than "66 files can diverge," which described a risk that does not exist for body
content today.

**Decision:**

1. **Formalize `.github/prompts/spell-*.prompt.md` as each spell's sole authored source, and generate
   the `.claude/commands/spell-*.md` stub from its frontmatter** (`name`, `description`) via a new
   `renderClaudeCommandStub()` function — structurally the same pattern `src/modules/agent-generator.ts`
   already uses successfully for agent definitions (one canonical source, multiple client-specific
   `render*()` functions: `renderCopilotAgent`, `renderIdentity`, `renderSoul`, `renderTools`), applied
   to a second content class instead of inventing a new mechanism. Wire this into the existing
   self-host-parity pipeline as a **new third parity axis** — stub-content-vs-prompt-frontmatter — which
   ARC-027 explicitly does not check today. This closes I15's actual, verified gap directly.
2. **Extract genuinely shared prose into named, canonical fragments assembled at build time**, for
   content already proven to drift when hand-copy-pasted across multiple spell bodies. Concrete,
   already-experienced instance: the `tracking_mode`/`external_provider` resolution block appears,
   worded almost identically, in `spell-open-session`, `spell-plan`, `spell-scope`,
   `spell-suggest-feature`, and `spell-full-cycle` — five files this session's own BC-09 had to edit
   in lockstep by hand to keep consistent. A small library of named fragments (e.g. under a new
   `src/assets/.github/prompts/_fragments/` directory, never shipped standalone) gets inlined into each
   consuming prompt at the same build step decision 1 runs at, the same "compute it, don't restate it"
   principle IDEAS.md's own 2026-08-02 entry already argued for the compiler, applied without needing
   runtime resolution at all.
3. **Explicitly do not pursue runtime operator-config injection — the part of I5's vision this ADR
   scopes out, not silently drops.** Decisions 1–2 fully address I15's stated drift problem and this
   session's own directly-experienced cross-file copy-paste pain, using only build-time generation of
   *static* structure (stub files, shared fragments) — never a repo-specific runtime *value* (a
   `tracking_mode` setting, a roster identity, a resolved `business_root`) baked into emitted text. That
   is deliberate: such a value can be absent entirely (I5's own named vanilla-repo case) or can change
   between whenever a render happened and whenever the spell is actually invoked, and baking it in
   either breaks D2 Gold or creates exactly the two-sources-of-truth/version-skew risk I5's own text
   flagged as unresolved. Every rendered prompt keeps saying "resolve X from `.arcane.json`; ask if
   unset" in prose, exactly as today's hand-written prompts do — nothing about *how* a spell resolves
   repo state changes under this decision, only how its *boilerplate structure* is produced.
4. **No `spell render` CLI subcommand, and no client-facing behavior change.** Because decisions 1–2 are
   build-time generation (the same model `copy-assets.ts`/`self-host-parity.ts` already run at Arcane's
   own release time), there is no runtime rendering step to expose. `/spell-*` remains exactly what it
   is today — a real file the client reads directly — for the `.github/prompts/` side, and becomes a
   *generated* real file (not a live include-at-runtime shim) for the `.claude/commands/` side. Both
   are ordinary, already-finished files at the point either client ever sees them.
5. **This does not fully deliver I5's most ambitious claim, and that is disclosed rather than
   presented as achieved.** I5 hoped render-time injection would structurally defuse EF-02, EF-08,
   EF-14, EF-19, EF-23, EF-29, and fabricated author/model trailers — those are all cases of an agent
   getting a *runtime* fact wrong, which only the runtime-injection approach decision 3 rules out could
   have structurally prevented. This ADR does not claim to close any of those findings; it closes I15's
   drift finding and generalizes a pattern this repository has now proven three times over (agent
   definitions via `agent-generator.ts`; tracking providers via `ExternalProvider`/ARC-011/032/BC-09;
   CI/CD vendor profiles via ARC-038) to a fourth application, while leaving the harder, genuinely
   unresolved runtime-injection question open for whoever revisits it with a concrete answer to the D2
   Gold tension I5 itself could not resolve.

**Open questions (deferred to BC-32's implementation, not blocking acceptance of the shape above):**

- Exact fragment syntax for decision 2 (a simple marker comment the generator substitutes, versus a
  more general include directive) and where the fragment library physically lives.
- Whether decision 1's stub generator should also validate that the `.claude/commands/` filename and
  the `.github/prompts/` filename agree (both derived from the same spell name) as a fourth parity
  check, or whether that is already implied by generating one from the other.
- Whether a future, separate ADR should revisit runtime operator-config injection specifically for the
  fabricated-trailer problem I5 named, now that this ADR has settled the build-time half — this ADR
  takes no position on whether that is worth pursuing, only that it is out of this scope.

**Reasoning:**

- Verifying I15's "66 files" claim against the real files, rather than accepting it, found the actual
  problem is an order of magnitude smaller than described (36 nine-line stubs, not 36 independently
  hand-maintained full bodies) — sizing the fix to the real problem instead of the one originally
  described avoids over-building a rendering system for a drift class that mostly does not exist.
- Reusing `agent-generator.ts`'s proven one-source/multiple-`render*()` shape for a second content
  class is smaller and lower-risk than a new "spell render" runtime feature, and inherits a pattern
  already exercised in production rather than starting from zero.
- Naming decision 3's exclusion explicitly, rather than letting BC-32 quietly narrow scope during
  implementation, keeps this ADR honest about what it does and does not solve — matching how ARC-034
  names its own hook as "deliberately not tamper-proof" instead of overclaiming.

**Rejected alternatives:**

- **Build the full `spell render <name>` runtime-injection compiler as I5 originally envisioned** —
  rejected for this ADR's scope: the D2 Gold vanilla-repo tension I5 itself named has no resolution
  that doesn't either violate D2 Gold or accept a real version-skew risk, and the concrete drift
  problem (I15) does not need it to be solved.
- **Leave the `.claude/commands/spell-*.md` stubs hand-authored, since they are "only" 9 lines each** —
  rejected: 36 near-identical hand files is still 36 places a rename or a copy-paste slip can produce a
  stale title or a broken `@`-include path, and generating them costs little once decision 1's function
  exists.
- **Treat commands-vs-prompts drift as already solved and do nothing** — rejected: the `@`-include
  mechanism prevents *body* drift, but the stub files themselves are still hand-authored and
  unvalidated; a real, if narrow, gap remains worth closing mechanically rather than by continued
  manual care.

**Implementation note (2026-09-01, BC-32):**

- **Re-verified the count directly before generating anything, per this ADR's own precedent of not
  trusting a prior count.** 41 spells today, not the 36 this ADR recorded on 2026-08-31 — the count
  grew again in the intervening day (BC-30/BC-31 shipped no new spells, but the total nonetheless
  moved). Implementation proceeded against the freshly-counted 41, not the ADR's now-stale figure.
- **Decision 1 shipped as specified, with one real premise correction found before generating
  anything.** `parsePromptFrontmatter()` / `renderClaudeCommandStub()` / `deriveStubTitle()` land in
  a new `src/modules/spell-compiler.ts`, mirroring `agent-generator.ts`'s one-source/multiple-render()
  shape exactly as decision 1 specified. **Correction, checked directly rather than assumed:** this
  decision's own text says the stub is generated "from its frontmatter (`name`, `description`)" —
  but every one of the 41 current stubs' `description:` field is actually a distinct, hand-crafted
  Claude-Code-specific "Use PROACTIVELY whenever X, even if Y" invocation hint, verified byte-for-byte
  absent from the corresponding prompt's own `description` field in all 41 cases. Generating strictly
  per the decision's literal text would have silently discarded this phrasing for every spell — a real
  regression to Claude Code's own proactive-invocation behavior, not a neutral refactor. Added a new
  `claude_description` frontmatter field to the prompt source instead, backfilled verbatim from each
  stub's existing description (scripted, not hand-typed, to guarantee zero wording drift in the
  backfill itself); `renderClaudeCommandStub()` prefers it and falls back to the plain `description`
  only for a spell that has neither (none do today). Proceeding on the decision's literal reading
  without checking real stub content first would have been exactly the kind of unverified premise this
  program has repeatedly had to correct after the fact.
- **Regenerating all 41 stubs from the corrected source found 2 real, pre-existing drift bugs** —
  proof the problem decision 1 names is live, not hypothetical: `spell-check-drift`'s stub said
  "Check Drift" against its prompt's actual name "Check Doc Drift", and `spell-dotnet-expert`'s stub
  said "Dotnet Expert" against ".NET Expert". Both are corrected as a disclosed side effect of
  generation, not a separate fix.
- **Open question 2 (filename agreement) resolves itself, not by a fourth check.** The stub's filename
  is derived directly from the prompt's own id at generation time (`{id}.prompt.md` → `{id}.md`), so
  the two can never disagree by construction — no separate validation was needed or added.
- **Open question 1 (fragment syntax) resolved: named, paired marker comments, generalizing
  `merger.ts`'s proven single-anonymous-marker model rather than inventing a new one.**
  `<!-- fragment:{name}:start -->` / `<!-- fragment:{name}:end -->` bound an always-regenerable span,
  the same idempotent, Arcane-owns-this-region model `merger.ts` already uses for CLAUDE.md's routing
  table — generalized to a *name* so one file can host more than one distinct fragment, which a single
  anonymous marker pair cannot. The library lives at
  `src/assets/.github/prompts/_fragments/*.md` exactly where this ADR's decision 2 named it; plain
  `.md` (not `.prompt.md`) so every existing "find the spell prompts" filter in this codebase already
  excludes it without change. `expandFragment()` re-indents injected lines to the start marker's own
  leading whitespace, since real consuming prompts nest the marker at different list depths — an
  indentation bug here silently dedented the closing marker in 4 of 5 real files on first pass, caught
  by inspection before landing and now covered by a dedicated regression test.
- **Decision 2's own motivating premise is narrower than described, checked directly rather than
  ported forward from the ADR's text.** The 5 files named as duplicating a resolution-order paragraph
  "worded almost identically" do **not**, once diffed for real: `spell-open-session` and `spell-plan`
  resolve tracking config in a 4-source order (root `.arcane.json` → self-hosted manifest → PRD
  frontmatter → ask); `spell-scope` checks only PRD frontmatter or asks, skipping `.arcane.json`
  entirely; `spell-suggest-feature` and `spell-full-cycle` each carry their own distinct qualifier
  wording. Only the bare 2-line `tracking_mode`/`external_provider` enum declaration is genuinely
  identical across all 5. Extracted exactly that (`_fragments/tracking-mode-declaration.md`) rather
  than homogenizing the surrounding resolution logic to force a fragment that was never really there —
  forcing uniformity onto behavior that has already independently diverged would have been a silent,
  undisclosed logic change smuggled inside a stub/fragment-mechanics epic. The deeper inconsistency
  (should `spell-scope` resolve from `.arcane.json` too?) is filed as its own open item in `TODO.md`
  rather than decided here.
- **Wired as two new self-host-parity axes** (`runStubParity`, `runFragmentParity` in
  `scripts/self-host-parity.ts`), both operating on canonical `src/assets/` content and settling before
  the pre-existing canonical-vs-root-copy axis runs in `--fix` mode, so root dogfood copies reflect the
  fully-repaired canonical state rather than a stale one. `npm run check:self-host-parity` reports all
  four axes together, tagged (`[fragment]`/`[stub]`/`[copy]`) so a failure names which relationship
  broke. Full regression coverage in `test/spell-compiler.test.ts`, including a read-only consistency
  guard asserting all 41 real spells stay compiler-consistent going forward.

---

## ARC-040 — Session Handoff Durability: Pointer, Never Sole Carrier

**Date:** 2026-08-31
**Status:** Accepted
**Amends:** [ARC-005](#arc-005--session-handoff-prompt-automatic-continuation-context) (see Relationship to ARC-005 below)
**Sources:** `features/handoff-durability/PRD.md` (a real incident, not a formal batch-001 intake — see that PRD's own corrected frontmatter)

**Context:**

ARC-005's handoff block is explicitly ephemeral — overwritten at every close, consumed at every open —
and nothing in either spell requires the work it names to also exist on a tracked, durable surface. A
real incident made this concrete: a consuming repo's stated next-session objective, including
conventions established that same session, existed only in the handoff block and a journal narrative;
one close-session overwriting the block, and the task was gone. Separately, ARC-005 documents seven
handoff fields, but EF-21 added an eighth (`Pending Verification`) without amending the record.

**Decision:**

1. `spell-close-session` gains step 4b: before the handoff is written, register every not-finished,
   task-bearing item (an incomplete `Active task`, the `Next concrete action`, and any durable content
   that would otherwise live only in `Notes`) on a durable surface. The sink is tracking-mode aware,
   per ARC-032: `internal` → the appropriate `TODO.md`; `external` → a work item via the configured
   `external_provider`, falling back to `TODO.md` when tracker tooling is unavailable that session.
2. The handoff template's `Active task`, `Next concrete action`, and `Notes` fields each name their
   durable home in-line once step 4b registers it.
3. `Notes` is formally a pointer-only field: it must never be the sole carrier of durable content.
4. `spell-open-session` gains a Durability check in Handoff Detection, sequenced after the Mutation
   Guard and before the consumed-marker write: it confirms the named durable references actually
   exist, and if step 4b was skipped or incomplete, registers the missing content now, on the
   session's own branch, before consuming the handoff. A failure here leaves the handoff unconsumed,
   so the next open-session idempotently re-checks rather than silently losing the gap.
5. `spell-open-session` surfaces `Last completed step`, `Blockers`, and `Notes` verbatim in
   `## Picking Up From Last Session`, alongside the fields it already surfaced — these three were
   written by close-session but never read back.
6. The fresh-install scaffold (`ai-context/system-prompt-context.md`) ships its example handoff block
   in step 5b's real format (bullet fields, `>` header lines) and pre-consumed (a `> ✓ Consumed:`
   marker already present) — its previous plain bold-colon format with no consumed marker meant a
   brand-new repo's placeholder content ("Next concrete action: Begin work") could be mistaken by the
   very first `spell-open-session` run for a real, unconsumed handoff.

**Relationship to ARC-005:** ARC-005 remains the design of record for the handoff mechanism itself
(the block's existence, its location in `system-prompt-context.md`, the consumed-marker state
machine) — this decision does not replace it, only corrects its field count (seven → eight, matching
EF-21's already-shipped `Pending Verification` field) and adds the durability guarantee ARC-005 never
made: that a handoff's task-bearing content survives being overwritten, because it also lives
somewhere the overwrite cannot reach.

**Reasoning:**

- Reusing `TODO.md`/tracker infrastructure that already exists (per ARC-032's tracking configuration)
  needs no new file and no new mechanism — the PRD's own "no new files" constraint, inherited from
  ARC-005.
- Gating the consumed-marker write on the Durability check (rather than treating durability as a
  separate, skippable step) means a session that closes without registering its own unfinished work
  cannot silently proceed past open-session next time — the check runs exactly where the marker write
  already is, not bolted on elsewhere.
- Fixing the scaffold's format is the smallest change that removes a real false-positive: the scaffold
  already satisfied the open-session detection logic's literal trigger condition (a
  `## Next Session Handoff` heading with no `> ✓ Consumed:` line) well enough to be mistaken for a
  live handoff, which is worse than doing nothing for a first-time user.

**Rejected alternatives:**

- **A dedicated durable-handoff file** — rejected for the same reason ARC-005 rejected a dedicated
  `ai-context/handoff.md`: more distribution surface for no benefit over reusing `TODO.md`, which
  every tracking mode already reads.
- **Require durability registration synchronously inside step 5b's handoff write itself, rather than a
  separate step 4b** — rejected: keeping registration as its own numbered step makes it independently
  skippable-and-auditable (the applicability guard: nothing to register when the close is fully clean)
  rather than an unconditional sub-clause of a step that already does several other things.

---

## ARC-041 — A Local, Out-of-Repo Supply Channel for the Org-Token Privacy Denylist

**Date:** 2026-09-02
**Status:** Accepted
**Amends:** [ARC-031](#arc-031--fictional-venture-names-for-examples-and-a-repository-wide-privacy-gate) decision 3 (the denylist stays a CI secret; this adds a second, local-only supply channel alongside it, not a replacement)
**Related:** [ARC-037](#arc-037--secret-and-org-leak-detection-pre-commit-scan-plus-repository-wide-ci-backstop) (the staged-files-only pre-commit scan shape this reuses). The separate portability layer (package-derived tokens, scanned across `src/assets/.github/prompts`, ARC-031 decision 2) is untouched by this decision.

**Context:**

ARC-031 decision 3 keeps `ARCANE_ORG_TOKENS` a CI-only secret so the denylist itself cannot leak the
names it protects. That decision is still correct — but it has a real, now-demonstrated consequence:
nothing available locally (`typecheck`, `lint`, the full test suite, `check:self-host-parity`) can
check content against the denylist before a push, so the very first signal a local session gets is
CI failing after the push already happened. Confirmed live: a real client name leaked into shipped
content and was fixed, then the very commit describing that fix quoted the same name while narrating
its removal, retriggering the identical CI failure minutes later — the natural way to document a leak
re-committed it, with no local warning either time (`docs/rcas/RCA-001-static-drift-and-ci-only-gates.md`).

The operator decided this gap should close, ahead of this ADR being drafted (`docs/plans/lessons-
hardening/OPERATOR-QUEUE.md` Q-003's own pre-decision note, recorded 2026-09-02): adopt a local supply
channel, default to `~/.arcane/org-tokens` when unset, and reuse the CI secret's own delimiter format
rather than inventing a new one. This ADR records that decision formally, with the empirical checks
the plan called for.

**Empirical-first:**

- `git check-ignore -v` on a path outside the repository fails outright ("outside repository") —
  gitignore patterns only ever apply within the working tree. A literal `~/.arcane/` line in
  `.gitignore` cannot mean the user's home directory; git never expands `~`. Confirmed directly: a
  `~` directory created *inside* the repository is what that pattern actually matches (`.gitignore`
  itself, tracked and shipped, currently carries exactly this dead line) — the real home-directory
  `~/.arcane/org-tokens` this ADR adds is untouched by it either way, since nothing this ADR does
  writes inside the repository.
- Timed a real 100-file scan using the existing `scanFile`/`createDenylistRules` engine
  (`src/modules/denylist-scan.ts`) against 100 real files from this repository: 29.0ms total, 0.29ms
  per file average. A staged-files-only pre-commit scan (typically far fewer than 100 files per
  commit) adds negligible latency to `.husky/pre-commit`.

**Decision:**

**1. `resolvePrivateTokens()` gains a second token source, additive to the existing CI secret.** When
`ARCANE_ORG_TOKENS` is unset (the normal case for any local session — the secret is CI-only by
ARC-031 decision 3), it additionally attempts to read a local file, in order:
   - `$ARCANE_ORG_TOKENS_FILE`, if that environment variable is set — an explicit override, e.g. for a
     machine that keeps the file somewhere other than the default.
   - Otherwise, `~/.arcane/org-tokens` (resolved via `os.homedir()`, never a shell-expanded string) —
     the operator's chosen default, and the exact path `.gitignore`'s existing (currently dead) `~/.arcane/`
     line was clearly written to anticipate.

   File format: identical to the CI secret's own — one or more tokens, separated by commas and/or
   newlines (`configuredTokens.split(/[,\r\n]+/)`, `scripts/org-token-lint.ts`'s own existing regex).
   Not a new format: a local file is literally "what you'd put in the CI secret, saved to disk
   instead," so a maintainer moving between the two never has to reformat anything.

**2. Hard refusal of any path under the repository root, regardless of `.gitignore`.** Before reading
either the env-var-named file or the default path, resolve it with `node:path`'s `resolve()`/`normalize()`
and compare against `git rev-parse --show-toplevel`; refuse (empty result, loud warning) if the
resolved path falls inside the repository. This is not a hypothetical: a gitignored in-repo file can
still be force-added (`git add -f`) or accidentally un-ignored by a later `.gitignore` edit — exactly
the class of hole ARC-031 decision 3 was written to close for the CI secret, now closed for the local
file too, structurally rather than by convention.

**3. `.husky/pre-commit` gains a staged-files-only org-token scan** through this same resolution,
alongside the existing `doctor:leaks` step (BC-30, repository-wide). Staged-only, not repository-wide,
by design: a full repo scan on every commit is the wrong cost/benefit trade for a pre-commit hook (the
100-file timing above), and the files actually being committed are exactly the files a leak would be
new in.

**4. `spell ward` gains a `--terms-file` flag**, reading the identical format, so a consumer repo
running `spell ward` to check candidate names against its own private denylist can supply one from a
file instead of a shell argument — closing the same shell-history-exposure gap decision 1 closes for
`resolvePrivateTokens()` itself.

**5. CI's `ARCANE_ORG_TOKENS` secret stays authoritative and unchanged.** This ADR adds a local,
best-effort backstop; it does not weaken, replace, or gate CI's own enforcement in any way. A
contributor with no local file configured sees exactly the CI-only behavior that exists today.

**Reasoning:**

- The gap this closes is asymmetric in a way that matters: CI enforcement protects the published
  artifact, but the *authoring* moment — the one place a local warning would actually change what gets
  written — currently has zero coverage. A local file doesn't need to be perfect to be valuable; it
  only needs to catch the same leak-and-redescribe pattern that has already recurred.
- Reusing the CI secret's exact delimiter format (rather than JSON, YAML, or a new bespoke format)
  means there is nothing new to document or get wrong — the file's content is, by construction,
  whatever the CI secret's value already is or would be.
- The in-repo refusal is structural, not advisory, because ARC-031's own core insight (a privacy
  control that would otherwise have to store the private data it protects) applies identically here: a
  local file that *could* legally live inside the repository is one accidental `git add -f` away from
  publishing the exact names it exists to keep private.

**Rejected alternatives:**

- **A gitignored in-repo file** — rejected: `.gitignore` is easy to edit, force-add bypasses it
  entirely, and this is precisely the shape of hole ARC-031 decision 3 already reasoned about and
  closed for the CI-secret case. Extending the same reasoning here means the file must live
  *structurally* outside the repository, not merely outside version control by convention.
- **A committed, encrypted denylist** — rejected: adds a key-management problem (where does the
  decryption key live, and how is *that* kept out of the repository) to solve a problem a plain
  out-of-repo file already solves for free, with less machinery to get wrong.
- **No local channel at all, leave it CI-only** — rejected as the status quo this ADR responds to: the
  demonstrated, repeated failure mode (leak, fix, redescribe-and-re-leak) has no local defense today,
  and the fix is small relative to the recurring cost.

**Open questions closed by the operator's own pre-decision, recorded here for the permanent record:**
adopt this at all (yes), file format (reuse the CI secret's own delimiter convention, not a new
format), and home-directory default (yes, `~/.arcane/org-tokens` — see
`docs/plans/lessons-hardening/OPERATOR-QUEUE.md` Q-003).

---

## ARC-042 — Show Report: Compiled-Template Distribution Model and Program Decisions

**Date:** 2026-09-03
**Status:** Accepted (2026-09-03, operator accept call — [OPERATOR-QUEUE.md Q-002](docs/plans/show-report/OPERATOR-QUEUE.md#q-002--accept-revise-or-reject-arc-042); all seven decisions accepted as drafted after the operator explicitly weighed decision 2's name against the Naming Test and kept "Show Report" — it is already earned theater lingo, a stage manager's post-performance record, not a plain descriptive label). Implementation: SR-02 onward.
**Related:** [ARC-016](#arc-016--public-repository-model-fresh-start-build-in-public-with-an-org-leak-gate) (the public-repository, MIT-licensed model this decision's distribution choice must respect), [ARC-031](#arc-031--fictional-venture-names-for-examples-and-a-repository-wide-privacy-gate) (the privacy-gate class that bounds what report content may ever surface)
**Sources:** [docs/plans/show-report/PLAN.md](docs/plans/show-report/PLAN.md), [docs/research/show-report-feasibility.md](docs/research/show-report-feasibility.md), [docs/research/show-report-design.md](docs/research/show-report-design.md), [docs/research/show-report-narrative.md](docs/research/show-report-narrative.md), [features/show-report/PRD.md](features/show-report/PRD.md)

**Context:**

After each autonomous program (Become Current, Lessons Hardening) the operator hand-built a
"completion ledger" HTML page — a format the operator wants automated, rendered with the private
`arcane-ui` design system for visual fidelity, and usable offline by open-source `arcane-cli` users
with no proprietary runtime installed. Three roster agents researched feasibility, design, and
narrative structure (memos above); the plan they informed settled on a **compiled-template**
distribution model: `arcane-ui` pre-renders the report's React components once, offline, into a
static Mustache template (markup plus a CSS subset, zero React, zero client JS); that artifact is
vendored into public `arcane-cli`, which fills it from a JSON data model at report-generation time.
This is one of three options weighed (a hosted render endpoint, and open-sourcing `arcane-ui` outright
were the other two — both rejected below) and is the one that satisfies all three of the operator's
stated constraints (fidelity, offline use, open-source distribution) at once. Program activation
(SR-00) requires the operator to settle seven decisions before the remaining epics (SR-01 through
SR-08) can build against a fixed contract; this ADR is where those seven are recorded for explicit
accept/revise/reject, per [docs/plans/show-report/OPERATOR-QUEUE.md](docs/plans/show-report/OPERATOR-QUEUE.md) Q-002.

**Decision:**

1. **Licensing of the compiled template: recommend yes** — rendered markup plus a CSS subset derived
   from proprietary `theme.css` ships inside MIT `arcane-cli`, with a license notice in the template
   header naming Code Magician LLC and permitting use with Arcane. The rendered *output* (static HTML/
   CSS, not the React source) is what ships; the component source, tokens, and design system stay
   private in `arcane-ui`. **If declined:** fall back to open-sourcing a narrow
   `@codemagician/arcane-ui-report` subset instead — the JSON contract and CLI surface are unchanged
   either way, so this choice is reversible without a redesign.
2. **Name: "Show Report"** (Circe's recommendation) over "Completion Report" — file, command, and
   module names use `show-report` / `spell report` throughout.
3. **Dependency: add `mustache` to `arcane-cli`** (MIT, ~10 KB, zero transitive deps) rather than
   hand-rolling a template renderer — spec-conformant escaping matters more here than avoiding one
   small dependency, and it keeps the zero-extra-install distribution model ARC-037 decision 8 already
   committed this repository to.
4. **Design tool: Claude Design, via the `/design-sync` skill and `DesignSync` tool** — SR-05a syncs
   `arcane-ui`'s tokens and report-relevant exportable components into a design-system project
   incrementally (one component at a time, never a wholesale replace); Show Report is designed there
   against Circe's narrative structure and the frozen JSON model, in both the operator and share
   lenses, light and dark, and print. The approved design is SR-05b's build spec.
5. **Export-contract scope: register only Show Report now.** `arcane-ui`'s new static-export registry
   (`src/export/registry.ts`, `exportable: true` metadata, a conformance test against known
   server-render traps) is a general mechanism, but only the components Show Report actually needs are
   registered at SR-05b. Auditing and registering the whole exportable subset up front is explicitly
   deferred — smaller surface now, extended per-need later, not speculatively.
6. **Fonts: no licensing action needed.** `arcane-ui`'s specified fonts (Chakra Petch, Rajdhani,
   JetBrains Mono) are already served from Google Fonts under the SIL Open Font License — free for
   embedding, redistribution, and commercial use with no attribution requirement. The compiled template
   carries its own Google Fonts `<link>`, matching `arcane-ui`'s own "consumer-supplied fonts" decision
   in `spec/HANDOFF.md`; no font files are vendored into either repository. Recorded here for the
   permanent record, not because it was genuinely open.
7. **`arcane-ui` release tagging: recommend yes** — tag every publish (`vX.Y.Z` on the publishing
   commit), no release branches yet. This repository's automation (`check:report-template`, and SR-07's
   pipeline-driven PR-on-template-change) needs to say "this template was compiled from `arcane-ui`
   commit X, tagged vY.Z.W" and have that be independently reproducible — not just a version string in
   a header comment. `arcane-ui` is trunk-based with zero git tags today; this decision is drafted in
   full as its own `ARCUI-016`-shaped entry in `arcane-ui`'s own governance, in that repository's PRD
   for SR-05b — recorded here only as a dependency this program needs answered before SR-06/SR-07.
   Full release branches (`release/2.x`) are explicitly not adopted now — no evidence of a need to
   maintain parallel version lines yet, and tags compose cleanly into that model later if the need
   appears.

**Reasoning:**

- The compiled-template model is the only one of the three weighed options that gets exact visual
  fidelity, zero network dependency for offline `arcane-cli` users, and open-source distribution all at
  once — the other two each sacrifice one of the three (see Rejected alternatives).
- Licensing the *rendered output* rather than the component source lets `arcane-ui` stay a private,
  commercially-licensed product while still letting its design work reach every `arcane-cli` user,
  mirroring how compiled/minified distributions of otherwise-proprietary tooling are commonly licensed
  for their output alone.
- Keeping the export-contract registration scoped to exactly what Show Report needs (decision 5) avoids
  committing `arcane-ui` to a large, speculative export surface before a second consumer of the
  mechanism exists to validate the general shape is right.

**Rejected alternatives:**

- **A hosted render endpoint** — rejected: introduces a network dependency that breaks offline use for
  `arcane-cli` consumers, and sends report data (potentially including venture/client names — the same
  class ARC-031 exists to keep out of shipped content) off-machine. Remains available later as an
  optional hosted-publishing add-on, not the default path.
- **Open-sourcing `arcane-ui` outright and rendering it locally in `arcane-cli`** — rejected as the
  default: exact fidelity and zero network dependency, but adds a ~200 KB React runtime to every
  `arcane-cli` install for a capability (one static document) that doesn't need a UI framework at
  request time, and is a business decision with consequences well beyond this one report feature. Stays
  the documented fallback only if decision 1's compiled-template licensing is declined.

**Open questions (deferred to SR-05b/SR-06/SR-07 implementation, not blocking acceptance of the shape
above):**

- The exact `ARCUI-016`-shaped release-tagging ADR text is `arcane-ui`'s own governance artifact, not
  this repository's — decision 7 above records only the dependency and the recommendation.
- Whether the light color scheme's contrast retune (measured at 1.18–2.93:1 on light surfaces for
  signal/accent tokens) is containable within SR-05b's scope, or whether Show Report ships dark-only
  first with light tracked as its own follow-on `arcane-ui` item — the plan's own stated riskiest
  assumption, not resolved by this ADR.

---

## ARC-043 — Show Report Rows Carry No Emoji: Category Selects the Mark

**Date:** 2026-09-03
**Status:** Accepted (2026-09-03, operator accept call — [OPERATOR-QUEUE.md Q-004](docs/plans/show-report/OPERATOR-QUEUE.md#q-004--accept-revise-or-reject-arc-043); all four decisions accepted as drafted, no revisions. The operator had already decided the substance live during the SR-05a design review — "ok lets drop the emoji" — so this ADR recorded it for the formal accept, since accepting an ADR is never inside a delegation's grant. Status flipped by the executing session on the operator's behalf per that entry's own "Exact commands" allowance.) Implementation: shipped ahead of the accept in `v0.36.0` ([PR #203](https://github.com/codemagicianhq/arcane/pull/203)), because the schema freezes at SR-05b start and a later removal would be a breaking change rather than a clean one.
**Related:** [ARC-042](#arc-042--show-report-compiled-template-distribution-model-and-program-decisions) (the program this amends — the `show-report.json` contract and compiled-template model it fixed)
**Sources:** [docs/plans/show-report/PLAN.md](docs/plans/show-report/PLAN.md), [docs/plans/show-report/ARCANE-UI-BRIEF.md](docs/plans/show-report/ARCANE-UI-BRIEF.md)

**Context:**

The `**Report:**` line convention introduced at SR-01 asked every epic to author three things: a
reader-facing sentence, a `category` from a closed set of eight, and a `glyph` — one emoji, free
choice. The emoji reached `show-report.json` as an optional per-row field and rendered before the
row title. Forty-seven such lines exist across the two tracked programs.

SR-05a drew the report in `arcane-ui`'s real design language for the first time, and the emoji did
not survive contact with it. Four problems, none of which a different emoji would fix:

1. **It is redundant with `category`.** Eight categories already partition every row, and the report
   already renders a category pill and a category legend. A per-row glyph is a second decision,
   made at authoring time, that carries no information the category does not.
2. **It cannot be styled.** An emoji is a colour font glyph. It cannot take the report's category
   colour, cannot thin to match a hairline aesthetic, and cannot respond to light or dark.
3. **It renders differently everywhere.** The same codepoint is a different picture on each
   platform, and in print is commonly monochrome, boxed, or absent.
4. **It made every author choose.** "Which emoji is a build-gate fix?" is a question with no right
   answer, asked once per epic, forever.

Accessibility is *not* among the reasons: the emoji was already `aria-hidden` in the v0 template,
so it was silent to a screen reader either way.

**Decision:**

1. **`ShowReportRow.glyph` is removed from the schema.** It was optional; nothing consumes it after
   this change. The removal lands before the SR-05b freeze deliberately — after the freeze the
   contract is additive-only and this would be a breaking change.
2. **The row's mark is derived from `category` alone** — eight inline SVG `<symbol>`s in the
   template, referenced per row by `<use href="#cat-<category>">`, coloured by the same
   `--cat-<category>` token as the row's pill. About 2 KB for all eight, no network fetch, identical
   on every platform and in print. They stay `aria-hidden`: the pill carries the category as text,
   so the icon is never the sole carrier of meaning.
3. **The `**Report:**` line ends at `category:`.** `spell-create-pull-request`,
   `spell-commit-work` and `spell-close-session` no longer ask for a glyph.
4. **The 47 lines authored before this decision are not edited.** The parser deliberately does not
   anchor at end-of-line, so a trailing `· glyph: <emoji>` still parses and is ignored. Rewriting
   47 lines across two completed programs' plans to remove a field nothing reads would be churn in
   the historical record for no gain.

**Consequences:**

- One fewer thing to author per epic, and one fewer place for taste to vary between sessions.
- The report gains a mark that a design system can actually own: the icon set is a design artifact
  `arcane-ui` can revise without touching any program's plan.
- The icons are drawn in this repository at v0 quality. SR-05b may replace all eight from
  `arcane-ui`'s own icon set; because they are referenced by category rather than authored per row,
  that is a template-only change with no data migration.
- Anything outside this repository that read `glyph` from `show-report.json` would break. Nothing
  does: SR-05b has not started, and the two committed reports are the only consumers.

**Rejected alternatives:**

- **Keep the emoji but ship it as an SVG** (Twemoji, Noto Emoji) — rejected. It fixes only problem 3.
  Roughly fifteen distinct emoji across the existing corpus at 1–4 KB each is 20–40 KB even
  deduplicated, against about 2 KB for eight category icons; Twemoji additionally carries an
  attribution requirement. It still looks like emoji against a HUD aesthetic, still cannot take the
  category colour, and still asks every author to choose one.
- **Keep `glyph` in the schema as an optional override** — rejected. It preserves exactly the
  inconsistency the decision exists to remove, and an override nothing in the repository uses is
  dead surface that the SR-05b freeze would then make permanent.
- **Drop the mark entirely and rely on the pill** — rejected. The icon does real work in a dense
  fifty-row ledger, giving each row a fixed-position anchor the eye can scan by; the pill sits at
  the far right and does not serve that purpose.

---

## ARC-044 — Client Architecture: Files-First State Contract and a Local Presence Channel

**Date:** 2026-09-06
**Status:** Accepted (2026-09-16, operator accept call — all five decisions accepted as drafted; drafted
2026-09-06 from the operator's hub decision of the same date, recorded there as ADR-101; the three open
questions below stay deferred to implementation). Implementation: `spell state --json` in roadmap
Month 1 (October 2026), the presence channel in Month 2 (November 2026).
**Related:** [ARC-030](#arc-030--venture-idea-lifecycle-hub-role-registry-and-spell-manifest-promotion)
(hub role and registry — the files this contract indexes),
[ARC-032](#arc-032--persisted-tracking-configuration-tracking_mode-and-external_provider-in-the-manifest)
(persisted tracking configuration, which the state export carries),
[ARC-036](#arc-036--generated-state-diagrams-deterministic-mermaid-for-computed-spell-state) (generated
state diagrams — the computed spell state this contract externalizes),
[ARC-039](#arc-039--build-time-spell-compiler-generated-client-stubs-and-shared-prose-fragments) (shared
prose fragments — how the reporting convention ships),
[ARC-040](#arc-040--session-handoff-durability-pointer-never-sole-carrier) (pointer, never sole carrier
— the principle the presence channel inherits),
[ARC-042](#arc-042--show-report-compiled-template-distribution-model-and-program-decisions)
(compiled-template distribution — how private design assets reach the public CLI; unchanged here),
[ARC-031](#arc-031--fictional-venture-names-for-examples-and-a-repository-wide-privacy-gate) /
[ARC-037](#arc-037--secret-and-org-leak-detection-pre-commit-scan-plus-repository-wide-ci-backstop)
(the privacy and leak gates state exports and presence payloads must respect)
**Sources:** the operator's six-month roadmap (private hub record);
[features/generated-state-diagrams/PRD.md](features/generated-state-diagrams/PRD.md) for the
computed-state lineage

**Context:**

Spells compute state — manifest and CLI versions, branch and pull-request topology, pipeline stage,
the indexes of decisions, TODOs, ideas, and journal entries a repository carries — and today surface
it only as prose and, since ARC-036, as data-derived Mermaid. Clients outside the CLI need the same
facts in machine-readable form: an operations cockpit that shows agents at work, and a mobile
companion that shows a project's state and asks its owner for input. Two shapes were on the table.
Clients could parse Arcane-managed files themselves, which guarantees as many drifting parsers as
there are clients. Or clients could talk to a hosted service that owns the state, which puts a network
and a server between a user and their own repository, sends venture and client names off-machine by
default, and breaks offline use — the same class of objection ARC-042 recorded against a hosted render
endpoint. There is also a fact files cannot carry at all: which session is working on what *right
now*.

**Decision:**

1. **The CLI owns a versioned state contract, `arcane-state` (working name), exposed as
   `spell state --json`.** It is an extraction of the state spells already compute (ARC-036), not a
   new model: schema-versioned JSON covering manifest and CLI versions, branch/PR topology,
   per-repository indexes of `DECISIONS.md`, `TODO.md`, `IDEAS.md`, and `journal/`, the hub registry
   when `role` is `hub` (ARC-030), tracking configuration (ARC-032), and program/epic status. Files
   remain the only source of truth; the export is derived, deterministic, and additive-only after its
   first stable version.
2. **A local presence channel, `arcane-mcp` (working name), carries the ephemeral facts.** A local
   MCP server plus a loopback HTTP API through which sessions and unattended runners report agent,
   task, repository, status, and human-input requests. Presence is reconstructable from the state
   contract and never authoritative; it never writes repository files. It binds to loopback by
   default; exposure beyond the machine is an operator choice outside this decision.
3. **Spell prompts gain a reporting convention.** When a presence channel is configured,
   session-, commit-, and implementation-class spells report task start, progress, and "needs you"
   requests through it; when none is configured, spells behave exactly as today. The convention ships
   as one shared prose fragment (ARC-039), not as per-spell prose.
4. **Clients consume the two contracts and nothing else.** Cockpit, mobile, and any future client
   render from `spell state --json` and subscribe to the presence channel; no client parses
   Arcane-managed files directly.
5. **Privacy and distribution postures are unchanged.** State exports and presence payloads are
   subject to the venture-name and org-token gates (ARC-031, ARC-037); private design assets still
   reach the public CLI only as compiled templates (ARC-042). Multi-user presence and hosted
   synchronization are explicitly out of scope and reserved for later decisions.

**Reasoning:**

- Files-first is the only shape that works offline, needs no infrastructure, keeps repository content
  on the user's machine, and reuses the model the CLI already has.
- One contract shared by every client is the drift control: the CLI is the single place that knows
  the file model, so it is the single place that should export it.
- Presence exists because "right now" is real information files cannot hold; keeping it thin and
  non-authoritative keeps the source of truth singular.
- Deferring multi-user and hosted shapes keeps this decision small enough to implement in one release
  train and leaves the expensive questions for when there is usage to inform them.

**Consequences:**

- New CLI surface: `spell state --json` with a published, versioned schema and snapshot tests; the
  two-axis version check and `spell status` become consumers of the same computation.
- New optional component: the presence server, packaged so `arcane-cli` installs gain no new
  mandatory dependency (the zero-extra-install posture of ARC-037 decision 8).
- The spell compiler (ARC-039) gains one shared fragment for the reporting convention; generated
  client stubs pick it up without per-spell edits.
- The threat-model template gains a section for a local presence service (loopback binding, token,
  no file writes).

**Rejected alternatives:**

- **Clients parse Arcane files directly** — rejected: duplicates the CLI's file model in every client
  and guarantees drift.
- **A hosted state/presence service as the default** — rejected: network dependency, off-machine
  repository content, cost and attack surface before any usage; remains available as a later
  optional shape, not the default.
- **Presence as an authoritative store** (a database of "current work") — rejected: two sources of
  truth; ARC-040's pointer-never-sole-carrier principle applies to session state exactly as it
  applies to handoffs.
- **Per-spell reporting prose** — rejected: dozens of prompts to keep in step; ARC-039's shared
  fragments exist for exactly this.

**Open questions (deferred to implementation, not blocking acceptance):**

- Whether `arcane-mcp` exposes MCP only, HTTP only, or both — the reporting side of spells is
  prompt-driven and may not need MCP at all.
- The schema of the "needs you" request and its relationship to Show Report's Needs-You category
  (ARC-042, ARC-043).
- Naming: both component names are working names pending the Naming Test.

---

## ARC-045 — One Spell Source, Thin Client Shims, and a User-Level Install Tier

**Date:** 2026-09-09
**Status:** Accepted (drafted 2026-09-09 as CS-02 of the Codex Support program, after CS-01 shipped
the concrete mechanism this decision generalizes; accepted by the operator 2026-09-09 via
`docs/plans/codex-support/OPERATOR-QUEUE.md` Q-002 — CS-03 may now begin, gated on the CHANGELOG
catch-up precondition and the operator-confirmed version number, `OPERATOR-QUEUE.md` Q-003)
**Related:** [ARC-039](#arc-039--build-time-spell-compiler-generated-client-stubs-and-shared-prose-fragments)
(the one-source/multiple-`render()` model this decision extends to a third client and relocates the
source of), [ARC-033](#arc-033--docs-mode-subject-root-content-sensitivity-and-capability-scoped-spell-components)
(decision 1, "no spell file is renamed or moved" — amended here, the one sanctioned exception),
[ARC-019](#arc-019--repository-document-ownership-and-path-model) (repository document ownership —
extended with a tier above the repo, which this ADR's model requires and that decision never
contemplated), [ARC-012](#arc-012--generated-distributable-artifacts-require-a-parity-guard) /
[ARC-027](#arc-027--registry-driven-self-host-parity-guard) (parity-guard obligation for any
committed generated artifact, and the symlink rejection this decision reaffirms),
[ARC-038](#arc-038--content-preserving-updates-and-vendor-neutral-governance-content) (the
hash-based three-way merge the consumer migration in CS-03 reuses, and the vendor-neutral-core
principle a Codex-specific fork would have violated)
**Sources:** [features/codex-support/PRD.md](features/codex-support/PRD.md);
[docs/research/skill-discovery-smoke-tests.md](docs/research/skill-discovery-smoke-tests.md) (CS-00's
live verification against installed `codex-cli`); [PR #221](https://github.com/codemagicianhq/arcane/pull/221)
(CS-01, the shipped mechanism this decision generalizes)

**Context:**

CS-01 shipped Codex support by adding a third generated client format —
`.agents/skills/<id>/SKILL.md` — over the *existing* canonical source at
`.github/prompts/<id>.prompt.md`. That was deliberately the smallest change that unblocks Codex: an
additive `render()` function and a registry line per spell, nothing moved, ARC-039's one-source
model extended rather than redesigned. But the canonical source's location was never a considered
choice — it is Copilot's own path, inherited from when Arcane distributed to Copilot alone. Every
other client, Codex included, is now a shim reading a Copilot-shaped file, which is a historical
accident wearing the appearance of a decision. Separately, opening several Arcane-managed
repositories in one VS Code workspace duplicates every spell and every agent per repository folder —
ten repositories surface 410 `/spell-*` entries and 120 Arcanos agent modes — a problem no ADR or
TODO item in this repository named before this program (confirmed by keyword sweep). Both problems
share one root: there is no client-neutral, install-location-independent home for a spell's
authored content.

**Decision:**

1. **The canonical spell source moves to `.arcane/spells/<id>.md`.** This amends ARC-033 decision 1
   ("no spell file is renamed or moved") — the one sanctioned exception that decision anticipated
   needing. Frontmatter gains the per-client hint fields the compiler already parses conditionally
   (`claude_description`) plus any Codex-specific fields CS-03's implementation finds it needs.
   Implemented in **CS-03**, gated on this ADR's acceptance.
2. **Every client surface is a generated shim with no authored body of its own.** The Copilot prompt,
   the Claude command, and the Codex skill (CS-01's `renderCodexSkill()`, retargeted) are each
   `render()` output referencing the canonical source — extending ARC-039's model, which already
   proved this shape for the Claude stub, to all three. No client format may contain prose that is
   not in the canonical file.
3. **A user-level install tier exists at `~/.arcane/`**, installing the same canonical spell content
   once per machine and fanning generated shims out to each client's home-directory discovery
   location (`~/.claude/skills/`, `~/.agents/skills/`, and a printed — never auto-applied — VS Code
   settings snippet for Copilot). Copied, never symlinked, reaffirming ARC-027's rejection (the
   maintainer's own environment runs `core.symlinks=false`). Implemented in **CS-04**.
4. **One owner per client surface, per machine, selected by a repository-level `spell_scope` field**
   (`"repo"` default, `"user"` opt-in) on the ARC-032 manifest contract. A repository opted into the
   user tier stops carrying its own copies of the canonical source and every generated shim; `spell
   doctor` verifies a compatible user-tier install exists rather than silently leaving spells
   unreachable. Implemented in **CS-05**.
5. **ARC-019 is extended, not superseded**: the repository remains the sole owner of governance,
   continuity files, and repository-specific configuration; the user tier's scope is limited to spell
   and agent *delivery* content, an ownership axis ARC-019 never contemplated because no tier above
   the repository existed when it was written.
6. **Agent delivery follows the same model** (**CS-06**): `spell agents init/sync --user` renders the
   roster once to the user tier; a repository opted into `spell_scope: "user"` stops writing
   `.github/agents/*.agent.md` locally but keeps its roster tables in `AGENTS.md`/`CLAUDE.md`
   /`copilot-instructions.md` as plain text, which carries no per-workspace duplication cost.

**Reasoning:**

- CS-01 already demonstrated the render-from-one-source model generalizes cleanly to a third client;
  this decision applies the same discipline to *where* that one source lives, rather than leaving it
  at an address that was never chosen on purpose.
- A structurally-enforced single owner per client surface is the only mechanism that actually removes
  multi-root duplication — a convention ("please don't open two repos") is not a fix, and this
  program exists partly because no prior decision addressed the failure mode at all.
- Extending ARC-019 rather than replacing it keeps the repository's existing authority (governance,
  continuity, this decision record itself) exactly where operators already expect it; only spell/agent
  delivery gains a second possible location.

**Consequences:**

- CS-03 becomes the one breaking change in the Codex Support program: every consumer's `spell update`
  must migrate `.github/prompts/`/`.claude/commands/` content to the new source without silently
  discarding an operator's hand edits (ARC-038's hash comparison, extended to detect and preserve
  them rather than overwrite).
- The self-host parity model (ARC-027) gains a canonical root (`.arcane/spells/`) alongside its
  existing three; `check:self-host-parity` and the org-token lint both need to resolve paths there.
- `spell doctor` gains a new check class: user-tier presence and version compatibility for any
  `spell_scope: "user"` repository.
- This is a **major** version bump when CS-03 ships (operator-confirmed exact number,
  `docs/plans/codex-support/OPERATOR-QUEUE.md` Q-003) — the first breaking change to Arcane's
  distribution contract since the framework's public release.

**Rejected alternatives:**

- **Leave the canonical source at `.github/prompts/` permanently, treating Copilot as first among
  equals** — rejected: perpetuates the historical-accident problem this decision exists to fix, and
  gives every future client the same "shim over someone else's home" shape CS-01 shipped as a
  deliberately temporary bridge.
- **Symlinks or filesystem junctions from a package-resident source instead of a canonical-source
  move** — rejected per ARC-027: not portable to the maintainer's own environment, and BC-28's own
  smoke tests found this behavior version-dependent and unverified as permanent.
- **A restore-based (`node_modules`-style) distribution model instead of committed shims** —
  considered, not rejected outright: [OPERATOR-QUEUE.md Q-010](docs/plans/become-current/OPERATOR-QUEUE.md#q-010--decide-whether-to-pursue-a-package-referenced-distribution-model)
  remains genuinely open and is unparked as **CS-08**, a research spike run after this decision's
  mechanism exists to spike against. This ADR does not pre-judge that question; adopting it later is
  additive on top of the canonical-source model here, not a redesign of it.
- **A Codex-specific fork of the distributed content instead of a shared canonical source** —
  rejected per ARC-038's vendor-neutral-core principle: a fork guarantees the exact drift-between-
  copies problem ARC-039 already solved for Claude, reintroduced for a third client.
- **MCP-prompts-only distribution** — rejected: ARC-044 scopes the state/presence contracts to state,
  not spell delivery, and Copilot/Codex parity over an MCP-prompts channel is unproven; not
  reconsidered here.
- **Microsoft APM as the distribution mechanism** — rejected for this decision's scope: Copilot-
  specific today, and BC-28's landscape scan never evaluated it as a candidate to build against.

**Open questions (deferred to implementation, not blocking acceptance):**

- The exact CLI surface for the user tier (`--user` flag vs. a `spell user` noun) — a naming-
  conventions "Naming Test" call, resolved in CS-04.
- Whether every client's skill/prompt discovery mechanism actually follows an external file
  reference the way Codex was proven to (CS-00); a client that does not falls back to an inlined
  body per-client, a `render()` mode variance rather than a change to this decision's model.
- The final version number for CS-03 — recommended `1.0.0` ("one source of truth, N thin clients"),
  operator-confirmed at that epic via `OPERATOR-QUEUE.md` Q-003, not decided here.

**Implementation note (2026-09-09, CS-03 — decisions 1 and 2 shipped as `1.0.0`):**

- The canonical source moved with `git mv` (history follows the file) and byte-identical frontmatter;
  every client surface is `render()` output over it — `renderCopilotPromptShim()` (new: the canonical
  frontmatter block verbatim, then a relative Markdown link plus the read-and-follow sentence),
  `renderClaudeCommandStub()` and `renderCodexSkill()` retargeted. The path contract lives once, in
  `spell-compiler.ts` (`canonicalSpellPath`, `isClientShimPath`); `runShimParity` checks all three
  targets from the canonical folder; every `spells-*` component lists four files per spell.
- **The migration premise, corrected against the tree before building**
  (`features/codex-support/architecture.md`, empirical-first findings): the plan framed the consumer
  risk as "hash mismatch → conflict". Run against a real `0.39.0` consumer fixture, the pre-CS-03
  `spell update` three-way merged an appended edit *successfully* into the new shim — the edit
  dangling underneath, reported as `Merged your edits` — and left conflict markers over a vanished
  body for an in-body edit. The shipped behavior keeps a customized shim byte-untouched, writes the
  canonical file beside it, names it with the remedy, carries the recorded hash forward, and restores
  missing tracked files at the same version so the remedy has a path back.
- **A latent ARC-038 defect the same fixture exposed is fixed here:** after a successful merge the
  merged file's hash was recorded as "what Arcane last wrote", so an operator's edit survived exactly
  one update. The recorded hash is now the vendor content's.
- **Open question 2 (does each client follow an external file reference?), as of this epic:** Codex —
  yes, proven live in CS-00 and re-confirmed against a `1.0.0` consumer after the move; Claude Code —
  yes, the regenerated stub's `@` include resolved the relocated file in the session that shipped
  this; VS Code Copilot — the shim carries both a relative link and the explicit instruction, every
  spell runs `agent: agent` so the model has a file-read tool either way, and the documentation does
  not state whether linked files are attached, so the operator's own Copilot Chat check is recorded as
  pending in `docs/research/skill-discovery-smoke-tests.md`. No client has needed the inlined-body
  fallback.

**Implementation note (2026-09-10, CS-04 — decision 3 shipped as `1.1.0`, with two implementation-level
variances recorded against vendor documentation):**

- The tier is `spell init|update|status|uninstall --user` (open question 1, resolved by the Naming
  Test: a per-user modifier flag on an existing verb is the established idiom — `pip install --user`,
  `git config --global`). The store `~/.arcane/` holds canonical spells only (`~/.arcane/spells/<id>.md`,
  its own `.arcane.json` with `scope: "user"`), written through the same copier, hash record and
  three-way merge a repository install uses; the client files are rendered by a fan-out with the
  spell's absolute path and recorded in the manifest's `fanout` map, so they are rewritten or removed
  only while hash-matched, an edited one is kept and named, and a same-named file Arcane never wrote is
  never claimed.
- **Variance 1 — the Claude Code location is `~/.claude/commands/<id>.md`, not `~/.claude/skills/`.**
  VS Code's agent-skills documentation (fetched 2026-09-09) lists `~/.claude/skills` among Copilot's
  default skill locations alongside `~/.agents/skills`; a Claude skill there would list every spell
  twice in Copilot's picker. Claude Code's own documentation treats `.claude/commands/<name>.md` and
  `.claude/skills/<name>/SKILL.md` as the same invocable thing, and `~/.claude/commands` is outside
  Copilot's scan set.
- **Variance 2 — no VS Code settings snippet is printed, because none is needed.** The same
  documentation marks `chat.promptFilesLocations` and its siblings deprecated ("This setting and the
  Local agent will be removed in a future release"); Copilot reads `~/.agents/skills` by default and
  lists skills under `/`. The commands print that finding and its reason instead. "Never
  auto-applied" holds trivially.
- The Codex file at `~/.agents/skills/<id>/SKILL.md` serves Codex and Copilot at once; there is no
  `~/.copilot/skills` or `~/.codex/skills` target. Evidence: Codex followed a user-level skill to an
  absolute path from an unrelated working directory, twice — a probe before the design and the real
  `spell init --user` output afterwards (`docs/research/skill-discovery-smoke-tests.md`, "CS-04");
  Claude Code's user-level `@` include and Copilot's user-level picker are the operator's Q-005.
- Decision 4 (`spell_scope`, CS-05) is unchanged; until it ships, Claude Code's documented "personal
  over project" precedence means the user tier's copy runs in a repository that still carries its own.

**Implementation note (2026-09-10, CS-05 — decision 4 shipped as `1.2.0`):**

- The field is `spell_scope?: "repo" | "user"` on the repository manifest, absent meaning `"repo"`,
  validated like `scope` so a typo fails loudly instead of silently reinstalling spells. It is
  deliberately distinct from CS-04's `scope`: `scope` says what a manifest IS (a repository install,
  or the user store), `spell_scope` says where a repository takes its spells FROM.
- **Shape:** the opt-out empties the `spells-*` components (`componentForSpellScope`) rather than
  filtering installed paths by prefix. A prefix list would have been a fourth place the client-surface
  shapes are written down, beside `CLIENT_SHIM_PATHS`, `CLIENT_SHIM_PATH_PATTERNS` and
  `CANONICAL_SPELLS_DIR`, and would have missed a fifth client silently; "which components deliver
  spells" is already derived (`SPELL_COMPONENT_NAMES`), and a test pins that the two definitions
  coincide. Governance, instructions, continuity files, hooks and templates are returned untouched,
  which is decision 5 holding in code.
- **Removal is the existing orphan path, not new logic** — a premise correction recorded against the
  plan, which framed CS-05's risk as prune logic to get right. Measured on a real consumer before
  building: of 170 tracked files, 169 still matched their recorded hash and 1 (an edited shim) did
  not, and `resolveOrphan` already reports every unmanaged file, deletes only under `--prune`, and
  only while `fileMatchesHash` holds.
- **`spell init` asks only when a user tier exists, and defaults to No.** The field is committed and
  inherited by every clone, so a shared repository must not opt out because one contributor's machine
  happened to have a tier. Scripted installs never ask and never opt in; the retrofit is a silent
  `"repo"` rather than a `MANIFEST_RETROFITS` question, which would have asked every repository on
  every machine about a store most do not have.
- **`checkSpellScope` is the one BLOCKING user-tier check**, and only in a repository that opted in:
  with no store such a repository has no spells in any client, which is the "silently unreachable"
  state this decision exists to prevent. It verifies rather than assumes — counts the store's spells
  and probes a named one. CS-04's `checkUserTier` stays advisory; the two ask different questions.
- **The sharpest argument for this decision turned out not to be clutter.** While a repository and the
  user tier both own a spell's name, which copy a client runs is not predictable from the vendor
  documentation: in the session that designed this epic, `/spell-full-cycle` resolved through the user
  tier's absolute include while `/spell-open-session` resolved through the project copy, minutes
  apart (`docs/research/skill-discovery-smoke-tests.md`, "CS-05"). One owner per name removes the
  question rather than answering it.
- **Dropped from the epic, on the record:** the plan's sketch called for a pointer line in the marker
  blocks. Checked against the tree, the only marker sections Arcane writes (`AGENTS.md`, `CLAUDE.md`,
  `copilot-instructions.md`) carry the agent roster, not spell routing — there is no spell-routing
  block for a pointer to live in, and agent delivery at the user tier is CS-06's subject.

---

## ARC-046 — Restore-Based Spell Delivery: No-Go for Now, Mechanism Retained

**Date:** 2026-09-10
**Status:** Accepted (2026-09-11, decided by the operator; drafted by CS-08 of the Codex Support
program; decision recorded at
[docs/plans/codex-support/OPERATOR-QUEUE.md Q-006](docs/plans/codex-support/OPERATOR-QUEUE.md#q-006--accept-revise-or-reject-arc-046-restore-based-delivery-no-go))

> **Accepted as drafted.** The duplication that raised this question in the first place was solved
> another way while this ADR sat open, and measured: two repositories in one VS Code workspace went
> from three entries per spell and per agent to exactly one, once both took their spells from the
> user tier ([ARC-045](#arc-045--one-spell-source-thin-client-shims-and-a-user-level-install-tier),
> [ARC-047](#arc-047--agents-are-roster-rendered-not-registry-distributed-and-get-a-user-tier), and
> `docs/research/skill-discovery-smoke-tests.md`, "AC5 measured"). The reason to accept is therefore
> stronger than when this was written: the problem is not merely answerable another way, it has been
> answered.
**Related:** [ARC-045](#arc-045--one-spell-source-thin-client-shims-and-a-user-level-install-tier)
(the canonical source and the user tier this decision is evaluated against; its rejected-alternatives
list deliberately left this question open), [ARC-038](#arc-038--content-preserving-updates-and-vendor-neutral-governance-content)
(the hash record and three-way merge that protect committed files and cannot protect ignored ones),
[ARC-027](#arc-027--registry-driven-self-host-parity-guard) (the symlink rejection this decision
reaffirms, now with a second reason), [ARC-019](#arc-019--repository-document-ownership-and-path-model)
(governance was never a candidate for restoration)
**Sources:** [docs/research/restore-based-delivery.md](docs/research/restore-based-delivery.md) (the
prototype and its eight findings), [docs/plans/become-current/OPERATOR-QUEUE.md Q-010](docs/plans/become-current/OPERATOR-QUEUE.md#q-010--decide-whether-to-pursue-a-package-referenced-distribution-model)
(the parked question this closes), [docs/research/delivery-channels-smoke-tests.md](docs/research/delivery-channels-smoke-tests.md)
(BC-28), IDEAS.md's 2026-08-21 `#distribution` entry (I13)

**Context:**

During the Codex Support planning conversation the operator asked whether, once every spell has one
canonical file and three generated shims, those files should stop being committed in consumer
repositories and be restored from the declared `arcane-cli` dependency instead — gitignored,
materialized on install, never diffed — the way `node_modules` content is. Become Current had parked
the adjacent question (Q-010: a package-*referenced* folder, symlinked or junctioned rather than
copied) after BC-28's two smoke tests. CS-08 was scoped as a research spike because the answer depends
on a customization-overlay design that did not exist, and it ran after CS-03 (the canonical folder)
and CS-04 (the user tier) so the question could be asked of the real tree. The spike built the model
with the shipped CLI rather than reasoning about it: a `lite` consumer with its four spell folders
gitignored, a fresh clone, today's `spell update`, an edit, a second clone, and a live `codex exec`.

**Decision:**

1. **Arcane does not open a program to make spell delivery content restorable and gitignored.**
   Consumer repositories keep committing the canonical spells and the generated shims, exactly as
   ARC-045 ships them. This is a no-go *for now*, recorded with what would reopen it (open questions
   below), not a permanent rejection of the idea.
2. **The package-referenced variant — a package-resident spell folder reached through a symlink or
   junction — is rejected outright**, closing Q-010's mechanism question. ARC-027's constraint stands
   (this maintainer's own environment runs `core.symlinks=false`, and the copier's traversal guard
   refuses links by design), and the VS Code setting whose junction-following BC-28 observed
   (`chat.promptFilesLocations`) is now deprecated by VS Code itself — "This setting and the Local
   agent will be removed in a future release" (AI settings reference, fetched 2026-09-09).
3. **The mechanism a future restore model would need stays exactly where it is.** `spell update`'s
   same-version restore of missing tracked files (CS-03), the manifest's per-file hash record
   (ARC-038) and its `scope` field (CS-04) are not to be removed or specialized away; a later "go"
   builds on them rather than re-creating them.
4. **Any future adoption starts from a customization-overlay design, not from the restore step.**
   The gate for reopening this decision is a design in which an operator's edit to a restorable file
   survives a fresh clone — because the edit lives in something git commits — together with a
   restore trigger that works in a repository with no `package.json` (the docs and governance-only
   profiles). A "go" is a new program (PLAN.md's own rule); it is never folded into Codex Support.

**Reasoning:**

- **The restore step is already solved, so building it would prove nothing.** On a fresh clone of a
  consumer whose spell folders were gitignored, one `spell update` at the same version restored all
  160 delivery files (`Already at v1.1.1, but 160 tracked files are missing — restoring.`), and Codex
  listed the restored, ignored skills as available — discovery is a directory scan that never
  consults git. If the mechanism were the question, the answer would be yes; it is not the question.
- **The crux is edits, and the prototype showed exactly how they are lost.** An edit appended to a
  restored spell was invisible to `git status`, left nothing to commit, and was absent from a second
  fresh clone, which restored the vendor file. The only trace was the recorded hash in that one
  clone's own manifest — the record ARC-038 uses to *detect* an edit, on a file no other checkout
  has. This is the silent-data-loss class the program's PRD (R5) exists to forbid; the shipped model
  protects edits precisely because the files are committed.
- **The motivation has been answered by other means.** The question arose from 41 full prompt bodies
  duplicated in two formats per repository. After ARC-045 a repository carries 41 canonical files and
  123 three-line shims; after CS-04 a machine has one copy at `~/.arcane`; after CS-05 a repository
  can carry none. What a restore model would still remove is the canonical folder in repositories
  that keep the repo tier — the one file class operators customize (the customized-shim remedy tells
  them to put their edits there).
- **Restoring only the shims (the intermediate option) is nearly pointless and not free.** It removes
  123 tiny generated files from git and, in exchange, needs a restore trigger in repositories without
  npm, and inherits a dependency's supply-chain trust into `.agents/skills/` and `.claude/commands/`
  — the same exposure BC-28 flagged for `node_modules` traversal — where committed files at least
  pass through code review.

**Consequences:**

- Nothing changes in `spell init`, `spell update`, the registry or the parity guards. This decision
  costs no code and removes no capability.
- Q-010 in Become Current's operator queue is closed by reference to this ADR once accepted; the
  channel scan it also wanted (MCP prompts, Claude Code plugin marketplaces, Microsoft APM) remains
  out of scope and unevaluated, as Q-010 itself already disclosed.
- One incidental finding is filed separately: on a `core.autocrlf=true` checkout, a restoring
  `spell update` rewrites the manifest with LF and the next `spell update` refuses on the resulting
  line-ending-only difference (`TODO.md`, "refuses on a line-ending-only modification of a file it
  just wrote"). Unrelated to the restore question; found by running it.

**Rejected alternatives:**

- **Go now — open the program.** Rejected: the design work it would start with (the overlay) has no
  requirement behind it any more, since the duplication is handled by the user tier and the opt-out,
  and the prototype's data-loss demonstration is exactly the failure mode the current model was
  built to prevent.
- **Restore the shims only, keep the canonical folder committed** (PLAN.md's option b). Rejected as
  not worth a program: three-line generated files, 123 per repository, in exchange for a trigger
  problem and a trust problem.
- **Restore the canonical folder as well** (option c). Rejected: moves the customization problem
  onto the one file class operators edit; requires the overlay design as a precondition.
- **Symlink or junction the package-resident folder into place** (Q-010's mechanism). Rejected
  outright, decision 2.
- **Decide nothing and leave Q-010 parked.** Rejected: the program's Definition of Done requires an
  explicit go/no-go (AC9), and a parked question re-argues itself every time distribution comes up.

**Open questions (what would reopen decision 1):**

- A customization-overlay design in which an edit to a restorable file lives in committed content —
  the canonical spell itself if canonical stays committed, or a committed overlay re-applied after
  restore — and is proven to survive a fresh clone.
- A restore trigger for repositories without an npm lifecycle (a hook Arcane installs, or a
  `spell doctor` finding that names the command), so the docs and governance-only profiles are not
  second-class.
- A cost the committed model still imposes after CS-05 ships that the user tier and the opt-out do
  not remove — none is known today.

## ARC-047 — Agents Are Roster-Rendered, Not Registry-Distributed, and Get a User Tier

**Date:** 2026-09-11
**Status:** Accepted **with one revision**, 2026-09-11 (drafted by CS-06 of the Codex Support program;
operator decision recorded at
[docs/plans/codex-support/OPERATOR-QUEUE.md Q-009](docs/plans/codex-support/OPERATOR-QUEUE.md#q-009--accept-revise-or-reject-arc-047-agents-are-roster-rendered-and-get-a-user-tier))

> **Revision, same day.** Decisions 3 and 4 as originally drafted put the user tier's agent files in
> `~/.copilot/agents` specifically to keep Claude Code out of scope. The operator asked for Claude
> Code subagents, which forced the question the original draft had deferred: the two home locations
> sit in one discovery table with no deduplication, so *adding* `~/.claude/agents` beside
> `~/.copilot/agents` would list every persona twice in VS Code — the duplication this whole program
> exists to remove. Moving rather than adding is the only arrangement that serves both clients with
> one entry each, and it carries a second consequence the operator decided explicitly: a subagent's
> `description` is what Claude Code reads to decide whether to route work to it unasked. Decisions 3
> and 4 below are the amended text; decision 11 records the delegation call.
**Supersedes:** [ARC-002](#arc-002--distribute-vs-code-agent-mode-files-via-spell-init)
**Related:** [ARC-045](#arc-045--one-spell-source-thin-client-shims-and-a-user-level-install-tier),
[ARC-012](#arc-012--generated-distributable-artifacts-require-a-parity-guard),
[ARC-038](#arc-038--content-preserving-updates-and-vendor-neutral-governance-content)

**Context:**

Two questions, one subject, and the first of them has been unanswered on the record for months.

**Why agent files stopped shipping through the registry.** ARC-002 decided in 2026-05-14 to register
an `agent-files` component listing twelve fixed `.agent.md` paths and install them from every profile
except `governance-only`. It is still marked `Accepted`. It describes the opposite of what ships: no
such component exists, and `src/modules/registry.ts` carries a four-line comment saying it was retired
because installing a fixed-name set "shipped stale names and collided with the generated output".
That comment is the entire record. There is no superseding ADR, no CHANGELOG entry, and no commit
message, because this repository's public history begins at `0.14.0`, after the change. An operator
asked why agents are delivered differently from spells and the honest answer was that nobody wrote it
down.

The reasoning holds up, and it is structural rather than incidental. A `.agent.md` file's filename and
its contents are both chosen per repository: `applyNamingStrategy` resolves each role through the
roster's `naming_strategy` (`arcanos`, `generic`, `random`, `custom`), and `syncAgents` slugs the
resulting display name into the filename. A registry component declares fixed paths, so it
structurally cannot deliver a file whose name the consumer picks. Spells are the opposite case: one
canonical body, byte-identical in every install, which is exactly why they ship through the registry
and agents cannot. ARC-012's alternatives section separately rejected rendering agent files on the
consumer at install time, because that moves the render logic and the persona YAML into every install
and changes the distribution contract.

**Why agents now need a tier of their own.** ARC-045 gave spells a user tier and a repository opt-out.
An operator's two-folder VS Code workspace then showed each of the twelve Arcanos twice, one per
folder, while agent *skills* in the same workspace collapsed to a single entry
(`docs/research/skill-discovery-smoke-tests.md`, 2026-09-11). Custom agent files are per-folder and do
not deduplicate. Nothing in the spell work touched them, because `spell update` does not manage agent
files at all.

**Decision:**

1. **Agent files are roster-rendered, never registry-distributed.** ARC-002 decision 2 and 3 are
   reversed: there is no `agent-files` component and there will not be one. `spell agents init` and
   `spell agents sync` render `.github/agents/<slug>.agent.md` from the roster and the role
   definitions; `spell init` and `spell update` do not deliver them, which is why an upgrade never
   changes them.
2. **The user tier stores the roster, exactly as a repository does.** `spell agents init|sync|list
   --user` operate on `~/.arcane` — `agents.yaml` and `agents/<role>.yaml` at the store root, because
   the store already plays the role a repository's `.arcane/` layer plays, which is why its spells sit
   at `~/.arcane/spells/<id>.md` rather than a directory deeper.
3. **The home fan-out target is `~/.claude/agents/<slug>.md`, and only that.** VS Code resolves four
   custom-agent locations — `.github/agents` and `.claude/agents` in a workspace, `~/.copilot/agents`
   and `~/.claude/agents` in the home directory. `~/.claude/agents` is the one read by **both**
   clients: VS Code resolves it as the `claude-personal` row of that table, and Claude Code reads it
   as its own user-scope subagent directory. One file therefore serves both. Writing to both home
   locations is rejected outright, and this is the load-bearing part: the four rows sit in one table
   with no deduplication, so a file in each is two picker entries, not one file found twice. A plain
   `.md` suffix, not `.agent.md` — inside an `agents` directory under `.claude`, VS Code registers
   every `.md` as an agent and Claude Code expects `.md` for a subagent.
4. **The user-tier file is the repository-tier one with a different `description`, and nothing else.**
   Same renderer for the body, same slug. Only that one field differs, for the reason in decision 11.
   The pre-amendment location stays recognized as this client's own so an upgrade prunes the old
   copies rather than stranding them — an unrecognized recorded path is treated as another command's
   and would be left in place forever.
5. **The fan-out is hash-recorded in the store manifest and reconciled under ARC-038's rule.** An
   agent file whose content no longer matches what Arcane wrote is the operator's: never overwritten,
   never deleted, named instead. `spell uninstall --user` removes exactly what the record lists. The
   reconcile is scoped per client, so `spell update --user` and `spell agents sync --user` share one
   record without either erasing the other's entries.
6. **A repository with `spell_scope: "user"` receives no `.github/agents` files and keeps its roster
   tables.** The picker does not deduplicate, so a tier beside a repository's own agent files makes
   the list longer rather than shorter — the opt-out is the mechanism that produces one set, not a
   convenience on top of one. The marker-merged roster tables in `CLAUDE.md`, `AGENTS.md` and
   `.github/copilot-instructions.md` stay: repository continuity content, not a client discovery
   surface (ARC-045 decision 5).
7. **Agent files left over from before an opt-out are reported, never deleted.** No component tracks
   them, so no recorded hash exists to prove one untouched, and inventing one to justify a delete is
   more surface than the problem deserves. `spell agents sync` names them with the `git rm` line that
   removes them.
8. **`spell agents --user` requires the store `spell init --user` creates.** There is deliberately no
   second, agents-only store shape: one store, one manifest, one fan-out record.
9. **The blocking `spell doctor` check extends to agents only where agents are expected.** An opted-out
   repository that has its own roster and finds none in the tier fails with the remedy; one that has
   never run `spell agents init` expects nothing and passes.
10. **No new manifest field.** `spell_scope` governs both, per ARC-045 decision 6.
11. **The subagent description gates automatic delegation rather than inviting it.** Claude Code reads
    a subagent's `description` to decide whether to hand work to it without being asked. Twelve
    personas installed once per machine are visible in every project on that machine, including ones
    with nothing to do with Arcane, so each description ends "use only when explicitly asked for
    *name* by name; do not delegate to this persona automatically." VS Code shows the same string as
    the picker's subtitle, where it reads as a label. **This is one line per role to reverse** if the
    operator later wants automatic routing.
12. **A repository that opted in and has no roster of its own uses the tier's.** ARC-045 decision 6
    said the user roster is authoritative for visible agents once a repository opts in. CS-06 shipped
    the half that removes the repository's agent files and not the half that falls back for the roster
    tables, so such a repository got no tables at all and `spell agents sync` refused outright. The
    repository's own roster still wins whenever it has one, and the tier's definition files travel
    with the tier's roster so a customized role in the store is not silently replaced by the vendor
    default.

**Consequences:**

- An operator who opts a repository into the user tier and runs `spell agents sync --user` once sees
  one set of agent modes per machine instead of one set per open folder.
- Repositories that do not opt out are unchanged, and gain a second set of entries if the tier is also
  populated — the same trade the spell tier already makes, with the same remedy.
- OpenClaw output is untouched; it has always written to `~/.openclaw` and has no per-folder problem.
- **Verified 2026-09-11, after drafting.** This ADR originally recorded, as an inference rather than
  a measurement, that VS Code resolves the home agent rows without opting into Agent Host. The
  operator then counted a two-folder workspace (`OPERATOR-QUEUE.md` Q-010): with none of the relevant
  settings set, each persona appeared exactly once, from the home directory. The inference is now an
  observation and the one-string fallback this paragraph used to name is not needed.
- **Claude Code's side of decision 3 rests on documentation, not on a build.** The VS Code half was
  read out of the shipped bundle's own discovery table; that `~/.claude/agents/<name>.md` is a
  user-scope subagent comes from Anthropic's published documentation. An operator look in Claude Code
  is the check that closes it, and it is queued rather than assumed.
- ARC-002 is superseded in full. Its context section remains useful history: the `[object Object]`
  serialization bug it describes is the same class ARC-012's parity guard now prevents.

**Amendment (2026-12-21), for the operator to accept with the change that carries it:** the
repository tier's agent files are now hash-recorded and reconciled under ARC-038's rule, as decision
5 already does for the user tier. `.arcane.json` gains `agentFiles` (path to SHA-256). `spell agents
init|sync` write a file that is absent, identical, or still as recorded, and leave every other one in
place and name it; this ends the unconditional overwrite that destroyed a project's own file at the
same name. For an install made before the record, a file still in the rendered format is treated as
Arcane's once, then recorded; a first roster adopts only identical files. It does not extend to the
OpenClaw workspaces, which several repositories share, or change decision 7: leftovers after an
opt-out are still only reported.

**Amendment (2026-12-21, uninstall), for the operator to accept with the change that carries it:**
`spell uninstall` removes repository agent files one by one, never the `.github/agents` directory
with whatever is in it. A file goes when it still matches its recorded hash or is identical to what
the roster renders now; everything else is kept and named. The rendered format is not proof here, as
it is for sync on an install with no record: sync rewrites a file, while this deletes it, and an edit
made inside the format would be lost. The price is that such an install can keep files Arcane wrote.

**Correction (2026-12-21), for the operator to accept with the change that carries it:** the first
amendment above treated an unrecorded file "still in the rendered format" as Arcane's. That was a
guess, and it replaced an edit made inside such a file without saying so. An unrecorded file is now
Arcane's only when it is byte for byte (line endings aside) what the bundled definition renders, on
a first roster or a later one. All releases through 1.32.2 render the same stock files, so older
installs keep regenerating. The cost is a file rendered from a customized definition with no record:
it is kept and named once that definition changes again, until the operator removes it. So is the
ready-made `mercurio.agent.md` that releases through 0.22.3 copied in, whose last rule reads
`[object Object]`, where no later `spell agents sync` has replaced it. This also ends the difference
the uninstall amendment describes: the rendered format is no longer proof for sync either.

**Amendment (2026-12-21), the operator's choice of three options offered:** the OpenClaw workspace
files follow the same rule. `spell agents init|sync` write `IDENTITY.md`, `SOUL.md` and `TOOLS.md`
where they are absent, identical, still as recorded, or an unedited render of a bundled or current
definition under the roster's name or one Arcane itself gives the role; every other one, a renamed
heading included, stays and is named. The record is
`.arcane-agent-files.json` at the workspace root and not `.arcane.json`, because several repositories
share the workspaces. A workspace that holds someone else's persona file and none still as
Arcane wrote it gets none of the three, so an agent is never half renamed. Rejected: backing a file up and then replacing
it, which changes a running agent's behaviour unasked; and also replacing OpenClaw's untouched
starter files, which needs copies of templates that would go stale. Consequence: where OpenClaw has
already set up its main workspace, the orchestrator persona is not written there until those files
are moved or deleted.

---

## ARC-048 — An Absent `spell_scope` Means `repo`, Permanently; New Repositories May Be Pre-Selected

**Date:** 2026-09-11
**Status:** Accepted (2026-09-11, decided by the operator via
[docs/plans/codex-support/OPERATOR-QUEUE.md Q-008](docs/plans/codex-support/OPERATOR-QUEUE.md#q-008--decide-whether-spell_scope-keeps-repo-as-its-default))
**Related:** [ARC-045](#arc-045--one-spell-source-thin-client-shims-and-a-user-level-install-tier),
[ARC-047](#arc-047--agents-are-roster-rendered-not-registry-distributed-and-get-a-user-tier)

**Context:**

Having installed the user tier and watched it work in three clients, the operator asked whether it
should become the default — a repository takes its spells from `~/.arcane` unless it opts back in.
The research is in `docs/research/default-spell-scope.md`.

The question conflates two changes that look alike and are not. **Flipping the default** is
retroactive: the field shipped days ago, so effectively no repository sets it, and "the default" is
not a preference for new installs but the live setting of every repository that already exists.
**Pre-selecting an answer** is prospective: it changes which option is highlighted for someone who is
being asked and can decline.

Three findings decide the first half, two of them verified in this repository rather than argued:

1. `effectiveSpellScope` resolves an absent field to `repo`, and the chain from a merged version bump
   to npm is fully automatic — there is no point between "the default changed" and "every consumer
   picks it up" at which a person looks.
2. The failure in a home-less environment is silent rather than loud. A CI runner, a cloud client, a
   second machine and a collaborator's clone all have the repository and none has the store. The
   Spell Routing block in `CLAUDE.md` and `AGENTS.md` keeps naming spells the client cannot resolve,
   so an agent improvises the workflow instead of failing. **Inference, not measurement.**
3. **Verified by grep across `.github/workflows/*.yml`, the `package.json` scripts and all 41
   canonical spells:** no workflow, no git hook and no spell runs `spell doctor`. `checkSpellScope`,
   the one blocking check for a missing tier, fires when a human types the command — which is not
   when the failure happens.

**Decision:**

1. **An absent `spell_scope` means `"repo"`. Permanently.** This is not a default awaiting review; it
   is the contract for every repository that predates the field and every one that never answers the
   question. Nothing reads a machine's preference to decide what an existing manifest means.
2. **A machine may state a preference, and it pre-selects for NEW repositories only.**
   `default_spell_scope` in the store's own manifest (`~/.arcane/.arcane.json`) sets which answer
   `spell init` highlights for its scope question. Set with
   `spell update --user --default-scope repo|user`. Read at `init` time only, so no existing
   repository's manifest is ever rewritten by setting it.
3. **The question is still asked.** A preference changes the highlighted answer, never the outcome,
   and never suppresses the prompt. An operator who answers against their own preference gets what
   they answered.
4. **Anything unreadable resolves to `repo`** — absent store, unreadable store, unrecognized value. A
   preference that cannot be read is not a reason to change what someone is offered.
5. **The opt-out is made loud before it is made easy.** `spell update` in a repository whose
   `spell_scope` is `"user"` checks that the store exists and warns, naming the store path and both
   remedies, when it does not. This is the gate the research put on decision 2: `spell doctor`
   already fails on this and nothing runs `spell doctor`, so the check moved to a command people
   actually run.
6. **Shared, CI-visible and cloud-opened repositories stay `repo` as doctrine, not detection.** A
   repository cannot reliably tell whether someone will open it in a cloud client tomorrow.

**Consequences:**

- The operator stops re-answering the same question in every new repository, which was the real
  request, without a single existing repository changing behavior.
- A repository cloned onto a machine with no store now says so during `spell update` rather than
  silently under-serving the agent. That is a new warning on an existing command, not a new failure.
- Rejected: flipping the default outright. It is reversible only by editing every affected
  repository, and the release chain gives no one a chance to notice first. If it is ever revisited,
  it is a program whose first epic is the home-less-environment story, not a patch.
- Rejected: inferring the preference from machine state (a store exists, therefore prefer it).
  Presence of a store says nothing about whether the *next* repository should depend on it.

---

## ARC-049 — Enforcing a Recorded Push Policy After Init

**Date:** 2026-09-27
**Status:** Accepted (2026-09-27, under the operator's pre-authorization in session: accepted as drafted provided it implements PRD decision D-01 without material deviation — [docs/plans/upstream-intake-2026-09/OPERATOR-QUEUE.md Q-003](docs/plans/upstream-intake-2026-09/OPERATOR-QUEUE.md#q-003--accept-revise-or-reject-the-up-01-adrs). The operator can still revise it before merging UP-01.)
**Amends:** [ARC-034](#arc-034--push-safety-for-sensitive-repositories) decisions 4 and 7
**Intake:** [#280](https://github.com/codemagicianhq/arcane/issues/280)
**Design:** [features/upstream-intake-2026-09/PRD.md](features/upstream-intake-2026-09/PRD.md) decision D-01

**Context:**

#280 reported that `push_policy` is "collected but consumed nowhere". That is half right, verified
against source on 2026-09-27. The CLI does read it: `init.ts` installs controls, `doctor.ts`'s
`checkPushPolicy` verifies them, and `unblock-push.ts` and `uninstall.ts` honour them. No spell and
no governance document reads it. `universal-agent-rules.md` cites "the push-safety controls in
`git-conventions.md`", a section that does not exist.

The part the issue did not report is worse. ARC-034 decision 7 has the `spell update` retrofit record
the operator's answer without installing anything; `src/modules/hub.ts` says so ("unlike init, the
retrofit does not install the hook"). Decision 7 relied on `spell doctor` to report the gap, and
`update.ts` itself records that "nothing runs `spell doctor`". Nothing else closes the gap either:
**no command other than `init` installs the controls**, and `spell init` on an initialized repository
stops at "Already initialized". A repository whose operator answered "block pushes" during
`spell update` is therefore recorded as `blocked`, is not blocked, is never told, and has no command
that would block it short of uninstalling and re-running `init`.

**Decision:**

1. **`spell block-push` enforces `blocked`.** It installs exactly the controls `spell init` installs
   for `push_policy: "blocked"`: the pre-push hook and the sentinel push URL on every remote
   (ARC-034 decision 2). It applies the same refusals, so it refuses rather than clobbers a
   `core.hooksPath` owned by another hook manager (decision 3), and it refuses when a push URL is
   configured outside the repository. It is idempotent: on a repository already enforcing `blocked`
   it reports that and changes nothing. It needs no interactive terminal, because it can only
   tighten. It prints the way back out (`spell unblock-push`, from a terminal).
2. **The retrofit still installs nothing mid-update (decision 7 stands), but it says so.** When
   `spell update`'s retrofit records `blocked`, it prints a required-action notice: the policy is
   recorded but not enforced, run `spell block-push`. When it records `guarded`, the notice says what
   `guarded` does (reported by `spell doctor`, honoured by push-performing spells) and that there is
   nothing to install.
3. **`spell doctor`'s "declared but not enforced" finding names `spell block-push`** as its remedy.
4. **`guarded` becomes visible where pushes happen.** Every spell that pushes
   (`spell-commit-work`, `spell-create-pull-request`, `spell-ship`, `spell-sync-pull-request`,
   `spell-close-session`, `spell-address-review`) reads `push_policy` before pushing. The list first
   omitted `spell-address-review`; UP-02's adversarial review found it pushing without the check, and
   it was added before this ADR merged:
   - under `guarded`, it states the policy and asks the operator before the push;
   - under `blocked`, it does not attempt the push, says why, and names `spell unblock-push`.
5. **`git-conventions.md` gains the "Push safety" section** `universal-agent-rules.md` already
   points at: the three policies, the commands that set and enforce them, and which spells read them.
6. **Unchanged: loosening stays interactive-only** (decision 6). No flag, no spell and no
   non-interactive path may move a repository from `blocked` or `guarded` toward `open`.

**Interpretations made while drafting, flagged for the operator (not treated as deviations):**

- D-01 said `spell block-push` "installs exactly what `init` installs for `blocked`/`guarded`". For
  `guarded`, `init` installs nothing, so the command's only meaningful target is `blocked`. Run on a
  repository recorded as `open` or `guarded`, it records `blocked` and installs the controls. That is
  a tightening done by explicit command, which D-02 already permits.
- "Asks before pushing" under `guarded` has no operator to ask in an autonomous run. There the spell
  does not push; it reports the pending push as needing the operator. This fails closed, the same way
  the commit-authority rules already downgrade.

**Consequences:**

- A recorded `blocked` becomes enforceable in one command, and the operator learns at the moment of
  answering that it is not yet in force.
- Autonomous loops in a `guarded` repository will stop at every push. That is the point of
  `guarded`, and it is why the notice explains it.

**Rejected alternatives:**

- **Install controls during the retrofit.** This reverses decision 7 and mutates git configuration in
  the middle of an update the operator started for another reason.
- **A notice alone.** It would point at a remedy that does not exist.

**Naming impact:** `block-push` cleared with `spell-scry` on 2026-09-27. Verdict: **pass**.
- Inward: the only hits are this program's own planning documents.
- Outward: there is no existing `block-push` command.
- Adjacent terms, not collisions:
  - GitHub's secret-scanning "push protection", which also blocks pushes;
  - GitHub's per-repository "push policy" setting, which limits branch and tag updates per push.
- Sources: GitHub Docs, "Push protection" and "Managing the push policy for your repository";
  git-scm, `git-push`.

---

## ARC-050 — Decision-Number Allocation Across Parallel Sessions

**Date:** 2026-09-27
**Status:** Accepted (2026-09-27, under the operator's pre-authorization in session: accepted as drafted provided it implements PRD decision D-04 without material deviation — [docs/plans/upstream-intake-2026-09/OPERATOR-QUEUE.md Q-003](docs/plans/upstream-intake-2026-09/OPERATOR-QUEUE.md#q-003--accept-revise-or-reject-the-up-01-adrs). The operator can still revise it before merging UP-01.)
**Related:** [ARC-028](#arc-028--concurrency-and-isolation-model-for-parallel-work) (R4: shared sequences serialize "until re-derivation tooling … exists" — this is that tooling for decision numbers)
**Intake:** [#264](https://github.com/codemagicianhq/arcane/issues/264)
**Design:** [features/upstream-intake-2026-09/PRD.md](features/upstream-intake-2026-09/PRD.md) decision D-04

**Context:**

Decision records are numbered sequentially by whoever writes next.
- `spell-close-session` step 3 says "Use the next sequential ADR number".
- `decision-documentation-standard.md` says "Never renumber existing entries".
- Nothing allocates, so two sessions on separate branches both take the next free number.
- The collision surfaces at merge, or never, and cross-references point at the wrong decision.

ARC-028 R4 already names this class ("shared sequences") and names re-derivation as the missing
tooling. `spell-full-cycle` already ships the pattern for database migrations: it re-derives the
sequence number from a fresh pull immediately before writing the file.

**Decision:**

1. **Fetch, then take the maximum.** Before allocating a decision ID, any spell that allocates one
   fetches the trunk, when a usable remote exists (the same classification `spell-open-session`'s
   Mutation Guard uses). It then allocates `max(highest ID on the local branch, highest ID on the
   remote trunk) + 1`.
2. **Local-only repositories allocate from the local maximum and say so** in the spell's output, so
   the number is visibly unchecked against any other branch.
3. **No reservation markers.** A committed "reserved" marker is itself an edit to the same shared
   sequence, so it collides the same way.
4. **A duplicate-ID check runs in an existing CI-run gate** in this repository and fails when two
   decision headings share a number. It includes a negative fixture. The check matches the heading
   pattern, not this repository's `ARC` prefix, so it stays reusable.
5. **A program that drafts several decisions allocates them once**, at the start of the wave that
   needs them, from the fetched trunk.

**Consequences:**

- Collisions between sessions that fetched in time disappear, and the rare remaining race (two
  fetches before either push) is caught by CI instead of by a reader months later.
- `decision-documentation-standard.md`'s "Never renumber existing entries" is unchanged and applies
  to merged entries: when CI catches a collision, the branch that has not merged yet renumbers its
  own entry.

**Rejected alternatives:**

- **Reservation marker** (see decision 3).
- **A central allocator service:** new infrastructure for a markdown file.

---

## ARC-051 — Placeholder Taxonomy for Governance Documents

**Date:** 2026-09-27
**Status:** Accepted (2026-09-27, under the operator's pre-authorization in session: accepted as drafted provided it implements PRD decision D-05 without material deviation — [docs/plans/upstream-intake-2026-09/OPERATOR-QUEUE.md Q-003](docs/plans/upstream-intake-2026-09/OPERATOR-QUEUE.md#q-003--accept-revise-or-reject-the-up-01-adrs). The operator can still revise it before merging UP-01.)
**Intake:** [#277](https://github.com/codemagicianhq/arcane/issues/277)
**Design:** [features/upstream-intake-2026-09/PRD.md](features/upstream-intake-2026-09/PRD.md) decision D-05

**Context:**

#277 asked for a check that flags `{PLACEHOLDER}` tokens left in governance documents marked
`status: active`. A scan of `src/assets/.arcane/governance/` on 2026-09-27 found about 40 such
tokens in 12 active documents. They are mostly **intended**:
- `spell-authoring-standards.md` makes `{UPPER_SNAKE}` the convention for org-specific values that
  an agent resolves at use time from `.arcane.json` or PRD frontmatter;
- nothing substitutes them at install.

A few documents are different: they describe themselves as templates the operator fills in by hand
(`agent-approved-paths.md`: "This is a **template**. Fill in your own …"; `naming-conventions.md`).
A check that flags every token would fail every consumer on its first run. A check that flags none
leaves the gap the issue describes.

**Decision:**

1. **Two kinds of placeholder.**
   - *Runtime-resolved* tokens are resolved by an agent when the document is used. They are legal in
     `status: active` documents.
   - *Fill-in* slots must be replaced by the operator.
2. **The runtime-resolved tokens are enumerated once**, in `spell-authoring-standards.md`. Any token
   not in that list is "unknown".
3. **Documents meant to be filled in by hand carry `status: template`,** and the check skips them.
4. **`spell doctor` warns and never fails.** It names each unknown token in a `status: active`
   document, with its file, as a non-blocking finding; the exit code is unchanged.
5. **A fresh install of the version that ships this produces zero warnings.** The enumerated list
   and the re-statused templates must cover everything Arcane itself distributes.

**Consequences:**

- A typo'd or forgotten token in an active document becomes visible, and the documented runtime
  convention stays legal.
- Re-statusing the template documents changes frontmatter only, not content.

**Rejected alternatives:**

- **Flag every token:** it fails every consumer on day one.
- **Leave it undetected:** the reported gap stands.

---

## ARC-052 — `spell update` Installs the `requires` Prerequisites of Installed Components

**Date:** 2026-09-29
**Status:** Accepted — the operator accepted it in chat on 2026-09-29 (option 1: install the `requires` prerequisites only; never an `initOnly` component, never a newly available one). Recorded by the implementing agent from that stated acceptance.
**Related:** [ARC-045](#arc-045--one-spell-source-thin-client-shims-and-a-user-level-install-tier) (the same-version restore path in `update`)
**Intake:** [#293](https://github.com/codemagicianhq/arcane/issues/293)
**Design:** [features/upstream-intake-wave-2026-09-28/PRD.md](features/upstream-intake-wave-2026-09-28/PRD.md) requirement R-293a

**Context:**

`spell update` does not install a component the repository has not installed. Two places record this:
- the comment on `initOnly` in `src/commands/update.ts`: such a file's appearance "changes how Git treats the whole repository, so adding one mid-life is the operator's call, not a side effect of a version upgrade";
- decision D-09 of the prior upstream-intake program ([PRD](features/upstream-intake-2026-09/PRD.md)): `.gitattributes` reaches existing installs through the "newly available" report and is "never auto-installed (EF-17's reasoning)". D-09 is about that one component. The general position, that `update` installs nothing on its own, is the `initOnly` comment plus the report-only lists below; a search of this file found no earlier ADR that states it.

Since v1.7.0 `update` lists two things it does not install: components newly available in the profile, and `requires` prerequisites that an installed component cites but the manifest lacks (`findMissingRequires`, called from `src/commands/update.ts`). #293 asks `update` to install them, because older installs never catch up with a fresh `spell init` when each one costs a separate `spell add`.

The two lists differ in kind. A newly available component is a preference: nothing is broken without it. A `requires` entry is a governance document that a spell already installed here cites (for example `spells-build` in `src/modules/registry.ts` requires `external-verification-standards`, `web-discoverability-standards`, `mobile-release-standards` and `compliance-standards`), so the installed spell points at a file that is not there.

**Decision:**

1. **`spell update` installs the missing `requires` prerequisites of installed components, repository scope only.** Each one is copied, hash-tracked in the manifest like any other component file, and reported by name. This is the same scope in which `update` lists them today.
2. **It never installs an `initOnly` component, and never a newly available component.** The `initOnly` position above is unchanged. A prerequisite that is `initOnly` is listed with the `spell add` command, as today.
3. **`--dry-run` reports exactly the list an install would act on and writes nothing.** An install and its dry run must not differ in the set they name.
4. **Newly available components stay opt-in,** through the single accept-step and `--add-new` flag specified as R-293b in the PRD. That mechanism needs no decision here.
5. **The narrowing is recorded where the old position lives:** the `initOnly` comment in `update.ts` and any spell or governance text that says "update installs nothing on its own" say "except the `requires` prerequisites of installed components (ARC-052)".

**Consequences:**

- A repository installed before a spell gained a governance citation ends its next `spell update` with the cited document present, instead of a warning it may not read.
- `update` now creates files the operator did not name in that run. The report line for each is the operator's record of it, and the change is reviewable in `git diff` like every other update.
- Implementation risks to test: hash recording for the added files, and `--dry-run` parity with the real run. Both are named in the PRD's R-293a acceptance criteria.
- Nothing changes for `--user` installs, for `initOnly` components, or for components that are merely newly available.

**Rejected alternatives:**

- **Stay report-only and rely on the existing warning.** Keeps the recorded position unchanged, but leaves a spell broken until someone acts on a warning, which is the situation #293 reports.
- **Install `requires` and newly available components together behind one flag.** Turns a repair into a preference: an operator who wants the repair must also accept every component the profile has gained.

---

## ARC-053 — Branch Naming: One Rule per Actor, Written Once

**Date:** 2026-10-06
**Status:** Accepted — operator, 2026-10-10. Drafted by the implementing agent from the operator's calls in session on 2026-10-03 (keep both formats, decide by who creates the branch) and 2026-10-06 (no format repeated by hand, not even twice); implemented in 1.11.4.
**Related:** [ARC-009](#arc-009--session-naming-and-pr-lifecycle-reliability-policy) (the session-branch helper this rule keeps), [ARC-039](#arc-039--build-time-spell-compiler-generated-client-stubs-and-shared-prose-fragments) (the fragment mechanism this extends beyond spells), [ARC-028](#arc-028--concurrency-and-isolation-model-for-parallel-work) (worktrees and parallel subagents are the branches this rule now names), [ARC-023](#arc-023--normative-controls-require-inline-enforcement-contracts)
**Intake:** TODO.md ("MEDIUM: Claude Code worktree branches bypass Arcane's branch-naming standard"), operator report of 2026-09-02

**Context:**

- Three branch formats have shipped since 0.14.0, one per actor: humans `type/short-description`; interactive sessions `sessions/YYYY-MM-DD-<topic-slug>` (ARC-009); autonomous roster agents `{agent-slug}/type/short-description` (no decision record; its reason, ownership and collision avoidance, is in `agent-policies.md`).
- The format strings were restated by hand in nine shipped places (`git-conventions.md` twice, `agent-policies.md`, the agents template, `universal-agent-rules.md`, `agent-output.instructions.md`, `spell-open-session.md` four times, `spell-commit-work.md`, `spell-architect.md`, `spell-full-cycle.md`) and in no client instruction file.
- Claude Code's `EnterWorktree` and `Agent isolation: "worktree"` generate `claude/<adjective>-<surname>-<hash>` names when the session supplies none; 21 of this repository's 296 pull requests carried one. Nothing an assistant reads at session start told it to supply a name.
- The 2026-09-02 TODO proposed collapsing every agent-created branch into the session format. Checked on 2026-10-03: 0 of the 296 pull-request heads used the autonomous format, so it was never the source of a random name; collapsing it would retire a live, reasoned format to fix a problem it did not cause.

**Decision:**

1. **One rule, three actors, decided by who creates the branch.** A human; an interactive session, including every worktree it opens and every parallel subagent it spawns (which append `-<agent>`); an autonomous roster agent on a dispatched job. A tool-generated name is noncompliant everywhere and is renamed on sight.
2. **The rule is written in exactly one editable file**, the ARC-039 fragment `.arcane/spells/_fragments/branch-naming.md`. Every other appearance is generated: fragment spans in `git-conventions.md`, the Copilot instruction file and the spells, kept identical by `npm run fix:self-host-parity`; and the `## Branch Naming` section `spell agents sync` renders into `CLAUDE.md`, `AGENTS.md` and `.github/copilot-instructions.md`. A test fails when a format string appears anywhere else outside a generated span.
3. **The fragment axis covers every shipped Markdown file**, not only spells. A file hosts a fragment when a marker stands on a line of its own (`hostsFragmentSpan`); a marker quoted in prose, as the authoring standard does to explain the mechanism, is not a span.
4. **The rename procedure is its own fragment**, `branch-rename-gate`, holding no format: it acts only on the current worktree's branch, never on a branch an open pull request depends on, and `spell-open-session`'s Mutation Guard and `spell-create-pull-request`'s Step 0 run it.
5. **No CI check reads a pull request's head-branch name** (the operator's 2026-09-02 call stands). Enforcement labels: structured spell gate (ARC-023) for interactive sessions; explicitly advisory prose for autonomous agents.

**Consequences:**

- Changing a format is one file edit plus `npm run fix:self-host-parity` and `spell agents sync`. The copies cannot drift silently: the parity check runs in CI and the single-source test scans every shipped Markdown asset, every TypeScript source and the repository's own instruction files.
- Every client reads the rule at session start, so a worktree or a parallel agent gets its branch name from the session, not from the tool.
- The autonomous format is unchanged; roster agents keep ownership-prefixed branches.
- Rendered copies still exist on disk in several files, as compiled output does. The rule has one source, which is the property the operator asked for.

**Rejected alternatives:**

- **Collapse every agent-created branch into the session format** (the TODO's reading): retires a format with a recorded reason to fix a problem it never caused.
- **A reference-only instruction line** ("follow git-conventions.md"): the failure is exactly that an assistant does not open the governance file before creating a worktree; the rule has to be in front of it, so the instruction files carry the rendered rule.
- **A CI check on pull-request head names:** declined by the operator on 2026-09-02; the spells rename on sight instead.

---

## ARC-054 — Sign-In from the CLI: Standard OpenID Client, Keychain-First Storage, Split Session Token

**Date:** 2026-10-05
**Status:** Accepted — operator decisions in session on 2026-10-05 (the library, the flow, the storage rule, the file opt-in, `whoami`, and the split after the Windows measurement the same day); the PRD recording them was approved by the operator on 2026-10-05. Decisions 1 to 8 shipped in 1.11.4 and 1.11.5; decision 9 shipped in 1.12.0 (`CHANGELOG.md`, `## [1.12.0] - 2026-10-12`). Recorded on 2026-10-09; corrected on 2026-10-12.
**Related:** [PRD](features/spell-login/PRD.md), [architecture](features/spell-login/architecture.md), [manual acceptance guide and evidence record](features/spell-login/manual-acceptance-2026-10-07.md)
**Intake:** operator request, 2026-10-05 (sign-in for the CLI); `features/spell-login/PRD.md`

**Context:**

- Arcane is getting an account a person signs in to once, and the CLI is the first product that has to sign in to it; nothing in the CLI could. The CLI is MIT-licensed and must stay fully usable signed out.
- On 2026-10-05 a measurement found that Windows' credential store accepts at most 1,280 characters per secret through the chosen keyring library (stored as UTF-16 against a 2,560-byte limit), while a real refresh token from the development identity tenant is 1,468 characters.
- The identity tenant publishes its issuer under a different host from the one that serves its discovery document, so a client library's standard "issuer matches the document URL" check refuses it.
- Review of the first shipped callback (2026-10-06 and 2026-10-07) found that the browser could show the authorization code in its address bar, and that the page could claim success before the session was stored.

**Decision:**

1. **A standard OpenID client library: `openid-client`.** Certified, with the PKCE authorization-code and device-code flows and two small dependencies. The CLI is tied to the OpenID standard, not to one provider, so a change of identity provider stays a configuration change.
2. **Browser flow by default, device code on request.** Authorization code with PKCE, `state` and `nonce`, through a loopback redirect on `127.0.0.1` and a random free port. `spell login --device-code` serves machines with no browser. Without an interactive terminal, `spell login` refuses to start a browser flow and points at device code.
3. **The OS keychain is the only default storage.** Through `@napi-rs/keyring`, loaded on first use so signed-out commands never touch it. With no usable keychain, `spell login` refuses and stores nothing. A file is an explicit opt-in, `--insecure-storage`, which warns on every use: mode `0600` on POSIX; on Windows, access restricted to the current account, and the write refused when that restriction fails.
4. **The session secret is split across keychain entries, on every platform.** Chunks of at most 1,000 characters under a generation id; an index entry written last with the chunk count and a SHA-256 of the whole secret; the previous generation removed after the switch. A missing chunk or a checksum mismatch reads as signed out, never as a partial secret.
5. **What is stored and what is requested.** Stored: the refresh token, the account's `sub` and email, the environment, and the times the tokens were obtained and expire; never access or ID tokens. Requested: `openid`, `profile`, `email` and `offline_access`. The Arcane service API's read scope is added at the one extension point in `identity-config.ts` when that API's name can ship publicly.
6. **The configuration is built from the fetched discovery document**, not through the library's discovery helper, because of the issuer-host difference above. A test pins it.
7. **One variable selects the environment.** `ARCANE_ENVIRONMENT=dev` selects the development tenant; production is the default; any other value is an error. Tenant and client identifiers are public configuration, kept in one module.
8. **`spell whoami` and `spell logout` ship with `spell login`.** `whoami` prints the account, the environment and the expiry from the stored session, and `--verify` checks with the identity tenant; signed out, it exits 1. `logout` removes the session from every medium, says what it removed, succeeds when nothing was stored, and says that it signs out this machine only.
9. **Callback hardening (2026-10-08).** A validated callback redirects the browser to a fixed, query-free result route; a replayed callback is rejected; the result pages carry restrictive security headers; the listener closes once the result is served; success is reported only after the session is stored.

**Consequences:**

- Two production dependencies, `openid-client` and `@napi-rs/keyring`, pinned to exact versions; their release notes are reviewed before any bump.
- The keyring package ships prebuilt binaries for macOS, Windows (x64, ia32, arm64) and Linux. Linux needs a Secret Service; a headless Linux machine signs in by device code and, by explicit opt-in only, keeps the session in a file.
- `spell logout` is local: a stolen refresh token stays valid at the identity tenant until it expires. Server-side revocation, proxy support, `spell doctor` sign-in checks, `spell uninstall` offering logout, several accounts on one machine and unattended automation are open proposals in the PRD (R12 to R22).
- The PRD's decision 6 was amended on 2026-10-09 to match decision 5 here.

**Rejected alternatives:**

- **The identity provider's own client library.** It requires Node.js 20 or later, where the CLI supports 18 or later; its secure token cache pulls in native modules; and it ties the CLI to one provider.
- **A hand-written flow on `fetch`.** No dependencies, but PKCE, `state`, `nonce` and token validation are where mistakes hide.
- **Falling back to a file automatically when no keychain exists.** Quietly puts a long-lived credential on disk, which is what the keychain exists to prevent.
- **A keychain-held encryption key with the token in a file, or the platform's own encryption service through a native module.** Both add custom cryptography or native dependencies; splitting keeps the secret entirely inside the OS store.
- **Device code only.** Simpler, with no local port, but clumsier on a laptop; the browser flow is what people expect.

---

## ARC-055 — Sign-In Result Pages: Vendored Gate Pages, Inlined Art and Fonts, Hash-Only Policy

**Date:** 2026-10-12
**Status:** Accepted — operator, 2026-10-12, as drafted. Drafted by the implementing agent the same day, after the operator accepted the lit Gate design and its light sequences and asked for the CLI integration; implemented in 1.12.0 ([PR #360](https://github.com/codemagicianhq/arcane/pull/360)).
**Related:** [ARC-042](#arc-042--show-report-compiled-template-distribution-model-and-program-decisions) (the compiled-template model this follows, and decision 6, which this departs from for these pages), [ARC-054](#arc-054--sign-in-from-the-cli-standard-openid-client-keychain-first-storage-split-session-token) (decision 9: the query-free result route and security headers this builds on), [PRD](features/spell-login/PRD.md) (R8a, AC8)
**Intake:** operator request, 2026-10-12; arcane-ui's sign-in callback template, whose release dependency is a CLI policy that allows `img-src data:` and `font-src data:`

**Context:**

- Since 1.11.4 a browser sign-in has ended on a one-line page drawn inside `oidc.ts`. The 2026-10-08 hardening (ARC-054 decision 9) serves it from a query-free route, with `style-src 'unsafe-inline'` for its inline style attribute.
- arcane-ui 2.4.0 compiles three result pages: success, denied and failure. Each shows the sign-in Gate, lit by a short CSS-only sequence for its result, and each is one static document: one inline stylesheet, no script, and the Gate's six image layers and four font subsets inlined as `data:` URLs, about 426 KB.
- ARC-042 set the model for shipping arcane-ui output in this MIT package: rendered output only, under a licence notice, with the source kept private. Its decision 6 says no font files are vendored and the template loads its fonts from Google Fonts. A sign-in result page cannot follow that: its policy is `default-src 'none'`, and it should not tell a third party when someone signs in.
- A cancelled sign-in and a failed one share a page today, so a person who pressed Cancel is told the sign-in failed.

**Decision:**

1. **The three pages are vendored as compiled output.** `src/assets/sign-in/sign-in-callback-{success,denied,failure}.html`, byte-for-byte from arcane-ui's `build:sign-in-callback`, never edited here. The source, the artwork's masters and the build stay in arcane-ui.
2. **The art and fonts ship inside the pages; for these pages this departs from ARC-042 decision 6.** The Gate artwork (Code Magician LLC) and Latin subsets of Chakra Petch and Rajdhani (SIL Open Font License 1.1) are embedded. The fonts' licence texts and a `NOTICE.txt` ship beside the pages. Show Report keeps decision 6.
3. **Three results, three routes.** `/result/success` after the session is stored; `/result/denied` when the person cancels at the identity service (`error=access_denied`); `/result/failure` for any other provider error and for a failed token exchange or save. A wrong-`state` request is answered 400 with the failure page. The page is chosen by the result's kind alone; nothing from the request reaches it.
4. **Each page's policy allows only its own stylesheet, by hash:** `default-src 'none'; style-src 'sha256-…'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`. The hash is computed from the page as it is loaded, the way a browser computes it, so it cannot drift from the bytes served. `'unsafe-inline'` is gone.
5. **A missing page degrades visibly.** If an install lacks any of the three, `spell login` warns, and the browser gets plain built-in pages for all three results under the same hash-only policy. The sign-in itself never depends on the pages.

**Consequences:**

- The package grows by about 1.3 MB unpacked (1.11.5 was 2.4 MB). Each page carries its own copy of the same art and fonts, about 420 KB; a test holds each page under 480 KB, arcane-ui's own budget.
- The listener now settles a sign-in only once the result page has been handed to the operating system, or the browser has hung up, because settling closes the listener. Closing it straight after the write cut the 426 KB page off mid-transfer (`ERR_INCOMPLETE_CHUNKED_ENCODING` in the browser), which the small 1.11.x pages never showed.
- Re-vendoring is a copy of the three files and a version bump; the policy follows the bytes. Tests check each page's header, its single stylesheet, the absence of scripts, inline style attributes and external URLs, its heading, its size and its policy.
- arcane-ui's header on both vendored templates reads "SEE LICENSE IN LICENSE", which inside this package points at its MIT licence. `NOTICE.txt` states the pages' terms; ARC-042 decision 1 asks the header itself to name Code Magician LLC, which is an arcane-ui follow-up for both templates.

**Rejected alternatives:**

- **Fonts from Google Fonts (ARC-042 decision 6's model):** the policy would have to allow two Google hosts, a third party would learn when someone finished signing in, and offline the page would fall back to system fonts.
- **Serving the art and fonts as separate files from the listener:** saves the three-fold copy (about 840 KB) but adds routes and requests to a listener meant to answer one result and close, and a page whose art is still loading when it closes renders half-drawn.
- **`style-src 'unsafe-inline'`:** works, but each page has exactly one fixed stylesheet, so a hash costs nothing.
- **A precomputed hash constant:** drifts when the pages are re-vendored, and a wrong hash leaves the page unstyled with nothing reported in the terminal.
- **One page for a cancellation and a failure:** tells a person who pressed Cancel that the sign-in failed.

---

## ARC-056 — The macOS Fixture Job Is a Required Check

**Date:** 2026-10-12
**Status:** Accepted — operator, 2026-10-12. The operator asked for the change after [PR #363](https://github.com/codemagicianhq/arcane/pull/363), which added the job, merged; in force on `main` since 2026-10-12T22:29:59Z. Recorded at the session's close.
**Related:** [ARC-035](#arc-035--auto-merge-requires-a-clear-review-round) (the last check added to the required set, `Review round clear`), [EF-34](docs/intake/batch-001/EF-34.md) (the tripwire whose macOS failure the job guards)
**Intake:** operator request, 2026-10-12, in the session that fixed the macOS test fixtures ([journal](journal/2026-10-12-macos-fixture-realpath.md))

**Context:**

- On macOS the default temp directory, `/var/folders/...`, sits under the `/var` -> `/private/var` symlink, and git reports real paths. Until #363 the test helpers compared the two as spelled, so 179 of 2282 tests failed on a Mac (`main` at `4e04f5c`).
- CI runs the full suite on `ubuntu-latest` only, whose temp directory is a real path, so no check saw it. The macOS leg of the sign-in job runs six sign-in test files.
- #363 added `Fixture tests (macos-latest)`: six fixture-heavy test files against the runner's real temp directory. As an advisory check, its failure would show red and still allow a merge.

**Decision:**

`Fixture tests (macos-latest)` is the fourth required status check in the `protect main` ruleset, alongside `Lint, typecheck, test, build`, `PR branch is rebased on target` and `Review round clear`. Nothing else in the ruleset changed.

**Consequences:**

- A pull request that breaks fixture paths on macOS cannot merge until it is fixed. [PR #364](https://github.com/codemagicianhq/arcane/pull/364) was the first gated by it, and passed.
- Every pull request waits for a macOS runner. On #363 the job finished before the required Linux job did.
- A flaky macOS run blocks merges until it is re-run.
- The job's name is load-bearing: renaming it in `.github/workflows/ci.yml` without updating the ruleset leaves a required check that never reports, which blocks every merge.

**Rejected alternatives:**

- **Keep the job advisory:** a red check that can be merged over guards nothing at the moment it matters.
- **A monitor that reacts to failures (the desktop app's Auto-fix):** it acts after a failure lands on a pull request; the operator asked for prevention at the root rather than repair after the fact.
- **The full suite on macOS instead:** broader, but it lengthens every pull request, and its macOS-only flakiness is unmeasured; the six files cover the failure that was seen.

**Amendment (2026-12-23):** accepted by the operator on 2026-12-23. The job runs on `macos-26-intel` instead of `macos-latest`. Its name, its tests and the ruleset are unchanged.

- **Why:** GitHub cancelled jobs that no runner had picked up after 15 minutes. From 2026-12-16 to 2026-12-23 at least nine CI runs lost a macOS job this way, and in five of them it was this job. GitHub's notice on the jobs names its arm64 Macs: "Due to capacity constraints, jobs targeting macOS arm64 runners may experience longer queue times."
- **What stays covered:** the `/var` -> `/private/var` symlink is the same on Intel. `Sign-in tests (macos-latest)` still runs on arm64 and is still not required.
- **Cost:** `macos-latest` moves to new macOS versions by itself and this label does not. macOS 26 is Apple's last release for Intel Macs, so the job has to move back to arm64 before GitHub retires the label.
- **Rejected:** making the check optional, for the reason above; and skipping it when only documents change, which would not help a pull request that changes code.

**Amendment (2026-12-25):** proposed in the pull request that makes the change; the operator's merge of it is the acceptance. The macOS leg of the sign-in job runs on `macos-26-intel` too, and its check is now named `Sign-in tests (macos-26-intel)`. It is still not required. This replaces the 2026-12-23 amendment's statement that the sign-in job still runs on arm64.

- **Why:** the 2026-12-23 amendment moved only this record's job. From its merge (2026-12-23T19:37Z) to 2026-12-25T04:52Z, `Sign-in tests (macos-latest)` was cancelled in 7 of 18 CI runs (8 of 21 job attempts), each time with no runner assigned and GitHub's annotation "The job was not acquired by Runner of type hosted even after multiple attempts". A cancelled job fails the run, so `main` showed a failed CI run for commits whose tests had not failed. Over the same runs the fixture job on `macos-26-intel` was never cancelled and waited at most 151 seconds for a machine; one of its 20 jobs failed because the runner lost contact with GitHub.
- **What is given up:** no CI job runs on an arm64 Mac. The six sign-in files, the state snapshot test and the three presence files are JavaScript run by Node against mock fixtures; `test/credential-store.keychain.test.ts`, the one test that loads the native `@napi-rs/keyring` binary, is skipped in CI and was never in this job. The real keychain on an arm64 Mac stays a manual check, as it was.
- **Guard:** `test/ci-macos-runners.test.ts` fails if a job in `ci.yml` names an arm64 macOS label. Moving back to arm64 means changing that test in the same pull request.
- **Cost:** the same as above, for a second job. The presence latency figures recorded for `macos-latest` were measured on arm64; the Intel runner's are in the job's log. Those figures failed the 1 s limit on the first run, which this amendment did not test for before it was proposed; [ARC-060](#arc-060--the-presence-channel-one-package-behind-spell-presence-a-loopback-contract-checkout-keyed-sessions-and-a-prompt-driven-reporting-convention) decision 11 was amended the same day to take the latency test off this leg.
- **Rejected:** `continue-on-error` on the arm64 leg, which would also hide a real test failure there; and keeping an arm64 leg beside the Intel one, which keeps the cancelled runs.

---

## ARC-057 — Managed Paths Stay Inside the Target Directory by Real Path

**Date:** 2026-10-22
**Status:** Accepted — operator, 2026-10-22 (refuse outright, the user tier unchanged) and 2026-10-23 (the target directory, not the git repository, is the boundary; the leaf case in a pull request of its own). Shipped in 1.12.4 ([PR #394](https://github.com/codemagicianhq/arcane/pull/394)). Recorded at the session's close.
**Related:** [ARC-038](#arc-038--content-preserving-updates-and-vendor-neutral-governance-content) (the managed-file rules this narrows), [ARC-045](#arc-045--one-spell-source-thin-client-shims-and-a-user-level-install-tier) (the user tier, and `spell_scope: "user"`)
**Intake:** `TODO.md` ("a managed path under a symlinked parent directory is written outside the repository"), found by the independent review of issue wave 2026-10-20 ([journal](journal/2026-10-23-symlinked-parent-writes.md))

**Context:**

- `validateTargetPath` compared paths as spelled, and #357 replaced a symlink only at the last component, so a directory such as `.claude`, `.github` or `.arcane` that was itself a symlink or a Windows junction took every managed write and delete below it to wherever it pointed. Seen on Windows: 1.12.2's `spell update` restored 40 files through a junctioned `.claude`, and `spell uninstall` emptied the directory a junctioned `.arcane` pointed at.
- A cloned repository can carry a symlink. Neither the repository's contents nor git can tell a link the operator made from one planted for them: `.arcane.json` arrives with the clone, a committed link and a cloned one are the same index entry, and Git for Windows walks a junction as a plain directory.
- The user tier writes into the operator's home, where no clone can plant a link and where dotfile managers commonly link `~/.claude` and `~/.agents`.

**Decision:**

1. In a repository, a managed write or delete whose directory resolves outside the target directory by real path, every link followed, is refused and names the link. There is no override. `spell init` and `spell update` check every path they will write and refuse the run before writing any; `spell add` plans such a file as a conflict that `--force` does not override; deletes report the path instead of acting on it.
2. The boundary is the target directory, the root Arcane is installed in, not the git repository: in a monorepo sub-package, a link to another part of the same repository is refused too.
3. A link that stays inside the target directory is followed, and a target directory reached through a link of its own is unaffected.
4. The user tier keeps following links: its store and fan-out writes pass `followDirectoryLinks`.
5. A link at the destination file itself is brought under the same rule by a pull request of its own (`TODO.md`, the HIGH item on writers outside `copier.ts`); `writeManagedFile` already replaces such a link (#357).

**Amendment (2026-11-04):** accepted by the operator on 2026-11-04 and shipped in 1.17.2 ([PR #422](https://github.com/codemagicianhq/arcane/pull/422)); recorded on 2026-11-04 at the operator's direction, after the release.

6. Decision 5 is delivered. A writer outside `copier.ts` (the marker merger, the push-safety hook installer, the roster and its definition copies, the generated agent files, `spell doctor`'s session-continuity files and the manifest) calls `validateRealTargetFile` before it writes: a link at the file itself that resolves outside the target directory, dangles or loops is refused with `LinkedFileError`; one that stays inside (`CLAUDE.md` -> `AGENTS.md`) is followed. The user tier keeps following links (decision 4): its manifest write passes `followLinks`.
7. Roster values that become paths are restricted when the roster loads, because `.arcane/agents.yaml` is repository content. A `name` or `id` is one path segment: not empty, not `.` or `..`, with no `/`, `\` or control character (a newline included); an `epithet` carries no control character.
8. `openclaw.workspace_root` is `~/.openclaw` or a folder inside it, with no `.` or `..` segment and no backslash (`requireOpenClawRoot`, `src/modules/agent-schema.ts`). That write lands in the operator's home, outside the target directory, where decisions 1 to 3 do not reach; so it gets a boundary of its own. The operator chose this, the strictest of three options offered, on 2026-11-04. A roster whose root lies elsewhere now fails to load; the 1.17.2 CHANGELOG says so under Changed.

**Consequences:**

- A run that used to succeed can now be refused. A deliberate link that leaves the repository has to become a real directory, and a repository that wants machine-wide spells sets `spell_scope: "user"` instead of linking a client folder.
- A writer into a repository calls `validateRealTargetPath` or `validateRealTargetDirectory` (`src/modules/copier.ts`) before it creates anything; a writer that builds its own path without them reopens the gap.
- On Windows the rule is tested with junctions, which need no privilege; file-symlink cases run only on CI's Linux and macOS runners.

**Rejected alternatives:**

- **Follow a link git does not track:** an extracted archive or a non-git directory has no index, so every link there counts as untracked, and Git for Windows commits files through a junction.
- **Refuse by default, allow with a run-time flag:** new CLI surface, a minor release, for a setup that `spell_scope: "user"` already serves.
- **The git repository as the boundary:** puts a git call in every write path, and a target that is not a repository falls back to the target directory anyway.

---

## ARC-058 — README Demos Are Generated From the Built CLI, as Animated SVG

**Date:** 2026-11-03
**Status:** Accepted — operator, 2026-11-03 (generate the README demos at release; animated SVG rather than regenerated GIFs). Drafted by the implementing agent; ships in 1.16.1.
**Related:** [ARC-023](#arc-023--normative-controls-require-inline-enforcement-contracts) (the check is the enforcement), `scripts/spell-catalog.ts` (the `--check`/`--fix` pattern and the README count markers this follows)

**Context:**

- The README's "See it in action" section showed three GIFs recorded by hand with a terminal recorder at 0.13.0; two more recorder scripts for demos the README no longer showed sat beside them. By 1.16.0 they showed 33 spell prompts, 102 files and version 0.13.0 against 43 spells and 210 files, while the README's text counts stayed current because `fix:spell-catalog` fills them.
- npm publishes this `README.md` and points its relative images at `raw.githubusercontent.com/codemagicianhq/arcane/HEAD/…`, so the npm page shows whatever the default branch holds at that path.
- The recordings needed a recorder, a terminal emulator, a shell and a font installed by hand, and the GIFs were 125–250 KB of binary history each.

**Decision:**

1. `scripts/demos.ts` captures each scenario in `scripts/lib/demos/scenarios.ts` from the built CLI (`dist/index.js`) and writes `assets/demo/<id>.svg`. `npm run fix:demos` builds and regenerates; `npm run check:demos` fails when a demo is missing, when its stamped version differs from `package.json`, when it differs from what the current CLI prints, when an SVG in `assets/demo/` has no scenario, or when `README.md` shows a demo no scenario produces. Both refuse a `dist/index.js` older than any file under `src/` (the built CLI reads its version from `package.json` at run time, so its `--version` proves nothing about the build), and both refuse a demo whose printed text contains this machine's home directory, checkout path, host name or user name (on CI, where the host and user belong to a disposable runner, only the paths).
2. The capture is reproducible byte for byte: a temporary repository and an empty temporary HOME, an environment built from scratch, a preload shim that gives the CLI a fixed-size TTY (100×34) so it takes its interactive paths, scripted keystrokes each sent only once the text it answers has rendered (the prompt, or the echo of the previous key) and the output has gone quiet, temporary paths rewritten to `~/demo`, and synthetic timing taken from the scenario rather than the clock. The same files came out on macOS with Node 24 and Linux with Node 20. The shim loads through `node --import`, so generating the demos needs Node 18.18+ or 19+.
3. The output is played through a small virtual terminal (`scripts/lib/demos/terminal.ts`) and rendered as an SVG filmstrip moved by a CSS animation with step timing: no script, nothing loaded from outside the file, rows defined once and reused. Under `prefers-reduced-motion`, or wherever the animation does not run, the last frame is shown still.
4. Each SVG carries the version as `data-arcane-version` on its root element and in its visible title bar.
5. package.json's `version` lifecycle script runs `fix:demos` and stages `assets/demo`, so `npm version` regenerates the demos in the bump itself; CI runs `check:demos` after its build step, so a pull request that changes the CLI's output or the version without regenerating cannot merge.

**Consequences:**

- Every version bump regenerates the demos; `npm version` now takes a build (about ten seconds longer).
- A change to what `spell init` or `spell agents` prints fails CI until `npm run fix:demos` is run and its result committed. That is the point, but it touches pull requests that never meant to change the demos.
- The demos show exactly what a terminal shows, including the setup-question hint `spell init` prints when it leaves questions unanswered.
- The renderer approximates terminal character widths (emoji and East Asian wide characters take two cells, a text-presentation pictograph one until a VS16 follows it). The output is still pinned byte for byte; only spacing on screen could differ from a real terminal's.
- The private-value refusal looks for paths as whole paths or path prefixes (not inside a longer name or a web address) and for the host and user names as whole words of four characters or more; a shorter name is not looked for, since it would match ordinary words. It reads the printed text after the capture has rewritten the paths it knows, so a path the capture rewrites is not refused, and a new one the CLI starts printing is.
- The demos stand at what the default branch holds, so a merge that changes them reaches the npm page before the matching release does. This change itself is released as 1.16.1, because removing the GIFs would otherwise leave the 1.16.0 npm page with broken images until the next release.

**Rejected alternatives:**

- **Regenerate the GIFs at release:** binary churn on every bump, and the recorder, a headless terminal and a video encoder in the release path.
- **Record real timing:** the files would differ on every run, which defeats a byte-for-byte check.
- **A pseudo-terminal package or the system `script` command:** a native dependency, or flags that differ between platforms, for what a preload shim does in a few lines.
- **A third-party terminal-to-SVG renderer:** each one needs a recording format, a headless terminal or a browser; the in-repo renderer is a few hundred lines with nothing to install.
- **Extend `check:stale-claims`:** it reads the living documents for prose claims; the demos are generated artifacts, the shape `check:spell-catalog` already guards.

---

## ARC-059 — Agent Identity: Opaque Typed References, Roster v3 by Write Path Only, and a Neutral Identity Export

**Date:** 2026-11-04
**Status:** Accepted — operator, 2026-11-04, as written. Drafted 2026-11-04 from the operator's agent-identity decision of 2026-09-22 (a private record; this is its framework half, sanitized per ARC-031) together with [features/agent-identity/PRD.md](features/agent-identity/PRD.md), whose four open questions the operator decided on 2026-11-04 and which are folded in below. Implemented in 1.36.0 on `sessions/2026-12-25-agent-identity` (`features/agent-identity/architecture.md`, stories ID-01 to ID-13), with one amendment to decision 5, below; not shipped until that pull request merges.
**Related:** [ARC-044](#arc-044--client-architecture-files-first-state-contract-and-a-local-presence-channel) (the state contract decision 9 extends by addition; its decision 2, the presence channel, consumes decision 10's descriptor), [ARC-045](#arc-045--one-spell-source-thin-client-shims-and-a-user-level-install-tier) / [ARC-047](#arc-047--agents-are-roster-rendered-not-registry-distributed-and-get-a-user-tier) (the user tier and the roster precedence decision 8 keeps), [ARC-003](#arc-003--agent-persona-schema-v2-and-operations-comms-persona-replacement) (persona schema v2, whose roster this versions to 3), [ARC-031](#arc-031--fictional-venture-names-for-examples-and-a-repository-wide-privacy-gate) / [ARC-037](#arc-037--secret-and-org-leak-detection-pre-commit-scan-plus-repository-wide-ci-backstop) (the scanners decision 12 amends, and the privacy posture of this record), [ARC-057](#arc-057--managed-paths-stay-inside-the-target-directory-by-real-path) (every roster write), [ARC-023](#arc-023--normative-controls-require-inline-enforcement-contracts) (the enforcement lines)
**Design:** [features/agent-identity/PRD.md](features/agent-identity/PRD.md) (AI-01 to AI-16); the state export it extends is [features/state-export/PRD.md](features/state-export/PRD.md) ST-12

**Context:**

- An agent in a roster is identified by its name and by nothing else. `spell agents init` derives each entry's `id` once from the display name (lowercased, spaces to hyphens), except the orchestrator, which is given the OpenClaw id `main`; `validateAgentRoster` checks only that `id` and `name` are strings. Every output is then named from those words: `.github/agents/<name-slug>.agent.md`, `~/.claude/agents/<slug>.md`, `workspace-<id>/` for OpenClaw. A rename orphans the old files and makes earlier `Persona:` trailers point at nothing; two entries with one name overwrite each other's files while the sync reports success; and `main`, one harness's word for its default agent, is the one id that is not a name, so every consumer that wants "the orchestrator" special-cases the string. Read in the tree on 2026-11-04.
- The state export (ARC-044 decision 1, shipped in 1.17.0) carries the roster as `agents.schema: "roster-v2"` with `origin` and `definition_revision` on every entry, and its schema says the v3 fields "arrive additively with the agent-identity decision record". No consumer has read `agents` yet, so this is the last point at which a reference can be introduced without a client migration.
- The operator's decision of 2026-09-22 settled the shape in principle: names are labels, not keys; a reference is opaque, unscoped and typed; ownership, assignment, origin and grants are records keyed by it, never parts of it; templates have references of their own and installs mint new instances; same-name agents in independent rosters are distinct by default; adapter aliases are qualified by their context; resolution precedence stays as it is, with provenance recorded; every source declares what it can do. It asked for the framework contract to be filed here, from an arcane session, sanitized, before any consumer keys on names.

**Decision:**

1. **The reference.** An agent reference is `arcane:agent:<uuid>` and a template reference is `arcane:template:<uuid>`: the grammar is `arcane:<type>:<uuid>`, `<type>` a registered lowercase word and `<uuid>` a **UUIDv7** (RFC 9562) in canonical lowercase hex (PRD open question 1: UUIDv7 over ULID, because it is a standard with one text form that every language, database and JSON Schema validator already parses, is time-ordered like ULID, and costs twenty lines over `crypto.getRandomValues` with no new runtime dependency, ARC-037 decision 8). The reference is opaque: consumers compare it and never read it; the time prefix is a sorting convenience, not a field. Types registered now: `agent`, `template`. Reserved, minted by the presence channel's own record and not here: `session`. A new type is registered by a decision record.
2. **Records, not scope.** Nothing about an agent's owner, repository assignment, origin or grants is inside the reference; each is a record keyed by it, so a transfer or a share adds a record and never re-keys. This record reserves the records' names and fixes one shape: **assignment** (reference to roster: the roster file itself carries it), **origin** (`ref → { install_id, minted_at }`, kept under `~/.arcane/` on the minting machine and never committed; the reference is public, the install id is internal to that machine), **owner** (reference to an account or organization; never leaves the service that holds it), **grants** (reference to a principal and a capability) and **disclosure** (what an agent may share and what it must mask, keyed by its reference, with templates carrying defaults). The origin record is reserved and not written in the first release (PRD open question 3); owner, grants and disclosure are later records of their own.
3. **Names are labels.** Two agents with the same name in independent rosters are two agents. Sharing is explicit, by a `binding: shared` entry that links one reference into another roster, never inferred from a name, a role or an avatar; this release's writer refuses `shared`, which a later record delivers. Adapter aliases such as OpenClaw's `main` are recorded with their context and are never identities.
4. **Roster v3.** `schema_version: 3` adds, per entry: `ref` (unique in the roster), `slug` (unique in the roster; lowercase `[a-z0-9-]`; the stable key every output path is named from), `aliases` (a list of `{ value, context }`, `context` being `openclaw` for a harness id or `slug` for a former slug), `derived_from` (optional `{ template, revision }`, decision 6) and `binding` (`owned` | `shared`). `name`, `epithet`, `definition` and the roster-level fields are unchanged; `id` is replaced by `slug` plus the `openclaw` alias. The loader accepts versions 1, 2 and 3; a v3 roster with a malformed reference, a duplicate slug or reference, an unknown alias context or an unknown binding is a hard error that names the entry, the same hard-error posture a malformed roster has today. `definition_revision` is **not** a roster field: a stored hash is stale the moment the role file is edited, and what a consumer needs is the revision at the moment of resolution (decision 8).
5. **Write path only; `spell agents sync` is the migration.** `spell agents init` writes v3 and mints a reference per entry. A v2 roster keeps loading unchanged, and every reader reads it as v2: `spell state --json`, `spell agents list` and the presence channel never mint. The one migration is `spell agents sync` (PRD open question 2): on a v2 roster it mints a reference per entry, sets `slug` to the v2 `id` (or, for `main`, to the name's slug with `{ value: "main", context: "openclaw" }` as an alias), refuses a roster whose slugs would collide and names the duplicates, rewrites the file preserving the operator's comments and key order (the YAML document model, not a stringify of the parsed object), prints what it minted, and only then renders; `--dry-run` shows the rewrite without performing it; the write goes through `validateRealTargetPath` (ARC-057). An older CLI refuses a v3 roster with its existing "newer than supported; upgrade Arcane" error, so a team migrates when it upgrades together, which is why the migration is explicit and never happens on read.
6. **Templates and lineage.** Each bundled role definition carries `template_ref: arcane:template:<uuid>`, minted once and committed; the definition validator accepts the optional field. `spell agents init` records `derived_from: { template, revision }` on each entry, `revision` being `sha256:` of the bundled file it copied; the migration records `{ template, revision: null }` when the definition id matches a bundled template, because the installed revision is not known, and nothing for a definition that matches no template. Installing a template always mints a new agent; definitions are shared, identities and histories are not.
7. **Outputs are keyed by slug and alias.** The Copilot and user-tier agent files take their name from `slug`; the OpenClaw workspace takes its name from the `openclaw` alias when present, else the slug. A migrated roster therefore renders the same paths and bytes it rendered as v2, and a display-name change on a v3 roster changes a file's content, never its path. The OpenClaw patch keeps its shape and remains an integration artifact: it is a configuration patch for one harness, conditional on that harness being enabled, and is not the neutral contract.
8. **Precedence unchanged; provenance computed at resolution.** A repository's own roster always wins; the opted-in user tier applies only when the repository has none; a malformed roster is a hard error (ARC-045 decision 6, ARC-047 decision 12). `resolveRoster` returns `origin` (`repo` | `user`) and, per entry, `definition_revision` (`sha256:` of the definition file it resolved, `null` with a warning when missing), so every consumer sees the same provenance the export shows today. No inheritance from any level above the repository is introduced; such a thing is a decision record of its own when a real need appears.
9. **The export grows by addition: state schema `1.1.0`, `$id` unchanged.** `agents.schema` widens from the constant `"roster-v2"` to the enum `"roster-v2" | "roster-v3"`; every entry gains `ref`, `slug`, `aliases`, `derived_from` and `binding`, which are `null` (`aliases`: `[]`) when the roster on disk is v2, because the export never mints; the document gains a top-level `capabilities` descriptor (decision 10). No field is removed or retyped, every new key sits in the schema's key order, and `agents.schema` tells a client whether references are present. This is the neutral, versioned roster and identity export the operator's decision asked for: an extension of ARC-044's contract, not a second document.
10. **The capability descriptor.** Every source a client reads, the state export now and each presence-channel source later, declares `capabilities: { observe: boolean, actions: string[] }`: `observe` says the source reports state or presence; `actions` lists the action identifiers it accepts, from a vocabulary this record opens with `open`, `resume` and `instruct` and the presence channel's record extends. The state export declares `{ observe: true, actions: [] }`. A client renders a control only for a declared action, by contract rather than by styling; reporting a session never implies controlling it.
11. **`Persona-Ref:`.** `git-conventions.md`'s Required Commit Trailers gain `Persona-Ref` (Conditional): the acting persona's reference, present whenever `Persona` is present and the roster entry carries one; omitted on a v2 roster; never guessed. `spell-commit-work` carries the same rule. Enforcement: explicitly advisory prose (ARC-023), as for every trailer beside it.
12. **Scanners ignore well-formed references.** The denylist scan behind `spell ward` and the org-token lint strips every `arcane:<type>:<uuid>` substring from a line before matching, as it already strips `{PLACEHOLDER}` tokens, so a denylist term that occurs by chance inside a reference's hex is never a finding; the same term outside a reference still is, and a malformed reference gets no exemption. References will sit in rosters, trailers and exports everywhere, and a scanner that could be tripped by hex would be switched off.
13. **Naming convention.** `naming-conventions.md`'s Assignment Rules change from "one persona name per agent, globally unique across all projects" to: unique persona names are recommended for clarity and are never identity; identity is the reference; two independent rosters may both have a Merlin, and they are two agents unless one is explicitly shared. The root copy and its `src/assets` source change together.

**Amendment (2026-12-25), for the operator to accept with the change that carries it:** decision 5
says the migration "sets `slug` to the v2 `id`". Read against the tree, that would break decision 7's
promise that a migrated roster renders the same paths: the Copilot and user-tier agent files were
never named from `id`; they were named from the display name's slug (`agentSlug(entry.name)` in
`src/modules/agent-generator.ts` before this change), and only the OpenClaw workspace was named from
`id`. The two differ whenever an operator edited `id` by hand, and always for the orchestrator. The
operator chose on 2026-12-25 (architecture D2, option A): on migration `slug` is the display name's
slug, and the v2 `id` is kept as `{ value: <id>, context: "openclaw" }` whenever it differs from that
slug, not only when it is `main`. Two further refusals follow from decision 7 and are added to
decision 4's hard errors: two entries that would share an OpenClaw workspace name, and a v2 entry
whose display name does not make a valid slug (a name with a dot or an accent, for example), which
is refused with the entry named instead of having its file renamed silently. The operator accepted
that refusal on 2026-12-25, over converting the name automatically, and on 2026-12-26 asked for it
to be recorded here. A refused roster is not rendered at all until it is edited: `spell agents
sync` has no way to keep rendering it as version 2.

**Reasoning:**

- Identity keyed on names is the drift class every consumer would otherwise pay for, multiplied by the number of repositories it indexes; an opaque reference minted once is the standard remedy, and keeping ownership out of the string is what makes a transfer a new record instead of a re-key.
- Write-path-only migration keeps reads pure: a derived document that minted identities would be a second writer of the roster, which is the two-sources-of-truth shape ARC-044 rejected for presence. `spell agents sync` is where the roster is already being regenerated, so the migration happens where the operator expects a write and nowhere else.
- Growing the state export by addition, inside the same schema major, is exactly the discipline ARC-044 decision 1 set; a second document for identity would give clients two contracts to keep in step.
- Templates with references of their own are what make a later marketplace possible without ever copying an identity: the install mints, the lineage is recorded, the diff comes later.
- The descriptor is cheap now and expensive later: a client that assumed every source could act would have to be rebuilt the day a read-only source appeared.

**Consequences:**

- A minor release: roster v3, `spell agents sync` as the migration, template references in the bundle, state schema `1.1.0`, the trailer, the scanner exemption, the naming text, snapshot fixtures for v2 and v3 rosters, and a CHANGELOG entry under this record.
- A migrated roster is a committed change to `.arcane/agents.yaml`; `spell agents sync` says so and prints the entries it minted. Collaborators on an older CLI then need to upgrade; that is existing behaviour for any newer roster version.
- `test/state-agents.test.ts` currently asserts the v3 keys are absent; it inverts. The three state fixtures re-snapshot with the new keys null; a fourth carries a v3 roster.
- The presence channel (ARC-044 decision 2, the next roadmap item) consumes: the reference grammar and the reserved `session` type; the descriptor shape and its vocabulary; `origin` and `definition_revision` on every resolved profile, so a session snapshot records the revision it started with; aliases qualified by context, so a harness's `main` resolves without a global map; and `Persona-Ref:` to correlate commits with the agent that made them.
- Deferred, on the record: the origin record's first writer (reserved, decision 2); `spell agents rename` (slugs are immutable in the first release; `TODO.md`); a template-update diff for customized definitions; cryptographic identity as a projection of the reference, a separate decision before any multi-user design.

**Rejected alternatives:**

- **A scoped reference (owner or repository inside the string)** — rejected: ownership is mutable and the reference must not be; the first transfer would force the migration this record exists to prevent, and it writes a machine or install fingerprint into every roster, trailer and export (the ARC-031 leak class).
- **A bare UUID without a type prefix** — rejected: a reference that cannot be told from a session id or a template id by sight is one more thing every consumer must know out of band.
- **Name-derived ids with a namespace** — rejected: neither rename-safe nor collision-free; the namespace is the name-as-key mistake one level up.
- **A DID now** — rejected for now: a resolver and key management before any consumer exists; it remains the planned federation projection of the reference.
- **ULID** — rejected (PRD open question 1): no standard, its own codec, fewer parsers; nothing it offers is needed.
- **Mint on read** (the export or the loader assigns references to a v2 roster) — rejected: a derived document would write the source of truth, and two readers would mint two references for one agent.
- **Store `definition_revision` in the roster** — rejected: stale on the first edit of the role file; the revision that matters is the one at resolution, which decision 8 computes.
- **A dedicated `spell agents migrate` command, or `spell update`'s retrofit** — rejected (PRD open question 2): a command whose only job is one-time, or a roster rewrite in the middle of an update started for another reason, the objection ARC-049 recorded against installing controls in the retrofit.
- **A second, identity-only export beside the state document** — rejected: two contracts for clients to keep in step; ARC-044 said the contract grows by addition, and it does.
- **Keep `id` beside `slug` for compatibility** — rejected: a v3 roster is refused by an older CLI regardless of its fields, and two keys for one thing is how `main` became an identity.

**Open questions (deferred to implementation, not blocking acceptance):**

- Whether the action vocabulary (`open`, `resume`, `instruct`) is extended by the presence channel's record or by a vocabulary file the schema references; the first release exports an empty list either way.
- Which release first writes the origin record, and whether the install id lives in the user-tier store manifest or in a file of its own under `~/.arcane/`.
- Whether `spell agents list`'s table gains the reference column in the first release (PRD AI-14, a Should Have).

**Naming impact:** `Persona-Ref`, `arcane:agent:`, `arcane:template:`, `ref`, `slug`, `aliases`, `binding`, `derived_from`, `template_ref` and the module name `agent-ref` were grepped across `src/`, `test/`, `.arcane/`, `docs/`, `README.md` and `CHANGELOG.md` on 2026-11-04: the only hits are the state module's comment and test anticipating the v3 fields by these names (`src/modules/state/agents.ts`, `test/state-agents.test.ts`). No collision with an existing command, field, trailer or file.

---

## ARC-060 — The Presence Channel: One Package Behind `spell presence`, a Loopback Contract, Checkout-Keyed Sessions, and a Prompt-Driven Reporting Convention

**Date:** 2026-11-04
**Status:** Accepted — operator, 2026-11-04, as written. Drafted 2026-11-04 from [features/presence-channel/PRD.md](features/presence-channel/PRD.md), whose six open questions the operator decided on 2026-11-04 and which are folded in below; the hub's roadmap item 2.1 (a private record) is the intake. Shipped in 1.18.0 ([PR #435](https://github.com/codemagicianhq/arcane/pull/435), merged 2026-11-05 as `e4a6cd1`), with the 2026-11-05 amendment (decision 13) and the three implementation choices the operator reviewed on that PR. Those choices are an MCP server that serves both the legacy handshake and the 2026-07-28 revision, caps of 256 sessions and 32 aliases, and a harness table of observed markers only.
**Related:** [ARC-044](#arc-044--client-architecture-files-first-state-contract-and-a-local-presence-channel) (decisions 2, 3 and 5 are what this builds; its three open questions close here), [ARC-059](#arc-059--agent-identity-opaque-typed-references-roster-v3-by-write-path-only-and-a-neutral-identity-export) (the `session` reference type it reserved for this channel, the capability descriptor, provenance and context-qualified aliases this consumes), [ARC-040](#arc-040--session-handoff-durability-pointer-never-sole-carrier) (pointer, never sole carrier: the rule decision 7 applies to presence), [ARC-028](#arc-028--concurrency-and-isolation-model-for-parallel-work) (one checkout, one unit of work: the session key), [ARC-054](#arc-054--sign-in-from-the-cli-standard-openid-client-keychain-first-storage-split-session-token) (decision 3's file rule, reused for the token), [ARC-057](#arc-057--managed-paths-stay-inside-the-target-directory-by-real-path) (real paths), [ARC-039](#arc-039--build-time-spell-compiler-generated-client-stubs-and-shared-prose-fragments) (the fragment), [ARC-031](#arc-031--fictional-venture-names-for-examples-and-a-repository-wide-privacy-gate) / [ARC-037](#arc-037--secret-and-org-leak-detection-pre-commit-scan-plus-repository-wide-ci-backstop) (the gates and the zero-extra-install posture), [ARC-023](#arc-023--normative-controls-require-inline-enforcement-contracts) (the enforcement lines)
**Design:** [features/presence-channel/PRD.md](features/presence-channel/PRD.md) (PC-01 to PC-21)

**Context:**

- ARC-044 decision 2 accepted a local presence channel (working name `arcane-mcp`): a local MCP server plus a loopback HTTP API through which sessions and unattended runners report agent, task, repository, status and human-input requests; reconstructable from the state export, never authoritative, never writing repository files, loopback by default. Decision 3 accepted a reporting convention for spells, shipped as one shared fragment. Both were left to the November train with three open questions: MCP, HTTP or both; the shape of a "needs you" request; and naming. Nothing of either is built (read in the tree on 2026-11-04: no `src/commands/presence.ts`, no reporting fragment, no listening command).
- ARC-059 (Proposed, 2026-11-04) reserved the `session` reference type to be minted by this channel's record, opened the capability vocabulary (`open`, `resume`, `instruct`) that every presence source declares, and put `origin`, `definition_revision` and context-qualified aliases on every resolved profile so a session snapshot can cite the revision it started with and resolve a harness's `main` without a global map.
- The first consumer, the hub's cockpit (a private product), was read on 2026-11-04 and not changed: its gateway adapter is transport-agnostic; its live path uses an agent slug, a status string, a task and a message; it forces an agent silent for 60 s to idle; it has no snapshot for a late subscriber. Its exit criterion is a face lit within 2 s of a session start, due with train T3 (2026-12-02). The hub also requires its threat model to cover this service before it ships, and inherits a loopback-plus-token-plus-tunnel posture from its gateway decision.
- Item 2.1 has a twelve-day window (2026-11-09 to 2026-11-20). The PRD's six open questions were decided by the operator one at a time on 2026-11-04.

**Decision:**

1. **One package, zero new dependencies** (PRD open question 1). The service, the reporter and the MCP surface ship inside `arcane-cli` behind `spell presence <subcommand>`: the loopback API on `node:http`, the MCP surface as a hand-written JSON-RPC 2.0 server over stdio, references from the module ARC-059 AI-01 specifies. No new runtime dependency (ARC-037 decision 8). A plain install gains inert commands only: nothing listens, nothing is written, no client's MCP configuration is touched until the operator runs `spell presence serve` and registers the server in their own client. No registry component exists, because nothing is installed into a repository. A later split into a separate SDK-based package is a possibility this record names, not a plan; its trigger would be a need for MCP capabilities beyond tools and resources.
2. **The service is an operator-started foreground process** (open question 6). `spell presence serve` binds `127.0.0.1` only (no host or bind flag), prints its URL once, runs until `SIGINT` or `SIGTERM`, and writes only under `~/.arcane/presence/`: `token` and `server.json` (`url`, `pid`, `port`, `started_at`, `generator`; removed on a clean exit). `status` and `stop` read that file. No command starts the service as a side effect; a user service is the operator's, with a documented example per platform. The default port is a constant, `27226`, overridable by flag or `ARCANE_PRESENCE_PORT`.
3. **The loopback contract is HTTP plus server-sent events, versioned by path.** Every route is under `/v0/` and requires `Authorization: Bearer <token>`; the only unauthenticated response is `401` with an empty body. `GET /v0/health`, `POST /v0/sessions/report`, `POST /v0/sessions/end`, `GET /v0/sessions`, `GET /v0/sessions/{session}` and `GET /v0/events` (`text/event-stream`: `server.hello` with the snapshot first, then one event per change carrying the full record: `session.started`, `session.updated`, `session.needs_you`, `session.stale`, `session.resumed`, `session.ended`, `session.expired`; a keepalive comment every 15 s; no replay, because the hello carries the state). Limits: 64 KiB bodies, 256-character lines, 20 needs-you lines, at least 16 subscribers; no CORS headers; no `Host` check. The session record has a JSON Schema, `$id` `https://arcaneai.net/schemas/presence/v0`, shipped as `schemas/presence.schema.json`, additive-only from its first stable version. This closes ARC-044's first open question: both surfaces, with HTTP as the contract clients consume and MCP as a mirror (decision 5).
4. **A session is one checkout plus the agent it reports as; the service mints `arcane:session:<uuidv7>`** (open question 3). The key is the worktree's real path (ARC-057), so a linked worktree is its own session (ARC-028). The first report from a checkout mints; later reports update; `end` or expiry closes, and the next report mints anew. The reporter carries nothing between calls. The record carries `agent` (`ref`, `slug`, `name`, `origin`, `definition_revision`, `aliases`, from `resolveRoster`; `null` or `[]` on a v2 roster or with no agent named), `harness`, `repository` (`root`, `name`, `remote` in the state export's shape), `checkout` (`path`, `branch`, `linked_worktree`), `spell`, `task`, `message`, `status` ∈ `working` | `waiting` | `blocked` | `idle` | `done`, `needs_you` as a list of `{ action, reason }` (the shape of the `## ⚠ Needs you` block's lines, which closes ARC-044's second open question: the request is the block's line, and the Show Report category of the same name is its durable counterpart), `started_at`, `reported_at`, `ended_at` and `stale`. Without `--agent`, the reporter defaults to the roster's orchestrator entry when there is one, else `null`; a persona session passes the slug its `Persona` trailer would carry.
5. **The reporting convention uses the CLI; the MCP tools are its equivalents** (open question 2). One shared fragment, `presence-report`, compiled into `spell-open-session`, `spell-close-session`, `spell-commit-work` and `spell-implement` (ARC-044 decision 3's session-, commit- and implementation-class spells), tells a spell to run `spell presence report` at its start, on every `## ⚠ Needs you` block, at a checkpoint, and `spell presence end` at close; to use the CLI only; never a token on the command line; never a repository write; and that without a channel the spell behaves exactly as before. `spell presence mcp` is an MCP server over stdio with `initialize`, `ping`, `tools/list`, `tools/call`, `resources/list` and `resources/read`; tools `presence_report` and `presence_end`, which forward to the running service through the loopback API so there is one state; resources `arcane://presence/sessions` and `arcane://presence/capabilities`. The prompt never depends on the MCP server; registration is the operator's, in their client's own configuration, and Arcane writes none of those files. Enforcement of the convention: explicitly advisory prose (ARC-023).
6. **The token is a user-store file with an environment override** (open question 4). `serve` generates a 32-byte random token on first start and writes `~/.arcane/presence/token`, `0600` in a `0700` directory on POSIX and restricted to the current account on Windows, refusing the write when the restriction fails (ARC-054 decision 3's file rule); `--rotate` replaces it. Readers take `ARCANE_PRESENCE_TOKEN` when set, else the file. No command takes a token as an argument, no log line prints one, comparison is constant-time. Tailnet exposure is the operator's Tailscale Serve in front of the loopback port, with the token still required; nothing here binds beyond loopback.
7. **Presence lives in memory only, with stale and expiry clocks** (open question 5). A session with no report for 90 s is `stale` (rendered as unknown, never as working) and `session.resumed` clears it; one silent for 24 h is expired and dropped; a restart starts empty and the next report from each checkout re-creates its session. The service writes nothing but its token and `server.json`, never a session journal, never a payload body to a log. Presence is reconstructable from `spell state --json` and never authoritative: ARC-040's pointer-never-sole-carrier, applied to sessions.
8. **The capability descriptor is `{ observe: true, actions: [] }`**, declared on `/v0/health`, in `server.hello`, in the snapshot envelope and as the MCP capabilities resource (ARC-059 decision 10). This iteration is observation only by contract: no route, tool or event steers a session. The action vocabulary is extended by decision record, not by a vocabulary file (closing ARC-059's first open question); this record adds no word to it.
9. **Privacy posture: nothing leaves the machine** (ARC-044 decision 5). The service makes no outbound request. Payloads on the operator's own loopback are the operator's data and may name real ventures, repositories and machine paths; the venture-name and org-token gates (ARC-031, ARC-037) apply to what this repository ships (every presence fixture, snapshot, test, document and example uses the fictional names, and the leak scan runs over the fixtures) and to whatever ever leaves the machine (a pushed projection is a later record and strips `repository.root` and `checkout.path` first, the ARC-030 decision 6 class). The service logs by session reference, status and event name only.
10. **The threat-model template gains a "Local presence service" section** (ARC-044's fourth consequence): the asset, the three actors (a local process without the token, a compromised session posting forged presence, a tailnet peer when exposed), the mitigation rows (loopback bind with no bind option, the token file and its SecretRef, no repository writes and no writes outside the store, memory-only state, no execution and no reads beyond its own inputs, the limits, no CORS, Tailscale Serve as the only remote path, and that a forged report misleads a dashboard and changes nothing because presence is never authoritative), and the git-hook note: the reporter is invoked by prompts, never by a hook, and `spell presence` is never installed into `.husky/` or `.arcane/hooks/`. The hub's instance document fills the section with verified controls before the implementing release ships; that is the hub's to register.
11. **The 2-second budget is split and the first half is tested here.** From the start of the `spell presence report` process to the event's arrival at a loopback subscriber: p95 at or under 500 ms on a developer machine and 1 s on each CI runner, over 20 runs, by an integration test against the built CLI; the measured numbers go in the CHANGELOG. The clip from a session start to a lit face is the hub milestone's and the consumer's.
12. **Naming.** `arcane-mcp` remains ARC-044's working name for the component. The command, the fragment, the store directory and the schema are named for what the thing is (`presence`), so the Naming Test, run by `spell-scry` when the operator asks, changes a label and no path. This closes ARC-044's third open question for this iteration without coining anything.

**Amendment (2026-11-05):** accepted by the operator on 2026-11-05, on the question the architecture raised ([features/presence-channel/architecture.md](features/presence-channel/architecture.md), Q1; [PR #433](https://github.com/codemagicianhq/arcane/pull/433)). It amends decision 4 for a v2 roster and changes nothing else.

13. **On a v2 roster the `agent` block is filled from the resolved entry**, replacing decision 4's "`null` or `[]` on a v2 roster". `slug` is the entry's v2 `id`; `name` is its display name (`null` while unnamed); `origin` and `definition_revision` are the provenance the state export already computes for a v2 roster; `ref` is `null` and `aliases` is `[]`, because a reader never mints a reference and never writes a roster (ARC-059 decision 5). `--agent <value>` matches a v2 entry's `id`; without the flag the default is still the orchestrator entry, whose v2 `id` is `main`. The block is all `null` (with `aliases: []`) only when there is no roster, the roster cannot be loaded, or `--agent` matches no entry. Reason: nothing of ARC-059 is built and the loader refuses a v3 roster (read on `main` at `2aec288`), so under decision 4 as written every session would report no agent until the agent-identity feature ships, while the first consumer's milestone needs a named agent per session. Consequences: the presence schema is unchanged, since every field was already nullable; the state export is unchanged, its `slug` stays `null` on a v2 roster (ARC-059 decision 9) and its `id` carries the value presence reports as `slug`; and the orchestrator's `slug` is `main` on a v2 roster and becomes its name's slug, with `main` as an `openclaw` alias, when `spell agents sync` migrates the roster (ARC-059 decision 5), so a consumer that matches `agent.slug` or an alias, as the Consequences below already ask, sees one agent across the migration.

**Amendment (2026-11-05, second):** accepted by the operator on 2026-11-05, choosing among the names put to them when the `## ⚠ Needs you` block was renamed `## 🚧 Action required` ([features/action-required/PRD.md](features/action-required/PRD.md), AR-05). It renames three wire names in decisions 3 and 5 and changes nothing else; the contract is still `/v0/`, which is not yet its first stable version, and no consumer has shipped against it.

14. **The required-action lines are `required_actions` on the wire.** The session record's and the report body's `needs_you` is renamed `required_actions` (each entry still `{ action, reason }`, at most 20), the event `session.needs_you` is renamed `session.action_required`, and the reporter's flag `--needs-you <line>` is renamed `--required-action <line>`, as is the MCP tool argument. A report body that sends `needs_you` is accepted as `required_actions` for the 1.20 series, so a reporter one release older keeps working against a newer service; a body that sends both is refused with `400` naming `needs_you`. The old flag stays as a hidden alias for the same series. Only the block's **Now** tier is reported, with `waiting`; the **When you're at your desk** tier is not blocking and is never sent.

**Reasoning:**

- Zero new dependencies and inert-until-started is the only shape that satisfies ARC-044's "no new mandatory dependency" without a second package, a workspace conversion and a second publish pipeline inside a twelve-day window; the MCP surface this iteration needs is small enough to write by hand, and the possibility of a later split is recorded rather than pre-built.
- A CLI reporter is the one path every harness and every cron runner already has; a prompt that depends on a per-client MCP registration would make the acceptance test a setup exercise.
- Keying sessions on the checkout gives a fresh process an identity without carrying state through the model's context, and ARC-028 already forbids the one collision (two actors in one checkout) the key cannot distinguish.
- A file readable without a prompt, with the ADR-007-style SecretRef as the override, is what non-interactive readers on three platforms need; a loopback capability is not the remote credential ARC-054's keychain rule was written for.
- Memory-only state is the literal form of "reconstructable, never authoritative"; a journal would be the second store ARC-044 rejected.
- Loopback with no bind option, and Tailscale Serve as the only remote path, is the posture the hub's gateway already runs and the hub's threat model already describes; this record adds nothing to that surface.

**Amendment (2026-12-25):** accepted by the operator on 2026-12-25, choosing "Drop it from the Intel Mac leg" among three options put to them after [PR #537](https://github.com/codemagicianhq/arcane/pull/537). It amends decision 11 and changes nothing else.

- **Decision 11, amended:** the 1 s limit is enforced in CI on the Ubuntu and Windows runners. The macOS leg of the sign-in job runs on `macos-26-intel` ([ARC-056](#arc-056--the-macos-fixture-job-is-a-required-check), amended 2026-12-25) and no longer runs `test/presence-timing.test.ts`. On macOS the 500 ms limit is checked wherever the suite runs on a developer machine.
- **Why:** on #537 the Intel runner measured median 601 ms and p95 1949 ms, which failed, then median 420 ms and p95 634 ms on the one re-run, which passed. The arm64 runner's recorded figure was median 194 ms and p95 251 ms. Two samples, one over the limit, on a machine no user of the product has: the test would fail `main` at random and say nothing about the budget.
- **What is given up:** no CI job checks the budget on macOS. A latency regression that shows only on macOS is caught on a developer's Mac or not at all.
- **Guard:** `test/ci-macos-runners.test.ts` fails if a job that can run on an Intel Mac runs the timing test without excluding it.
- **Rejected:** a higher limit for the Intel runner (2.5 s was offered), which would rest on two samples and guard a number nobody chose; and leaving the test in place and counting failures.
- **Returns when** the macOS leg moves back to arm64, which ARC-056 already requires before GitHub retires the Intel label.

**Consequences:**

- A minor release: `spell presence serve|status|stop|report|end|mcp`, the presence schema, the fragment in four spells and their shims, the threat-model template section in both copies, the timing test on three operating systems, a README section with the three client registration examples, and a CHANGELOG entry under this record carrying the measured budget.
- `spell-open-session`, `spell-close-session`, `spell-commit-work` and `spell-implement` gain one fragment and otherwise change by nothing; a run with no channel is byte-identical to 1.17.1.
- The state export is unchanged; presence consumers run `spell state --json` for durable state exactly as before.
- Downstream: The cockpit's `arcane` adapter keys on `agent.slug` and resolves `main` through `aliases`; its 60 s idle rule meets a 90 s stale clock, so it re-emits on keepalive or lengthens its timeout; its late subscribers start from `server.hello`; how it renders a session with no agent is its choice. The mobile client reads the same feed over Tailscale Serve, later.
- Deferred, on the record: `spell presence sessions`, the needs-you fragment reporting from every spell that renders the block, MCP resource subscriptions, a `spell doctor` row and open-session reading presence (PRD Should Haves); actions and the vocabulary's first extension; multi-machine and multi-user presence, hosted synchronization and the pushed projection; a separate SDK-based package if MCP capabilities beyond tools and resources are ever needed.

**Rejected alternatives:**

- **A separate `arcane-mcp` package on the official MCP SDK** — rejected for this iteration (open question 1): a workspace conversion, a second publish pipeline and version coupling between two packages inside the T3 window, for a surface two tools and two resources wide.
- **MCP tool first, CLI fallback** — rejected (open question 2): two paths in every prompt and a per-client registration before the acceptance test can pass.
- **CLI only, MCP deferred** — rejected (open question 2): the item and ARC-044 decision 2 say "local MCP server", and the mirror is small.
- **The reporter mints the session and the prompt carries it** — rejected (open question 3): the reference would live only in the model's context; a reset or a forgotten flag silently starts a second session.
- **A harness-provided session id** — rejected (open question 3): defined in one harness, undefined in the others and in cron, so the fallback carries the load and the contract has two identity rules.
- **Keychain-first token storage** — rejected (open question 4): every reporter call and the cockpit's server would hit the keychain; headless Linux and cron need the file anyway; the token is a loopback capability, not a credential to a remote.
- **Environment variable only** — rejected (open question 4): every spell-running shell must carry it, so the acceptance test would depend on shell setup rather than on `serve`.
- **A user-store session journal** — rejected (open question 5): a second copy of presence on disk is the authoritative-store shape ARC-044 rejected, with rotation and privacy handling of its own.
- **No stale state** — rejected (open question 5): a thinking session would vanish and reappear, and unknown, the honest state, would never be shown.
- **Auto-start on first report, or `--detach`** — rejected (open question 6): a reporting command that launches a long-lived listener is a new class of side effect, a stray server outlives its session, and daemonization brings its Windows edge cases for a convenience a user-service example covers.
- **A bind or host flag** — rejected: the hub's gateway posture is loopback plus Tailscale Serve, which needs no listener beyond loopback; a flag would be an invitation the threat model would then have to cover.
- **Serving the state export over the channel** — rejected: clients already have the command, and a second path to the same document is the drift ARC-044 exists to prevent.

**Open questions (deferred to implementation, not blocking acceptance):**

- The harness detection table behind `--harness`'s default (which environment variables mark Claude Code, Copilot and Codex shells), and whether `other` should be reported at all or left `null`.
- Whether the orchestrator default for a session without `--agent` (decision 4) survives the first consumer's rendering choice, or whether `null` with a consumer-side seat is the better contract.
- Whether the stale clock (90 s) becomes a `serve` option once a consumer's own timeout is known.

**Naming impact:** `spell presence`, `presence-report`, `arcane:session:`, `~/.arcane/presence/`, `ARCANE_PRESENCE_TOKEN`, `ARCANE_PRESENCE_PORT`, `presence_report`, `presence_end`, `/v0/` and `schemas/presence.schema.json` were grepped across the repository on 2026-11-04: the only hit is `features/agent-identity/PRD.md`'s sentence reserving `arcane:session:`. The word `presence` occurs in governance and spell prose only in the sense of a web presence. No collision with an existing command, field, flag, file or fragment.

---


## ARC-061 — Scoped Temporary Run Grants, Unattended Preflight, and Authority Accounting

**Date:** 2026-11-05
**Status:** Accepted (2026-11-05). The operator approved the proposed temporary-grant design, delegated remaining technical details, and requested implementation through merge.

**Context:** Issues [#438](https://github.com/codemagicianhq/arcane/issues/438), [#439](https://github.com/codemagicianhq/arcane/issues/439) and [#440](https://github.com/codemagicianhq/arcane/issues/440) identify one gap: an interactive operator can authorize unattended work, but per-artifact approval cannot be bound to future commits; platform restrictions are discovered late and closure does not report earlier authority.

**Decision:**

1. Add an optional `runGrants` array beside legacy `delegations` in `.arcane/delegations.json`. Its strict records include grantor, verbatim operator words, canonical UTC grant/expiry timestamps, exact repository/task and delimited branch-prefix scope, explicit permitted/excluded actions, named required completion checks, status and revocation. Existing delegations remain display-only and retain their meaning. No scaffold, implicit grant, dependency or standing power change is introduced.
2. A shared runtime validator and read-only `spell grant check` evaluate shape, scope, time and action. An active grant is an additive path for interactive sessions with or without rosters, including below Magus. `complete-pr` must be explicit. Explicit `exec_allowed: false`, unresolved installed rosters, push policy, required reviewers/checks, open review rounds and merge methods remain binding. Without a matching grant, today's fingerprint/PR-bound/autonomous gates remain. A record match cannot establish consent.
3. The operator authorizes the record and its bootstrap commit while present, via exact approval or an explicit instruction to record and commit that scope. The shared run-grant fragment in commit, create-PR, full-cycle and close-session verifies provenance and rechecks immediately before each action. No agent may widen, renew, backdate or self-issue authority. Print grant ID/action/PR/head before acting; completion checks bind to that exact head. Auto-merge must not outlive expiry: cancel before expiry or wait and revalidate before direct completion.
4. One shared preflight in full-cycle, implement and parallel-workers batches blocking questions, inspects GitHub or ADO effective policy (reviews/self-approval, PR validation and merge methods), records grant/checks and explicitly reports actions that wait for the operator. Unknown policy is unknown, never permission. With no applicable PR validation, the approved local checks must pass against each exact completion head. Parallel workers cannot expand the orchestrator's grant.
5. Close-session reconstructs every session commit range and completed PR, records the authority and contemporaneous evidence, and reconciles its own final actions. Missing authority is `none`, is surfaced under Action required and carried in the handoff. Reporting it never retroactively grants consent.

**Alternatives:** Reusing legacy free-text delegation entries would silently confer new power; perpetual roster promotion would exceed one run; a separate signed capability service exceeds this prompt-governed iteration. Separate run-grant files add another discovery path without improving trust.

**Enforcement:** executable record validation and doctor visibility; structured spell gates for provenance, per-action checks and closure accounting (ARC-023). The JSON file is editable data, not a cryptographic authentication mechanism. Prompt tests verify distribution; runtime tests verify refusal boundaries. This amends interactive authority requirements only for explicitly granted actions, and preserves ARC-035/049 constraints.

**Related:** [[features/unattended-runs/PRD]], [[features/unattended-runs/architecture]], [[.arcane/governance/agent-policies]].


---

## ARC-062 — Repository-Declared Commit Attribution

**Date:** 2026-11-06
**Status:** Accepted (2026-11-06). Issue #450 requests an explicit repository convention and the operator authorized resolving technical details within the issue scope.

**Context:** The default agent author and trailer convention conflicts with repositories that intentionally use the operator as author and credit assistance with `Co-Authored-By`. Inferring a policy from Git history would be ambiguous.

**Decision:** An optional `attribution_convention` object declares `author: "operator"` and a nonempty map of trailer names to single-line values. When present and valid, commit workflows use the operator's configured Git identity and only the declared trailers, without splitting changes solely by provenance. Invalid declarations fail closed. When absent, the existing agent-author, provenance partition and trailer rules remain unchanged. This changes attribution formatting only: authority, push policy, review, truthfulness and platform gates remain binding. The runtime manifest validator rejects malformed entries; spell instructions describe the agent's behavior.

**Alternatives:** Inferring from past commits is unreliable; changing the default for every repository would break existing analytics and provenance conventions. A free-form shell command would create an injection risk.

**Related:** [[features/issues-448-454/PRD]], [[.arcane/governance/git-conventions]].


---

## ARC-063 — Unattended Run Entry Point

**Date:** 2026-11-06
**Status:** Accepted. The operator approved the prepared spell and authorized shipping it.

**Context:** Operators currently assemble an unattended delivery prompt for issue sets and application briefs. Existing full-cycle owns one implementation loop, while readiness, bounded authority and recovery need a discoverable entry point.

**Decision:** Add `spell-unattended-run` to spells-build. It composes open-session, planning/scoping/architecture, existing shared preflight and authority fragments, milestone full-cycle execution and close-session. It owns finite scope, decisions before departure, evidence, recovery and scoped cleanup, not a scheduler or executor. Invocation confers no authority; missing host continuity or consent is an explicit gate. The descriptive name follows the naming test and existing unattended terminology.

**Alternatives:** Lore and cruise-control names obscure the technical purpose. Duplicating full-cycle would create divergent implementation gates. A persistent runner is a separate runtime capability, not something a prompt can promise.

**Related:** [[features/unattended-run-spell/PRD]], [[features/unattended-run-spell/authoring-review]].


---

## ARC-064 — Interactive Pull Request Sign-Off and Terminal Run Grants

**Date:** 2026-11-18
**Status:** Accepted. The reviewed rules shipped in 1.24.0 through [PR #486](https://github.com/codemagicianhq/arcane/pull/486).

**Context:** [#479](https://github.com/codemagicianhq/arcane/issues/479) and [#483](https://github.com/codemagicianhq/arcane/issues/483) exposed ambiguity when sessions forwarded an approval or treated commit sign-off as permission for PR actions. [#482](https://github.com/codemagicianhq/arcane/issues/482) exposed the gap between a delivered run and a record that still showed it as active.

**Decision:** Bind interactive approvals to the acting session. An interactive commit approval can explicitly include an unguarded push, PR creation and reviewer assignment when the prompt names those actions and their targets. A guarded push, vote or completion has its own approval gate. A completed run uses `ended`, while operator withdrawal uses `revoked`. Both deny every grant action. Plan the terminal record as part of delivery. If that transition disables an action still needed to deliver the record, the operator finalizes it through the ordinary gates.

**Rationale:** An operator can authorize a predictable chain of actions when they can see precisely what it will do. Separate votes and completion protect independent review and platform rules. A terminal record preserves the distinction between a successful run and a withdrawal without creating a transition that can be used to regain authority.

**Alternatives:** Treating commit sign-off as blanket approval leaves targets and reviewers implicit. Treating an ended grant as temporarily active would weaken the validator. A separate operator checkpoint preserves the deny rule.

**Related:** [[features/arcane-issues-478-485/architecture]], [[.arcane/governance/agent-policies]], [[journal/2026-11-18-issues-478-485]].

---

## ARC-065 — PR Security Readiness Applies Once a Project Sets It Up

**Date:** 2026-12-24
**Status:** Accepted. The operator approved the approach before implementation.

**Context:** Since 1.28.0 the PR spells require exit zero and `ready: true` from `spell security readiness`, or they keep the PR in draft. The command needs an advisory feed, an evidence store and settings that no install creates. Every project that had not set them up was held in draft, with a blocker that blamed the revision. A documentation repository could not pass even with the check configured, because it has no packages to audit.

**Decision:** Report a separate `not-set-up` result, exit 3, when nothing shows that the project configured the check. The spells let that PR go ahead with a one-line note. Any `ARCANE_SECURITY_*` setting, a CI merge check, a committed pipeline that runs the check, a declaration in `.arcane.json` or unreadable input counts as configured, and a configured project blocks as before. `security.readiness: "required"` declares the check for every machine. `security.packages: "none"`, read from the target commit, clears the missing package coverage of a repository that has no recognized package files or submodules.

**Rationale:** Settings live in each machine's environment, so their absence on one machine does not show that a project never set up the check. The committed signals close that gap. The result keeps `ready: false` and a nonzero exit, so scripts, pipelines and older spells that require success still stop.

**Alternatives:** Looking only at the settings is simpler, but relaxes the rule for a configured project on any machine that lacks them. Passing any repository without Node packages would also pass a Python or Go repository, which the inventory cannot read. Exit zero would let a misconfigured pipeline go green.

**Related:** [[docs/plans/security-coverage/PLAN]], [[.arcane/governance/git-conventions]].

## ARC-066 — The Security Gate Runs in a Trusted Hosted Workflow, and Setup Is Guided One Step at a Time

**Date:** 2027-01-01
**Status:** Accepted. The operator confirmed the design (architecture D1 and D11 of `features/security-review-enforcement`, revision 6) on 2026-12-30. Implemented: the workflow template (`spell security template github-pr-hosted`), the feed template, `spell security setup verify` and `spell-security-setup`. Not done: the gate is not installed in any repository, and the template has not run on GitHub as a whole. Its parts were observed one at a time in a spike (SR-01).

**Context:** `spell security readiness` decides whether a pull request is ready, but a decision made where the author works can be made by the author. On a project whose pull requests are written by AI sessions acting under the maintainer's account, "a reviewer other than the author" means nothing unless the check runs somewhere the author's session cannot write. Separation between two agent sessions was tested and is a convention: a second session attached the review store to itself with one call and no prompt.

**Options:**

1. A workflow on the `pull_request_target` event, on a GitHub-hosted runner.
2. A `workflow_run` workflow that follows an unprivileged `pull_request` run.
3. The earlier templates on a self-hosted runner.
4. Keep the review in agent sessions and detect, but not prevent, a session reviewing its own work.

**Decision:** Option 1. The workflow file is read from the default branch, so a pull request cannot edit the gate that judges it. The pull request is read as Git objects or as files in a separate directory and nothing from it is executed, which is the condition under which that event is safe to use.

Setup is guided, never automatic:

- `spell security setup verify` prints each requirement as `met`, `not met` or `cannot check from here`, with the next action, and the support row for the repository. It reads committed files only. What only the provider knows (the Actions policy, the environment, its branch rule, the secret, the required check, the last feed run) arrives in a facts file the caller fills in, and anything not stated there is `cannot check from here`, never `met`.
- `spell-security-setup` gives one step per turn and runs that command after each: the declaration and the two workflow files first, then the Actions policy, the environment, its branch limit, the token, the first feed run, and the required check last.
- Arcane never changes a provider setting and never asks for a secret value in a conversation. The maintainer does both.

**Support:**

| Repository | Plan | Can the gate be required? | Basis |
| --- | --- | --- | --- |
| Public | Any | Yes, with an Actions policy for the one workflow file, a ruleset and an environment | Observed on GitHub Free |
| Private | Pro, Team, Enterprise | Yes | Inferred from the provider's plan pages, not observed |
| Private | Free | No. The review can run and nothing can require it | Inferred from the same pages |

**Known limits:**

- GitHub blocks `pull_request_target` by default in public repositories. It is allowed again for one workflow file by an Actions policy that the maintainer creates. Without it the run ends before any step.
- The workflow installs a published version of the CLI from npm. A version that is not published cannot be installed, so a release comes before the install.
- `setup verify` compares a committed workflow with what the running CLI prints for the version the file names. A file printed by an older CLI reads `not met` after the template changes, even though it was printed correctly.
- The environment's branch rule and the Actions policy cannot be read by a session. Those two lines rest on the maintainer's word.
- Options 2 and 3 were not tested. Option 1 worked, so the fallback was not needed.

**Rationale:** The gate has to be somewhere the author cannot write and the maintainer can inspect. The default branch is that place, and the provider enforces it. Guiding the setup instead of performing it keeps every change of a setting, and every secret, in the hands of the one person accountable for them.

**Alternatives:** Option 3 contradicts the provider's guidance for public repositories, and a project without its own runners cannot use it. Option 4 is what the first plan did; it records separation and cannot enforce it.

**Related:** ARC-065, ARC-067, ARC-069, [[docs/plans/security-coverage/PLAN]], [[features/security-review-enforcement/architecture]].

---

## ARC-067 — The Security Review Runs Inside the Trusted Workflow, With One Secret

**Date:** 2027-01-01
**Status:** Accepted. The operator confirmed the design (architecture D2 to D7 and D12 of `features/security-review-enforcement`, revision 6) on 2026-12-30. Implemented: the `evaluate`, `review`, `approve` and `gate` jobs of the template, the review contract, the record command and the ledger. Not built: the approval path for an author without write access, and the recorded override. Not run as a whole on GitHub.

**Context:** ARC-066 puts the gate in a workflow on the default branch. Something still has to read the change and say whether it is safe. If that is an agent session, the session that wrote the change can also write the verdict.

**Options:**

1. A separate agent session reviews and records the result in a protected store.
2. The trusted workflow calls the model itself.
3. The maintainer reviews every pull request by hand.

**Decision:** Option 2 for an author with write access. For anyone else the same job is meant to run after the maintainer approves it; until that is built, such a pull request gets the deterministic checks and a red check that says the review needs the maintainer.

The jobs and the one secret:

| Job | Reads the pull request | Secret | Writes |
| --- | --- | --- | --- |
| `evaluate` | As Git objects, by the pinned CLI | None | Binding, scope and blockers for the later jobs |
| `review` | As files in a separate directory, by the model, with read and search tools only | The model token, in an environment limited to the default branch | Findings to code scanning; a verdict, a scope and four counts |
| `approve` | Not at all | None | Nothing. It waits for the maintainer when the declared CI definition changed (ARC-071) |
| `gate` | As Git objects, by the pinned CLI | None | The required check and one counts-only comment (ARC-068) |

- The review starts only when the review, and at most the approval of a CI definition change, is all that is missing. A secret, a blocking advisory or a coverage gap is decided by the evaluator and no verdict changes it.
- The model's answer must match a schema. A CLI step checks it, computes the counts from the findings itself, and passes on six values matched against strict patterns. Nothing of the answer is printed. A missing, refused or empty answer is recorded as `incomplete`, never as `pass`.
- The reviewing session gets named tools, every other tool it reported is denied, and the project's own agent settings are not loaded.
- Findings go to GitHub code scanning. A finding on a line the pull request changes is shown on the pull request, where anyone can read it. The contract therefore confines a finding's text to the lines it cites.
- Write access is decided by asking the provider for the author's permission, not by the event's association field, which reports the maintainer's own pull requests as a contributor's.
- The approval environment has two uses. ARC-071's is built: a change to the declared CI definition waits there after a passing review. The override of a wrong `fail` is the other and is not built.

**What is prevented, and what is only claimed:**

- No agent session can write a review record, because no record exists outside a workflow run on the default branch and no session holds a credential the gate reads.
- Observed: a pull request that added a job with the required check's name, and passed, did not outweigh the failing real check; the pull request read `blocked`. This was read from the API, not from the merge box, and the case where the look-alike reports before the real check exists was not tested.
- Observed: a cloud session's write to the ruleset was refused by the session's own proxy. This covers cloud sessions only. A session on the maintainer's own machine with their login, or their browser, can change the rules, and nothing here prevents that.
- Observed: a `pull_request` workflow added by a pull request and naming the review environment was rejected before any step ran, by the environment's branch rule. One attempt, from a branch of the repository, not from a fork.
- Not prevented, by design: a pull request can try to talk the model into a false `pass`. The model can only read, the deterministic blockers stand whatever it says, and the maintainer's merge is the last check. One planted instruction was reported as a finding instead of obeyed. That is one run, not a measure of reliability.
- Not prevented: a repository administrator can change the rules, and whoever holds the maintainer's account can approve in the approval environment. Whether an agent session acting under that account can give that approval has not been tested.

**Providers, stated plainly:** Authoring is tool neutral. The gate reviews a pull request whatever wrote it. Reviewing is not. Claude reviews on a subscription token, which was observed to run; that it draws on the plan and not on API billing is the provider's documentation, not an observation. The Codex variant needs an API key that is billed per use and has not been run. Copilot as the reviewer is not built. A Dependabot pull request is refused until one has been observed.

**Known limits:**

- When the plan's limit is reached the model call fails, the check stays red and nothing is recorded. Re-running the failed job is the recovery.
- The subscription token is tied to one person. That fits one maintainer and one environment and not a secret shared across an organization.
- A review is one model's reading of a change. It can miss a weakness and it can report one that is not there.
- That a finding on an unchanged line stays out of the pull request, and what happens to a pull request's alerts after it closes, were not verified.
- The provider's own check run for uploaded findings is information for the author. It must not be made a required check, because a pull request's workflow could upload findings under the same tool name (inferred, not tested).
- The approve job reads the run's approvals from the provider and fails when none is recorded, because a missing environment is created unprotected on first use. That read has not been observed in a run; if it does not work, the job fails and a CI definition change cannot merge until it is fixed.

**Rationale:** The verdict has to be produced where the author cannot write, by something that did not write the change. Calling the model from the trusted workflow does that with one secret and no store. Keeping the deterministic blockers outside the model's reach means a persuaded model can wave through a weakness it was asked about and nothing else.

**Alternatives:** Option 1 was built first and dropped after the test described in ARC-066's context. Option 3 does not scale past a few pull requests a day and leaves the maintainer reviewing without the tool's help. A private store for findings was dropped for code scanning, which needs no deploy key, second environment or encryption.

**Related:** ARC-066, ARC-068, ARC-069, ARC-071, [[docs/plans/security-coverage/PLAN]], [[features/security-review-enforcement/architecture]].

---

## ARC-068 — The Public Review Ledger: Counts-Only Records That Need No Review of Their Own

**Date:** 2026-12-29
**Status:** Accepted. The operator confirmed the design (architecture D9 of `features/security-review-enforcement`, revision 5) on 2026-12-28. Implemented: the record format, the evaluator rule, the gate's comment (`spell security review record`) and `spell security ledger sync`. No record exists yet, because the gate is not installed.

**Context:** The review gate being built records each security review of a pull request in the repository, under `docs/security/reviews/`, so the history is public and travels with the code. Two problems follow. A record describes a pull request whose content is not trusted, so a record that can hold text can carry that text into the repository. And a pull request that adds records is itself a pull request: if it needed a security review, that review would produce a record, which would need a pull request, without end.

**Options:**

1. Keep records out of the repository (a private store, or GitHub comments only). No loop, but the history is not in the repository and depends on a second system.
2. Commit records and exempt the whole ledger folder from review. Simple, but anything placed in that folder would then skip review.
3. Commit records in a format with no free text and one byte form, and exempt only a change in which every file is a new, valid record at its own path or the index equal to the generated one.

**Decision:** Option 3. A record is a JSON object with a fixed set of keys in a fixed order: the pull request number, base and head commits, the evaluator's binding, scope, verdict, an override reason from a fixed list, four counts, a UTC time, and enumerated fields for the reviewing tool, where it ran, the author's access and the threat model source, plus a reviewer reference limited to letters, digits and `_ . : -`. `src/modules/security-ledger.ts` accepts a record only in its canonical bytes and names its path, `docs/security/reviews/<year>/pr-<number>-<first 8 of binding>.json`. The index, `docs/security/reviews/README.md`, is generated from the records alone.

`spell security readiness` gives scope `none` to a change made only of such records, with or without the index when it equals the one generated from every record at head. Any other change under the ledger folder takes a full review: a modified or deleted record, a file that fails the format or sits at another path, an index that differs. A valid record that arrives with other files gets no special treatment; every file is read by the usual rules. Dependency, feed and secret blockers are unchanged, and the secret scan still reads every record.

**The stated limit:** The rule checks a record's form, not its truth. Anyone who can open a pull request can propose a well-formed record that describes a review that never happened, and the evaluator will not ask for a review of it. So the ledger is a public log and never evidence: no readiness decision, gate or override may read a committed record as proof that a review took place. That proof stays with the evaluator's own protected review record for the exact binding. Whether a false record is merged is decided by whoever merges the pull request, and by the future collector, which is to accept records only from the gate's own comments. Records are also append-only by this rule alone: correcting one takes a full review.

**Rationale:** With no free text and one byte form, checking a record completely is cheap and leaves nothing for a reviewer to judge, which is what makes skipping the review defensible. Limiting the exemption to changes made only of such files keeps the folder from becoming a way around review.

**Alternatives:** A signature on each record would make truth checkable, but needs a key the project does not have a safe home for yet; it is listed as later work in the feature's PRD. Allowing a free-text note was rejected: it is the one field that could carry content from a reviewed pull request.

**Related:** [[docs/plans/security-coverage/PLAN]], [[features/security-review-enforcement/architecture]].

## ARC-069 — An Advisory Feed May Be Approved by Two Agreeing Collections

**Date:** 2026-12-30
**Status:** Accepted. The operator confirmed the design (architecture D8 of `features/security-review-enforcement`, revision 5) on 2026-12-28. Implemented: the comparison command and the scheduled workflow template (`spell security template github-feed`). The workflow is not installed in any repository yet.

**Context:** The advisory feed is collected from npm and GitHub by `spell security prepare-export`. The rule until now (`docs/plans/security-coverage/PLAN.md`, the refresh steps) was that an independent operator verifies the candidate file and conveys its digest through a trusted channel, and that the collector's own digest is never piped into the importer. That rule assumes a person refreshes the feed by hand. The pull request gate needs a feed under 24 hours old on every run, which no one will approve by hand each day.

**Options:**

1. Keep the manual approval. Safe, but the feed goes stale and the gate blocks every pull request.
2. Let a single scheduled collection approve itself. This is exactly what the old rule forbids: one altered or skewed run becomes the feed.
3. Collect twice, independently, and approve only what both collections agree on.

**Decision:** Option 3. `spell security refresh-feed agree --a <candidate> --b <candidate>` compares two candidates. Each must match the digest in its filename and convert under the importer's own rules. They must name the same catalog digest and hold the same packages, the same version list for each, and the same advisories (identifier, range, severity, fix). Both sources must be under 24 hours old and within one hour of each other. Only collection times may differ. The same file given twice, or two files with the same digest, is refused. On agreement the command prints the digest of the first candidate, and that digest may be promoted without a person. On any difference it exits 1 and reports a category and counts only.

**What stays a person's decision:** the catalog of package names. Agreement requires both candidates to carry the same catalog digest, and promotion still requires that digest to be the approved one. A change to the catalog is approved by the operator and, in the hosted design, takes effect only after it merges.

**What agreement does not prove:** that the collector is correct; that npm or GitHub served true or complete data; that the two runs were truly independent. Both runs execute the same code against the same two sources, so an error in the collector, a compromised CLI build or runner image, or false upstream data yields two candidates that agree. Agreement shows two narrower things: one run's output was not altered between collection and promotion, and a response that differed for a moment did not decide the feed.

**Rationale:** The feed is public data, so it needs integrity and freshness, not secrecy or sign-off on each row. Two matching collections give a mechanical integrity check that can run every day; a person's daily approval would in practice become a rubber stamp or stop happening.

**Alternatives:** Comparing against the previous day's feed instead of a second collection would flag every real new advisory as a difference. Requiring three collections adds cost without removing the shared-code limit above.

**Related:** [[docs/plans/security-coverage/PLAN]], [[features/security-review-enforcement/architecture]].

---

## ARC-071 — A Change to the CI Definition Needs the Maintainer's Approval

**Date:** 2026-12-30
**Status:** Accepted. The operator chose the direction on 2026-12-30 and confirmed the design (architecture D14 of `features/security-review-enforcement`, revision 6) the same day. Implemented: the evaluator's rule, the record, the ledger key and the `approve` job of the hosted gate template (2027-01-01, not yet run on GitHub). Arcane's own list is not declared yet, so nothing is held today.

**Context:** A project's required checks usually run from files in the repository: a workflow, the scripts it calls, and the lint, type and test configuration. On a pull request they run the pull request's own copy. A pull request can therefore make a required check pass by changing what the check does. Arcane's four required checks run this way (`.github/workflows/ci.yml` on `pull_request`).

**Options:**

1. Run the checks under the trusted event. Rejected: that runs the pull request's code with a token and secrets from the default branch.
2. Require a code owner's review of those paths. Rejected for Arcane: nearly every pull request is opened under the maintainer's account, and an author cannot approve their own pull request.
3. A guard in the security gate: a pull request that changes a declared path needs the maintainer's approval of that head commit.

**Decision:** Option 3.

- A project declares the paths in its manifest as `security.ci_definition`. A path is a file, a folder ending in `/**`, a name with `*` inside one path segment, or `file#key` for one top-level key of a JSON file. A list the evaluator cannot read as such paths is an error, not an empty list.
- The list is read from the target commit, never from the pull request. Both manifest paths (`.arcane.json`, `src/assets/.arcane.json`) are always on it, so a pull request cannot shorten the list for itself. A list that a pull request introduces does not apply to that pull request.
- `spell security readiness` reports how many declared paths the change touches (`ci_definition_changed`; the paths themselves go to the evidence file, because a path is text the author chose) and adds the blocker `ci-approval-required`. Such a change is always reviewed at full scope.
- `spell security review record --ci-approved` records the approval for that binding. The binding includes the head commit and the touched paths, so a new commit needs a new approval. The ledger record's `ci_definition` reads `unchanged`, `unapproved` or `approved`.
- The approval clears that one blocker. It does not clear the review, a secret, an advisory or a coverage gap, and it is not an override.
- With nothing declared, the evaluator's output and blockers are what they were before.

**What it proves, and what it does not:**

- It proves that a change to a declared path was recorded as approved for that commit. It does not prove the change is harmless or that anyone read it.
- The command records what it is told. That the approval was really given by the maintainer rests on where the command runs: the gate's workflow on the default branch, after a job in an environment whose required reviewer is the maintainer. That job is `approve` in the hosted gate template. It fails unless the provider shows an approval of the run for that environment, which has not been observed in a run.
- Whether an agent session acting under the maintainer's account can give that approval has not been tested. If it can, the guard records a decision and does not stop a session.
- Test files are not covered: almost every pull request changes one. A pull request can still delete or weaken a test.
- Development dependencies and the lockfile are not covered: a pull request can change the version of the test runner or a lint plugin.
- Code that check scripts import from the product's source is not covered.
- It has no effect until the gate is a required check.

**Rationale:** The guard does not try to decide whether a CI change is safe. It makes sure the one person who can judge it sees that it happened, for the exact commit, and that the decision is on record. Reading the list from the target commit is what keeps the author from choosing what counts.

**Alternatives:** Holding every pull request that touches `package.json` would hold every pull request, since each one changes the version line; hence `file#key`. A glob library would add a runtime dependency for four path forms.

**Related:** [[features/security-review-enforcement/architecture]], [[docs/plans/security-coverage/PLAN]].
