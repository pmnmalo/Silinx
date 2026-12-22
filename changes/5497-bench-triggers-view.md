In short:

- **Triggers… in a bench's simulation:** the run stops at a pin's edge, a byte on a UART cable, an SPI or an I²C
  transfer, and goes on with Run.

In detail:

- **The triggers of a Simulate run set in the interface (#5497):** the simulation view's **Triggers…** lists them on the
  run's own pins and cables, a value written as `0x41`, `65` or `'A'`; kept in the Simulation Properties, watched from the
  run's time on (`web/js/bench-triggers-ui.js`, the run's worker `core/bench-host.js`). A stop at one is said in the console,
  with no step offered: no processor is stopped with it. In Portuguese too.
