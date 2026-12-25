In short:

- **Petri nets:** a guard on a name that is not an input, an `else` as a guard and an arc drawn twice are now errors, and
  an output's value too wide for it a warning; before, they made HDL that did not compile or did not do what Try it did.

In detail:

- **A Petri net's guards, doubled arcs and output values checked (#10793):** a guard's name that is no input of the net, an
  output in a guard, an otherwise (`else`, `@else`, `others`, `default`, `otherwise`) and two arcs of the same direction
  between the same place and transition are errors, with the transition's name, in the editor, its Check and the MCP
  server's `check_drawing`; a value that does not fit in its output's width is the state diagram's warning, and Try it cuts
  it as the module does. The guard `always` makes HDL that compiles.
