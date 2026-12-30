# Design

Related [[PRD]] · [[../../DECISIONS]]

Build the local writer and the report views together. Keep the current review spell as the reviewer. Use a single structured audit for standalone reviews and optional PR detail. Keep the privileged recorder's existing counts-only contract (ARC-068). Derive a private copy after recording from a narrow projection of evidence. Neither a report nor an input requesting one can clear readiness. Show missing information explicitly.

Use the offline Show Report design language (ARC-042) with a separate security layout. HTML and Markdown share the same sections. No remote resources, action execution or raw model output. A private report store groups events by project and branch outside the checkout. Write a new directory for every decision. The index is a rebuildable view. Compare only within a matching review subject and scope.

Implement capture before history, then wire the CLI, spell and distribution. Test all three layers together. See the local usage guide for data boundaries and recovery.
