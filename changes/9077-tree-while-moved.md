In detail:

- **A project read while one of its folders is moved no longer fails (#9077):** `GET /api/projects/:p` answered 500 when a
  sub-folder was renamed or deleted between the listing of its parent and its own (a device's folder renamed on the
  bench as the project is read): `server/projects.js` `walk` now leaves that folder out of the file tree, as if it had
  gone before the read; the project's own folder missing, or a sub-folder failing for another reason, is an error as
  before.
