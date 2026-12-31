# Design

Related [[PRD]] · [[../../DECISIONS]]

Build the local writer and the report views together. Keep the current review spell as the reviewer. Use a single structured audit for standalone reviews and optional PR detail. Keep the privileged recorder's existing counts-only contract (ARC-068). Derive a private copy after recording from a narrow projection of evidence. Neither a report nor an input requesting one can clear readiness. Show missing information explicitly.

Use the offline Show Report design language (ARC-042) with a separate security layout. HTML and Markdown share the same sections. No remote resources, action execution or raw model output. A private report store groups events by project and branch outside the checkout. Write a new directory for every decision. The index is a rebuildable view. Compare only within a matching review subject and scope.

Implement capture before history, then wire the CLI, spell and distribution. Test all three layers together. See the local usage guide for data boundaries and recovery.

## Evidence collection

Collect the checklist during review, including clean results. The checker validates each observation, recomputes severity counts from findings and keeps private actions separate from SARIF. Current answers include the two reviewed commits. Legacy answers remain readable. The local spell supplies the trusted binding and a unique review reference. Reject mismatched revisions before emitting a decision.

A local check leaves a protected handoff keyed by repository, branch, binding and run reference. After the gate records its decision, the report writer claims that handoff once and checks its scope, verdict and counts again. Storage failures cannot grant authority. The legacy files remain unchanged for pinned workflows. New hosted templates extend that format in runner temporary storage with revision IDs and status codes for all categories. The review job reads a provider file and forwards only the six checked values to the gate. Private observations stay local. A summary never implies individual checks passed.
