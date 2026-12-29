In short:

- **Rename Module cut short is put right:** when the browser or Silinx stops in the middle of renaming a module, the project's next opening
  finishes the rename, or takes it back, and the console says so: never some of its instances with each name.

In detail:

- **Rename Module as one noted change (#11544):** the rename is worked out first, then noted and written as one change, asked for in one request:
  a closed tab no longer stops it halfway. A note left by a stop is settled at the project's next opening, in the local server, in the browser
  edition and for the MCP server's `rename_module`. A file that another program changed in between is never written over: the rename is finished
  or taken back on that file's side, and when files are on both sides it is left as it is, with a warning that names them. A rename whose files
  change while it is worked out is refused. In a project shared live it is made step by step, as before, and not noted.
