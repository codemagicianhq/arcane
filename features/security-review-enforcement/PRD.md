# PRD: Enforced security review on pull requests

---
tracking:
  tracking_mode: internal
  external_provider: null
  adoWorkItemId: null
  githubIssueId: null
---

Status: plan approved by the operator on 2026-12-25 (five choices, decision card). Revised the same day for his added requirement that Codex and GitHub Copilot can perform the review and that Arcane guides the setup; the revision changes choice 3 and awaits his confirmation. Nothing in this document has been applied. No repository setting, secret, required check or manifest declaration was changed.

Evidence labels used below: **checked** (I ran or read it in this session), **inferred** (follows from code I read, not run), **told** (reported by another session, by memory notes or by a fetched web page, not confirmed by me).

## Problem Statement

Arcane declares that every pull request needs a passing `spell security readiness` result, and its spells hold a pull request in draft without one. Nothing can produce that result today, so the rule is either blocking honest work or being stepped around by the operator marking pull requests ready by hand. The operator decided on 2026-12-25 to make the review real: enforced by Arcane, performed by Claude sessions in the cloud, recorded in Arcane's docs, and proven first on the 31 paused feedback fixes (issues #538 to #568).

What exists, and what is missing:

| # | Finding | Evidence |
| --- | --- | --- |
| F1 | No workflow runs the readiness check. The three workflows are `ci.yml`, `publish.yml` and `release-drift.yml`, and none mentions `security` or `ARCANE_SECURITY_`. | checked: `grep` over `.github/workflows/` returned nothing |
| F2 | The manifest declares the check as required, so it blocks on every machine that lacks the settings. In the cloud container the command returns `{"ready":false,"blockers":["invalid-revision-or-unavailable-evidence"]}`, exit 1, with no `ARCANE_SECURITY_*` variable defined. | checked: `src/assets/.arcane.json:5-7`; ran the command |
| F3 | `main`'s ruleset requires four status checks, zero approving reviews, and has no bypass actors. The readiness check is not among them. | checked: ruleset 18841659 through the API |
| F4 | A review record is a JSON file whose `reviewer` is free text. There is no signature. Trust rests entirely on who can write to the review directory. A record expires after 24 hours. | checked: `src/modules/security-readiness.ts:196-209`, `docs/plans/security-coverage/PLAN.md:163` |
| F5 | The evaluator looks for a threat model in the root `.arcane.json`, `security/threat-model.md` and `docs/threat-model.md`. Arcane has no root `.arcane.json`, and its threat model is at `.arcane/governance/threat-model.md`. Arcane is therefore evaluated against the generic fallback, which forces a review on every pull request, documentation-only ones included. | checked: `security-readiness.ts:154-168`, `git ls-files`; the consequence is inferred, not run |
| F6 | Any change under `.claude`, `.agents`, `.arcane/governance`, `.github/workflows` or to `.arcane.json` demands a full repository review, not a focused one. Spell changes regenerate client wrappers under `.claude`, so most spell fixes fall in this class. | checked: `security-readiness.ts:170`; 3 of the last 5 merged pull requests touched such paths by my approximation of that pattern |
| F7 | The review binding includes the target commit. `main` requires branches to be up to date, so every merge to `main` changes the binding of every other open pull request and voids its review. 31 separate pull requests merged in sequence would need far more than 31 reviews. | checked: `security-readiness.ts:276`, ruleset `strict_required_status_checks_policy: true`; the count is inferred |
| F8 | A summary committed to the pull request it describes changes the head commit, which voids the review it records. | inferred from `PLAN.md:122` and the binding at `security-readiness.ts:276` |
| F9 | The shipped templates need self-hosted runners (`arcane-pr-isolated`, `arcane-security`). The repository is public, and GitHub's guidance is that self-hosted runners should almost never be used for public repositories. | checked: `spell security template github-pr` output, repository visibility; the guidance is told (GitHub docs "Secure use reference", read through a fetch) |
| F10 | Cloud sessions act on GitHub under the operator's own account. An author session and a reviewer session are not distinguishable by GitHub identity alone. | told: project memory note of 2026-12-25 |
| F11 | The same fetched GitHub page says `pull_request_target` is blocked by default in public repositories from 2026-12-02. If true, the obvious way to run a trusted workflow with secrets on a public pull request is closed. | told: two GitHub Changelog entries of 2026-11-02 and 2026-12-02 carry this in their titles (search results, pages not read); the repository's own Actions policy is unread because the session's access refuses that endpoint, and a repository can reportedly re-allow the event |
| F12 | GitHub Copilot's cloud agent gets its secrets from the repository's "Agents" secrets. Every agent session in that repository receives them, and nothing scopes a secret to one session. A reviewer credential held that way is readable by an author session in the same repository. | told: GitHub docs "configure secrets and variables" and a GitHub Changelog entry, read through a fetch as stored copies; the docs page was partly summarized |
| F13 | Codex cloud removes an environment's secrets before the agent starts working; only plain environment variables stay. Agent internet access is off by default and can be enabled. Whether one repository can have two Codex environments is not stated. | told: OpenAI's cloud environment page, read through a fetch; the page is marked legacy and a newer page exists that I have not read |

