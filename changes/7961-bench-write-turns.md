In detail:

- **The bench's two writers take turns (#7961):** in a multi-device project's bench, a board placed (its node saved at
  once) and the editor's Save could overlap; the one that read the bench while the other's write was under way took it
  for a change by another window, refused its write and said "'bench.circ.json' was changed meanwhile" in an ERROR. They
  now read and write one at a time (web/js/drawings.js); a change by another window or the MCP is still found and said.
