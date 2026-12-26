In short:

- **Silinx HLS: a pipelined loop takes the inner loops that read or write a stream**: AMD's example `using_stream_of_blocks` takes 169
  cycles, not 433, both its loops at the II of 10 they ask for.

In detail:

- **Several accesses of a stream an iteration (#2455)**: a loop with a `PIPELINE` pragma whose inner loops read or wrote a stream was not
  pipelined. Its inner loops are unrolled in it now, up to 64 accesses of a stream, where that is a tenth faster: one access a cycle, in the
  C's order. When the II asked is less than their number, the warning says how many times the stream is accessed.
- An inner loop with a name (`SUM: for (…)`) that accesses a memory is unrolled in a pipelined loop as one without: that loop was not pipelined.
