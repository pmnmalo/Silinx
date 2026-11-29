In detail:

- **The page's start-up under its budget again (#6344):** core/circuit.js's normal form of a bench's cables
  (`normalCables`, #6328) is its own now, core/circuit-cables.js re-exporting it: circuit-cables.js left app.js's static
  closure, where core/circuit.js had brought it (one module over test/boot-size.test.js's budget); it loads with the
  Circuit editor, the System's check and the MCP.
