In short:

- **A Convert to Schematic cut short is put right:** when the browser or Silinx stops in the middle of it, the project's next opening finishes the
  conversion, or takes it back, and the console says so. Before, the code of a module taken out of a file of several could be in no file.

In detail:

- **Convert to Schematic as one noted change (#11711):** the schematic, the module's generated HDL file and the file it is taken out of are written as one
  change, noted first and asked for in one request; the MCP server's `convert_module` too. A file that another program changed in between is never written
  over. In a project shared live it is made step by step, as before, and not noted.
