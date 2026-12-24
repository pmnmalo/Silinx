In detail:

- **A schematic still opening when its project is opened again (#10310):** right after Convert to Schematic, opening the
  same project again said "ERROR: Cannot read properties of null (reading 'modules')": the schematic, or a module's symbol,
  took the project opened again, of the same name, for the one it was opened in, and read its modules before they were
  compiled. It is not opened in the project that follows, whichever it is, and nothing is said.
