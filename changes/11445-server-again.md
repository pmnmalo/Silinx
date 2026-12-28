In short:

- **A tab left open goes on when Silinx is started again:** its unsaved changes are saved, as the guide said, once the new page is open in
  the same browser. They were kept in the tab and never saved, and nothing said why.

In detail:

- **The server started again (#11445):** it has a new token, and refused the page left open for good. That page now takes the token its
  browser has kept since, sends the refused request once more, and listens to the project again; a save that fails for another reason than
  before says the new one ("the Silinx server was started again: open the address it shows…").
