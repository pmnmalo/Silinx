In short:
- Try it on the bench shows each FPGA's model, engine, Watch, oscilloscope and analog inputs, and a processor board's USB serial terminal, below its Try it bar.

In detail:
- The System Emulator's side panel on the bench's Try it (`web/js/bench-emu-view.js` `panels()`, `web/js/circuit-toolbar.js` `circuitSimBar`): each FPGA's box (its model, its engine, its timing's divider, its Watch, oscilloscope and XADC) and the terminals the bench's drawing does not show (`web/js/bench-emu-terms.js`: a processor board's USB serial) in the Try it panel's body (#8372 phase 4).
