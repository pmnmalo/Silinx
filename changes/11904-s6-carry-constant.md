In short:

- **Spartan-6 boards:** a counter that stops at a value and is copied into a register, or a wide sum with a carry in, no longer stops
  Implement Design at Map with "its pin CX carries … and GLOBAL_LOGIC0" (Nexys 3, Atlys, Mimas V2, EDGE Spartan 6).

In detail:

- **Map on the Spartan-6 (#11904):** a slice's pin that a carry chain needs, for a constant or for its carry in, is kept for it. The
  details are in the toolchain package's changes.
