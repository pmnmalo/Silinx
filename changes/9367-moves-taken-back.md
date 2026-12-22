In short:

- **Moving or renaming a module** that fails halfway (a full disk, a file that cannot be written) leaves the project as it
  was.

In detail:

- **A module's move or rename is done whole or not at all (#9367):** when one of its writes failed, Rename Module left the
  module's users with its old name (the project no longer built), and Move to Library, Move to ▸ and Make Local Copy left a
  drawing whose edits no longer reached its HDL file, or a module half moved that could not be moved again. What was done
  before the error is now taken back, the error says so, and the command can be tried again; the MCP's tools too.
