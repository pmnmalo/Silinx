In short:

- **Silinx HLS: `hls::split` and `hls::merge` move a value a cycle**, not one every 4 to 7 cycles.

In detail:

- **The channels of `hls_np_channel.h` (part of #2455)**: their task is one pipelined loop, a value read and written in the same cycle,
  where it was started again for each value. The corpus's merge of 64 values takes 92 cycles, not 530, and its split of 16
  30, not 120, on fewer LUTs and registers.
