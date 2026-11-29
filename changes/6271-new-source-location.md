In short:

- New Source refuses the Location build/ (Silinx writes it itself), as the MCP's new_source does.

In detail:

- **New Source's checks, once (#6271):** the file name and location checks of New Source were written in the
  interface's wizard and again in the MCP's new_source, and the interface took Location build/ (the file left out of
  the project, and a later build could overwrite it) and a folder starting with a dot. Both use one check now,
  core/new-source-check.js `newSourceRefusal`: the file name, the location (letters, digits, _, - and /, no empty or
  dotted folder), build/ refused ("build/ is written by Silinx itself.", as Duplicate's), a guided lab in labs/.
  Unit, MCP and UI tests (English and Portuguese).
