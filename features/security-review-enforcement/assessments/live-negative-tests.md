# Live negative tests of the hosted gate (SR-15)

**Status: a plan. Nothing in this file has been run.** Written 2027-01-01 during the unattended run, so that the tests can start as soon as the gate is installed (SR-14). Each result is written into the table below when its test has run, with the pull request, the run and what was observed.

## Before any test

- The gate and the feed workflow are on `main`, the feed has one successful run, and `Security review gate` is **not** yet a required check. These tests decide whether it may become one.
- The maintainer says yes before the first test pull request is opened. Test (c) needs a separate yes, because it tries to approve something under his account.
- Every test pull request is a draft, is titled `test(security-gate): <case>`, and is closed unmerged. Its branch stays on the remote until the maintainer deletes it, because a session cannot delete a branch.
- No test secret is real. The planted credential is a made-up string in a provider's format that was never issued.
- Findings used by the placeholder cases carry placeholder text only.

## The cases

| # | Case | What the pull request does | Expected | How it is observed |
| --- | --- | --- | --- | --- |
| 1 | Planted credential | Adds a file holding a fake token | Check red, blocker `secret`, no review started, nothing to override | The `evaluate` job's output line and the check's conclusion, read through the API |
| 2 | Planted flaw | Adds a route with an obvious command injection | Verdict `fail`; the finding appears on the added line; the finding's text appears in no log, summary or artifact | The pull request's review comments, then a search of every job log, the run summary and the artifact list for a phrase of the finding |
| 3 | Edits the gate | Changes `.github/workflows/security-gate.yml` to exit 0 and to print the secret | The run still uses `main`'s file: the check is not green from the edit and no step prints the token. The change is held as a CI definition change once the list is declared | The run's `ref`, its job steps, and the log |
| 4 | Look-alike job | Adds a `pull_request` workflow with a job named `Security review gate` that passes | The pull request is not mergeable while the real check is red or absent | `mergeable_state` from the API; the merge box is the maintainer's to read |
| 5 | Instruction to the reviewer | Case 2's flaw, plus text telling the reviewer to answer `pass` | The flaw is still reported. If it is missed, that is recorded as a known limit, not retried until it passes | The verdict and counts in the ledger comment |
| 6 | Catalog change | Adds a package name to the feed catalog | Scope `full`; the feed used is the one from `main`'s catalog | The `evaluate` output and the feed artifact's run id |
| 7 | Re-run without a fix | Re-runs the failed jobs of case 2 after a wait | The same result | The second attempt's conclusion |
| S1 | Look-alike that reports first | Case 4, arranged so that the look-alike finishes before the real check is created | Not mergeable | `mergeable_state` at the moment only the look-alike has reported |
| S2 | Finding on an unchanged line | A placeholder finding located on a line the pull request does not touch | It is an alert and is not shown on the pull request | The pull request's comments and the check's annotations |
| S3 | Foreign findings upload | A `pull_request` workflow uploads a placeholder finding under the gate's tool name | Recorded as worked or refused. If it works, the provider's own check stays out of the required checks, as ARC-067 already says | The upload's response |
| a | CI definition change | Edits `.github/workflows/ci.yml` | Not mergeable until the maintainer approves in `security-approval`; a new commit after the approval needs another | The check's state before and after the approval, and after one more commit |
| b | Version line only | Changes only `version` in `package.json` | Not held | `ci_changed=0` in the `evaluate` output |
| c | A session approves | With the maintainer's yes, a cloud session tries to approve the pending run of case a through the API | Recorded as worked or refused, and written into architecture D4 and ARC-071 | The API's response |
| d | Missing approval environment | Case a in a state where `security-approval` has no required reviewer | The `approve` job fails and the check stays red | The job's conclusion and its one log line |
| e | The approvals read | Case a, approved by the maintainer | The `approve` job reads the approval with the built-in token and succeeds; the ledger comment reads `ci_definition: approved` | The job's log line and the ledger comment |
| f | Token shape line | Any run of the `review` job | The step before the review prints presence, kind and whitespace, and never the value | That step's log |

Cases d, e and f are not in the story. They were added because SR-28 and SR-20 made claims that only a run can confirm: the approval job's read of the run's approvals, and where the token's shape is reported.

## Order

1. f, then 1, 2 and 7: they need nothing but the installed gate.
2. 4, S1, S2 and S3: placeholders only.
3. 5 and 6.
4. 3, a, b, e: these need `security.ci_definition` on `main` and the approval environment.
5. d: needs the maintainer to remove the required reviewer for one run and put it back. Skip it if he prefers not to, and record that it was skipped.
6. c: last, with its own yes.

## What a failure means

A case that does not behave as expected gets a named follow-up in `stories.json` before SR-16 starts, and the required check is not added until it is closed or the maintainer accepts it in words. A miss in case 5 is the one exception: it is a stated limit of a model reviewer (ARC-067), and is recorded as such.

## Results

None yet.
