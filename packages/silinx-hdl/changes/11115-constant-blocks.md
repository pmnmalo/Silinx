In detail:

- **`toVerilog` writes a combinational block that reads no signal as an `always_comb` (#11115)**, which runs once at the start: an `always @*` waits for a change that never comes.
