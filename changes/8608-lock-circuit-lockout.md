In short:

- The lock-circuit example's schematic checks with no warning: its lock-out constant is named lockout.

In detail:

- **lock-circuit's constant renamed (#8608):** `safe.sch.json`'s 3-second lock-out constant was named `wait`, a reserved
  word of VHDL and Verilog, and its Check warned "'wait' is a reserved word of VHDL and Verilog: rename it". It is
  `lockout` now, its description with it. A new test checks every drawing of the Circuit examples as its editor does,
  with their exact warnings (the lock's state diagram's and its alarm's Petri net's, #8618).
