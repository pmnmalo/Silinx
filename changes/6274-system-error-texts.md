In short:

- In Portuguese, a System's own errors are translated too: its document read, its edits refused, its run not made.

In detail:

- **A System's error texts in Portuguese (#6274, second part):** the error texts of core/system-*.js (a System
  document's, its edits' from the System editor and edit_system, its run's, its stimulus file's) reached the console
  as a line's tail ("não foi possível abrir src/top.sys.json: the project does not compile: Check Syntax says why").
  Each has its pattern now, in web/js/i18n-system-errors.js, loaded after start-up with the console's own lines. A
  test scans every `error:` text of core/system-*.js and checks its translation; a UI test, two such lines in the
  console in Portuguese.
