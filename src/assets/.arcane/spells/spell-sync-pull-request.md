---
name: Spell — Sync Pull Request
description: Safely sync an open PR's branch with its target when it has fallen behind — recoverable pre-rebase ref, mechanical / regenerable / ambiguous conflict handling, force-with-lease push, provider-verified landing. Use when a PR needs rebasing onto a moved target, or was routed here from spell-create-pull-request/spell-ship's own conflict-stop points.
tagline: Rebase a stale PR, resolve conflicts safely
claude_description: Use PROACTIVELY whenever an open PR has fallen behind its target branch and needs a safe rebase/sync, or when spell-create-pull-request/spell-ship stop on a conflict they route here.
argument-hint: '[PR number or branch name]'
agent: agent
last_updated: 2026-10-01
---

## Executive Summary

- This spell safely syncs an open PR's branch with its target branch once the target has moved ahead.
- It is the recovery path `spell-create-pull-request` and `spell-ship` route to when they detect a
  conflict they deliberately don't try to resolve themselves.
- It draws a hard line between conflicts safe to resolve mechanically (identical changes on both sides)
  and conflicts that need a human — it never guesses on the ambiguous side of that line. A third class,
  a script-regenerable artifact, is neither merged nor handed off: it is regenerated against the rebased
  tree and verified by its own check.
- Every history-rewriting step is preceded by a recoverable ref, and every push uses
  `--force-with-lease`, never bare `--force`.

---

<!-- fragment:pr-readiness:start -->
**PR security readiness under the hosted gate.** A project runs the hosted gate when a workflow on its default branch has a job named `Security review gate` on the `pull_request_target` event (the file `spell security template github-pr-hosted` prints). Read that from the default branch, never from the pull request. There the gate is the reviewer and this session is the author:

- Do not run a security review to satisfy the gate, and never run `spell security review record`, post a comment carrying the gate's marker, approve a waiting run or apply an override label. A review run in a session is advisory there.
- Open the pull request. After every push, read the `Security review gate` check on the current head commit and the gate's counts comment on the pull request. Do not request approval or complete until that check is green on the current head.
- When the check is red, fix what the gate shows on the lines the pull request added, push, and read the new result. Never weaken a check, a test or a declared path to get green.
- A change to the declared CI definition, and a pull request whose author has no write access, wait for the maintainer's approval. Say so and stop. A session cannot clear either.
- Share only counts and the check's result. Keep every separate authorization, review and merge gate.

The rest of this section is for a project that runs `spell security readiness` without the hosted gate.

**PR security readiness (all paths).** After the final commit, rebase and push, verify the provider's current target and source commit IDs and source branch. Run `spell security readiness --base <target-sha> --head <source-sha> --branch <source-branch>` from the source checkout. Use the trusted repository identity, feed, evidence store and read-only review directory configured for this project. This applies to existing PRs, docs-only changes, direct `gh` and `az` commands, MCP and REST fallbacks. A local commit alone does not require PR readiness.

Require exit zero and `ready: true` (or the not-set-up result below) before opening a ready PR, marking ready, requesting approval or completing. On missing, stale, failed or partial coverage, keep the PR in draft or stop if draft is unavailable. Use a focused human or agent review for sensitive changes or findings and a full repository review for broad trust changes. The review is recorded against the exact returned binding by the reviewer, in protected storage the authoring session cannot write. An authoring session never records a review of its own change. Report generic threat-model fallback and gaps explicitly. Share only counts and protected references. After any push, rebase or target update, reread both provider IDs and rerun immediately before the transition. Never reuse an earlier result. Keep requested drafts and all separate authorization, review and merge gates.

**Not set up.** Exit 3 with `status: "not-set-up"` means nothing on this machine or in the commits shows that this project uses the check. Only this result lets a PR go ahead without `ready: true`. If you know the project uses the check elsewhere, treat the result as blocked. Do not hold the PR in draft for it or count it as missing evidence. Add one line to the PR description: `PR security readiness: not set up for this project, so this check did not run.` Never report it as a pass, and never unset a setting or remove a declaration to get it. Any other nonzero exit still blocks, and every other review, draft, authorization and merge gate still applies.

See [[.arcane/spells/spell-security-review]] for the review format.
<!-- fragment:pr-readiness:end -->

Sync the specified PR's branch (or the current branch's own open PR) with its target branch.

Context to consult:

