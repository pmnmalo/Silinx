In short:

- **A module's move or copy cut short is put right:** when the browser or Silinx stops in the middle of Make Local Copy, or of moving a module to another
  device or the bench, the project's next opening finishes it, or takes it back, and the console says so.

In detail:

- **A module's moves and copies as one noted change (#11619):** Move to ▸ another device or the bench, Make Local Copy and a row dragged with Option / Ctrl
  are written as one change, noted first and asked for in one request, as Rename Module (#11544) and Move to Library (#11608); the MCP server's
  `move_module`, `make_local_copy` and `copy_module` too. A file that another program changed in between is never written over. In a project shared live
  they are made step by step, as before, and not noted. A change stopped after a file's deletion no longer leaves that file in the project's list.
