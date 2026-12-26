In short:

- **Silinx HLS: an array between two DATAFLOW processes is a FIFO when both take it in order**, so that they run at once: AMD's
  example `simple_fifos` takes 107 cycles, not 315.

In detail:

- **Arrays made FIFOs (#2455)**: a local array one process writes and another reads an element an iteration, in order, no longer
  makes the reader wait for the writer's end. Its FIFO is as deep as the processes need, 2 words in a chain; past 32 it stays a
  buffer. `#pragma HLS STREAM variable= depth=` gives an array's depth (it was a warning), `type=pipo` keeps the buffer.
- **What it takes (#2455)**: `simple_fifos` takes 330 LUTs on the Spartan-3E, not 274, and no block RAM, not 4; on the Artix-7 329
  LUTs, not 260. Where processes are joined by two ways, the FIFOs' words are LUTs: 617, not 456, and 380 more for the words, for 3
  block RAMs less, in a region of four processes of 24 elements (60 cycles, not 88).
- **A pipelined loop with a stream and a memory (#2455)** meets the II asked where it took a state an access: a loop that writes
  two streams from one array's element takes 1 cycle an iteration, not 2. AMD's `struct_ii_issue` takes 568 cycles, not 1048, and
  7370 LUTs on the Artix-7, not 7248.
