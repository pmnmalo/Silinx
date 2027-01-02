In detail:

- **A function that reads signals and calls another is synthesized when its arguments are constants (#11943)**, or it has none, in Verilog and in
  VHDL: "Yosys failed (exit code 1)". The same for arithmetic on a signal in such a function.
