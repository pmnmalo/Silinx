In short:

- **The Start tab only with no project open**: it is hidden once a project opens, and back after Close Project; its
  Project Commands are New Project…, Open Project… and Import Project… (Export and Close Project: the toolbar and File menu).

In detail:

- **No Start tab with a project open (#8874):** the side panel's Start tab and page are shown only while no project is
  open; a project opened brings the Design page (or the tab last chosen) forward, and a command asking for the Start page
  with a project gets the Design page; Close Project brings them back. The Start page's Project Commands lose Export
  Project and Close Project (the maintainer's decision: always off there now; the main toolbar's and the File menu's). The
  console's "needs the browser's permission again" line points to File ▸ Reopen <folder>, which works with a project open
  too. The MCP's `list_projects` says it lists the workspace folder. Tests: projects, nav-hierarchy and the Start page's
  UI tests, MCP list_projects.
