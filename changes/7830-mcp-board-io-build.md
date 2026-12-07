In detail:

- **Tests that wrote a node's firmware where its build was before #7787 (#7830, #7832):** a new project's microcontroller
  builds its firmware in its node's `build/` since #7787, so the tests that wrote one by hand at the old path ran another:
  mcp-board-io's #5885 and #6172 (the starter's blink, the terminal read nothing) and program-vars' #6558 (its source
  built again first, its variables found) write `uno/build/blink.hex` now; xc16-compile-server's #5482 expects the
  firmware it sets, `pic/build/pic.hex`. Tests only.
