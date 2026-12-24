In short:

- **Very large tables in VHDL and Verilog:** an aggregate or a `case` of more than about 110,000 words is simulated and
  checked, where it stopped with "Maximum call stack size exceeded".

In detail:

- **The elaborator's aggregates and cases (#10356):** `silinx-hdl` goes through their elements and choices with loops, not as
  a call's arguments. Test: `test/elab-large.test.js`.
