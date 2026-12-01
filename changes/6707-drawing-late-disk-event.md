In short:

- **A circuit's edit no longer lost to a late "changed on disk":** a circuit or a bench whose file is told changed
  with the very text it opened with or last saved is not opened again from it.

In detail:

- **A circuit told changed on disk with its own text (#6707):** a circuit's document (a System project's bench too)
  keeps the tag of the text it last read or wrote (web/js/drawings.js `diskTag`), and the project's watch
  (web/js/project-watch.js) does not open it again from a change told late whose text is that one: its edits since
  are kept. A board part's setting just made in a bench's Properties went back to its saved value under load (UI
  test system-bench-only in CI). UI test project-watch: the late change ignored, the edit kept, a real change still
  reloaded (its regression test).
