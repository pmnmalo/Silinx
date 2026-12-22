In detail:

- **Mistral's LAB clock fields on the Cyclone V (#9218):** `@silinx/nextpnr-mistral` 0.2.0, built on DeanoC/mistral's Mistral
  (upstream's with the LAB and MLAB tables' clock select and clock inversion fields put back where they are,
  Ravenslofty/mistral#24): a LAB's clock inverted by nextpnr would have set its clock select instead and left its flip-flops
  with no clock. No design of the Silinx toolchain met it (Yosys inverts a falling-edge clock ahead of its clock buffer, so
  nextpnr never inverts it in a LAB); the fork's CI checks the tables' fields (pmnmalo/nextpnr-spartan#72). `PINNED`
  follows DeanoC/mistral.
