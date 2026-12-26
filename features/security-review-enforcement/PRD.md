# PRD: Enforced security review on pull requests

---
tracking:
  tracking_mode: internal
  external_provider: null
  adoWorkItemId: null
  githubIssueId: null
---

Status: revision 4, 2026-12-26, awaiting the operator's confirmation. The operator approved five choices on 2026-12-25, then required that Codex and GitHub Copilot be supported and that Arcane guide the setup (revision 2, merged). Revision 3 moved the review into CI and was not confirmed: an independent re-review found that outside contributors could never pass, that the claim of preventing a self-review was untested, and that the private store was most of the setup cost. The operator asked for a revision and proposed that he review outside contributors' pull requests when approving them. Nothing in this document has been applied. No repository setting, secret, required check or manifest declaration was changed.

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
| F14 | Separation between agent sessions is not enforceable. A session with only the project repository was refused by the store, but another session attached the store to itself with one call and no prompt, and pushed. | checked: this thread, 20:55 UTC; told: the separate test thread's write-up at `/mnt/project-files/security-review-enforcement/sr-01b-reviewer-access-test.md` |
| F15 | Claude Code's GitHub Action can authenticate with a subscription token from `claude setup-token`, and such runs use the subscription instead of API billing. | told: code.claude.com/docs/en/github-actions, read through a fetch |
| F17 | Merging to `main` needs no approval: the ruleset requires zero approving reviews, no code owner review and has no bypass list, and `Review round clear` blocks only on an outstanding changes-requested review. Of the last 100 pull requests, 99 are the operator's and 1 is Dependabot's; the repository has no forks. Who else has write access could not be read. | checked: ruleset 18841659, `scripts/check-review-round.ts`, the pull request list; the collaborator list is refused to this session |
| F18 | The README invites outside pull requests. | told: the independent re-review cites `README.md:650`; not re-read by me |
| F16 | The organization is on GitHub Free with no self-hosted runners. On Free, a private repository has no branch protection, rulesets or Actions environments; a public one has all three. | told: the operator, and GitHub docs read through a fetch |

I could not check: the repository's registered runners, the classic branch protection endpoint, or the organization's plan. The session's GitHub access refuses all three.

## Target Users

- The operator of `codemagicianhq/arcane`, who merges every pull request and needs a gate he does not have to operate by hand.
- Cloud Claude sessions working on Arcane, as authors and as reviewers.
- Later, projects that install Arcane and want the same gate. Not this iteration beyond keeping it opt-in.

## Requirements

### Must Have

- **M1. A trusted gate on every pull request to `main`.** The readiness check runs for every pull request, documentation-only ones included, using a published, pinned Arcane CLI and never code from the pull request. The workflow definition and its credentials are outside what a pull request can edit. *Acceptance:* a pull request that edits or adds workflow files cannot turn the required check green or read the model token.
- **M2. Nothing the gate trusts is writable by a pull request or a session.** The feed comes from a workflow run on `main`; evidence and the review record exist only inside the gate's own run. A private store is not required. *Acceptance:* the evaluating and gating jobs hold no secret, and a pull request that changes the feed's package list does not change the feed its own evaluation uses.
- **M3. A fresh advisory feed without daily manual work.** Collection and promotion run on a schedule, and promotion still depends on an approval the collector cannot give itself. *Acceptance:* the feed stays under 24 hours old for seven consecutive days with no operator action, and a tampered candidate is refused.
- **M4. A reviewer no author can stand in for.** The review runs in the trusted workflow. The job that reads pull request text holds only the model token and read-only tools; the job that decides the check never sees the model's free text. The claim is limited to what the spike observes: whether a pull request can imitate the required check, and whether a session acting as the operator can change the rules, are tested first. *Acceptance:* no review record exists outside a workflow run on `main`; a record for a different binding does not clear `review-required`; both tests are recorded.
- **M5. A deterministic record step.** A CLI command writes the review record and the public summary from the reviewer's structured verdict, so no session hand-writes the JSON the gate trusts. *Acceptance:* the command refuses a verdict whose binding does not match the gate's current result for that pull request.
- **M6. A public review ledger in Arcane's docs.** One record per reviewed pull request under `docs/security/reviews/`, with reviewer, date, target and source commits, review scope, severity counts, verdict and the binding. No finding text, file path or line. *Acceptance:* every pull request merged after the gate goes live has a ledger record, and a schema check rejects a record that carries free text.
- **M7. Arcane is evaluated against its own threat model.** The evaluator resolves the self-hosted manifest the way the not-set-up check already does, and Arcane declares `.arcane/governance/threat-model.md`. *Acceptance:* the gate reports `threat_model: configured` for Arcane.
- **M8. Fail closed, and say why.** A FAIL or INCOMPLETE verdict keeps the check red. The author sees findings on the lines the pull request adds, so there is something to fix; findings about existing code stay private to people with write access. A wrong fail can be overridden only by the operator's recorded approval, and only the model's verdict can be overridden. *Acceptance:* a seeded pull request carrying a planted fake credential is blocked and cannot be overridden; a planted flaw is shown on its added line and nowhere in logs or summaries.
- **M9. First real test: the 31 feedback fixes.** They pass through the gate before merge, and the run is written up with what the reviews found, what they cost in sessions and time, and what broke. *Acceptance:* all merged fixes have ledger records, and the write-up exists.

