In short:

- **Try it a node from the bench:** a node's row in the Design pane, and a board part's Properties in the Circuit
  editor, have Try it: a processor's program opens with its Try it panel (a routine or a function called), an FPGA
  node's top module's drawing with its live simulation. The MCP's `try_routine` takes `node`.

In detail:

- **The bench's four steps, Try it each node (#6651):** a node's Try it (core/node-try.js nodeTry: a processor's
  program, its MicroPython file, its assembly program, its sketch's main .ino, a PIC24's assembly or C; an FPGA or
  design node's top module's drawing; a circuit node's circuit) as a process of its row (before Simulate Node and
  Emulate Node) and a button of its board part's Properties (web/js/node-try-ui.js, node-try-button.js); a drawing's
  Try it opened as a link's view=try opens it (web/js/try-drawing-open.js, out of link-open.js). An HDL top module is
  refused, said: Simulate Node runs it. The MCP's `try_routine` with `node`: the node's program when no file is given;
  an FPGA's or a circuit's Try it names `simulate_drawing` and its drawing.
