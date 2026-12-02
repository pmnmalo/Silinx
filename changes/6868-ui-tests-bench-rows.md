In detail:
- The UI tests that list the Design pane's rows have the project's row, its bench, first (bram-wizard, clock-wizard, lock-example, design-system-groups); a new project's files hold its bench (projects); circuit's Parts panel's groups follow #6809 and #6839 (#6868).
- Changing the Preferred Language in the interface leaves the project's bench out, as the server does: it is no drawing with HDL, and is no longer counted among the drawings made again (web/js/drawings-lang.js, #6868).
- Change Mode's notes on the bench (its board placed on it, its board's part taken off it, the System's bench) are said in Portuguese too, and its UI tests (design-properties-mode, mode-change) expect them (#6866).
