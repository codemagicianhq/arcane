# Private security reports

Related [[PLAN]] · [[../../../features/private-security-reports/PRD]]

Run the existing security review spell. At the end it saves the standalone assessment or supplies private detail for an authorized PR record. The HTML opens locally, with a short verdict, suggestions grouped by severity and expandable evidence. Markdown contains the complete text. JSON preserves the structured snapshot. No browser opens during recording.

From the reviewed checkout, with the same trusted environment used for that review, run:

```sh
spell security report --open
spell security report --pr 42 --open
spell security report --history --open
spell security report --compare
spell security report --branch topic --pr 42 --compare
```

Omit `--open` to show the location in an interactive terminal. In a trusted local client capturing stdout use `--print-path`. Do not capture that output in shared logs. CI suppresses the URL. The history index is private and can be opened directly when the original checkout is gone.

## At session open

The session-opening spell checks `spell security report --summary` for this branch using the same local store and repository identity. It never runs a review, creates files, rebuilds the index or opens a browser. Missing or unreadable evidence means unknown. A clean saved review on the current commit stays quiet. The summary cannot establish PR readiness or account for uncommitted edits.

The line shows the last review date and counts from **one** review, prioritizing the highest severity. Scanner flags, dependency matches and blockers have separate counts from reviewer findings. Other reviews are counted separately because scopes can overlap. A later complete assessment replaces earlier results only for the same PR or named target, scope and model source. Incomplete checks keep earlier findings visible. An exception is labeled and only replaces an older complete decision for the same review identifier and counts. Pending CI approval also requires explicit approval in that decision. A different revision needs rechecking. To keep startup bounded the command reads up to 32 recent snapshots and 4 MiB of data. Omitted or damaged history is marked incomplete. More than 4,096 directory entries makes the result unknown. The full history remains available on request.

Fix suggestions appear only when the counts match individually identified findings. Ask to “view private history” to pick a review, “fix all high findings in this review” or “fix selected findings”, then rerun the review. Recheck incomplete results or changed code first. No fixes start automatically.

## Reading a report

- **What to fix** offers requests by severity and finding ID. Tell the reviewer which items to address. For example, “Fix all highs in this review, keep the medium and low findings visible, then rerun the same checks.” Reading a report never starts a fix. IDs derive from the title and evidence and can change when either changes.
- **Coverage** separates reviewer observations from scanner matches. Unknown means no evidence was provided. An incomplete review keeps known findings visible. A recorded review can still have other blockers. Rerun readiness against the current revisions before making any readiness decision.
- **History** keeps every saved decision, including a failure followed by an approved exception. Compare reviews on the same branch, scope and model source, using the same PR number or stable standalone target label. A missing baseline, coverage gap or damaged history can make a comparison unknown. A falling count alone does not prove remediation.

## Supplying detail

For a standalone review, use `spell security report --template` to see the structured input. In a private directory outside Git, save a completed copy as an owner-only JSON file. Use plain-language observations without raw source, prompts, secrets, URLs, email addresses or personal paths. On POSIX use mode 0600. Supply the absolute file path to `spell security report --save <file>`. Review the saved copy before removing your temporary input.

- Use a stable non-sensitive `target`, `focused` or `full` scope, and a `pass`, `fail` or `incomplete` verdict. Supply brief text for the trust boundary, coverage, dependencies, secrets and verification. Use “Unknown” with an explanation for missing evidence and mark incomplete work.
- Preserve the category names in the template. Each check needs a note and one of `pass`, `fail`, `incomplete` or `n/a`. Explain exclusions. Missing categories count as incomplete. A high or critical finding forces a failed standalone assessment.
- Include one object per finding. An empty findings array represents zero findings in the checked scope. Use up to 100 findings, 160 characters per title and 800 per narrative field. This example illustrates a single entry.

```json
{
  "severity": "medium",
  "title": "Import limit checked too late",
  "impact": "Large files can delay other imports.",
  "evidence": "import.ts line 32",
  "fix": "Enforce the row limit before queueing.",
  "verification": "Confirm that a file one row over the limit never enters the queue."
}
```

For a PR, `spell security review record` saves a summary automatically after it records the verdict. The existing six-line answer check and counts-only ledger stay separate. To add the detailed audit locally, include the evaluator's exact `binding` in the form and pass `--report-input <file>` to the record command. Mismatched counts, scope, verdict or binding leave the report without those notes and produce a warning. Keep raw answers out of a privileged gate. An exception is a separate counts-only decision. Earlier notes remain in history.

## Location and recovery

The default for standalone use is `~/.arcane/security/<repository-hash>/<branch-hash>/reports/`. With `ARCANE_SECURITY_STORE`, reports go under its `reports/<repository-hash>/<branch-hash>/` directory. PR recording still requires the configured store. Use the same `ARCANE_SECURITY_REPOSITORY` when retrieving a report. The standalone fallback uses the origin URL or the local Git common directory. The selected branch defaults to the current branch or a detached revision. A review describes the tree at review time. Uncommitted changes may differ from the head shown.

Use a trusted private directory outside any checkout. On POSIX restrict the store to its owner (0700). On Windows use a private user profile or restricted custom directory. The writer applies a current-account ACL to new files. Treat every file there as sensitive. Secret screening is a precaution and cannot recognize every credential. Never publish this directory, attach it to a PR or include it in CI artifacts.

Every save creates a new directory. The JSON checksum helps detect accidental damage. It does not authenticate the writer. Keep history until you remove it. To rebuild the index, run `spell security report --history`. Check the protected store if a warning reports unreadable snapshots. A rendering error cannot change a recorded verdict. A report cannot approve a PR, authorize an exception or extend a review's lifetime.
