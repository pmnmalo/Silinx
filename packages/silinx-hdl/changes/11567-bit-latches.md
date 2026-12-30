In detail:

- **The latches of type `bit` with no value written (#11567):** `toVerilog` gives them in `bitStarts` too, beside the
  registers: the signals, the arrays of `bit` and the processes' variables with a part that some path of a combinational process
  assigns and another does not (`latchedOf`), the bodies of its procedures gone through. Test: fpga-bit-starts.
