In short:

- **The VGA monitor of a board with 8 bits a colour (the DE2-115, the DE1-SoC…) runs at real time** and shows the
  design's blue: Try it no longer crawls on a slower computer as soon as the design drives the VGA connector.

In detail:

- **A VGA frame carries its colours' widths, not a palette (#8499):** `core/emulate-board-watch.js`'s frames carried a
  palette of every rgb value, 16.7 million entries (64 MB) at 8 bits a colour, cloned from the worker with every frame
  (up to 30 a second); `vgaPixels` (`core/vga.js`) now colours a pixel from the widths, a table of at most 256 levels a
  colour, in the page and in the MCP's `try_it` (`server/mcp-vga.js`). The frame buffer is 32 bits a pixel when the
  colours need more than 16 (`core/compiled-steps.js`): a 24-bit pixel's blue was cut off (#8500). Tests: `test/vga.test.js` (a
  24-bit frame, every width against the palette), `test/vga-example.test.js`, `test/system-board.test.js`,
  `test/ui/vga-deep-colour.test.js` (the DE2-115 at real time with its CPU throttled 6×, no slow-down warning).
