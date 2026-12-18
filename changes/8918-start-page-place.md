In short:

- **Where the projects are kept is the Start page's again**: Open Project and New Project no longer choose between
  Workspace Folder and Browser Storage; the Start page's *Where Projects Are Kept* says where they are and changes it.
- **The Start tab is shown with a project open again**, its Project Commands ending with Export Project and Close Project.

In detail:

- **The Start page as it was before #8874 (#8918):** the maintainer's decision undoes the choice of place added to Open
  Project (#8874) and New Project's Location (#8897) the same day: Open Project's dialog is its table alone, and New
  Project's *Location:* is a field showing where the project goes, with its hint under the name's fields. The Start page's
  *Where Projects Are Kept* is back between Project Commands and Recent Projects: the browser edition's storage (in red in
  the browser's, #4957), *Reopen <folder>*, *Open Workspace Folder…*, *Copy Browser Projects to the Folder* and *Use
  Browser Storage*; the application's workspace folder and its *Change Folder…* (the folder browser of #8876, kept and
  moved here from Open Project; the open project closed first). #8874's other changes are undone too: the Start tab is
  shown whether a project is open or not (a document's tab chosen from it brings its own tab forward, #8871), its Project
  Commands end with Export Project (.zip)… and Close Project (#8840, off with no project), and the console's "needs the
  browser's permission again" line points to Start page > Reopen <folder> again. The MCP's `list_projects`, `new_project`
  and `workspace_folder` say the Start page's place. Tests: the Start page's box (the application's, the browser
  edition's, Portuguese), Change Folder… from the Start page with a project open, Open Project and New Project without a
  place, and the UI tests of the Start tab and its commands as they were.
