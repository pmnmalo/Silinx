In short:

- VHDL's `if rising_edge(clk) and en = '1' then`, the clock's edge and the enable in one condition, is now synthesized.

In detail:

- **A VHDL clock edge with its enable in one condition is synthesized (#12184)**, as a flip-flop with its enable: `if rising_edge(clk) and en = '1'`, in either
  order, with `clk'event and clk = '1'`, with several conditions, after an asynchronous reset, and in
  `q <= d when rising_edge(clk) and en = '1';`. It was refused, with a message on an asynchronous reset. With `or`, or with an `else` after it, it is
  refused still, with a message that says what is wrong and how to write it.
