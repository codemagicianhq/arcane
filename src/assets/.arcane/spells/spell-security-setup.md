---
name: Spell — Security Setup
description: Guide a maintainer through turning on the enforced pull request security review (the hosted gate), one step per turn, checking after each step with `spell security setup verify`. The maintainer makes every settings change and enters every secret; the agent explains, prepares files for commit, and verifies.
tagline: Turn on the enforced security review, step by step
claude_description: Use PROACTIVELY when a maintainer wants pull requests to require a security review, asks how to set up the hosted gate, or when `spell security readiness` or `spell security setup verify` reports that the gate is not set up.
argument-hint: Optional, the reviewing provider (claude or codex) and the path of a facts file, for example "claude --facts .arcane/setup-facts.json"
agent: agent
---

## Executive Summary

- This spell takes a repository from "no enforced review" to "a pull request cannot merge until the
  hosted gate has reviewed its head commit", in the order that never exposes the model token.
- **One step per turn.** Give the maintainer exactly one step, stop, and wait for their word that it is
  done. Then run `spell security setup verify` and give the next step only when the last one reads `met`.
- **The maintainer acts, the agent checks.** Every provider setting (Actions policy, environment,
  secret, ruleset) is changed by the maintainer in the provider's own pages. The agent never changes a
  setting and never sees a secret.
- It produces two committed workflow files, a committed catalog, the manifest declaration, and a final
  `spell security setup verify` report with nothing `not met`.
- **Not this spell:** reviewing a change is `spell-security-review.md`. This spell does not write a
  threat model either. It only installs the gate that makes the review a requirement.

The gate this spell installs is a GitHub Actions workflow. On another provider, stop at Step 0 and say
that no hosted gate is built for it; the local review (`spell-security-review.md`) still works.

## Context files

- The project manifest (`.arcane.json`, or the file `spell security setup verify` names) holds the
  `security` declaration. If it is missing, Step 1 creates the entry.
- The project's threat model, at the path `security.threat_model` names. When nothing is declared,
  look at `security/threat-model.md`, then `docs/threat-model.md`, the paths `spell-security-review.md`
  reads. If none exists, Step 1 stops and says that one must be written and committed first.
- A facts file, if the maintainer wants the provider items checked by the command: a JSON object with
  any of `visibility` (`public`, `private`), `plan` (`free`, `pro`, `team`, `enterprise`),
  `event_policy`, `environment`, `environment_branch_limit`, `required_check` (each `true` or `false`),
  `token` (`ok`, `absent`, `wrong-prefix`, `whitespace`) and `feed_run_age_hours` (a number). It holds
  what the maintainer read on the provider's pages. It never holds a secret. Without it those items read
  `cannot check from here`, and the maintainer's word is what the spell goes on.

The spell needs nothing else and works in a repository with no other Arcane context.

## Step 0 — Say what can be enforced, then read the starting state

1. Run `spell security setup verify` (add `--facts <file>` when one exists). If the command is missing,
   stop: the installed Arcane version has no hosted gate, and the fix is to update Arcane.
2. Print the first line of its output, the support statement, before asking for anything. In words:
   - A public repository can enforce the gate on any plan. This is the only row that was observed.
   - A private repository on a paid plan can enforce it, by the provider's plan pages, not by observation.
   - A private repository on the free plan cannot enforce it. The review can run, nothing can require it.
     Say so and ask whether to continue with an advisory gate or stop.
   - The reviewing provider is Claude on a subscription token, or Codex on an API key, which is billed.
     Copilot as the reviewer is not built. Dependabot pull requests are refused until observed.
3. Ask which reviewing provider to use if the argument did not say. Do not assume one.
4. List the lines that read `not met` or `cannot check from here`. Those are the steps left. A line that
   reads `met` is skipped below, which is what makes a second run of this spell safe.

## Steps 1 to 10 — one per turn

For each step: say what to do and why in a few sentences, say who does it, then stop. When the
maintainer says it is done, run `spell security setup verify` and read the named line. If it still reads
`not met`, show the line's own next action and stay on the step. If it reads `cannot check from here`,
say that the command cannot see it and that you are going on their word, then continue.

Steps that add files are commits. Prepare the file, show the diff, and commit through
`spell-commit-work.md` with the maintainer's approval, on a branch and pull request like any other
change. The step is met when the file is on the default branch, so it waits for the merge.

