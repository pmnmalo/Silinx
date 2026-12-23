In short:

- **Silinx HLS: an `m_axi` master takes far fewer flip-flops and LUTs**: its burst buffers are kept in the FPGA's distributed memory.

In detail:

- **An `m_axi` master's burst buffers in distributed memory (#10129):** they were registers with multiplexers, 16 beats of the bus's width for
  each array's reads and as many for its writes. A buffer of 4 beats or more is now a memory; one of fewer stays in registers, and a bus
  with single elements or a few has no more beats than its arrays. The cycles are the same.
  An iCE40 and a GateMate have no distributed memory: there a loop that reads and writes one array in place over one bus takes more flip-flops
  (2,406 to 3,073 and 3,549) and fewer LUTs.
- **An `m_axi` read just past `depth=` (#10148):** it asked for a burst of 256 beats, and with two arrays on one bus the values were wrong. A
  burst is now never longer than the buffer.