I could not check: the repository's registered runners, the classic branch protection endpoint, or the organization's plan. The session's GitHub access refuses all three.

## Target Users

- The operator of `codemagicianhq/arcane`, who merges every pull request and needs a gate he does not have to operate by hand.
- Cloud Claude sessions working on Arcane, as authors and as reviewers.
- Later, projects that install Arcane and want the same gate. Not this iteration beyond keeping it opt-in.

## Requirements

### Must Have

- **M1. A trusted gate on every pull request to `main`.** The readiness check runs for every pull request, documentation-only ones included, using a published, pinned Arcane CLI and never code from the pull request. The workflow definition and its credentials are outside what a pull request can edit. *Acceptance:* a pull request that edits or adds workflow files cannot turn the required check green or read the store credential.
- **M2. A protected store outside the checkout** holding the advisory feed, the per-revision evidence and the review records. Only the gate and the reviewer can write to it. *Acceptance:* an author session with its normal access cannot create or change a file in the store.
- **M3. A fresh advisory feed without daily manual work.** Collection and promotion run on a schedule, and promotion still depends on an approval the collector cannot give itself. *Acceptance:* the feed stays under 24 hours old for seven consecutive days with no operator action, and a tampered candidate is refused.
- **M4. A separate reviewer.** The review of a pull request is done by a session that did not author it, and the passing record is written with a credential the author session does not hold. The record names the reviewing session, the pull request, both commits and the binding. *Acceptance:* a record written by the authoring session, or for a different binding, does not clear `review-required`.
- **M5. A deterministic record step.** A CLI command writes the review record and the public summary from the reviewer's structured verdict, so no session hand-writes the JSON the gate trusts. *Acceptance:* the command refuses a verdict whose binding does not match the gate's current result for that pull request.
- **M6. A public review ledger in Arcane's docs.** One record per reviewed pull request under `docs/security/reviews/`, with reviewer, date, target and source commits, review scope, severity counts, verdict and the binding as the reference into the protected store. No finding text, file path or line. *Acceptance:* every pull request merged after the gate goes live has a ledger record, and a schema check rejects a record that carries free text.
- **M7. Arcane is evaluated against its own threat model.** The evaluator resolves the self-hosted manifest the way the not-set-up check already does, and Arcane declares `.arcane/governance/threat-model.md`. *Acceptance:* the gate reports `threat_model: configured` for Arcane.
- **M8. Fail closed, and say why.** A FAIL or INCOMPLETE verdict keeps the check red. The pull request shows counts and the reference only. Finding detail stays in the store. *Acceptance:* a seeded pull request carrying a planted fake credential is blocked, and no finding text appears on GitHub.
- **M9. First real test: the 31 feedback fixes.** They pass through the gate before merge, and the run is written up with what the reviews found, what they cost in sessions and time, and what broke. *Acceptance:* all merged fixes have ledger records, and the write-up exists.

- **M10. The review works from Claude, Codex and GitHub Copilot.** The reviewer is defined by where it works, not by which tool it is: a session whose workspace is the store repository. Arcane's spells and the record command are installed there for all three clients. *Acceptance:* a review recorded from each of the three tools clears `review-required` for a test pull request, or the write-up states exactly which step that tool could not do and which fallback was used.
- **M11. Arcane guides the setup and checks it.** A setup spell walks the operator through every step one at a time, and a verify command reports each requirement as met or not met with the exact fix. A blocked readiness result in a project that declares the check but has not finished setup names that command. *Acceptance:* on a repository with one setup step missing, verify exits non-zero and names that step; on a complete setup it exits zero.

### Should Have

- **S1. Group the 31 fixes into a small number of pull requests** by the spell or governance file they touch, because of F7. *Acceptance:* the test plan names the groups before the first is opened.
- **S2. Re-run without a push.** After a review is recorded, the gate re-evaluates the same commits without a new commit on the pull request. *Acceptance:* the check turns green with the head commit unchanged.
- **S3. A cheaper path when only the target moved.** When a rebase changes the target commit but not the pull request's own changes, the reviewer confirms the earlier review still applies instead of starting over. *Acceptance:* decided and recorded in an ADR before implementation; not built if the ADR rejects it.
- **S4. A setup recipe for projects that install Arcane**, matching whatever Arcane itself uses. *Acceptance:* `docs/plans/security-coverage/PLAN.md` describes it.

### Won't Have (this iteration)

- Turning the gate on by default for projects that install Arcane. ARC-065 keeps it opt-in.
- Pull requests from forks. They stay unable to pass, as the templates state today.
- Ecosystems other than npm, a signature service, or a hosted evidence service.
- Any change to repository settings, secrets, required checks or the manifest declaration without the operator's explicit approval of that change.

## Operator choices

These are the operator's to make. Each has my recommendation and the reason.

