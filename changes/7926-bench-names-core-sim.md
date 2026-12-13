In detail:

- **The engine's simulation modules in the bench's words (#7926, the System's retirement, #7925):** `core/system-sim*.js`,
  `core/system-emu*.js` and the scheduler's other modules (stimulus, waves, breaks, debug, expect, engines, models,
  contract, decode, run, host, MQTT, USB serial, said, report delta, controls, PS-PL) renamed `core/bench-*.js`, their
  importers with them; each old module re-exports its new one for one release (`test/bench-names.test.js`). No change
  of behaviour.
