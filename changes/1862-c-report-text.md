In detail:

- **The HLS's report as text, a module of its own (#1862):** `cReportLines` (View C Synthesis Report's lines and warnings)
  moves as it is from `core/c-report.js` to `core/c-report-text.js`, which imports nothing; the old module still exports it
  and keeps what reads the board and the device. The first of the moves toward the HLS's package; no change in behaviour.
