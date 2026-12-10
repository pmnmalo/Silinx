In detail:

- **One Try it, no Emulate: the specification (#8051, phase 0):** docs/SYSTEMS.md's Emulation, docs/UI-GUIDELINES.md's
  steps, docs/PROJECT.md and the user guide's steps say that Try it is the only way to run a design on its board or its
  bench, every FPGA's Try it on one engine (the bench's scheduler with a lone board's peripherals, checks, models,
  engines, rates and timing scale), with the maintainer's decisions (the event-driven engine per FPGA, one list of rates,
  Try it Properties…, no shortcut, silinx.json's keys kept, `try_nodes`, Watch and the scope on every bench); what is not
  built yet is marked, Emulate's commands still there until the plan's phase 5.
