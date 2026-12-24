In short:

- **Two devices may each have a module of the same name:** a `counter` in each board's folder, for example. A name is
  refused only where it is taken: in the same device, on the bench, or in the Library, and the message says where.

In detail:

- **A module's name is unique in its place, no longer in the whole project (Fixes #9242):** New Source, the wizards, Rename,
  Duplicate, Import Source, the moves and copies between places and their MCP tools refuse a name its own device (or the
  bench) has, or a Library module's, naming the place; a new Library module takes no name a device or the bench has.
  Moving or copying a module two places have takes the one of its row; the MCP's `move_module`, `move_to_library` and
  `copy_module` ask whose (`node`). An import into `lib/` of a file declaring a name another Library file declares is now
  refused too (#7732, #7428); over the same file it is not. A project that has a clash already opens and builds as before.
