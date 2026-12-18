In short:

- **Open Project chooses where to open from**: Workspace Folder (its folder, Choose / Change Folder…) or Browser Storage,
  the list showing the projects of the place chosen; the Start page no longer has *Where Projects Are Kept*.
- **The Start tab only with no project open**: it is hidden once a project opens, and back after Close Project; its
  Project Commands are New Project…, Open Project… and Import Project… (Export and Close Project: the toolbar and File menu).

In detail:

- **Open Project's place (#8874):** File ▸ Open Project's dialog has, above its table, where it opens from: in the browser
  edition **Workspace Folder** (the folder's name, *Choose Folder…* or *Change Folder…*, *Reopen <folder>* when the
  browser asks for its permission again, *Copy Browser Projects to the Folder*) or **Browser Storage** (its warning in red,
  #4957); no Git Repository option. Choosing one makes it the storage in use (as File ▸ Open Workspace Folder… and Use
  Browser Storage) and lists its projects. The application shows its workspace folder, its one place. The Start page's
  *Where Projects Are Kept* box is gone; the console's "needs the browser's permission again" line now points to File ▸
  Reopen <folder>. The MCP's `list_projects` says it lists the workspace folder (the place Open Project's Workspace Folder
  lists). Tests: the UI tests of Open Project's place (the browser edition and the application, Portuguese), of the Start
  tab, MCP list_projects.
- **No Start tab with a project open (#8874):** the side panel's Start tab and page are shown only while no project is
  open; a project opened brings the Design page (or the tab last chosen) forward, and a command asking for the Start page
  with a project gets the Design page; Close Project brings them back. The Start page's Project Commands lose Export
  Project and Close Project (the maintainer's decision: always off there now; the main toolbar's and the File menu's). The
  application's Open Project changing its workspace folder is #8876. Tests: projects, nav-hierarchy and the Start page's
  UI tests.
