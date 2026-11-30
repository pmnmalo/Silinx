In detail:

- **A System document migrated onto its bench, in the core (#6477):** `core/bench-migrate.js` `migrateToBench` writes a
  project's System onto its bench (its nodes' settings onto their parts, an FPGA node's interfaces on its board's pins
  through its constraints) and removes its document; a board with no bench part keeps the project as it is, said. A
  processor board's Board project's System is read from its assembly, `shield/shield.circ.json`. Every example migrated
  has, read from its bench, the System its run took from its document.
