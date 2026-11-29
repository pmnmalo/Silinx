In short:

- **Console:** a message naming the project's constraints file at a line links to it, in every family's format (UCF,
  XDC, PCF, LPF, CST, a GateMate's CCF, an Intel family's QSF): its click opens the file at that line, as a source's
  does; the MCP's run_process gives its location too.

In detail:

- **A CCF's and a QSF's line in a message (#6057):** core/message-location.js's file kinds have every constraints
  format (found by #6052's guard).
- **The project's constraints file among a message's paths (#6057):** the console (web/js/console.js) and the MCP's
  run_process (server/mcp-processes.js) looked for a message's file among the project's sources only, which the
  constraints file is not: no constraints message was a link, whatever its format. Both now take core's
  `messagePaths` (the sources and the constraints file); a unit test on every family's format (from the families'
  list) and a UI test clicking a CCF's and a QSF's message (both interfaces).
