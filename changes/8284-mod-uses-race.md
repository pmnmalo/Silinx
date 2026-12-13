In detail:

- **The one tree's UI test waits for the Library's uses in Portuguese (#8284):** after the language switch it read the
  Library's `.mod-uses` as soon as the row's label said "Biblioteca", before the list under the row was drawn again, and
  found none under load (PR 8274's check; on main with `SILINX_UI_THROTTLE=6`). It now waits for the uses' Portuguese title.
