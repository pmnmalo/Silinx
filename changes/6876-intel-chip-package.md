In short:

- An Intel device with no board is drawn on its bench by its package, read from its part's name (5CEBA4F23C7: an F23,
  484 balls 22 by 22), its balls named as Quartus names them (PIN_A8).

In detail:

- **An Intel device's chip by its package (#6876):** an Intel part's ordering code, as Quartus and its chip's top name it
  (5CEBA4F23C7, 10M50DAF484C7G, EP4CE22F17C6N), is read as Silinx stores a device (`intelOrderingCode` in
  `core/devices-intel.js`: the part, its package F23, its grade C7); the MCP's `set_design_properties` takes it as its part.
  The chip on the bench of an Intel device with no board (its F17, F23, F29, F31, U23 and F484 ball grids since #6901) has
  its balls named as Quartus's QSF names them (`PIN_A1`…`PIN_AB22`, the DE0-CV's own pins among them) and its package's kind
  in Part info (`intelPackageName`: F23 an FBGA-484), in Portuguese too. Tests: devices-intel, circuit-chip, mcp-intel; UI
  circuit-chip (the 5CEBA4 F23 drawn 22 by 22, its balls' names).
