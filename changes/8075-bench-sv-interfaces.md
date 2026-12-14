In detail:

- **The bench's run waits for SystemVerilog's interfaces (#8075):** `core/bench-run.js` `loadEngines`, which the System
  worker's init (core/bench-host.js) and the page's `prepareSystem` await before compiling, loads the interfaces'
  flattening first: a board whose design uses an interface, started before its background load ended, ran with nothing
  compiled (its LEDs dark, no error said); now it runs.
