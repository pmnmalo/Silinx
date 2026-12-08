In short:

- **Try it** on a bench with devices runs the whole bench on its own drawing: the boards drawn on it light their LEDs
  and digits, their switches and buttons are clicked there, the status line shows the run's time and load. Try it is in
  the Bench's menu and Processes too.

In detail:

- **The bench's Try it in place (part of #7785, phase 3):** Try it on a System project's bench (its toolbar's, the
  Bench's menu's and Processes' new Try it) runs the bench as Emulate Bench runs it, on the bench's drawing: the same run
  (`prepareBenchRun`, `web/js/system-emu-open.js`: firmware built first, the Emulation Properties' nodes and models) in
  the System Emulator's worker, its view headless (`mountSystemEmulator`'s `headless`, `name`, `seen`, `onFrame`, `set`,
  `boards`, `load`), one scheduler, its pace (`web/js/circuit-try-bench.js`). The circuit editor draws from it as from
  its own simulation: the bench's lamps and displays, each board part's LEDs, digits and a microcontroller board's L LED
  (`drawBoard`'s `live`, `web/js/circuit-draw-board.js`); a board's switches and buttons clicked on the drawing set its
  pins (`bd-sw`, `bd-btn`). Its console lines are `Try it: bench: …` (`readyText`'s name), in Portuguese `Experimentar:
  bancada: …`. A circuit that is not the bench keeps its own Try it. The MCP's `try_it` with the bench's file runs the
  bench, as `bench` does. Docs: systems.md, ai-mcp.md, SYSTEMS.md. Tests: circuit-try-boards (UI: uart-fpga-pico's
  Basys2 lit by the Pico's line, its BTN0 pressed on the drawing, stopped dark, a circuit alone, Portuguese, no warning),
  mcp-simulate-drawing (the bench's file as `bench`).
