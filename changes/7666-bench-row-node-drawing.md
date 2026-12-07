In short:
- A multi-device project's circuit node no longer shows its drawing twice in the Design pane.

In detail:
- The Design pane's bench row (#7666): a System's circuit node whose drawing is in src/ (a System of before, #6834) had its drawing's row under its node and again among the bench's own modules (#7575), without its HDL badge; a module a node's files hold is the node's row alone. UI test design-system-nodes.
