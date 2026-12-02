In detail:

- **A repository's own configuration, checked more narrowly (#6932, #6923):** `server/git-repo-config.js` accepts a
  branch's listed settings only (its remote, push remote, merge ref, rebase, description, an editor's merge base), its
  remote and push remote only when they are origin (or the repository itself), and the settings of origin alone among the
  remotes; a repository's own signing key or format, or a commit or a tag signed by its configuration, are refused, as is
  a repository whose `objects/info/alternates` reads objects from other folders, the error naming it. Pull always names
  origin and the branch (the one its upstream tracks), and a pull's or a merge's git command gets no branch merge options
  from any configuration. Tests: git-repo-config, git (the refused settings, the alternates file, a pull with a second
  remote and with merge options in the user's configuration, an upstream of another name).
