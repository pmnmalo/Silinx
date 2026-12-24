In short:

- **Spartan-6 delay lines:** delay lines of 17 to 32 cycles, several bits wide, are placed and routed; some never ended, others were refused.
- **A routing that does not end** is stopped, with a message that says what to try.

In detail:

- **Constants of a Spartan-6 switch box (#10423):** shift registers side by side, their length a constant, can have more 0's and 1's on
  their inputs than the wires of their switch box carry: nextpnr went round for ever or refused them. The 1's that do not fit now come from
  the TIEOFF's KEEP1, and the 0's that still do not from a free LUT, as ISE ties them (`const-fit.js`, `xdl.js`). The other designs are
  routed as before.
- **The router's rounds (#10423):** a Spartan-6 routing is stopped after 300 rounds (the examples take 17 at most), the same on every
  machine; the message says how many wires are still taken twice, and to change the Optimization Goal or Effort, the pins or the design's size.
  Test: s6-const-fit.
