In short:

- **Silinx HLS: the report says that a `DATAFLOW` latency is the least**: *at least N cycles, the waits on the FIFOs and buffers not
  counted*. C/RTL Co-simulation gives the real one.

In detail:

- **View C Synthesis Report, and the MCP's `hls` report (#11215)**: a region's latency and interval, and the latency of a function or a
  loop that calls it, leave out the cycles its processes wait on their FIFOs and those a buffer takes to change hands. They were
  given as exact, 7 cycles where the co-simulation measures 10. The figures are the same; the report's data says so with `atLeast`. The
  warning of a `LATENCY max=` passed says it too.
