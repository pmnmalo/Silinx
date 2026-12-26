In short:

- **Silinx HLS: a memory's second port in a sub-module or a `DATAFLOW` process is wired.** An unrolled loop that read `a[i]` and
  `a[i + 1]` there gave wrong hardware, with no message.

In detail:

- **A memory's second port (#10945)**: a sub-module's was not connected by its caller, nor a process's to the array between two
  processes: what it read was undefined, what it wrote lost. The caller's array has two ports then too. Where it is `ram_1p` or
  `ram_2p`, the module accesses it on one; a `ram_2p` array written by a sub-module lost the writes. In a module with an AXI
  master, a two-port array lost what was read on its second port while the bus made the module wait. Co-simulation showed
  the three; the C simulation was right.
