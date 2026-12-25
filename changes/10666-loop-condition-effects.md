In short:

- **C loops as `while (k-- > 0)` right in hardware:** Silinx HLS's pipelined loops whose condition changes a variable no longer
  change it twice.

In detail:

- **Silinx HLS: a pipelined loop's condition is worked out once (#10666):** a loop whose condition has an effect (`k--`,
  `--k`, a call that writes) made it once more in the hardware after a `break` (`#pragma HLS UNROLL factor=` adds one), and a
  `while` or a `for` with a `return` in it, or a stream and a memory, twice a turn. The hardware is now what a C compiler's
  program does, at the same II; a loop whose condition has no effect is made as before.
