In short:

- The Simulation tab of a bench of several devices no longer has a Try it row under each device: no process tree has one;
  a device's Try it is in its row's menu, the bench's in the toolbar and its menu.

In detail:

- The Simulation tab's device rows: their Try it row removed, Simulate Node kept (the maintainer's decision: no Try it in
  any process tree, #8444); `web/js/device-try-ui.js`, which only that row used, and its old alias `node-try-ui.js`
  removed; the MCP's parity table lists no Try it process, `try_it` the rows' menus' (#8966).
