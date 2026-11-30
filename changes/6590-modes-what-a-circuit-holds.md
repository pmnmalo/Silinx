In short:

- A project's mode says what its circuits may hold: a Circuit project's no board, shield nor instrument; a Board
  project's one board; a System project's several boards, the instruments and the cables. Going down from a System is
  refused while its bench holds what the lower mode hides, and the console says what to take off it.

In detail:

- **The modes as what a project's circuits may hold (#6590, the bench-only design's phase 3, step 2; Pedro: the modes
  are mainly what the user is able to see and use):** core/mode-parts.js. The Circuit editor's Parts panel offers the
  boards, the shields and the instruments the project's mode allows (a Board project's board until one is placed); the
  MCP's edit_circuit refuses an add the mode does not allow, with the same words, nothing written. Change Mode and the
  MCP's set_design_properties mode refuse going down from a System while it holds what the lower mode hides (a second
  board, an instrument or a link for Board, any board for Circuit), each said, nothing changed: before, the System kept
  one node and the others left the project.
