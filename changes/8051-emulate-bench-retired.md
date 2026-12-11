In short:

- **Emulate Bench and Emulate Node are gone; Try it runs the bench and its devices:** the bench's row and the Emulate
  task have Try it (the whole bench, on its drawing) and Try it Properties… (the devices it runs, each FPGA's model) in
  place of Emulate Bench and the Emulation Properties; each device's row has its Try it, an FPGA's models under it, in
  place of Emulate Node. The console says `Try it: bench: …` or `Try it: <device>: …`.

In detail:

- **Emulate Bench, Emulate Node and the Emulation Properties retired (#8051, phase 5b):** the Emulate task's tree, the
  Design pane's rows and the bench's menu run the bench's Try it (`tryIt({ bench: true })`) and each device's Try it
  (`deviceTry`, its FPGA's models under it: `Post-Synthesis Model`…); an old project's System document's Try it opens the
  whole bench in the System Emulator (`trySystemDocument`). The Emulation Properties are the Try it Properties
  ("Try it Properties: Try it runs every device; fpga on its Post-Map model"); `silinx.json` keeps its
  `system.emulate` keys. The runs are named `Try it: bench` and `Try it: <devices>` (Portuguese: `Experimentar: bancada`),
  their warnings too ("WARNING: Try it: fpga: link serial: uno is not run, …"), and a processor board's shield text says
  its Try it runs the board with it. The rest of Emulate (Tools ▸ Board Emulator, the toolbar's and the flow's Emulate, a
  single device's Emulate rows and the Emulate task itself) goes in the phase's next parts.
- **The constraints files' rows in the MCP's parity (Fixes #8115):** `core/mcp-parity-context.js` maps the Design pane's
  constraints file row's menu (#8069) to its tools (Open in I/O Pin Planning `pin_planning`, Check Syntax
  `check_constraints`, Rename… and Duplicate… `rename_file`, Remove, Versions…, Source Properties…), so
  `ui/mcp-parity-context` passes again.
