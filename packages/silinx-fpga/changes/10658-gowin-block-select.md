In detail:

- **The Gowin's single-port block RAMs selected by nets decoded before nextpnr (#10658):** `gowin-block-select.js` makes the LUT of BLKSEL and
  CE with its unused inputs at 0, which nextpnr's own leaves open, in every width and on every family but the GW5A (until now only in words
  under 16 bits with no output register, on the GW1N-9C and the GW2A-18C). Held to the source in simulation; no real board was tried.
