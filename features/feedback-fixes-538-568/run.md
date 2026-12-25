# Run: feedback fixes #538 to #568

Related: [[FEEDBACK]], [[.arcane/spells/spell-unattended-run]].

Scope: fix the 31 issues #538 to #568 in github.com/codemagicianhq/arcane, snapshotted when they were filed on 2026-12-25. Later issues are out of scope. Base 7dc262f62c51b33eae72fd8926e09763ab03f8bc. Branch prefix claude/project-thread-l49sej, the branch the session harness designates; the session may push nowhere else, so the branch-naming rule is not applied (see #546). Completion stage: one reviewed pull request, not merged trunk and not a published release.

## Milestones

One commit per issue, serialized, because milestones share files.

| Milestone | Issues |
| --- | --- |
| M1 Safety and correctness | #539, #544, #546, #561, #562 |
| M2 Commit and pull request flow | #540, #542, #543, #545, #554, #558, #560 |
| M3 Session open and close | #538, #551, #555, #559, #567, #568 |
| M4 Attribution and git conventions | #547, #549, #550, #552, #553, #557 |
| M5 Planning and standards | #548, #556, #563, #565, #566 |
| M6 Code changes | #541, #564 |

Design answers the operator accepted: #544, an exact fingerprint-bound operator approval lets a rosterless interactive tool run the commit; #547, a Co-Authored-By line under a withheld model names the tool only; #550, an `operator_domain` manifest field, asked once and stored; #541, scan added lines only; #538, the threshold for a short task is two minutes.

## Preflight

Observed 2026-12-25 between 09:33 and 09:55 UTC. Authenticated gh identity payini, with push and admin access; pull requests are authored as payini, so no review can be requested from that account. Target main. Merge and rebase are allowed, squash is off, and the branch is deleted on merge. The ruleset on main requires a pull request with zero approvals and four checks, with the branch up to date: Lint, typecheck, test, build; PR branch is rebased on target; Review round clear; Fixture tests (macos-latest). Classic branch protection is unknown (403). Push policy is open (the self-hosted manifest has no field).

Security readiness returns `ready: false` (`invalid-revision-or-unavailable-evidence`) in this container, which has no repository ID, approved feed or evidence store. Pull requests therefore open as drafts.

The host is a cloud session that runs only while it is kept alive; no scheduler keeps it running.

Grant feedback-fixes-538-568-2026-12-25, task feedback-fixes-538-568, expires 2026-12-26T09:49:27.000Z or when the pull request is open and assigned, whichever is earlier. The operator's words are recorded in the grant. The commit that records the grant and this file uses the operator's interactive authorization, not the grant.

| Action | Unattended | Waits for the operator |
| --- | --- | --- |
| Commit, push, create and assign the pull request | Authorized on the one branch, with hooks and push policy intact | A change of scope, risk or policy |
| Mark ready, approve, complete | Not authorized | Always: readiness is false here and the grant excludes approval and completion |
| Version bump commit | Authorized through spell-bump | Publishing a release |
| Branch deletion | Not authorized | GitHub deletes the branch on merge |

Required local checks on the exact head before each push: lint, typecheck, typecheck:all, the full test suite and build.

Closeout: the grant is set to `ended` before the final delivery commit, and that commit needs the operator's ordinary approval.

## Execution

| Milestone | Status | Commits |
| --- | --- | --- |
| M1 | pending | |
| M2 | pending | |
| M3 | pending | |
| M4 | pending | |
| M5 | pending | |
| M6 | pending | |
