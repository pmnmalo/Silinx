In short:

- **The VGA monitor of a board with 8 bits a colour (the DE2-115, the DE1-SoC…) runs at real time** and shows the
  design's blue: Try it no longer crawls on a slower computer as soon as the design drives the VGA connector.
- **Try it on the bench keeps up on a slower computer:** it no longer drops to a ten-thousandth of real time when each
  step's overhead is slow.

In detail:

- **A VGA frame carries its colours' widths, not a palette (#8499):** `core/emulate-board-watch.js`'s frames carried a
  palette of every rgb value, 16.7 million entries (64 MB) at 8 bits a colour, cloned from the worker with every frame
  (up to 30 a second); `vgaPixels` (`core/vga.js`) now colours a pixel from the widths, a table of at most 256 levels a
  colour, in the page and in the MCP's `try_it` (`server/mcp-vga.js`). The frame buffer is 32 bits a pixel when the
  colours need more than 16 (`core/compiled-steps.js`): a 24-bit pixel's blue was cut off (#8500). Tests: `test/vga.test.js` (a
  24-bit frame, every width against the palette), `test/vga-example.test.js`, `test/system-board.test.js`,
  `test/ui/vga-deep-colour.test.js`.
- **The bench's Try it's run length paced by its engine's time (#8502):** each run's length came from its whole round
  trip, whose fixed cost (the worker's messages, the boards' state, a VGA frame, the page's thread) is the same at any
  length; past 50 ms, on a slower computer or a CI runner, every run was held at its least, 10 µs, about 0.0001× real
  time. The worker now times its engine's run (`core/bench-host.js`, `ms` in its state), and the length follows that time
  (`core/bench-run-length.js`, moved out of `web/js/bench-emu-view.js`). Tests: `test/bench-run-length.test.js` (a fixed
  round trip of 100 ms: the run grows to its most; the round trip's time holds it at 10 µs, as before),
  `test/ui/vga-deep-colour.test.js` (the DE2-115 with 100 ms held on every run: its run length grows past it, its frames
  with no palette and 32 bits a pixel, its colour).
