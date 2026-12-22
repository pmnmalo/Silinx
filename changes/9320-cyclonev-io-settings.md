In short:

- **The Cyclone V's pins as the QSF asks:** with the Silinx toolchain a pin has its weak pull-up, 3.3-V LVTTL or 3.3-V LVCMOS,
  and an output its current strength (4, 8 or 16 mA, or 2 mA at LVCMOS).

In detail:

- **Cyclone V, a pin's I/O settings from the QSF (#9320):** `@silinx/nextpnr-mistral` 0.3.0 applies `WEAK_PULL_UP_RESISTOR`,
  `IO_STANDARD` at 3.3-V LVTTL or 3.3-V LVCMOS and `CURRENT_STRENGTH_NEW` at them, given to a pin, a bus or a pattern; Place & Route
  warns only of another standard, current or assignment. The bits are those Quartus wrote in seven published projects. uart-fpga's `rx` has its weak pull-up, and its warning is gone.
