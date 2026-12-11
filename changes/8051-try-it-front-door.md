In short:

- **Try it checks the design and follows it:** a device's or the bench's Try it runs Check Syntax on each FPGA first
  (and, for a single device, checks its pins and its board's constraints), and runs again when you save a change. A
  single device's Try it opens the same view as a bench's.

In detail:

- **Try it's one front door (#8051, phase 4):** `web/js/try-it.js` `tryIt` is used by every Try it of a device or of
  the bench (the device's row, the Processes' Try it and its models, the bench's row, its toolbar). It saves the open
  documents, makes the drawings' code and runs each running FPGA's Check Syntax, as the Board Emulator did. A single
  device's own FPGA also gets the "Pins not set" alert and the other board's constraints check. A single device's
  Try it now runs its bench of one in the System Emulator ("Try it (<top>)") instead of the Board Emulator, which only
  Emulate opens now. On a change of the design the run starts again ("Try it: the design changed: run again."),
  keeping its engines and rate; a netlist model's run says it is the one before instead.
- **The MCP's `try_it` checks the design first (#8051, phase 4):** each FPGA that runs goes through its Check Syntax,
  and its errors are the tool's ("Try it: basys2: top has 5 error(s) (check_syntax): …"); before, a syntax error gave
  "Cannot read properties of null (reading 'ports')".
