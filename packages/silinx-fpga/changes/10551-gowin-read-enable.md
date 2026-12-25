In detail:

- **The Gowin's block RAMs in words under 16 bits, on the GW1N-9C and the GW2A-18C, given to nextpnr as its corrected packer makes them
  (#10551):** `gowin-read-enable.js` joins OCE to CE with no output register (nextpnr's b4faf93), a single port selected by nets decoded first,
  and makes the register of an SDPB or a pROM of DFFRE / DFFCE flip-flops (2dd00aa, b4faf93). Held to the source in simulation and by the
  routed connections; no real board was tried.
