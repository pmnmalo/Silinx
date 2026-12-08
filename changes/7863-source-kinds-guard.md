In short:

- **A device takes only its own kinds of source, however a file gets there:** a schematic dragged onto a PIC24, a
  program renamed to a `.vhd`, a register map moved to the Library are refused, and the console says why and which kinds the
  device takes. A project that already has such a file says so when it opens, and leaves the file where it is.

In detail:

- **One guard on every way a source enters a device (#7863):** `core/source-guard.js` judges a file by its kind (a
  drawing's, else its name's end) against the one table of `core/source-types.js`, on Move to ▸ and a row dragged in the
  Design pane, Move to Library, Make Local Copy, a device's Modules listing a Library drawing, Rename, Rename Folder,
  Duplicate, Add to Project, and the MCP's `move_module`, `move_to_library`, `make_local_copy`, `rename_file`,
  `write_file`, `add_to_project`, with the same words in the interface (in Portuguese too) and the MCP. Before, a
  schematic dropped onto a PIC24's row was moved into it, and `new_source` made a state diagram on a micro:bit, which
  makes no code of one. A project opened with a file its device does not take: Open Project's warning in the console,
  `project_info`'s `WARNING:` lines and `misplaced`. The specification: `docs/PROJECT.md`.
