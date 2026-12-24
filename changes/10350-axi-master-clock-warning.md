In short:

- **C synthesis says when an AXI master may be too slow for the clock:** View C Synthesis Report warns of a function whose
  `m_axi` interface may not reach the board's clock once placed and routed.

In detail:

- **Silinx HLS: the path of an `m_axi` master counted in View C Synthesis Report's warnings (#10350):** the warning of a pipelined
  loop too slow for the clock (#10292) left the AXI master's own logic out. It is estimated the same way now and said when it is
  over the clock by a quarter or more, as an estimate that is often too low. The hardware made is the same.
