In short:

- **The site with a workspace folder opens a project quicker:** a project's files are read again only when they changed.

In detail:

- **A workspace folder's project read again reads only its changed files (#7578):** the browser edition read every file of
  a workspace folder's project again at each read of the project (web/js/project-store.js `loaded(name, { fresh: true })`,
  four as it opens, more on a first opening), so that a change by another program was seen. Now a read lists the folder
  and each file's date and size, and reads again only the files whose date or size changed since the last read. A
  change by another program, a file added or removed, is seen as before. Test: project-store (the files read by a
  read again counted: none, then only the edited and the added one).
