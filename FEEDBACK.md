# Feedback Log

---

## Feedback — spell-commit-work push step (2026-09-29)

**Session:** Upstream Intake 2026-09 close-out and scope (routed by spell-close-session from Lessons Learned)
**Rating:** N/A   **Would use again:** N/A
**Submitted by:** developer

### Friction Points
- A push to a topic branch whose pull request had just been rebase-merged silently recreated the remote branch the merge had auto-deleted (`[new branch]`, and `origin/<trunk>...HEAD` read `2 4`, four commits ahead of trunk with two already merged); the push step has no check that the branch's PR is still open.

### Improvement Items
- [ ] Before any push, have the commit spell's push step run a provider PR-state check for the current branch (for example `gh pr list --head <branch> --state all --json number,state`), and stop with the merged PR's number when it is `MERGED` instead of pushing. <!-- upstream: filed https://github.com/codemagicianhq/arcane/issues/321 (2026-10-01) -->

### Raw Notes
> Source: `journal/2026-09-29-upstream-intake-closeout-and-scope.md`, lesson "A push to a branch whose PR just merged recreates the deleted remote branch".

## Feedback — spell-close-session handoff block (2026-09-29)

**Session:** Fix the Windows-only up02-a test path masking, ship #309 (routed by spell-close-session from Lessons Learned)
**Rating:** N/A   **Would use again:** N/A
**Submitted by:** developer

### Friction Points
- A previous session's handoff `Blockers` field stated an environment diagnosis ("the pre-push hook still fails on this machine, so every push needs `--no-verify`") as a standing fact; the next session inherited it and its opening prompt repeated it, but the cheap check (`npm test`, about 90 s) passed three times that day and the push went through the hook normally. The handoff has no way to mark an environment claim as "observed on <date>, re-verify before relying on it".

### Improvement Items
- [ ] Have spell-close-session's handoff `Blockers` and `Notes` fields require a date and a one-line verification command on any claim about the local environment (a failing hook, a broken tool, a flaky test), and have spell-open-session re-run that command before repeating the claim to the operator. <!-- upstream: filed https://github.com/codemagicianhq/arcane/issues/322 (2026-10-01) -->

### Raw Notes
> Source: `journal/2026-09-29-up02-a-windows-path-masking.md`, lesson "\"Fails deterministically\" is a claim with a date on it".

---

## Feedback — git-conventions worktree removal (2026-09-29)

**Session:** Epic 1 "Safety fixes" of the 2026-09-28 upstream intake, and the ARC-052 draft (routed by spell-close-session from Lessons Learned)
**Rating:** N/A   **Would use again:** N/A
**Submitted by:** developer

### Friction Points
- `git worktree remove --force` on a scratch worktree whose `node_modules` was a junction to the primary checkout's `node_modules` followed the junction and emptied the real directory (194 entries to 0). `npm ci` restored it and no tracked file was touched, but nothing in the governance docs that tell an agent to remove a worktree (`git-conventions.md` Post-Merge Cleanup, `spell-close-session` step 10) mentions links inside a worktree.

### Improvement Items
- [ ] Add a warning to the worktree-removal instructions in `git-conventions.md` (and the pointer in `spell-close-session` step 10): before `git worktree remove --force`, list the worktree for junctions or symlinks (for example `Get-ChildItem -Force <path> | Where-Object LinkType` on Windows) and unlink them first, because `--force` can delete through them. <!-- upstream: filed https://github.com/codemagicianhq/arcane/issues/323 (2026-10-01) -->

### Raw Notes
> Source: `journal/2026-09-29-upstream-intake-closeout-and-scope.md`, lesson "Deleting a worktree can delete the real `node_modules`". The claim that the governance docs do not mention junctions was checked with a search of `.arcane/governance`, `src/assets/.arcane/governance` and `src/assets/.arcane/spells` (no match); the `--force` behaviour is as observed once on Windows, not re-tested.

---

## Feedback — Arcane workflow (2026-09-29)

**Session:** Epic 2 "The install half of `spell update`" shipped as 1.10.0 (routed by spell-close-session from Lessons Learned)
**Rating:** N/A   **Would use again:** N/A
**Submitted by:** developer

### Friction Points
- The PR body written per `spell-create-pull-request` said "Closes #293 and #294". GitHub reads a closing keyword only for the issue reference directly after it, so the merge closed #293 and left #294 open until it was closed by hand. The template's `## Summary` gives no rule for naming several issues.
- The PRD's acceptance criterion "a fresh `init --profile full` and `update --add-new` end with the same component set" contradicted its own Won't Have (`initOnly` components stay `spell add`, ARC-052 decision 2). Neither `spell-plan` nor `spell-scope` checks a PRD's criteria against its Won't Haves, so the conflict reached implementation and had to be resolved by disclosure.

