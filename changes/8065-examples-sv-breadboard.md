In detail:

- The SystemVerilog examples' test no longer lists breadboard-fpga, removed with #8041: its lists of the examples whose
  drawings make HDL (`DRAWN_EXAMPLES`, `DRAWN`) named it still, so its SystemVerilog run failed on every board (#8065)
- The Source Properties UI test expects SystemVerilog among a drawing's language choices, its fifth since #8034's
  phase 4, as a VHDL file's (#8067)
