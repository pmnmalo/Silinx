In short:

- **New Project chooses where the project goes:** its Location is Open Project's choice, Workspace Folder (Choose or
  Change Folder…) or, in the browser, Browser Storage.

In detail:

- **New Project's Location is Open Project's place (#8897):** the Create New Project page's Location is
  `web/js/open-project-place.js`'s component instead of a read-only field and its hint: Workspace Folder with Choose
  Folder… / Change Folder… (the application's folder browser of #8876), or Browser Storage in the browser edition, its
  warning in red; the place chosen becomes the storage in use (the open project closed first) and the project is
  created there. The MCP's `new_project` and `new_project_from_example` make it in the folder `workspace_folder` chose.
