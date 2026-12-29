In detail:

- **Silinx HLS: a pipelined loop that accesses a memory's one port several times an iteration (#11011)** counts the multiplexer that chooses
  between the accesses when the report would say that the loop misses the clock: *a path of about 11.5 ns* for 10 ns where a
  multiplication and the multiplexer shared a cycle. Such a loop now takes a stage or two more at the same II, or a lower one, and meets
  the clock by the report's estimate. The loops that met it are as they were, AMD's examples among them.
