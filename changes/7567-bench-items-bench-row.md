In short:

- Check Bench and Emulate Bench are on the bench's row of the Design pane alone (the multi-device project's), once each; a
  device's or a module's row no longer has them.

In detail:

- **The bench's items on its own row (#7567):** a device's row in a multi-device project ended its menu with the System's
  Open, Check Bench and Emulate Bench; it keeps Open (its bench opened) and drops the other two
  (web/js/design-system.js systemContextMenu's `bench`). The project's row, the bench's, listed Check Bench twice (its
  processes' and Check Design's): once now (web/js/design-menus.js). Test: the UI test bench-row-menus (the bench's row,
  two devices' and two modules' rows), in Portuguese too.
