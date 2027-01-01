# Unattended run: the remaining security gate stories

Prepared with `spell-unattended-run`. This file is the run record. It is updated at each checkpoint.

## Identity

| Field | Value |
| --- | --- |
| Run and task ID | `security-gate-remaining-20270101` |
| Repository | `github.com/codemagicianhq/arcane` (read from the `origin` remote) |
| Checkout | A cloud session's container; nothing is kept there that is not pushed |
| Branch prefix | `sessions/2026-12-31-security-gate-remaining` |
| Base | `main` at `7b18d21` (read 2027-01-01 17:06 UTC) |
| Plan | `features/security-review-enforcement/stories.json`, architecture revision 6 |

## Outcome

Completion stage: draft pull requests, green on the required checks, for the operator to mark ready and merge.

| Order | Story | Milestone | Pull request |
| --- | --- | --- | --- |
| 1 | SR-20 | `spell security setup verify`; SR-01 closed in the records | first |
| 2 | SR-21 | `spell-security-setup`, one step at a time | first |
| 3 | SR-28 | The approval job for CI definition changes in the gate template | first |
| 4 | SR-13 | ARC-066, ARC-067, the plan, the threat model, the README | first |
| 5 | SR-14 | The install, prepared: rendered workflow files, catalog, manifest lines | second, never merged by the run |
| 6 | SR-15 | The written test plan only | first or second, as a file |

Exclusions: merging, approving or marking a pull request ready; any setting, secret, ruleset or required check; npm publication; spending; opening SR-15 test pull requests; more than two pull requests.

SR-28 was moved ahead of SR-14 by the agent's recommendation, stated in the plan the operator read: the live tests of the CI guard need it, and installing before it means installing twice.

## Authority

- Grant `security-gate-remaining-20270101` in `.arcane/delegations.json`, `runGrants`.
- Consent: two taps by the operator on decision cards in the project thread, 2027-01-01 16:27:27 UTC (scope) and 17:05:37 UTC (end time). The first card's written end time had passed when he tapped it, so the second card asked for a new one. The agent's first reading, that the grant ran until 20:00 UTC that day, was an extension made on its own and was withdrawn in the thread before anything was done.
- Actions: `commit`, `push`, `create-pr`, `assign-pr`. Everything else waits for the operator.
- Ends 2027-01-02 08:00 UTC, or when the run ends, or when the operator says stop (recorded as revoked).
- The commit that records this grant is authorized by the taps themselves, not by the grant. Later commits carry `Approval: grant` and `Grant: security-gate-remaining-20270101`.
- `spell grant check` is run before each action. Observed at the start: `commit` matches, `complete-pr` is refused as excluded.
- Terminal record: the run's last commit on the first pull request sets the grant to `ended`. Once the record reads `ended` in the checkout the grant authorizes nothing, so that last commit and its push go through the ordinary sign-off card, as `spell-unattended-run` requires. Anything after it does too.

## Readiness (observed 2027-01-01, 16:27 to 17:06 UTC)

- Identity: the session acts on GitHub as the operator's account (`payini`), so it cannot approve its own pull requests and does not try.
- Ruleset on `main`: required checks `Lint, typecheck, test, build`, `PR branch is rebased on target`, `Review round clear`, `Fixture tests (macos-latest)`, each pinned to GitHub Actions; merge methods merge and rebase, no squash; the branch must be up to date.
- `spell security readiness` cannot pass in the container (no evidence store), so pull requests are opened as drafts, as every earlier story of this feature was.
- Validation on each head: the 16 commands of the CI job, locally, before each commit; the four required checks on GitHub after each push.
- Independent review: none is available to the run. The operator reads the pull requests. The install pull request says in its text that it is reviewed by him because the gate does not exist yet.

## Limits

- No spending. No new dependency without stopping to ask.
- Three failures of the same operation stop that story with a checkpoint here.
- The run lasts only while the session's host keeps running. On a wake after a stop, read this file and the live state first.

## Execution

| Time (UTC) | Checkpoint |
| --- | --- |
| 2027-01-01 20:48 | After the run, at the operator's request, the commit messages of both branches were rewritten to drop one trailer line that linked to the agent's session. No file changed. The commit ids in the rows below and in the handoff are the ones from before the rewrite. After it: the grant record cbfd7c4, SR-20 caca9a2, SR-21 798bde8, SR-28 0fc89cc, SR-13 a160415, the test plan e93f486, the terminal record bad1956, the install ed90b74. This row is a commit of its own, made on the operator's sign-off. |
| 2027-01-01 17:49 | The live test plan (bca1df4) is on pull request 623. The install is prepared as draft pull request 624 (d2826df), 16 of 16 local commands, not to be merged by the run. The grant is set to `ended` in this commit, which goes through the operator's sign-off card. No granted action was taken after that edit. |
| 2027-01-01 17:34 | SR-13 (4237ec0) is committed and pushed. GitHub's seven checks were green on 13cf7f0 (read 17:33). The live test plan for SR-15 is written as `assessments/live-negative-tests.md`; no test pull request is opened. Next: the install as a second draft pull request, then the terminal record. |
| 2027-01-01 17:32 | SR-20 (73ace78), SR-21 (313bbd3) and SR-28 (13cf7f0) are committed and pushed to draft pull request 623, each after 16 of 16 local commands. SR-13 is written. Correction: this file first listed ARC-070 under SR-13. That was the agent's error; ARC-070 belongs to the deferred story for D13 and is not written in this run. |
| 2027-01-01 17:06 | Grant recorded. SR-20 is built and uncommitted in the working tree: 16 of 16 local commands passed on it before the changelog date moved to today; `check:changelog` and `check:version-bump` were re-run after. |

## Handoff

**Delivered under the grant** (2027-01-01, 17:06 to 17:49 UTC): six commits (after the one that recorded the grant, which the operator's taps authorized), their pushes to two branches, two draft pull requests, two assignments.

| Pull request | Holds | State at the handoff |
| --- | --- | --- |
| 623 | The grant and this record, SR-20, SR-21, SR-28, SR-13, the SR-15 test plan, and the terminal record | Draft. Complete once the terminal commit is signed off and pushed |
| 624 | SR-14: the two workflow files, the catalog, two manifest lines | Draft, stacked on 623. Not to be merged before its setup steps |

**Not done by the run, by design:** no merge, approval or mark-ready; no setting, secret, ruleset or required check; no npm publication; no SR-15 test pull request.

**Left open, with the reason:**

- SR-14 and SR-15 stay `passes: false`. Both need the operator's settings first.
- No independent review of any commit. The operator reads both pull requests.
- The approval job's read of a run's approvals has not been observed in a run. It fails closed. The test plan's cases d and e cover it.
- The Codex reviewer variant has never been run.
- Pull request 624 will be behind `main` once 623 merges. Bringing it up to date is a merge commit under the ordinary sign-off card.

**What only the operator can do, in order:** sign off the terminal commit; mark 623 ready and merge it; publish that version to npm; allow the trusted event for the gate's file; create the environment, limit it to `main`, enter the token; optionally create the approval environment; read and merge 624; start the feed workflow once; say yes to the live tests; add the required check last.
