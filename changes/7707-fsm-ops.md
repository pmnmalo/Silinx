In detail:

- **The state diagram editor's Delete, Cut, Copy and Paste a module of their own (part of #7707):** moved as they were out
  of mountFsmEditor into web/js/fsm-ops.js (no change of what they do), its mount function at 268 lines from 298, for its
  box selection to come under the 300-line cap (#405). Tests: the state diagram editor's UI tests as they were.