| # | Choice | Recommended | Alternatives |
| --- | --- | --- | --- |
| 1 | Where the store lives | A private GitHub repository in the same organization. It is outside every checkout, access is controlled per repository, it has history, and it costs nothing I know of. | A machine the operator runs as a self-hosted runner (matches today's templates exactly, but see F9 and it needs upkeep). A cloud storage bucket (more setup, a new credential, a small bill). |
| 2 | Who approves the daily feed | Two independent scheduled collections that must agree before promotion. The operator approves only changes to the list of package names. A human cannot meaningfully verify a digest over thousands of packages, so a second collection is stronger evidence than a click. This changes the approval rule in `PLAN.md` and needs an ADR. | One approval click by the operator each day (if missed, every pull request blocks). Approval only on days with open pull requests. |
| 3 | How a separate reviewer is started | **Revised, awaiting confirmation.** A separate agent session per pull request, in Claude, Codex or Copilot, whose workspace is the store repository. Separation comes from repository access: an author session works in the project repository and has no write path to the store. No review environment and no reviewer credential are needed. Approved on 2026-12-25 as a Claude session in a dedicated cloud environment; that form cannot be reproduced in Copilot (F12) and is doubtful in Codex (F13). | Claude run inside the trusted workflow with an API key: stronger separation, billed per review through the API, amount not estimated. The operator starts each review by hand. |
| 4 | Cost | With the recommendations above: no new paid service that I know of. Each review uses the operator's Claude plan usage, and a full repository review (F6) is the expensive case. Private-repository Actions minutes are limited on some GitHub plans; I have not verified the organization's plan. | Accept API billing for option 3's alternative. |
| 5 | Arcane versus projects that install it | For Arcane: a required check on `main`, added to the ruleset by the operator once the gate has passed the 31-fix test. For installed projects: opt-in, with a documented recipe. | On by default for new installs, which recreates the problem ARC-065 fixed on 2026-12-24. |

## Constraints

- Technical: the readiness evaluator reads committed Git objects only and never runs repository scripts (`PLAN.md:124`); the gate must keep that property. The record step and ledger schema are new CLI surface and need tests, a version bump and self-host parity.
- Technical: how the trusted gate is triggered on a public repository is unsettled (F9, F11). `spell-architect` must settle it against GitHub's current behavior, checked live, before any story depends on it.
- Business: one operator, who merges everything himself. Any design that needs him daily fails M3.
- Security: the repository is public. Finding text never goes into the repository, a pull request comment, a check summary or a public build artifact. The reviewer reads untrusted pull request content while holding a write credential, so its verdict must be structured and the record written by M5's command, not by free-form output.

## Acceptance Criteria

- [ ] A pull request to `main` cannot merge without a green readiness check from the trusted gate.
- [ ] A pull request that edits workflow files cannot turn that check green or read the store credential.
- [ ] An author session cannot write to the store with its normal access.
- [ ] A review record from the authoring session, or for another binding, leaves `review-required` in place.
- [ ] The feed stays fresh for seven days with no operator action, and a tampered candidate is refused.
- [ ] A seeded pull request with a planted fake credential is blocked, with no finding text on GitHub.
- [ ] The gate reports Arcane's own threat model as configured.
- [ ] Every fix from issues #538 to #568 that merges has a ledger record under `docs/security/reviews/`.
- [ ] The ledger schema check rejects a record containing free text.
- [ ] A write-up of the 31-fix test exists, with findings, cost and failures.
- [ ] A review recorded from each of Claude, Codex and Copilot clears `review-required`, or the write-up names the step that tool could not do and the fallback used.
- [ ] The verify command exits non-zero naming a missing setup step, and zero on a complete setup.

Checked against Won't Have: no criterion needs default-on installs, fork pull requests, another ecosystem or a signature service. The first criterion needs a ruleset change, which is allowed only with the operator's approval (choice 5), so it is not in conflict but it is gated on him.

## Dependencies

- The operator's answers to the five choices.
- The operator creating the store and its credential, adding the required check to the ruleset, and approving the manifest's threat model declaration. A session must not do these.
- The paused feedback-fix work, which resumes as M9.
- New ADRs: the feed approval rule (choice 2), how ledger records land without voiding reviews (F8), the reviewer separation model (F10), and S3 if pursued.

## Open Questions

1. How does a ledger record reach `main` without needing its own review forever? My recommendation: records land in a record-only pull request, batched, and the evaluator treats a change consisting solely of schema-valid ledger records as needing no review. The alternative is a protected branch that holds only records.
2. How does the author session learn what to fix when findings must stay private? Options: the reviewer posts a remediation instruction that is safe to publish, with detail in the store; or the operator relays it.
3. Should a review still expire after 24 hours when the binding has not changed? The operator merges by hand and may be away longer than that.
4. Is `pull_request_target` actually blocked for this repository (F11)? If so the gate probably has to run from the store repository and report a status through an app pinned as the check's source.
5. Which runners does the organization have, and what is its GitHub plan? I could not read either.

Related: [[features/security-review-enforcement/architecture]], [[docs/plans/security-coverage/PLAN]], [[.arcane/spells/spell-security-review]], [[DECISIONS]].
