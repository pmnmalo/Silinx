In detail:

- **The registers of type `bit` with no value written (#11567):** `toVerilog` gives them in `bitStarts`, beside the Verilog,
  whose text does not change. Test: fpga-bit-starts.
