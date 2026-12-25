In detail:

- **GateMate primitives (#10692):** `toVerilog` keeps an instance of one of Cologne Chip's primitives (CC_PLL, CC_BUFG…) as an
  instance, as the other families': it was refused as a netlist's.
