---
name: Spell — Address Review
description: Respond to code-review feedback on a pull request — fetch comment threads, triage each, implement fixes or reply with rationale, and resolve every thread.
tagline: Resolve reviewer feedback systematically
claude_description: Use PROACTIVELY whenever responding to PR review comments — fetch threads, triage, fix or reply, resolve.
argument-hint: --pr <number> (required) [--fix-all] — the PR to address; --fix-all treats all suggestions/nitpicks as fix-now
agent: agent
---

## Executive Summary

- This spell handles inbound code-review feedback: read comments, act on them, and resolve the threads.
- Each comment is triaged — must-fix / suggestion / question / nitpick — and given a disposition.
- Must-fix items are implemented, committed, and pushed; others are implemented or answered with rationale.
- Every thread is resolved at the end (many providers require all threads resolved before merge).
- This is the author-side counterpart to `spell-review` (the reviewer side). Provider-agnostic.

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

Respond to review feedback for the specified pull request.

Context to consult:

- `.arcane/governance/git-conventions.md` — commit format, agent attribution trailers, PR policy, and the interactive-session commit gate.
- `.arcane/governance/development-methodology.md` — workflow phases.

Related spells:

- `spell-review` — the reviewer side. If review was run here, its findings carry stable IDs (`R1`, `R2`, …); reference those IDs when replying so each thread maps to the original finding.
- `spell-create-pull-request` — opens the PR this spell responds to. Run it first if no PR exists yet.

## Arguments

- `--pr <number>` — **required.** The PR to address. If omitted, check the current branch for an associated PR or ask the user.
- `--fix-all` — optional. Treat all suggestions and nitpicks as fix-now (no deferrals).

## Step 0 — Setup

1. **Resolve the PR.** If `--pr` is given, use it. If omitted, look up the PR for the current branch (`gh pr view --json number` / `az repos pr list --source-branch <branch>`). If still none, **stop** and ask the user for the PR number — do not guess.
2. **Working tree must be clean.** Run `git status`. If dirty, **stop** and ask the user to commit or stash first — never stash silently, since uncommitted work can get tangled into the review-fix commits below.
3. **Detect the provider** from the git remote:

   | Remote URL contains | Provider |
   | --- | --- |
   | `github.com` | GitHub (`gh`) |
   | `dev.azure.com` / `visualstudio.com` | Azure DevOps (`az repos`) |
   | anything else | unknown — **stop** and ask the user |

4. **Fetch the PR plus all comment threads:**
   - **GitHub:** `gh pr view <PR> --comments`
   - **Azure DevOps:** `az repos pr thread list --id <PR>`

## Step 1 — Parse threads

For each thread extract: thread ID, author, file + line (if inline), comment text, status, existing replies. Keep only **active** threads; ignore already-resolved ones. If a comment references a `spell-review` finding ID (`R1`, …), carry it through so the reply can cite it.

**If zero active threads remain:** report "No active review threads to address — nothing to do" and stop. Do not create commits or push.

## Step 2 — Categorize each comment

| Category | Criteria | Action |
| --- | --- | --- |
| must-fix | bug, security issue, logic error, broken behavior, standards violation | implement, commit, push |
| suggestion | better approach, refactor, optional improvement | implement OR reply with rationale |
| question | clarification / "why did you…?" | answer in the thread |
| nitpick | minor style / naming preference | implement OR reply with rationale |

Heuristics: "must"/"should"/"required"/"blocking" → must-fix; ends with "?" or starts "why/how/what" → question; "nit"/"minor"/"optional"/"consider" → nitpick; alternative offered without requiring → suggestion. When unsure, escalate to suggestion (not nitpick).

## Step 3 — Disposition

| Disposition | When |
| --- | --- |
| Fix Now | all must-fix; suggestions/nitpicks < ~30 min effort AND within files the PR already touches |
| Defer | scope-expanding items: new features, infra/tooling, cross-file refactors, > ~1 hr effort |
| Decline | the current approach is intentional — reply with rationale |

`--fix-all` forces all suggestions/nitpicks to Fix Now. Deferred items get a `TODO.md` entry with a `(PR #<n> feedback)` note **and** a reply on the thread pointing to that TODO before the thread is resolved — never resolve a deferred thread silently, or the reviewer cannot tell it was tracked vs. ignored.

## Step 4 — Present the plan, then wait

Show a table (`# | category | disposition | author | file:line | summary | planned action`) plus counts. Wait for confirmation; let the user reclassify any item before proceeding.

## Step 5 — Execute

