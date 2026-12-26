In short:

- **Silinx HLS: no access of a stream lost when two `if`s of a pipelined loop access it one after the other**.

In detail:

- **Conditional accesses of a stream (#10988)**: in a pipelined loop, an `if` that reads or writes a stream was put in the state before it, even
  when that state accessed the same stream: one of the two was lost, with no message. Each is in a cycle of its own now, and the loop's II counts them.
