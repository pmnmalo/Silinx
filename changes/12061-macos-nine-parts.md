In detail:

- **CI's unit tests on macOS run in nine parts, and every part is balanced again (#12061):** `test/timings.json` is made
  again from the scheduled run of 2026-12-31, as 196 test files had no measured time, and one of macOS's eight parts was
  cancelled at its 90 minutes with its last tests running.
- **The Atlys's examples with nextpnr's Map are tested in three files, not two (#12066)**: the first had grown to 17 minutes, past
  the 15 a test file may take.
