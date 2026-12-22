In detail:

- **The release zip's test reads the list of the downloaded packages (#9478):** it kept a copy of its own, which lacked the
  Lattice Nexus's nextpnr, and failed in the full CI only; the list is now `scripts/downloaded-packages.mjs`'s alone.
