In detail:

- **The device-change-board UI test waits for the first Change… to end (#7976):** its files are on disk before the
  command reloads the project and opens the bench again on what it wrote, and the Portuguese Change… chosen meanwhile
  read the bench of before (its Basys2, its constraints remapped from the Basys2's pins); the test now waits for the
  command done (`window.Silinx.actions`), as the UI tests do for a command's end (#5230).
