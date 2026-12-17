In detail:

- **Classroom grading: a student's name starts with a letter or a digit (#8712):** `silinx classroom grade` takes only
  the repositories `<assignment>-<name>` whose name does, so a repository named `<assignment>-.` or `-..` is no longer
  cloned into the output folder itself or its parent; each clone's folder is checked to be the output folder's child.
- **Classroom grading clones as Silinx's git does (#8713):** the students' repositories are cloned with server/git.js's
  protections (server/git-untrusted.js): no hooks, fsmonitor, git-lfs, submodules or symbolic links, https and ssh
  only, no prompt, and their hidden files (`.vscode`, `.lfsconfig`, `.github`…) left out of the teacher's folder.