| Step | Who | What | Line that must read `met` |
| --- | --- | --- | --- |
| 1 | Agent prepares, maintainer approves | Declare the check and the threat model in the manifest: `"security": { "readiness": "required", "threat_model": "<path>" }`. If no threat model file exists, stop: the maintainer has one written and committed first. | The check is declared. The threat model is declared and present. |
| 2 | Agent prepares, maintainer approves | Commit the catalog of public package names the project depends on, and name it as `security.feed_catalog`. The maintainer approves the list by merging it. | The feed catalog is declared and present. |
| 3 | Agent prepares, maintainer approves | Save the output of `spell security template github-feed --catalog <path>` as `.github/workflows/security-feed.yml`, unchanged. | The feed workflow is on the default branch as printed. |
| 4 | Agent prepares, maintainer approves | Save the output of `spell security template github-pr-hosted` (with the chosen reviewer) as `.github/workflows/security-gate.yml`, unchanged. The maintainer reads this file before merging it: it is the only workflow that will hold the token. | The gate workflow is on the default branch as printed. |
| 5 | Maintainer | In the repository's Actions policies, allow the `pull_request_target` event for the gate's workflow file only. | The trusted event is allowed for the gate's workflow file. |
| 6 | Maintainer | Create the environment `security-review`. Do not add a secret yet. | The environment `security-review` exists. |
| 7 | Maintainer | In that environment's deployment branches, allow the default branch only. | The environment is limited to the default branch. |
| 8 | Maintainer | Enter the model token as the environment's secret, under the name the gate workflow's header comment gives. For Claude, `claude setup-token` prints it. | The model token is entered and well formed. |
| 9 | Maintainer | Start `security-feed.yml` by hand once and wait for it to succeed. | The feed workflow succeeded in the last 24 hours. |
| 10 | Maintainer | Open a small test pull request and watch `Security review gate` report. Only after it has been seen to work, add `Security review gate` to the default branch's required checks, with GitHub Actions as its source. | `Security review gate` is a required check. |

Order matters in two places. The branch limit (Step 7) comes before the token (Step 8), because an
environment that any branch can use hands the secret to a pull request's own workflow. The required
check (Step 10) comes last, because a required check that cannot yet pass blocks every pull request.

### Optional step — the approval environment

Offer this after Step 10, as its own turn. It is needed for three things: a pull request from an
outside contributor, an override of a failed review, and a change to the CI definition
(`security.ci_definition` in the manifest).

- The maintainer creates the environment `security-approval` with themselves as the required reviewer
  and no secret.
- The environment must let the maintainer approve runs of their own pull requests: leave "prevent
  self-review" off. Otherwise a maintainer who is the only approver can never pass a CI definition
  change of their own.
- The approval job does not trust the environment to exist: after it is released, it asks the provider
  whether this run was approved for `security-approval`, and fails when no approval is on record. An
  environment created without a required reviewer therefore approves nothing.
- The command has no line for this environment. Say that it is the maintainer's word.

## Failure cases

- **The maintainer pastes a token or key into the conversation.** Do not use it, do not repeat it, do
  not write it anywhere. Say that it must be treated as exposed: revoke it at the provider, create a new
  one, and enter the new one in the environment directly.
- **A workflow line reads `not met` after the file is merged.** The file differs from what this Arcane
  version prints for the CLI version the file names. Print it again and commit it unchanged. Never edit
  the printed file by hand.
- **The token line reads `not met`.** The gate's review job reports the secret's shape in a step of
  its own, before the review, without printing it. Relay the line's next action. Never ask to see the value.
- **A step cannot be done on this plan.** Stop, say which step and why, and leave what is already done
  in place. Nothing in the earlier steps is harmful on its own.
- **The maintainer stops midway.** The next run starts at Step 0 and skips what reads `met`.

## Reporting

End every turn with the step given or the verify line read, never with more than one step. When
nothing reads `not met`, print the last `spell security setup verify` output and this summary:

```markdown
### Security setup
- Support: <the support statement>
- Reviewer: <claude | codex>
- Met: <count> of 11
- Cannot check from here, on the maintainer's word: <list, or none>
- Optional approval environment: <created | not created>
```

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

A step the maintainer has not yet done is an `Action required` item under **Now**, one at a time: list
only the current step, never the ones after it.

### Acceptance checklist

- [ ] The support statement was shown before the first step.
- [ ] No turn gave more than one step.
- [ ] `spell security setup verify` was run after every step.
- [ ] No secret value appears in the conversation, a file, or a commit.
- [ ] The agent changed no provider setting.
- [ ] The required check was added last, after the gate was seen to work.

## Rules

- **One step per turn.** Never list the remaining steps as instructions. Naming how many are left is fine.
- **Never ask for a secret.** Never ask the maintainer to paste, type, show or confirm a token, key or
  password in the conversation, and never offer to enter one for them.
- **Never change a setting.** Not an Actions policy, an environment, a secret, a ruleset or a required
  check, even when a tool or token would allow it. Those are the maintainer's actions.
- **Never edit a printed workflow.** The gate and feed files are committed exactly as the command prints them.
- **`cannot check from here` is not `met`.** Say which items rest on the maintainer's word.
- **Commits go through `spell-commit-work.md`.** The manifest declaration changes what the project
  requires of every pull request, so show it and wait for approval like any other commit.
- **Consumes from** the project's committed threat model, which `spell-security-review.md` also reads. **Feeds into**
  `spell-create-pull-request.md` and `spell-ship.md`, which read the gate's result once it is required.
