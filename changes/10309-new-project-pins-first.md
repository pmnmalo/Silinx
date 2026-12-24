In short:

- **In the browser, a process started right after New Project waits for the board's pins:** Generate Programming File chosen
  at once on a new project made from an example stopped with "port(s) with no pin".

In detail:

- **A new project's board constraints are written before any process runs (#10309):** in the browser edition an example on a
  board of another constraints format than its own (a CST, an LPF, a PCF, an XDC…) has the board's file written as the
  project opens, and a process double-clicked before that built the design with no pins at all. The page's commands now
  wait for that file too, and the processes run from their rows (a double-click, Enter) wait as the menus' commands do
  while a project opens.
