In short:

- **Silinx HLS: the co-simulation serves an `m_axi` bus a beat a cycle**, as Vitis HLS's does: the latencies it gives of designs
  with `m_axi` are lower and comparable with Vitis HLS's. The hardware made is the same.

In detail:

- **The co-simulation's AXI4 memory a beat a cycle (part of #2613):** it took two cycles or more a beat, and random waits, so that
  most of the latency of a design with `m_axi` was the model's. It is now in the test bench, on its memories (`core/c-axi-bfm.js`),
  with a queue of four bursts for the reads and one for the writes. The tests run it with the random waits too
  (`busDelays`), which find a module that does not wait for a handshake.
