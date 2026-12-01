In detail:

- **The Quality comparison's log: why a trce of Silinx's routing failed (#6689):** `compare-ise.mjs` printed only the
  failed command's first line (`Command failed: ssh …`, its arguments), never what it said. It now prints the program,
  its exit status (or the signal that killed it) and the last three lines it wrote on stderr, and not its arguments (an
  ssh's host). `commandError` in `test/designs-corpus/compare-lib.mjs`; test: quality-page.
