In detail:

- **The Parts panel's Chips group the bench's alone (#7680, the maintainer's decision):** as the Boards and the Shields
  (#6809), since a chip placed is a device; a circuit that is not the bench (a half adder's) no longer lists it
  (web/js/circuit-parts-panel.js, core/mode-parts.js's refusal). Tests: the UI test chips-group (the bench has it, another
  circuit not); circuit's list as it was.
