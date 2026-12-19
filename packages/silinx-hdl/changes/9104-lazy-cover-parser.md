In detail:

- **The covergroups' parser out of the start-up (#9104, #5093):** `verilog/parser-cover.js` (the covergroups' part of
  the Verilog parser, moved as it was from `parser-refuse.js`) loads with SystemVerilog's other lazy modules, as the
  classes and the queues do; the parser takes its methods the first time it reads a covergroup. The eager bundle goes
  from 3627 KiB to 3620 KiB, its budget unchanged. A covergroup read before the module is loaded is an error at its line,
  "SystemVerilog's covergroups are not loaded yet: check the design again", as a class's is. Tests: sv-lazy-cover,
  hdl-boundary, silinx-hdl-package, boot-size.