- **M10. The same review for every authoring tool, and a choice of reviewing provider.** A pull request written with Claude, Codex, Copilot or by hand gets the same gate. The reviewing model is a template parameter with one contract. Stated honestly: only Claude reviews without an API bill, Codex is a billed variant, Copilot as reviewer is not built. *Acceptance:* a pull request opened by a bot account on a same-repository branch is reviewed; the template renders for `claude` and `codex`; the support matrix says the rest.
- **M12. Nothing sensitive in public logs.** *Acceptance:* a test pull request with a planted finding leaves no finding text in the run's logs, summary or artifacts.
- **M13. Outside contributors can pass.** Deterministic checks run for every pull request with no secret. For an author without write access, the model review runs when the operator approves it for that head commit. *Acceptance:* a pull request from a fork gets the deterministic result unaided and a review after the operator's approval. Built after M9.
- **M11. Arcane guides the setup and checks it.** A setup spell walks the operator through every step one at a time, and a verify command reports each requirement as met or not met with the exact fix. A blocked readiness result in a project that declares the check but has not finished setup names that command. It states up front where the gate can be enforced: not in a private repository on GitHub Free. *Acceptance:* on a repository with one setup step missing, verify exits non-zero and names that step; on a complete setup it exits zero; it prints the support matrix row that applies.

### Should Have

- **S1. Group the 31 fixes into a small number of pull requests** by the spell or governance file they touch, because of F7. *Acceptance:* the test plan names the groups before the first is opened.
- **S2. Re-run without a push.** After a review is recorded, the gate re-evaluates the same commits without a new commit on the pull request. *Acceptance:* the check turns green with the head commit unchanged.
- **S3. A cheaper path when only the target moved.** When a rebase changes the target commit but not the pull request's own changes, the reviewer confirms the earlier review still applies instead of starting over. *Acceptance:* decided and recorded in an ADR before implementation; not built if the ADR rejects it.
- **S4. A setup recipe for projects that install Arcane**, matching whatever Arcane itself uses. *Acceptance:* `docs/plans/security-coverage/PLAN.md` describes it.

### Won't Have (this iteration)

- Turning the gate on by default for projects that install Arcane. ARC-065 keeps it opt-in.
- Ecosystems other than npm, a signature service, or a hosted evidence service.
- Copilot as the reviewing provider, and enforcement in a private repository on GitHub Free, which GitHub does not offer.
- Any change to repository settings, secrets, required checks or the manifest declaration without the operator's explicit approval of that change.

## Operator choices

These are the operator's to make. Each has my recommendation and the reason.

