In short:

- **A project for Tiny Tapeout:** Export Project (.zip)… has **Tiny Tapeout (chip)**: one module of the design as the project Tiny Tapeout, which
  makes chips of many small designs, takes. Silinx submits nothing.

In detail:

- **A module exported for Tiny Tapeout (#11129):** Check for a Chip runs first; then a window asks for the title, the author, the description, the
  tiles, the licence and the pin of each port, kept per viewer. The .zip has the design in its wrapper, every reset on `rst_n` and released with the
  clock, a first test, and Tiny Tapeout's own files (Apache-2.0). No licence is written over a source file that names another. The
  MCP's `export_chip` has it too (`flow: tinytapeout`).
