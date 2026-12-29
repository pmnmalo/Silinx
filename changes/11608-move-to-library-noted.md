In short:

- **Move to Library cut short is put right:** when the browser or Silinx stops in the middle of moving a module to the Library, the project's next
  opening finishes the move, or takes it back, and the console says so.

In detail:

- **Move to Library as one noted change (#11608):** the module's files, its drawing's link and its device's list of modules are written as one change,
  noted first and asked for in one request, as Rename Module (#11544); the MCP server's `move_to_library`, and `move_module` into the Library, too. A
  file that another program changed in between is never written over. In a project shared live it is made step by step, as before, and not noted.
