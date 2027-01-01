In detail:

- **VHDL simulation: a conditional assignment with no last `else`, or with `unaffected`, makes no assignment when no condition holds (#12148)**, as
  the standard says. It assigned the signal its own value, which cancelled a change that was waiting (`clk <= not clk after 10 ns when not done;`
  missed its last edge) and, on a signal of two drivers, took the other driver's value. Several waveform elements with a condition
  (`'1' after 4 ns, '0' after 9 ns when en = '1'`) are all made: only the first was, with a warning. The synthesis is the same.
