In short:

- On the bench's **Try it**, a Terminal shows what it receives on its screen; click it to type a line.

In detail:

- **The bench's Terminals in place (part of #7785, phase 3):** on the bench's Try it a Terminal's screen shows its
  text's last lines (`drawNodePart`'s `live`, `web/js/circuit-draw-board.js`); a click on it opens a line over it,
  Enter sends it with its newline and keeps it open, Escape or a click elsewhere closes it, Try it stopped too
  (`web/js/circuit-try-terminal.js`; the System Emulator's view's `send` and `terminals`). The MCP's `try_it` types into
  Terminals with `type`, as before.
- **Emulate Bench no longer named by a circuit's Try it (part of #7785):** a circuit that holds boards and is not the
  bench says they run on the bench's Try it (on their device's Try it where Systems are off): `boardsNote`, Try it's
  console line and `try_it`'s. Docs: systems.md, SYSTEMS.md. Tests: circuit-try-terminal (UI: a Terminal cabled to the
  FPGA's UART, "A" typed on its screen, its echo shown there and on the Basys2's LEDs; Escape; stopped; Portuguese; no
  warning), circuit-parts (the note's two wordings), mcp-simulate-drawing (a circuit with a board that is not the bench).