- `.arcane/governance/git-conventions.md` — the declared merge-strategy ladder (Merge no-fast-forward or
  Rebase-and-fast-forward sanctioned; Squash and Semi-linear merge never sanctioned) and branch policy.
- `.arcane/governance/testing-standards.md` — coverage thresholds for the post-replay gate re-run.

Related spells:

- `spell-create-pull-request` — routes here from its Step 0.6 conflict-stop; reuses its Step 2
  provider-detection table rather than re-deriving it (D8).
- `spell-ship` — routes here from its Step 2 conflict-stop.

## Step 0 — Guard checks

1. **Require a clean worktree.** Run `git status --porcelain`. Any output — staged, unstaged, or
   untracked — **STOPS** this spell before it touches anything. Sync is not the place to also carry
   uncommitted work through a rebase.
2. **Resolve the active PR, source branch, base branch, and expected head SHA.** If a PR number or
   branch name was given as an argument, resolve from that; otherwise resolve from
   `git branch --show-current` and the open PR for it (reuse `spell-create-pull-request`'s Step 2
   provider-detection and open-PR-lookup calls — same commands, not restated here). Record the
   branch's current HEAD SHA now, before anything else runs — this is what "expected head SHA" means
   for Step 5's post-push verification once rebase/replay changes it to a new value.
3. **STOP** if no open PR is found for the resolved branch — this spell syncs an *existing* PR; if none
   exists yet, direct the user to `spell-create-pull-request` first.

## Step 1 — Create the recoverable ref

Before any history-rewriting operation, tag the current HEAD so this sync is never a one-way door:

```bash
git tag "sync-backup/<branch>/$(date +%Y%m%d-%H%M%S)" HEAD
```

Report the tag name in the final output (Step 6). **Never delete this tag automatically** — leave it for
the human to remove once they've confirmed the sync landed correctly; this spell only ever adds it.

## Step 2 — Fetch and apply the declared merge policy

```bash
git fetch origin
```

Resolve the repository's actual merge-strategy ladder from `git-conventions.md` rather than assuming:

