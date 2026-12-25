In short:

- **A Gowin single-port block RAM instantiated in the source (SP, SPX9) with a signal on its BLKSEL:** it could fail to be selected, with no
  message; it is now selected by that signal. Not tried on a real board.

In detail:

- **The selection of a Gowin single-port block RAM decoded with no open input (Fixes #10658):** nextpnr makes a LUT of BLKSEL and CE that is
  right only with its unused inputs at 0, and left them open; the netlist Silinx gives it has the LUT made, whole (silinx-fpga's
  `gowin-block-select.js`), in every width. Checked on the routed design and in its simulation.
- **The models of the Gowin's block RAMs (silinx-hdl's `gowin-bsram.js`, #10658):** a RAM that is not selected no longer holds its output
  register nor ignores its reset in simulation: BLKSEL is of CE alone, as in Gowin's own models.