Commits in this spell follow `.arcane/governance/git-conventions.md`: Conventional Commits format, the repository-declared attribution convention when configured, or default agent attribution (`--author` + required `Agent`/`Model`/`Model-Source`/`Provider` trailers, plus `Persona`/`Role` when a roster exists and one was assigned) when an agent authors the change, and — because this is an **interactive session** — present each proposed commit message and **wait for the human's approval before committing** (the Step 4 plan approval covers *what* to do, not the commit itself). Never squash.

For **must-fix** (one thread at a time): read the code → implement → run the relevant tests.
- **If tests pass:** commit (e.g. `fix(scope): address review — <desc>`) → reply `Fixed in <hash>. <what changed>` (cite the `R#` finding ID if one exists) → resolve the thread immediately.
- **If tests fail:** do **not** commit. Either fix the regression and re-run, or — if the fix is wrong or larger than expected — revert the change, reply on the thread explaining what blocked it, and reclassify to Defer (TODO + thread note). A broken must-fix must never land.

For **suggestions/nitpicks**: if implementing, make the change, run tests, and batch into one commit; reply and resolve. If declining, reply with specific, respectful rationale (reference an ADR or convention if relevant) and resolve as won't-fix.

For **questions**: answer clearly in the thread; if the question reveals a real issue, reclassify and handle it; resolve after answering.

Resolve threads via the provider:
- **GitHub:** resolve the review thread (`gh` / GitHub MCP resolve-thread).
- **Azure DevOps:** update the thread status (`Fixed` or `WontFix`).
- **If a thread cannot be auto-resolved** (provider API error, insufficient permissions, or the reviewer must resolve it themselves): leave the reply in place, list the thread in the Step 6 report under "needs manual resolution," and do not treat the sweep as complete.

## Step 6 — Sweep, push, report

1. Re-fetch threads; resolve any still-active ones (this is the merge gate on many providers). Any thread that genuinely cannot be auto-resolved (see Step 5) is reported as "needs manual resolution," not silently left open.
2. Before pushing, run the push-policy check:

   <!-- fragment:push-policy-check:start -->
   **Push-policy check (ARC-049) — before any push.** Read `push_policy` from the repository's `.arcane.json` at the repository root (a self-hosted source repository with no root manifest keeps it in `src/assets/.arcane.json` when that file declares `selfHosted: true`). An absent file or an absent field means `open`. The check covers every push this spell makes: a branch push, a `--force-with-lease` push, and a remote branch deletion (`git push <remote> --delete <branch>`).
   - **`open` or absent:** proceed with the push.
   - **`guarded`:** before the push, state the policy ("This repository's push policy is `guarded`: every push needs your explicit confirmation."), name the remote, the branch and the kind of push, and ask the operator for explicit confirmation. Push only on an explicit operator confirmation of that push. A timeout, a cancellation, a delegated or host-generated response, or assent given to something else is not confirmation. **In an autonomous run with no operator to ask, do not push:** report the push as pending operator confirmation, naming the branch and the commits it would carry. This fails closed.
   - **`blocked`:** do not attempt the push. Say why: the repository's push policy is recorded as `blocked`, so pushes are refused on purpose. Name `spell unblock-push` as the only way to lift it, run by the operator from an interactive terminal. Never run it yourself, and never work around the block (`--no-verify`, another remote or URL, editing git config or `.arcane.json`).
   - **Any other value, or a `.arcane.json` that cannot be parsed:** do not push. Report what was found and suggest `spell doctor`.
   - When a push does not happen, skip every step that depends on it (opening or updating a PR, remote branch cleanup) and report the commits as committed locally and not pushed.
   - Enforcement: structured spell gate (ARC-023) — for `guarded`, this check is the only thing that holds a push for confirmation. A `blocked` push is also refused by the pre-push hook and the sentinel push URL that `spell init` or `spell block-push` install, and `spell doctor` reports a `blocked` policy whose controls are missing.
   <!-- fragment:push-policy-check:end -->

3. `git push` all commits.
4. Print a summary table of actions taken (category, file, action, commit), thread status (resolved / deferred-with-TODO / needs manual resolution), commits pushed, and next steps (CI, notify reviewer, ready for re-review).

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

5. Optionally post the summary back to the PR as a top-level comment for a durable record.

## Rules

- Always present the plan and wait for confirmation before changing code.
- This is an interactive session: get human approval for each commit message before committing (per git-conventions Commit Governance).
- Never commit a change whose tests fail — fix, revert, or defer instead.
- Resolve each thread immediately after addressing it — do not batch resolution to the very end (except the final sweep).
- Never dismiss feedback without reasoning, and never resolve a deferred thread without leaving a TODO pointer on it.
- Follow `.arcane/governance/git-conventions.md` for commit format and attribution; do not squash.
- Never include secrets or tokens in replies or commits.
