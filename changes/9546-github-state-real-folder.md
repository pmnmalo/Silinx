In short:

- With `SILINX_GIT=github`, a project keeps its repository when its workspace, used through a link, is chosen by its real
  folder, or the other way round.

In detail:

- **The GitHub back end's record named from the workspace's real folder (#9546):** it was named from the folder as given, so
  that the same project reached the other way was "not in a git repository", its Commit and Push refused. A record kept under
  the old name is read still, and moved to the new one; of two, the last written is kept (`server/git-github.js`).
