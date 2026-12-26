In short:

- **The Design pane knows every FPGA family's primitives:** a PLL of the iCE40, ECP5, Gowin, GateMate or MachXO3 is "(primitive)", no more "(missing)" in red.

In detail:

- **The families' primitives in the Design pane (#11069):** an instance of a primitive of the device's family is named as its maker writes it, with the
  chip's icon, as Xilinx's are; the names are those of Silinx's simulation models, loaded when a design has one. Another family's stays "(missing)".
  Tests: family-primitives, design-primitives.
