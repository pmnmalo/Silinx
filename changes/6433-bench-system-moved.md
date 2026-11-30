In detail:

- **The System made from its bench in core/system-doc.js (#6433):** `benchSystem`, `benchFromSystem`, `benchNodeId` and
  `isNodePart` move as they are into core/system-doc.js, already in the page's start-up, so a System document's readers
  can read a bench there next; core/bench-system.js re-exports them. No change in behaviour.
