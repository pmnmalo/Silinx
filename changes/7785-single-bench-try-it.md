In short:

- **Try it** on a single FPGA project's bench runs its board there too: the project's design on the board drawn on the
  bench, its switches clicked and its LEDs lit on the drawing.

In detail:

- **A single FPGA project's bench's Try it in place (part of #7785, phase 3):** its bench is run as a System's
  (`singleBenchSystem`, `core/project-system.js`: the bench's System, its board's node the project's own device, its top
  module, device, variant and constraints), its pins read from its constraints file (`web/js/circuit-try-bench.js`),
  where Systems are on; else the circuit's own Try it, as before. The MCP's `try_it` with `bench` or the bench's file
  runs it the same (`server/mcp-try-it.js`; a bench with no board on it refused). Docs: systems.md, SYSTEMS.md. Tests:
  circuit-try-single (UI: gates-fpga's SW1 clicked on its bench, LD0 and LD1 lit; stopped, dark; Portuguese; no
  warning), project-system (the -fpga examples' benches, none for the others), mcp-try-it (gates-fpga's bench by `bench`
  and by its file; the refusal).
