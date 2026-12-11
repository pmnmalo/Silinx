In short:

- A link's Try it of a Circuit project, such as `#open=example:breadboard-circuit&view=try`, opens its bench running.

In detail:

- **A link's Try it of a circuit project (#8053):** a design with no top module, a circuit project's (its bench holds
  chips and breadboards, no device), was refused by a link's view=try ("the design has no top module"). Its bench is
  now what Try it opens, its live simulation started, in the interface (`web/js/link-open.js`, the server and the
  browser editions) and in the MCP's `link` (core/design-link.js tryBench, used by viewProblem). Tests: design-link,
  mcp-link and ui/design-link (each fails on the old code); the specification (SYSTEMS.md).
