In short:

- **Post-Place & Route simulation on the Gowin boards:** it now runs for every design on the Tang Primer 25K and the Tang Nano 1K, and for
  memories and ROMs that stopped it on the others with "module/entity 'SDP' not found". Memories of 16, 32 and 36 bits, which could simulate
  wrong with no message, are now simulated as they are routed.

In detail:

- **The Gowin's Post-Place & Route model with every block RAM nextpnr makes (Fixes #10585):** the routed SDP and ROM are the SDPB and pROM
  again; the data pins of 16 and 32 bits, of which nextpnr passes over every ninth, and the high byte enables of a single port of 32 or 36
  bits, on its port B, are read from their places; the GW5A's PINCFG and the GW1NZ's BANDGAP, which only configure the chip, are left out.
