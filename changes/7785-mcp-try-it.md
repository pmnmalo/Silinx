In short:

- The AI assistant's one **try_it** tries anything, as the interface's Try it: a drawing, a program's routine, a device
  on its board, the whole bench; `simulate_drawing` and `try_routine` are gone.

In detail:

- **The MCP's try_it (part of #7785):** one tool for Try it, in the core set (`server/mcp-try-it.js`): `file` a drawing
  (an ASM chart, a state diagram, a schematic, a circuit: stepped as `simulate_drawing` stepped it) or a processor's
  program with its `routine` (called as `try_routine` called it); `device` a device of the project on its board, as the
  device's Try it in the interface (a bench's, with its bench when it is a processor board's; an FPGA's on its `model`;
  a single device project's own, through its own System; one with no clock not yet, #7808), its `controls`, `type`, `time_ns`, `pause` and `debug`; `bench`
  the whole bench (a System document of before by its file). Its messages named `Try it: <device>` / `Try it: bench`.
  Each target's parameters only, the others refused. `simulate_drawing` and `try_routine` removed (no deprecated names),
  `try_routine`'s `node` with them (a device's Try it is its board's now); `simulate` without `controls` (Simulate Bench,
  its waves). The parity map's Board Emulator now `try_it`. Docs: ai-mcp.md, systems.md, circuits.md,
  circuits-reference.md, SYSTEMS.md. Tests: mcp-try-it (new, replacing mcp-node-try), the MCP tests of drawings,
  routines and boards on `try_it`.
