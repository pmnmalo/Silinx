In short:

- A drawing on a processor board (an FSM on a PIC, an Arduino, a Pico…) keeps its C or MicroPython code up to date after
  its first save.

In detail:

- **A CPU node's drawing's code kept in step with it (#7645):**
  - A drawing whose code was made at its first save (a new FSM drawn in its editor) now has its open editor linked to that
    code, as an FPGA's drawing is to its HDL. Before, its next save dropped the link, so the code was never updated again
    and the console said "has no C file: … exists already" (web/js/drawings.js adoptDrawnHdl).
  - A drawing with errors says it has no code yet, as an FPGA's says it has no HDL file (the MCP's write_file).
  - An Explorer 16/32's node runs C alone: its Properties offer C only, and edit_circuit refuses C++ and MicroPython
    (core/system-doc.js, core/system-edit.js).
  - A C++ node's messages say C++, not C.
