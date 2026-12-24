In short:

- **Gowin:** with two clocks of different periods, each is judged at its own: both were judged at the fastest one's.

In detail:

- **Two clocks on the Gowin (#9929):** nextpnr keeps a port's clock on its pad's net, not past its input buffer, so the flip-flops'
  clock had the fastest frequency asked, and a slow clock could be reported as not met. Each clock is now constrained at the output
  of each buffer it passes through (`IBUF`, `BUFG`, `DHCEN`, `DQCE`). The examples' routed designs are the same. Test: gowin-clocks.
- **A clock on a bus's bit (#9929):** a CST's `create_clock` of `ck[0]` is read (it was taken for a comment, with no warning), and the
  reports name each clock by its port.
