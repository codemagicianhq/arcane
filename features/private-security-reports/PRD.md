# Private security reports

Related [[architecture]] · [[../../docs/plans/security-coverage/PLAN]]

Reviewers need the original reasoning when a summary changes or a checkout disappears. Operators need to know which findings still need attention without disclosing private evidence to a public repository.

1. After a recorded PR review and after a standalone security review, save a private offline HTML, Markdown and versioned JSON snapshot. Cover pass, fail, incomplete and recorded exceptions. A reporting error must be visible without changing any gate or verdict.
2. Lead with action, severity and gaps. Keep the full review available, including boundaries, OWASP and agent checks, dependencies, secret checks, verification and next steps. Missing detail is explicitly unknown. Suggest scoped follow-up wording without executing fixes.
3. Support latest, PR lookup, history and like-for-like comparisons. Preserve earlier decisions and distinguish exceptions from fixes. Never interpret a missing comparison as clean.
4. Verify with synthetic examples, unsafe paths, concurrent saves, a packaged CLI, offline browser and regression tests. Public records remain counts-only.

Daily and weekly aggregation, cloud storage, sending reports, remote changes, retention jobs and a multi-project dashboard are out of scope.
