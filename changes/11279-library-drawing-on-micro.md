In short:

- **A Library drawing under a microcontroller:** its row in the Design pane has the badges and the menu of that
  device's own drawings (`[FSM] [C]`), no longer an FPGA module's (`[Schematic]`, `[VHDL-93]`, Set as Top Module).

In detail:

- **A Library drawing's row follows the device it is under (#11279):** listed by a microcontroller, its badges are its
  drawing's and the device's language (`[C]`, `[C++]`, `[Py]`), and its menu a microcontroller's drawing's, with Move
  to ▸, Make Local Copy and that device's Remove. It had an FPGA module's: Set as Top Module, then refused, Check for a
  Chip, View RTL Schematic, Verify, Eject. Under an FPGA and on the Library's row it is as before.
