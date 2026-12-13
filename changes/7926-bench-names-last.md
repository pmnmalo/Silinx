In short:

- The MCP's `program_board` and `serial_terminal` take the bench's device as `device` (its old name, `node`, still
  taken for one release); `program_board`'s outcomes are `data.devices`.

In detail:

- **The last System-named modules in the bench's words (#7926, the System's retirement, #7925):** `core/system-top.js`,
  `core/system-program.js`, `core/system-usb.js`, `server/system-program.js`, `server/mcp-system-top.js`,
  `web/js/design-system.js`, `web/js/i18n-system.js`, `web/js/i18n-system-errors.js`, `web/js/system-top-ui.js` and
  `web/js/system-program-ui.js` renamed `bench-top.js`, `bench-program.js`, `bench-usb.js`, `mcp-bench-top.js`,
  `design-bench.js`, `i18n-bench.js`, `i18n-bench-errors.js`, `bench-top-ui.js` and `bench-program-ui.js`;
  `core/bench-system.js`'s importers import `core/bench-doc.js`. Every module now imports the new places, the files of the
  work that was going on at the same time too (`test/bench-names.test.js` has no exception left, and checks the page's
  `/js/` and `/core/` imports as well); each old module re-exports its new one for one release. No change of behaviour.
- **The programming tools' device (#7926):** `program_board`'s and `serial_terminal`'s `node` renamed `device`, their
  data's `device` (and `program_board`'s `devices`, each device's outcome); `node`, `data.node` and `data.nodes` kept
  one release; both given and different refused.
