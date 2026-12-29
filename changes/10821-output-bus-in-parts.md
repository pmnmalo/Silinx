In short:

- **A schematic's output bus driven in parts**, by bus taps or by the names of its bits, has the same value in VHDL as in Verilog.

In detail:

- **An output bus driven in parts (#10821)**: two bus taps driving `d(1:0)` and `d(3:2)` of an output `d` made VHDL that wrote both `d`
  and its bits, `d <= d_int` with `d_int` driven by nothing, and `d` was unknown. A tap that drives its bus no longer counts as a reading of
  it, and when the output is read inside too its parts are written to `d_int`. Some bits of an output read inside, `d(1:0)`, are read from
  `d_int` as well, which VHDL-93 asks for. A tap whose wire has the name of the bits it takes no longer assigns them to themselves.
