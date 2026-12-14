In detail:

- **The chip Try it UI test follows #7923 (#8434):** its project of before, with no bench, has its bench.circ.json removed on
  disk, as test/mcp-try-it.test.js does, since the server's Delete now refuses a bench that holds the project's device.
