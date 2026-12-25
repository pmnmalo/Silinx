In detail:

- **The Gowin block RAMs' unused address bits at 1 in the netlist given to nextpnr (#10551):** `gowin-unused-address.js`, as nextpnr's
  corrected packer ties them (188bf1c); a single port of 32 or 36 bits on the GW1NS-4 and an SDPB of 32 or 36 on the GW5A, which the packer
  divides into two of half the width, are divided first. Held to the source in simulation, and packed as Apicula 0.32 packs them; no real board
  was tried.
