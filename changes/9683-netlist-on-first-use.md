In detail:

- **The netlist models' code and the quick fixes loaded on their first use (part of #9683):** the simulation of a model after
  synthesis and the Silinx toolchain's Technology Schematic moved as they were from `web/js/viewers.js` to
  `web/js/netlist-sources.js`, and the console loads `core/quickfix.js` with its first message of a source: 25 KiB less at the
  page's start-up, back within its budget.
