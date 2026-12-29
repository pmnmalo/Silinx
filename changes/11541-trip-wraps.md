In detail:

- **Silinx HLS counts a loop's iterations as its counter's type holds it (#11541)**: `for (unsigned char i = 236; i != 0; i++)` was
  reported with 0 iterations and 3 cycles, and has 20, in 23 cycles. A loop that never ends (`for (unsigned i = 10; i >= 0; i--)`) was given
  a count: it has none now, with the warning that its latency is unknown. The hardware was right.
