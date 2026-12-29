In short:

- **Silinx HLS: right hardware for an unrolled loop that reads an AXI array:** a loop with `UNROLL` over an array on an AXI
  master (`m_axi`) could read wrong values in the hardware, with no message. Make again the HDL of such a design.

In detail:

- **An array on an AXI master is accessed on one port (#11540)**: `UNROLL`, `BIND_STORAGE type=ram_t2p` and
  `storage_type=ram_t2p` gave it a second one, which the bus does not serve: two elements read in a cycle, one was wrong. The
  loop's II is now its accesses to the array (2 with `factor=2`), said in its warning.
- **The II's warning names the memory of one port (#11540)** when a memory of two ports is accessed as often in the loop.
