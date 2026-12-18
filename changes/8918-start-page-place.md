In short:

- **Where the projects are kept is the Start page's again**: Open Project and New Project no longer choose between
  Workspace Folder and Browser Storage; the Start page's *Where Projects Are Kept* says where they are and changes it.

In detail:

- **The workspace place back on the Start page (#8918):** the maintainer's decision undoes the choice of place added to
  Open Project (#8874) and New Project's Location (#8897) the same day: Open Project's dialog is its table alone, and New
  Project's *Location:* is a field showing where the project goes, with its hint under the name's fields. The Start page's
  *Where Projects Are Kept* is back between Project Commands and Recent Projects: the browser edition's storage (in red in
  the browser's, #4957), *Reopen <folder>*, *Open Workspace Folder…*, *Copy Browser Projects to the Folder* and *Use
  Browser Storage*; the application's workspace folder and its *Change Folder…* (the folder browser of #8876, kept and
  moved here from Open Project). The Start tab only with no project open and its Project Commands without Export and
  Close Project (#8874's other decisions) are kept. The MCP's `list_projects`, `new_project` and `workspace_folder` say
  the Start page's place. Tests: the Start page's box (the application's, the browser edition's, Portuguese), Change
  Folder… from the Start page, Open Project and New Project without a place.
