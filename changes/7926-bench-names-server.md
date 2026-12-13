In detail:

- **project_info's devices in detail and bench model under the bench's words (#7926, decided at night):** `deviceDetails`
  (each device of the bench with its board, module, language, files and folder) and `benchModel` (the model the engine
  reads the bench as); their old keys, `nodes` and `system`, give the same values for one release, then go.
- **The server's and the engine's node- and System-named modules in the bench's words (#7926):** `server/mcp-system*.js` →
  `server/mcp-bench*.js`, `server/system-*.js` (build all, constraints, folders, implement, plan, texts) →
  `server/bench-*.js`, `core/project-nodes.js` → `core/project-device-info.js`, `core/project-system.js` →
  `core/project-bench-model.js`, the `*-node-*.js` modules → `*-device-*.js` (node-try, node-units, the PIC24's assembly, the
  MSP430's and the STM32's builds), their importers with them; each old module re-exports its new one for one release
  (`test/bench-names.test.js`). No change of behaviour.
