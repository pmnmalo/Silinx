In short:

- **iMPACT and the Design Summary** are documents like the others: no title inside them, a status line at the bottom,
  and iMPACT's warning that the bitstream was built for another part is now in the console.

In detail:

- **iMPACT and the Design Summary as documents (#8954):** neither page starts with a title any more (iMPACT's "iMPACT —
  Boundary Scan", an open family's "Program the iCE40 — SPI flash", the Summary's "<project> Project Status"): their name
  is their tab's. Each has a status line as its last line: the Design Summary's implementation state and target device,
  iMPACT's device selected in the chain and its board, an open family's Program page's family, target and board. A
  bitstream built for another part is a `WARNING: iMPACT: …` line of the console when iMPACT reads it, once for that
  bitstream, instead of a `⚠` beside its file. The Design Summary's tip names the Implementation tab, where the processes
  are, instead of the Processes panel.