| # | Choice | Recommended | Alternatives |
| --- | --- | --- | --- |
| 1 | Where the store lives | **Changed in revision 4, awaiting confirmation: no store is required.** Findings go to GitHub code scanning if the spike confirms it works; the private repository returns only as the fallback archive. Earlier answer: a private GitHub repository in the same organization. It is outside every checkout, access is controlled per repository, it has history, and it costs nothing I know of. | A machine the operator runs as a self-hosted runner (matches today's templates exactly, but see F9 and it needs upkeep). A cloud storage bucket (more setup, a new credential, a small bill). |
| 2 | Who approves the daily feed | Two independent scheduled collections that must agree before promotion. The operator approves only changes to the list of package names. A human cannot meaningfully verify a digest over thousands of packages, so a second collection is stronger evidence than a click. This changes the approval rule in `PLAN.md` and needs an ADR. | One approval click by the operator each day (if missed, every pull request blocks). Approval only on days with open pull requests. |
| 3 | Who reviews | **Revision 4, awaiting confirmation.** The trusted workflow reviews, in CI, on the operator's Claude subscription token. For an author without write access the review runs when the operator approves it. No agent session can record a review. Whether this fully prevents a self-review depends on two tests in the spike (F14, F15, F17). | The operator's proposal as stated, with no gate at all for outside contributors: rejected because it leaves the required check meaningless for the pull requests written by strangers. |
| 4 | Cost | With the recommendations above: no new paid service that I know of. Each review uses the operator's Claude plan usage, and a full repository review (F6) is the expensive case. Private-repository Actions minutes are limited on some GitHub plans; I have not verified the organization's plan. | Accept API billing for option 3's alternative. |
| 5 | Arcane versus projects that install it | For Arcane: a required check on `main`, added to the ruleset by the operator once the gate has passed the 31-fix test. For installed projects: opt-in, with a documented recipe. | On by default for new installs, which recreates the problem ARC-065 fixed on 2026-12-24. |

## Constraints

- Technical: the readiness evaluator reads committed Git objects only and never runs repository scripts (`PLAN.md:124`); the gate must keep that property. The record step and ledger schema are new CLI surface and need tests, a version bump and self-host parity.
- Technical: how the trusted gate is triggered on a public repository is unsettled (F9, F11). `spell-architect` must settle it against GitHub's current behavior, checked live, before any story depends on it.
- Business: one operator, who merges everything himself. Any design that needs him daily fails M3.
- Security: the repository is public. Finding text never goes into the repository, a check summary, a log or a public build artifact. Revision 4 relaxes one point of the first plan: a finding about a line the pull request itself adds is shown on that pull request. The reviewer reads untrusted pull request content, so it holds no write tool, its verdict is structured, and the record is written by M5's command.

## Acceptance Criteria

- [ ] A pull request to `main` cannot merge without a green readiness check from the trusted gate.
- [ ] A pull request that edits workflow files cannot turn that check green or read the model token.
- [ ] The evaluating and gating jobs hold no secret.
- [ ] A review record from the authoring session, or for another binding, leaves `review-required` in place.
- [ ] The feed stays fresh for seven days with no operator action, and a tampered candidate is refused.
- [ ] A seeded pull request with a planted fake credential is blocked and cannot be overridden.
- [ ] The gate reports Arcane's own threat model as configured.
- [ ] Every fix from issues #538 to #568 that merges has a ledger record under `docs/security/reviews/`.
- [ ] The ledger schema check rejects a record containing free text.
- [ ] A write-up of the 31-fix test exists, with findings, cost and failures.
- [ ] A pull request opened by a bot on a same-repository branch is reviewed, and the template renders for `claude` and `codex`.
- [ ] The look-alike check test and the session-changes-rules test are recorded, and the prevention claim matches them.
- [ ] A fork's pull request gets the deterministic result unaided and a review after the operator's approval.
- [ ] An override needs the operator's approval, is recorded in the ledger, and is void after a new commit.
- [ ] A planted finding is shown on its added line and leaves no text in logs, summaries or artifacts.
- [ ] The verify command exits non-zero naming a missing setup step, and zero on a complete setup.

Checked against Won't Have: no criterion needs default-on installs, another ecosystem, a signature service or Copilot as reviewer. The first criterion needs a ruleset change, which is allowed only with the operator's approval (choice 5), so it is not in conflict but it is gated on him.

## Dependencies

- The operator's answers to the five choices.
- The operator allowing the trusted event for the gate's workflow file, creating the environment and entering the model token, adding the required check to the ruleset, and approving the manifest's threat model declaration. A session must not do these.
- The paused feedback-fix work, which resumes as M9.
- New ADRs: the feed approval rule (choice 2), how ledger records land without voiding reviews (F8), the reviewer separation model (F10), and S3 if pursued.

## Open Questions

Answered in architecture.md: how ledger records land (D9), how an author learns what to fix (D6), runners and plan (none, GitHub Free).

1. Can an organization on GitHub Free allow `pull_request_target` for one workflow file? Everything depends on it. First test of the spike, with a `workflow_run` fallback.
2. Can a pull request imitate the required check, and can a session acting as the operator change a ruleset or environment? Second and third tests.
3. Does code scanning accept findings from this event and show them on added lines?
4. Should a review still expire after 24 hours when nothing changed? Inside one run it no longer matters; it matters again only if records are ever kept between runs.
5. Who besides the operator has write access? Unread by me; only he can see it, under repository Settings, Collaborators.

Related: [[features/security-review-enforcement/architecture]], [[docs/plans/security-coverage/PLAN]], [[.arcane/spells/spell-security-review]], [[DECISIONS]].