### Improvement Items
- [ ] In `spell-create-pull-request` Step 4, tell the author to write one closing keyword per issue ("Closes #293. Closes #294.") and never "Closes #A and #B", and have Step 6's report confirm each named issue's state after the merge or list it for the operator. <!-- upstream: filed https://github.com/codemagicianhq/arcane/issues/324 (2026-10-01) -->
- [ ] Add a check to `spell-plan` (and `spell-scope`'s quick-check) that reads each acceptance criterion against the PRD's Won't Have list and flags a criterion that can only hold if a Won't Have is done. <!-- upstream: filed https://github.com/codemagicianhq/arcane/issues/325 (2026-10-01) -->

### Raw Notes
> Source: `journal/2026-09-29-upstream-intake-closeout-and-scope.md`, lessons "One `Closes #N` per issue" and "An acceptance criterion can contradict its own Won't Have". The keyword behaviour was observed once on PR #313 (#293 `CLOSED`, #294 `OPEN` until `gh issue close 294`), not read from GitHub's documentation.

---

## Feedback — spell-feedback flush and disclose prompt (2026-10-02)

**Session:** Upstream intake to 1.10.2 (routed by spell-close-session from Lessons Learned)
**Rating:** N/A   **Would use again:** N/A
**Submitted by:** developer

### Friction Points
- After `spell-feedback --flush` filed five issues, each on a literal `disclose`, the operator asked where the new issues had come from and whether the session had made them. The disclose prompt named the item but not the repository the issue would be created on, and the run ended without a list tying each new issue to the `FEEDBACK.md` entry it came from. In a repository that is its own upstream, the new issues sat beside older ones from another session with no visible difference in origin.

### Improvement Items
- [ ] In `spell-feedback` Step 6, have the disclosure confirm name the target repository in full (`owner/repo`) and say that a public issue will be created there, and have Flush Mode end with a table of every issue the run created (number, URL, the `FEEDBACK.md` heading it came from). <!-- upstream: filed https://github.com/codemagicianhq/arcane/issues/332 (2026-10-04) -->

### Raw Notes
> Source: `journal/2026-10-01-intake-followups-to-1.10.2.md`, lesson "A disclose prompt should say where the issue lands".

## Feedback — git-conventions Required Commit Trailers (2026-10-04)

**Session:** Issue wave #297–#299, #321–#325 (routed by spell-close-session from Lessons Learned)
**Rating:** N/A   **Would use again:** N/A
**Submitted by:** developer

### Friction Points
- The agent runtime in this session may not put a model identifier in commit messages. The Required Commit Trailers table in `git-conventions.md` makes `Model` required and gives `self-reported` as the only `Model-Source` value. It has no value for a runtime that withholds its model. The session wrote `Model: withheld`, a value the standard never defined. Nothing failed, because trailers are advisory under ARC-023.

### Improvement Items
- [ ] In `git-conventions.md` Required Commit Trailers, define the value an agent uses when its runtime forbids disclosing the model, for example `Model: withheld` with `Model-Source: withheld-by-runtime`, and say whether `Agent` and `Provider` stay required in that case. <!-- upstream: filed https://github.com/codemagicianhq/arcane/issues/333 (2026-10-04) -->

### Raw Notes
> Source: `journal/2026-10-04-issue-wave-297-325.md`, lesson "This runtime withholds model identifiers, but the repo requires a `Model:` trailer".

## Feedback — spell-close-session step 10 (2026-10-04)

**Session:** After the close — #332, #333 and 1.11.2 (routed by spell-close-session from Lessons Learned)
**Rating:** N/A   **Would use again:** N/A
**Submitted by:** developer

### Friction Points
- An issue showed `closed`, and GitHub linked the closure to a merged PR, but that PR had only changed the issue's status marker in `FEEDBACK.md`. The change the issue asked for was not in the merged diff. `spell-close-session` step 10 confirms each issue the PR body closes is closed after a merge; it does not check that the merged diff contains the change the issue requested. The gap was caught only by reading the spell text by hand.

### Improvement Items
- [ ] In `spell-close-session` step 10 (and `spell-create-pull-request` Step 6's post-merge check), after confirming an issue is closed, confirm the merged diff contains the change that issue asked for, and reopen the issue with a comment when it does not. A `closed` state is not evidence the change shipped. <!-- upstream: filed https://github.com/codemagicianhq/arcane/issues/339 (2026-10-04) -->

### Raw Notes
> Source: `journal/2026-10-04-issue-wave-297-325.md`, lesson "A closed issue is not proof its change shipped".

## Feedback — Arcane workflow (2026-10-09)

**Session:** Branch naming, written once — #328 to 1.11.0 and branch naming to 1.11.4 (routed by spell-close-session from Lessons Learned)
**Rating:** N/A   **Would use again:** N/A
**Submitted by:** developer

### Friction Points
- A four-second `npm ci` run in the background, with nothing else to do, left the session idle for 73 minutes: the completion notice is delivered on the next turn, and nothing in the agent rules says to keep short work in the foreground.
- `spell-open-session`'s Mutation Guard ran `git switch -c` in a primary checkout another session was using; that session's staged files followed HEAD and its next commit landed on the new branch. The guard checks remote, branch and PR state, not whether the checkout is occupied (ARC-028 R3), and `git worktree list` cannot show a second session sharing one worktree.
- The pre-PR rebase (`spell-create-pull-request` Step 0.6) pulled in new dependencies and tests that spawn the built CLI; the pre-push suite then failed twice with a `0 test` file, because `node_modules` and `dist/` still matched the old tree. Neither spell says to reinstall and rebuild after a rebase.
- The pre-commit org-token scan (`check:staged-org-tokens`) reads every staged file whole, so a denylist added after the fact blocks any commit touching a file whose unchanged lines match; three unrelated lines on `main` had to be scrubbed before the session's own `TODO.md` and `DECISIONS.md` edits could be committed.

### Improvement Items
- [ ] In `universal-agent-rules.md` (or `agent-policies.md`), add: run any task under a few minutes in the foreground; never end a turn only to wait for a background notice. <!-- upstream: filed https://github.com/codemagicianhq/arcane/issues/538 (2026-12-25) -->
- [ ] In `spell-open-session`'s Mutation Guard and isolation-primitive selection, before `git switch -c` in the primary checkout, check `git status --short` for staged or untracked files the session did not write and the session roster for a busy peer; when either shows activity, create a linked worktree from the trunk instead (ARC-028 R3), and never repair a peer's branch. <!-- upstream: filed https://github.com/codemagicianhq/arcane/issues/539 (2026-12-25) -->
- [ ] In `spell-create-pull-request` Step 0.6 and `spell-commit-work` step 9b, after a rebase that changes `package-lock.json` or `src/`, run the dependency install and the build before the push, so the pre-push suite tests the rebased tree. <!-- upstream: filed https://github.com/codemagicianhq/arcane/issues/540 (2026-12-25) -->
- [ ] In `scripts/check-staged-org-tokens.ts`, scan only the lines a commit adds (or report unchanged-line hits as advisory), and have `spell ward` or `spell doctor` offer a repository-wide scrub when a local denylist is created, so a new denylist does not block unrelated commits. <!-- upstream: filed https://github.com/codemagicianhq/arcane/issues/541 (2026-12-25) -->

### Raw Notes
> Source: `journal/2026-10-09-branch-naming-written-once.md`, lessons "A backgrounded four-second task stalled the session for 73 minutes", "Two sessions in one primary checkout: `git switch -c` carried a peer's staged work onto my branch", "After a rebase, the suite lies until the dependencies and `dist/` match the new tree", "A local denylist blocks commits on lines nobody changed".

## Feedback — Arcane workflow (2026-10-12)

**Session:** Symlinked paths compared by real path — both TODO bugs fixed in [PR #364](https://github.com/codemagicianhq/arcane/pull/364) (routed by spell-close-session from Lessons Learned)
**Rating:** N/A   **Would use again:** N/A
**Submitted by:** developer

### Friction Points
- A commit message cited an unmerged commit by SHA (`58f1eff`). The mandatory pre-PR rebase (`spell-commit-work` step 9b, `spell-create-pull-request` Step 0.6) rewrites unmerged SHAs, so the citation was bound to go stale, and nothing in either spell or in `git-conventions.md` warns against it.
- `spell-create-pull-request` Step 4 and `spell-commit-work` step 9a2 write the PR body to `<git-dir>/arcane-pr-body.md`. In a Claude Code linked worktree that path is inside the primary checkout's `.git/worktrees/<name>/`, which Claude Code's worktree hook refuses to write; the alternative path the hook suggests cannot exist, because a linked worktree's `.git` is a gitfile.
- `spell-commit-work` step 4.5 gives two rows for an interactive commit in a repository with no roster and no active delegation: "Interactive, any power" (exact operator approval required) and, because roster identity is missing, "Missing or invalid authority" (human execution required). The step does not say which governs, or whether an exact per-commit operator approval is the explicit grant `agent-policies.md` asks for.

### Improvement Items
- [ ] In `git-conventions.md` (the commit body guidance) and `spell-commit-work` step 7, add: cite an unmerged commit by its subject, never its SHA, because the pre-PR rebase rewrites it. <!-- upstream: filed https://github.com/codemagicianhq/arcane/issues/542 (2026-12-25) -->
- [ ] In `spell-create-pull-request` Step 4 and `spell-commit-work` step 9a2, name a fallback for the body file when the git dir is not writable by the agent: a temp file outside the repository, keeping the `<!-- arcane-pr-body: <branch> -->` first line, deleted after the read-back. <!-- upstream: filed https://github.com/codemagicianhq/arcane/issues/543 (2026-12-25) -->
- [ ] In `spell-commit-work` step 4.5, say which row governs an interactive session in a repository with no roster and no active delegation, and whether an exact, fingerprint-bound operator approval of one commit counts as the explicit grant `agent-policies.md` requires. <!-- upstream: filed https://github.com/codemagicianhq/arcane/issues/544 (2026-12-25) -->

### Raw Notes
> Source: `journal/2026-10-12-symlink-realpath-compare.md`, lessons "A commit message cited an unmerged commit by SHA", "`spell-create-pull-request`'s body file cannot be written from a Claude Code worktree", "`spell-commit-work`'s authority table has two rows for a repo with no roster".

## Feedback — spell-create-pull-request (2026-10-12)

**Session:** `scripts/` and `test/` type-checked, and the opening drift check's fixes — [PR #365](https://github.com/codemagicianhq/arcane/pull/365) and [PR #367](https://github.com/codemagicianhq/arcane/pull/367) (routed by spell-close-session from Lessons Learned)
**Rating:** N/A   **Would use again:** N/A
**Submitted by:** developer

### Friction Points
- `spell-create-pull-request` Step 0 pushes a never-pushed branch (item 3) before the mandatory rebase on the target (item 6). When the target has moved, the branch reaches the remote stale, the pre-push suite runs on it, and the rebase then needs a `--force-with-lease` push and a second suite run. This session rebased first and pushed once, and said so in its report.

### Improvement Items
- [ ] In `spell-create-pull-request` Step 0, run item 6's fetch and rebase before item 3's first push, so a never-pushed branch reaches the remote once, already rebased, and `--force-with-lease` is needed only for a branch that was on the remote before the rebase. <!-- upstream: filed https://github.com/codemagicianhq/arcane/issues/545 (2026-12-25) -->

### Raw Notes
> Source: `journal/2026-10-12-typecheck-scripts-tests.md`, lesson "`spell-create-pull-request` pushes before it rebases".
> A data point for the 2026-10-12 symlink session's body-file item above: in this session's Claude Code linked worktree, the body file was written to `<git-dir>/arcane-pr-body.md` from the shell without any refusal, for both PR #365 and PR #367.

## Feedback — Arcane workflow (2026-10-13)

**Session:** Handoff release correction, PR [#354](https://github.com/codemagicianhq/arcane/pull/354), and this session's close (routed by spell-close-session from Lessons Learned)
**Rating:** N/A   **Would use again:** N/A
**Submitted by:** developer

### Friction Points
- The designated-branch rule and the branch-rename gate conflict. `CLAUDE.md` says a tool-generated branch name is renamed before a PR, and `spell-create-pull-request` Step 0's rename gate would push a new branch and delete the designated remote branch. The spell has no path for a branch the session harness designates, so the choice had to go to the operator.
- The attribution rules conflict over model names. `spell-commit-work` requires a `Model:` trailer, the runtime forbids naming the model in commits, and the attribution reminder asks for a `Co-Authored-By` line that names a model. The spell describes the `withheld` path but not how a `Co-Authored-By` line should read.
- `spell-check-drift`'s canonical-versus-installed parity rule pairs each `src/assets/` file with a root file of the same name. That produced five false "real content" findings in files outside the parity contract (`GENERATED_ROOTS` in `scripts/self-host-parity.ts`).

### Improvement Items
- [ ] In `spell-create-pull-request` Step 0 and `spell-commit-work` step 9, when the session harness designates a branch, keep that branch and report the conflict with the branch-naming rule, instead of running the rename gate. <!-- upstream: filed https://github.com/codemagicianhq/arcane/issues/546 (2026-12-25) -->
- [ ] In `spell-commit-work` step 7, state the trailer rule when the runtime forbids naming a model: use `Model: withheld` and `Model-Source: withheld-by-runtime`, and say what a `Co-Authored-By` line should name. <!-- upstream: filed https://github.com/codemagicianhq/arcane/issues/547 (2026-12-25) -->
- [ ] In `spell-check-drift`'s canonical-versus-installed parity rule, pair files only inside the managed roots of `scripts/self-host-parity.ts` (`GENERATED_ROOTS`), not by filename across `src/assets/` and the root. <!-- upstream: filed https://github.com/codemagicianhq/arcane/issues/548 (2026-12-25) -->

### Raw Notes
> Source: `journal/2026-10-13-handoff-release-correction.md`, lessons "The branch-name rule and the session's branch designation conflict", "The attribution rules conflict over model names", and "The drift check's parity pairing produced false findings".

## Feedback — Arcane workflow (2026-10-12)

**Session:** macOS test fixtures compared by real path, PR [#363](https://github.com/codemagicianhq/arcane/pull/363), and this session's close (routed by spell-close-session from Lessons Learned)
**Rating:** N/A   **Would use again:** N/A
**Submitted by:** developer

### Friction Points
- `spell-bug` step 2 resolves `tracking_mode` only from a root `.arcane.json` and asks when it is unset. Arcane's own repository keeps its self-hosted manifest at `src/assets/.arcane.json` (`tracking_mode: "internal"`), which the push-policy check already reads when the file declares `selfHosted: true`, so the spell asks a question its own repository has already answered.
- `spell-commit-work` step 3 resolves `{OPERATOR_DOMAIN}` for a CLI tool's author identity from `.arcane.json`, and neither manifest in this repository carries one, so the domain came from an earlier commit's author and the operator's choice at the approval prompt.

### Improvement Items
- [ ] In `spell-bug` step 2, and in every spell that reads `.arcane.json`, resolve the manifest the way the push-policy check does: the root file, else `src/assets/.arcane.json` when it declares `selfHosted: true`. <!-- upstream: filed https://github.com/codemagicianhq/arcane/issues/549 (2026-12-25) -->
- [ ] Give `{OPERATOR_DOMAIN}` a home in the manifest, or name a fallback in `spell-commit-work` step 3, so a CLI tool's author identity resolves without asking on every commit. <!-- upstream: filed https://github.com/codemagicianhq/arcane/issues/550 (2026-12-25) -->

### Raw Notes
> Source: `journal/2026-10-12-macos-fixture-realpath.md`, lessons "`spell-bug` read `tracking_mode` only from a root manifest this repository does not have" and "`spell-commit-work` had nowhere to read the tool author's domain from".

## Feedback — Arcane workflow (2026-10-21)

**Session:** vitest capped at 4 workers on Windows, PR [#384](https://github.com/codemagicianhq/arcane/pull/384), and this session's close (routed by spell-close-session from Lessons Learned)
**Rating:** N/A   **Would use again:** N/A
**Submitted by:** developer

### Friction Points
- Four sessions worked in one repository from separate linked worktrees on one machine, and each pre-push hook ran the full suite. Their concurrent runs timed out each other's tests: this session's measurement runs failed a sibling's hook, and its own push overlapped another sibling's hook attempt. ARC-028's isolation model and `spell-open-session`'s isolation-primitive step cover file footprints, not machine load.
- `spell-create-pull-request` Step 4 writes the description to `<git-dir>/arcane-pr-body.md`. In a linked worktree that path lies under the primary checkout's `.git/worktrees/<name>/`, where Claude Code's worktree guard refuses the Write tool, so the body went to a scratch directory instead.

### Improvement Items
- [ ] Extend ARC-028's guidance and `spell-open-session`'s isolation-primitive step to say that linked worktrees do not isolate machine load: serialize full-suite runs and pushes whose hooks run the suite across concurrent sessions on one machine, and announce heavy runs to sibling sessions before starting them. <!-- upstream: filed https://github.com/codemagicianhq/arcane/issues/551 (2026-12-25) -->
- [ ] In `spell-create-pull-request` Step 4 and `spell-commit-work` step 9a2, name a fallback body path for when `<git-dir>` lies outside the worktree root, such as the operating system's temp directory, keeping the first-line branch marker and the same checks. <!-- upstream: filed https://github.com/codemagicianhq/arcane/issues/543 (2026-12-25) -->

### Raw Notes
> Source: `journal/2026-10-21-vitest-workers-windows.md`, lessons "Linked worktrees isolate files, not the machine" and "`spell-create-pull-request`'s body path sits outside a Claude Code worktree".

## Feedback — Arcane workflow (2026-10-21)

**Session:** Typed lint, silent rules first, PR [#386](https://github.com/codemagicianhq/arcane/pull/386), and this session's close (routed by spell-close-session from Lessons Learned)
**Rating:** N/A   **Would use again:** N/A
**Submitted by:** developer

### Friction Points
- An Auto-fix conflict event from the desktop app asked for `main` to be merged into the pull request's branch and said never to rebase or force-push, while `git-conventions.md` requires a rebase on the latest `origin/<target>` before pushing and this repository lands pull requests by rebase-and-fast-forward. Neither `spell-sync-pull-request` nor `git-conventions.md` says which wins when a host tool prescribes its own conflict resolution.
- The session's model changed twice mid-task, and the harness's attribution line changed with it. The Agent Attribution Model in `git-conventions.md` assumes one model per session, so it says nothing about a commit whose content an earlier model wrote.
- `spell-create-pull-request` Step 3 takes the title's type from the majority commit type, which gave `docs` (two `docs(todo)` commits of four) for a pull request whose substance is a lint configuration and 60 source files.

### Improvement Items
- [ ] In `spell-sync-pull-request` Step 2 and `git-conventions.md`'s pre-PR guard, say that the declared merge-strategy ladder wins over a host tool's conflict default, such as an auto-fix that merges the target into the branch, and that the spell's rebase path applies to those events too. <!-- upstream: filed https://github.com/codemagicianhq/arcane/issues/552 (2026-12-25) -->
- [ ] Extend the Agent Attribution Model in `git-conventions.md` to a session whose model changes mid-task: `Model:` names the model making the commit, and the body names the part an earlier model wrote. <!-- upstream: filed https://github.com/codemagicianhq/arcane/issues/553 (2026-12-25) -->
- [ ] In `spell-create-pull-request` Step 3, take the title's type from what the pull request changes, weighing code and configuration over session documents, rather than from a count of commit types. <!-- upstream: filed https://github.com/codemagicianhq/arcane/issues/554 (2026-12-25) -->

### Raw Notes
> Source: `journal/2026-10-21-typed-lint-silent-rules.md`, lessons "Auto-fix resolves conflicts by merging; this repository lands pull requests by rebase", "A model switch mid-session needs a provenance line in the commit" and "The pull request title's majority-type rule picks `docs` for a config and code change".

## Feedback — spell-close-session (2026-10-21)

**Session:** 1.12.1, issue wave 2026-10-20 (1.12.2) and its sub-sessions (routed by spell-close-session from Lessons Learned)
**Rating:** N/A   **Would use again:** N/A
**Submitted by:** developer

### Friction Points
- Five sessions closed on 2026-10-21, and each `spell-close-session` run replaced the single `## Next Session Handoff` block. The spell has no rule for concurrent closes, so the parent session was sequenced last by hand, and every close carried the others' open items forward by reading the block on `main` first.

### Improvement Items
- [ ] Give `spell-close-session` step 5b a rule for concurrent sessions: re-read the handoff on `<remote>/<trunk>` immediately before writing, carry forward every item in it that this session cannot confirm resolved, and name the block it supersedes; and have `spell-open-session` say that the handoff it reads may come from any of several concurrent sessions. <!-- upstream: filed https://github.com/codemagicianhq/arcane/issues/555 (2026-12-25) -->

### Raw Notes
> Source: `journal/2026-10-21-issue-wave-357-359.md`, lesson "Concurrent closes rewrite one handoff block".

## Feedback — spell-commit-work (2026-11-01)

**Session:** Backport tags (#404) and this session's close (routed by spell-close-session from Lessons Learned)
**Rating:** N/A   **Would use again:** N/A
**Submitted by:** Gerardo Melendrez

### Friction Points
- In an interactive session with no agent roster, `spell-commit-work` requires exact operator approval for a commit but also says missing validated roster authority requires human execution. The session first promised execution after fingerprint approval, then treated the missing roster as an absolute block, then executed after an explicit operator instruction. The operator needed extra exchanges to discover which gate applied.

### Improvement Items
- [ ] Clarify `spell-commit-work` Step 4.5 and Step 8 for an interactive generic tool in a repository with no roster: state whether exact fingerprint approval can authorize that tool to execute the commit or whether only the human may run the command, and give one unambiguous action at the stop. <!-- upstream: filed https://github.com/codemagicianhq/arcane/issues/544 (2026-12-25) -->

### Raw Notes
> Source: `journal/2026-11-01-backport-tags.md`, lesson "An interactive commit needs its exact gate read before promising execution".

## Feedback — Arcane workflow (2026-11-02)

**Session:** Added `spell-parallel-workers` ([PR #412](https://github.com/codemagicianhq/arcane/pull/412)) (routed by spell-close-session from Lessons Learned)
**Rating:** N/A   **Would use again:** N/A
**Submitted by:** developer

### Friction Points
- A new spell that wrote out the prep-branch format failed `test/branch-naming-fragment.test.ts`, which forbids the format string outside its single source; the targeted tests passed and only the full suite caught it, and `spell-authoring-standards.md` does not say the format has one source.
- A spell that tells its reader to run another spell's steps contradicted those spells in four high-severity ways (commit authority, the order of commit, review and pull request, removal of a worktree holding uncommitted work, how a report reaches the orchestrator); only an independent read against the cited spells found them.
- The branch-naming rule names its parallel-subagent suffix `-<agent>`; the new spell puts a slice id in that position, and the rule does not say whether that is allowed.

### Improvement Items
- [ ] In `spell-authoring-standards.md`'s Distributability conventions, add: never restate the branch-naming format in a spell; refer to the rule, because `test/branch-naming-fragment.test.ts` fails on the literal. <!-- upstream: dropped (2026-12-25): spell-authoring-standards.md already says never to restate a fragment's rules by hand and names the branch-naming fragment -->
- [ ] In `spell-authoring-standards.md` D6 (cross-references), add at Silver: when a spell directs the reader through another spell's steps, cite the step numbers and have a reader who did not write the spell check them against those steps. <!-- upstream: filed https://github.com/codemagicianhq/arcane/issues/556 (2026-12-25) -->
- [ ] In `git-conventions.md`'s branch-naming rule, say what the parallel-subagent suffix may name (an agent, a worker or a slice id). <!-- upstream: filed https://github.com/codemagicianhq/arcane/issues/557 (2026-12-25) -->

### Raw Notes
> Source: `journal/2026-11-02-parallel-workers-spell.md`, lessons "A branch-format literal in a new spell failed only at the full suite", "An independent read found contradictions in my own spell with the spells it cites".

## Feedback — Arcane workflow (2026-11-03)

**Session:** Done book for `spell-todo --prune` ([PR #416](https://github.com/codemagicianhq/arcane/pull/416)) (routed by spell-close-session from Lessons Learned)
**Rating:** N/A   **Would use again:** N/A
**Submitted by:** developer

### Friction Points
- The branch rename gate's "if `<old>` was already pushed" was answered from the local remote-tracking ref; the session told the operator the branch was pushed, and the remote delete then failed because the branch had never reached the remote.
- `spell-open-session`'s version check runs `npm view arcane-cli version`, which returned the cached 1.15.1 after 1.16.0 was published; `--prefer-online` returned 1.16.0.

### Improvement Items
- [ ] In the `branch-rename-gate` fragment, step 4: decide "already pushed" with `git ls-remote --heads <remote> <old>`, never from a local remote-tracking ref. <!-- upstream: filed https://github.com/codemagicianhq/arcane/issues/558 (2026-12-25) -->
- [ ] In `spell-open-session`'s Arcane version check, run `npm view arcane-cli version --prefer-online` so the latest-published reading bypasses the local cache. <!-- upstream: filed https://github.com/codemagicianhq/arcane/issues/559 (2026-12-25) -->

### Raw Notes
> Source: `journal/2026-11-03-todo-done-book.md`, lessons "\"Already pushed\" was read from a stale local ref" and "A plain `npm view` can report the previous version".

## Feedback — Arcane workflow (2026-11-04)

**Session:** State export build and merge ([PR #419](https://github.com/codemagicianhq/arcane/pull/419)) (routed by spell-close-session from Lessons Learned)
**Rating:** N/A   **Would use again:** N/A
**Submitted by:** developer

### Friction Points
- The journal, `TODO.md`, the handoff and the architecture note quoted branch commit ids; the pull request was merged with a rebase merge, so all 23 commits took new ids on `main` and 22 citations pointed at objects that exist nowhere on the trunk, forcing a second remap in one day.

### Improvement Items
- [ ] In `spell-close-session` step 2 and `spell-create-pull-request`, say that a branch commit id is provisional until the merge strategy is known: cite the pull request number plus the file, or re-check cited ids against `<remote>/<trunk>` after a rebase merge. <!-- upstream: filed https://github.com/codemagicianhq/arcane/issues/542 (2026-12-25) -->

### Raw Notes
> Source: `journal/2026-11-04-state-export-build.md`, lesson "A rebase merge rewrites every commit id the session docs cite".

## Feedback — spell-bug (2026-11-04)

**Session:** Symlink write hardening and the 1.17.2 release ([PR #422](https://github.com/codemagicianhq/arcane/pull/422)) (routed by spell-close-session from Lessons Learned)
**Rating:** N/A   **Would use again:** N/A
**Submitted by:** developer

### Friction Points
- `spell-bug` step 7 asks the operator to approve the commit message, and `spell-commit-work`'s test-and-coverage gate runs only afterwards. A per-file coverage threshold failed (`copier.ts` 89% against 95%, because the new code was exercised only by tests that skip on that platform); fixing it changed the staged diff, so the approval no longer applied and had to be asked again.

### Improvement Items
- [ ] In `spell-bug` step 7, run `spell-commit-work`'s step 2 gates (tests, coverage, the staged version-bump check) before presenting the commit message for approval, so the operator approves the diff that will actually be committed. <!-- upstream: filed https://github.com/codemagicianhq/arcane/issues/560 (2026-12-25) -->

### Raw Notes
> Source: `journal/2026-11-04-symlink-write-hardening.md`, lesson "Ask for commit approval only after the commit gates have run".

## Feedback — Arcane workflow (2026-11-04)

**Session:** The latest-version lookup fix and the 1.17.3 release ([PR #429](https://github.com/codemagicianhq/arcane/pull/429)) (routed by spell-close-session from Lessons Learned)
**Rating:** N/A   **Would use again:** N/A
**Submitted by:** developer

### Friction Points
- A bug that showed only in the installed, bundled CLI passed every test in every release since 0.14.0: each test imported the source module, where the path was right, or mocked it. `testing-standards.md` has no rule about testing the artefact that ships, and `spell-bug` step 5 asks only for "a test that reproduces the bug".
- A full-suite run started in the background with its output piped through `tail` reported exit code 0, the pipe's last stage, while the suite itself had exited 1. `spell-commit-work` step 2 says to halt when tests fail, but not how the result is read.

### Improvement Items
- [ ] In `testing-standards.md`, add a rule for anything that ships as a built or packaged artefact: at least one test runs the artefact itself, from the layout users install it in. In `spell-bug` step 5, say that when a bug shows only in the built or installed artefact, the regression test must run that artefact, not the source module. <!-- upstream: filed https://github.com/codemagicianhq/arcane/issues/561 (2026-12-25) -->
- [ ] In `spell-commit-work` step 2, and wherever a spell runs a suite as a gate, say to read the suite's own exit code: no trailing pipe or wrapper whose exit code replaces it, or record the exit code of the stage that matters. <!-- upstream: filed https://github.com/codemagicianhq/arcane/issues/562 (2026-12-25) -->

### Raw Notes
> Source: `journal/2026-11-04-version-lookup-fix.md`, lessons "A test of the source module cannot see a path that depends on where the file sits" and "Read the suite's own exit line, not the wrapper's exit code".

## Feedback — Arcane workflow (2026-11-05)

**Session:** The presence channel, architected and built ([PR #435](https://github.com/codemagicianhq/arcane/pull/435)) (routed by spell-close-session from Lessons Learned)
**Rating:** N/A   **Would use again:** N/A
**Submitted by:** developer

### Friction Points
- ARC-060 — The Presence Channel named the MCP `initialize` handshake and five methods without saying which MCP revision it was written against. On the day of implementation (2026-11-05) the current revision was 2026-07-28, which has no handshake and requires `server/discover`; a server built to the record alone would have failed every client on the current revision. Only the story's own rule ("read the spec on the day") caught it.
- The secrets scan in `src/modules/secrets-scan.ts`, run by `npm run build` and the pre-commit hook, flags any upper-case identifier containing `TOKEN` followed by `=` or `:` and eight more characters, whether or not a secret is present. An environment-variable name constant, a file-name constant and a test's environment object all failed it, and nothing in the governance docs or the scan's own message says how to name such things.

### Improvement Items
- [ ] In `decision-documentation-standard.md` (and `spell-architect` where it writes decisions), require a decision record that names an external protocol's methods, messages or version strings to name the revision or version it was read against, and the date it was read. <!-- upstream: filed https://github.com/codemagicianhq/arcane/issues/563 (2026-12-25) -->
- [ ] Document the secrets scan's identifier rule where contributors will meet it (the scan's failure message and the contributor or testing docs), with the naming that passes it: lowercase object keys or computed keys for names that contain `TOKEN`. <!-- upstream: filed https://github.com/codemagicianhq/arcane/issues/564 (2026-12-25) -->

### Raw Notes
> Source: `journal/2026-11-05-presence-channel.md`, lessons "The current MCP revision had moved on from the record" and "The repository-wide secrets scan reads identifiers, not values".

## Feedback — Arcane workflow (2026-11-05)

**Session:** The presence Should Haves and the Action required block ([PR #437](https://github.com/codemagicianhq/arcane/pull/437), [PR #441](https://github.com/codemagicianhq/arcane/pull/441)) (routed by spell-close-session from Lessons Learned)
**Rating:** N/A   **Would use again:** N/A
**Submitted by:** developer

### Friction Points
- The plan for the Action required block included edits to the Show Report template. That file is vendored from `arcane-ui` by an automated pipeline, and its keys are the contract between the two repositories. Nothing in `spell-plan` or `spell-architect` checks where a file it plans to edit comes from, so this surfaced only when the edit began, and a story had to move to another repository mid-build.
- `spell-implement` asks for one commit per story, but a vocabulary rename split into stories by file type (the spell fragment in one story, the CLI flag in another) produced stories whose commits could not each pass. Each half's text named the other's new name, so four stories landed as one commit, a recorded deviation.

### Improvement Items
- [ ] In `spell-plan` and `spell-architect`, before a requirement or story commits to editing a file, read that file's history (`git log`) for an automated author or a vendoring commit. Route the change for a generated or vendored file to the place it is generated from, and name that place in the plan. <!-- upstream: filed https://github.com/codemagicianhq/arcane/issues/565 (2026-12-25) -->
- [ ] In `spell-architect`'s story rules, say that a rename of a shared name and every text that names it belong in one story, so that the story's commit passes on its own; split by dependency, never by file type. <!-- upstream: filed https://github.com/codemagicianhq/arcane/issues/566 (2026-12-25) -->

### Raw Notes
> Source: `journal/2026-11-05-should-haves-and-action-required.md`, lessons "A vendored file looks like a source file until its history is read" and "A rename that crosses two fragments cannot be split into per-story commits that each pass".

## Feedback — spell-open-session (2026-11-10)

**Session:** Drift cleanup and the 1.23.0 release ([PR #472](https://github.com/codemagicianhq/arcane/pull/472)) (routed by spell-close-session from Lessons Learned)
**Rating:** N/A   **Would use again:** N/A
**Submitted by:** developer

### Friction Points
- The session opening carried an operator action from a `TODO.md` item into the Action required block: get the website catalog to the current release because its sync pipeline fails. That item was last checked on 2026-11-05, and the pipeline had worked since that day. The operator saw it three times and had to ask what it meant. The spell re-verifies environment claims in a handoff's `Blockers` and `Notes`, but nothing re-checks a claim about an external system that reaches the block from `TODO.md`.
- Three sessions in a row merged pull requests without running `spell-close-session`, so no journal or handoff recorded 1.22.0 or 1.22.1. Only the next session's drift check noticed, by reading the context file against `CHANGELOG.md`. The open-session pass did not compare the pull requests merged since the handoff's generation date with the journal.

### Improvement Items
- [ ] In `spell-open-session` and the `action-required` fragment, before listing an operator action carried from `TODO.md` or another book that describes an external system's state, re-check that state when the session can, or print the date the item was last checked beside the line; never list it as current on the item's word alone. <!-- upstream: filed https://github.com/codemagicianhq/arcane/issues/567 (2026-12-25) -->
- [ ] In `spell-open-session`'s drift pre-step (or `spell-check-drift`), list the session pull requests merged since the handoff's `Generated:` date and flag each one that has no journal entry or handoff of its own, so a skipped close surfaces at the next opening rather than after several. <!-- upstream: filed https://github.com/codemagicianhq/arcane/issues/568 (2026-12-25) -->

### Raw Notes
> Source: `journal/2026-11-10-drift-cleanup.md`, lessons "An external-state claim in TODO.md was repeated as current" and "Skipped closes were found only by reading the context file against the changelog".

---

## Feedback — pr-readiness and action-required fragments (2026-12-26)

**Session:** Record the missed security review warning ([PR #576](https://github.com/codemagicianhq/arcane/pull/576))
**Rating:** N/A   **Would use again:** N/A
**Submitted by:** developer

### Friction Points
- The operator merged a pull request while `spell security readiness` still returned `ready: false` on `review-required` (the readiness state is as told by the session that ran it). A review of the change alone existed and did not count, because a full repository review was required. No spell output showed the missing review at the moment of the merge: the `pr-readiness` fragment only tells the agent to keep the pull request in draft, and the `action-required` fragment lists merging as an operator action.

### Improvement Items
- [ ] Add a shared fragment that renders a framed `## 🛡️ Security review missing` block above `## 🚧 Action required`, and before any question that asks the operator to approve, mark ready or merge, whenever a pull request may be approved or merged without its security review; include it in every spell that carries `pr-readiness` and in `spell-review`, `spell-review-batch` and `spell-open-session`. Tracked in `TODO.md` under "PR Workflow and Prompt Integrity". <!-- upstream: filed https://github.com/codemagicianhq/arcane/issues/577 (2026-12-26) -->

### Raw Notes
> "we should add a todo for arcane to display some sort of warning, including an emoji like we have for Action Required [...] we can show this warning when approving a PR without the security review may happen or any related things that could be missed, as it relates to the security reviews."