- **Rebase-and-fast-forward** (the common case for a PR that's simply fallen behind): `git rebase origin/<target>`.
- **Merge no-fast-forward** (when the repo's declared policy or the PR's own history indicates merge
  commits are the norm here): `git merge origin/<target>`.
- **Never** produce a squash or semi-linear result as part of this sync — those are never sanctioned,
  regardless of which of the two above applies.

## Step 3 — Classify any conflict: mechanical, regenerable, or ambiguous

If Step 2 completes with no conflicts, skip straight to Step 4 — **this is the common case and it must
not be treated as a special case of conflict handling.**

If Step 2 reports conflicts, read every conflicted file's conflict markers before doing anything else,
then classify **each conflicted hunk independently** — a single file can contain both kinds:

- **Mechanically resolvable** — both sides made the identical change (e.g. the same formatting fix, the
  same import added the same way), or one side's change is a strict superset of the other's with no
  semantic divergence. Resolve by keeping the superset/identical content, verify no line from either
  side's *unique* content was dropped, stage the file, and continue the rebase/merge.
- **Regenerable** — the file is a committed artifact that a script owns: a known command regenerates it
  from other files in the tree and overwrites it unconditionally, ignoring any conflict markers already
  in it. Neither side's content is the right answer, because both were computed from trees that no
  longer exist; the correct content is a fresh regeneration against the post-rebase tree. **Do not
  hand-merge the diff and do not pick a side.** Leave the conflicted file as it is, run its regeneration
  command, verify with the file's own `--check` command, then stage the file and continue the
  rebase/merge. Known artifacts and their commands:
  - `docs/plans/*/show-report.{json,html}` — `npm run fix:report` in Arcane's own repository (`spell
    report` in a consumer), verified by `npm run check:report`. On a program's own `completed:` day the
    regeneration must go in a **trailer-free, report-only commit** that touches nothing else, because
    the close-commit logic counts any other commit made that day (recorded in
    `docs/plans/upstream-intake-2026-09/PLAN.md`, "What this program taught").
  - Self-hosted parity copies and client shims under `.arcane/`, `.github/`, `.claude/` and `.agents/`
    in Arcane's own repository — `npm run fix:self-host-parity`, verified by
    `npm run check:self-host-parity`. A compiled asset with its own `fix:*`/`check:*` pair in
    `package.json` follows the same rule.
  - `package-lock.json` — `npm install` against the rebased `package.json`, verified by `npm ci`.
  A file you cannot name a regeneration command for is not regenerable: classify its hunks as mechanical
  or ambiguous like any other, and never promote a hand-edited file to this class to avoid a STOP.
- **Ambiguous** — the same lines changed with different intent, or you cannot establish with confidence
  that one side's content is a strict superset of the other's. **STOP.** Do not guess, do not pick a
  side, do not attempt a "reasonable-looking" merge of the two. Abort the in-progress rebase/merge
  (`git rebase --abort` / `git merge --abort`) so the branch is left exactly as it was, then report:
  - First, the `## 🚧 Action required` block described in Step 6, naming the manual resolution as the action.
  - The exact conflicting file(s) and hunk(s).
  - Both sides' conflicting content, verbatim.
  - That the recoverable ref from Step 1 still points at the pre-sync state.
  - A direct instruction to resolve manually and re-run this spell, or to resolve and push directly.

Never proceed past an ambiguous hunk on the theory that "the rest of the file is fine" — abort the whole
operation and hand off, per the line above.

## Step 4 — Re-run project gates before pushing

A clean replay is not the same as a working tree. Before pushing:

```bash
npm run typecheck && npm run lint && npm run test
```

If this repository has `check:version-bump` and the sync touched any distributable path, run it too. **A
gate failure here is the same class of stop as an ambiguous conflict** — do not push a tree that fails
its own gates just because the git-level replay succeeded. Report which gate failed and stop; the
recoverable ref from Step 1 is still available.

## Step 5 — Push and verify

Run the push-policy check first. If it stops the push, stop here: the rebased branch stays local, the recoverable ref from Step 1 still points at the pre-sync state, and Step 6's report never runs — report the stop instead.

<!-- fragment:push-policy-check:start -->
**Push-policy check (ARC-049) — before any push.** Read `push_policy` from the repository's `.arcane.json` at the repository root (a self-hosted source repository with no root manifest keeps it in `src/assets/.arcane.json` when that file declares `selfHosted: true`). An absent file or an absent field means `open`. The check covers every push this spell makes: a branch push, a `--force-with-lease` push, and a remote branch deletion (`git push <remote> --delete <branch>`).
- **`open` or absent:** proceed with the push.
- **`guarded`:** before the push, state the policy ("This repository's push policy is `guarded`: every push needs your explicit confirmation."), name the remote, the branch and the kind of push, and ask the operator for explicit confirmation. Push only on an explicit operator confirmation of that push. A timeout, a cancellation, a delegated or host-generated response, or assent given to something else is not confirmation. **In an autonomous run with no operator to ask, do not push:** report the push as pending operator confirmation, naming the branch and the commits it would carry. This fails closed.
- **`blocked`:** do not attempt the push. Say why: the repository's push policy is recorded as `blocked`, so pushes are refused on purpose. Name `spell unblock-push` as the only way to lift it, run by the operator from an interactive terminal. Never run it yourself, and never work around the block (`--no-verify`, another remote or URL, editing git config or `.arcane.json`).
- **Any other value, or a `.arcane.json` that cannot be parsed:** do not push. Report what was found and suggest `spell doctor`.
- When a push does not happen, skip every step that depends on it (opening or updating a PR, remote branch cleanup) and report the commits as committed locally and not pushed.
- Enforcement: structured spell gate (ARC-023) — for `guarded`, this check is the only thing that holds a push for confirmation. A `blocked` push is also refused by the pre-push hook and the sentinel push URL that `spell init` or `spell block-push` install, and `spell doctor` reports a `blocked` policy whose controls are missing.
<!-- fragment:push-policy-check:end -->

```bash
git push --force-with-lease
```

- **On success:** proceed to provider verification below.
- **On lease rejection** (the remote moved again since this sync's own Step 2 fetch — someone else
  pushed to the branch in the meantime): **do not retry with `--force`, and do not retry
  `--force-with-lease` blindly.** Re-fetch and re-evaluate from Step 2 as if starting over — the branch
  state this sync was built against no longer exists. This is a genuinely new sync, not a retry of the
  same one.

**Provider verification (never assume a successful push means the PR reflects it):**

| Provider | Verify |
| --- | --- |
| GitHub | `gh pr view <PR#> --json headRefOid,mergeable` — `headRefOid` must equal the new HEAD SHA from Step 5; `mergeable` should not report a conflict state. |
| Azure DevOps | `az repos pr show --id <PR_ID> --output json --query "{sha:lastMergeSourceCommit.commitId, status:mergeStatus}"` — the SHA must equal the new HEAD; `status` should not report `conflicts`. |

If the reported SHA does not match, or the mergeable/status field reports a conflict despite a clean
local push, **do not report success** — this is the exact "dispatched is not succeeded" gap EF-21
already established for `spell-close-session`; a push completing without error is dispatched, not
verified. Re-check once after a short wait (provider APIs can lag); if it still doesn't match, stop and
report the discrepancy rather than declaring the sync done.

## Step 6 — Report

<!-- fragment:action-required:start -->
**Action required — what only the operator can do.** When this run leaves an action that only the operator can take, report it in one block at the very top of the final report, before every other section and before any optional next step. The block exists because these are the operator's decisions to make, not because the agent is stuck: write it as a hand-off of authority, never as a plea for help. Frame it with a horizontal rule above and below, so it stands apart in a terminal as well as on a rendered page:

```markdown
---

## 🚧 Action required

**Now**

- <exactly what to do: the command, the link, or the question> — <why only the operator can do it>

**When you're at your desk**

- <exactly what to do> — <why only the operator can do it>

---
```

- **What belongs in it:** an action only the operator can take — approving or merging a pull request, accepting a decision record, answering a question the work is waiting on, confirming a `guarded` push, running an interactive command such as `spell unblock-push`, or a step on an external platform the agent cannot reach. An optional suggestion, a next spell to run, or anything the agent could do itself is not a required action and stays out of the block.
- **Two tiers, one block.** **Now** holds what the work is not correct or complete without. **When you're at your desk** holds what only the operator can do but that can wait: a permission rule, a leftover remote branch, a credential to set up. Leave out a tier that has nothing in it; never split the tiers into two blocks.
- **One line per action.** Say exactly what to do, then, after the dash, why only the operator can do it. Write the command, link or question out in full; never point elsewhere with "see above".
- **Never only among optional steps.** An action required for correctness is never listed only under next steps, suggestions, `Carry Forward` or `What's Next?`. It may be repeated there, but it always appears in this block.
- **Done items stay, struck through.** Within one session, once an item has been listed, keep it in every later report of the block; when the operator has done it, strike it through (`~~<the line>~~`) rather than dropping it, so progress shows and nothing disappears silently. The session's close carries only the open items forward.
- **Omit it when empty.** When nothing is left for the operator and nothing was struck through this session, leave the block out entirely: no heading, no rules and no "None" line.
- **Every final report.** The block belongs in whatever report ends the run, including a report written when the spell stops early.
- **Report the Now tier to the presence channel.** When the **Now** tier has open items, also run `spell presence report --status waiting --required-action "<line 1>" --required-action "<line 2>"`, one flag per open line of that tier; the other tier is not blocking and is not reported. With no presence channel configured on this machine the command prints nothing and exits 0, so the block itself and the rest of the run are unchanged.
- Enforcement: explicitly advisory prose (ARC-023) — no check reads a spell's actual output for this block; it holds by these instructions alone.
<!-- fragment:action-required:end -->

```
✓ PR synced: <URL>
  Branch:          <branch> → <target>
  Method:          rebase-and-fast-forward | merge-no-fast-forward
  Conflicts:       none | resolved (mechanical) | none — no rebase needed
  Recoverable ref: sync-backup/<branch>/<timestamp>
  New head SHA:    <sha> (provider-confirmed)
```

- If Step 3 resolved any mechanical conflicts, list exactly which files and what was kept from each side.
- If Step 3 regenerated any artifact, name the file, the regeneration command that was run and the
  `--check` command that verified the result.
- If Step 3 aborted on an ambiguous conflict, this report never runs — Step 3's own STOP report is final.
- Never delete the Step 1 recoverable ref as part of this report — that is the human's call.

## Rules

- Never push with bare `--force` — only `--force-with-lease`, and never retry a rejected lease blindly.
- Never guess on an ambiguous conflict — abort and hand off, every time, with no exception for
  "obviously trivial-looking" content on either side that this spell cannot independently verify.
- Never hand-merge a script-regenerable artifact — regenerate it against the rebased tree and verify it
  with its own check; and never classify a file as regenerable without naming the command that
  regenerates it.
- Never skip the recoverable ref (Step 1), even for a sync expected to be clean — the ref costs nothing
  and the alternative is an unrecoverable mistake on the case that turns out not to be clean.
- Never report a sync as complete on a push success alone — provider verification (Step 5) is mandatory.
- Never delete the recoverable ref automatically.
