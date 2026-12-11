In short:

- The MCP's `try_it` says everything an FPGA's board shows: its LCD's text, the bytes its serial port sent, its VGA
  monitor (its timing, its colours, its frame's checksum; the frame as a PNG by `vga_image`).

In detail:

- **The MCP's `try_it` says every peripheral of an FPGA's board (#8051, phase 2):** the LCD's rows, the serial port's
  bytes over the whole run, the VGA monitor's summary, warnings, colours and frame checksum, the frame written to the
  exchange folder as a PNG by `vga_image` (`server/mcp-vga.js`); an FPGA whose module the compiled engine cannot compile
  runs on the event-driven one, its warning saying why, as the page's Try it. `set_process_properties`' `emulate_nodes`
  is `try_nodes` (no alias), its result's `tryNodes` and `tryModels`.
