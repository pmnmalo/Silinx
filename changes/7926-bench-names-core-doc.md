In detail:

- **The engine's bench model modules in the bench's words (#7926, the System's retirement, #7925):** `core/system-doc.js`,
  `system-edit`, `system-check`, `system-check-circuit`, `system-kinds`, `system-layout`, `system-circuit`, `system-links`,
  `system-ports`, `system-plan`, `system-build`, `system-constraints` and `system-alone` renamed `core/bench-*.js`, and
  `core/system-node.js` (an FPGA device as a project of its own) `core/bench-fpga-project.js`, their importers with them;
  each old module re-exports its new one for one release (`test/bench-names.test.js`). No change of behaviour.
