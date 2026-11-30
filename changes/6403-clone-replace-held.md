In detail:

- **Open from GitHub Repository…'s Replace no longer reports the replaced project's files as changed outside Silinx
  (#6403):** the clone that replaces a project of the name writes that project's folder (the old one moved to .trash,
  the clone renamed into its place), but its request (`POST /api/git/clone`) named no project, so the project watcher
  (server/project-watch.js) did not hold the project as it does for every other request that writes one. When the page's
  stream of the project's changes outlived its closing (a loaded machine), the watcher told the page that asked that every
  file had changed outside Silinx: the flaky UI test of #4618. The clone now holds the project it replaces or removes
  (server/git-clone.js `hold`, the watcher's `acquire` for the page that asked, from the clone's start to the new folder
  in place). Its writes are not told to that page, and another tab of the project is told of them, as for any request.
  Tests: git (a replace of a project of 40 files with two pages listening: nothing told to the one that asked, the
  changes told to the other as another tab's; fails on the old code); UI git-clone-exists (a project of 60 files
  replaced while its old stream still listens: no "Changed outside Silinx" line; fails on the old code; passes under
  SILINX_UI_THROTTLE=4); no warnings.
