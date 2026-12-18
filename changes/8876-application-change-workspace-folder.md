In short:

- **The application's workspace folder changed from the Start page:** *Where Projects Are Kept*'s *Change Folder…* picks
  another folder of your disk in a folder browser; Silinx keeps it for its next starts.

In detail:

- **The application's Start page changes its workspace folder (#8876):** *Where Projects Are Kept*'s *Change Folder…*
  opens a folder browser of the server's disk (*Up*, *Home*, a folder's row, a path typed and Enter), the open project
  closed first; the server checks the folder (an existing folder of the user's, writable, its real path kept, never a
  system folder, the home folder itself, Silinx's configuration folder or a project's folder) and keeps it in config.json's
  `workspace`, `SILINX_WORKSPACE` winning over it (then no *Change Folder…*). `PUT /api/workspace` and
  `GET /api/workspace/folders` answer requests from this computer only, besides the token and the origin checks; the
  MCP's `workspace_folder` says the folder and changes it through the same function, checks and messages.
