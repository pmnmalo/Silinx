In detail:

- **The page's System- and node-named modules in the bench's words (#7926, the System's retirement, #7925):**
  `web/js/system-*.js` (the bench's Try it, Simulate Bench, Build, Implement, Program, constraints, debugger, waves,
  worker…) renamed `web/js/bench-*.js` (`system-node-reports.js` → `bench-device-reports.js`), `circuit-node-ifaces.js`,
  `circuit-node-rename.js`, `node-try-ui.js` and `api-local-node.js` → `circuit-device-ifaces.js`,
  `circuit-device-rename.js`, `device-try-ui.js` and `api-local-device.js`, their importers with them; each old module
  re-exports its new one for one release (`test/bench-names.test.js`). No change of behaviour.
