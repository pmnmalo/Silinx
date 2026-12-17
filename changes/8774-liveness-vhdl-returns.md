In short:

- **Liveness in VHDL and in drawings:** Verify Assertions proves PSL's `assert always (req -> eventually! ack)
  @rising_edge(clk);`, also written in a `-- psl` comment. Verify Property… has **Always returns to a state**: a
  failure is the loop of clock cycles that keeps the machine away.

In detail:

- **PSL liveness properties (#8774):** the VHDL front end reads `assert always ([a ->] [next] eventually! b) [abort r]
  @ clock;`, VHDL-2008's directive or its `-- psl` comment. It lowers it to the same monitor as Verilog's
  `s_eventually`, which Verify's liveness proof checks. Any other PSL property gets a warning.
- **The property returns (#8774):** a state diagram's or an ASM chart's Verify Property…, the MCP's `verify` (`property:
  returns`) and a verification plan's formal item prove that the machine always returns to a state. The verdict is
  proved, or a loop that keeps it away, with its test bench. The loop's message leaves out "after the 0 before them"
  when the loop starts at the first cycle.
