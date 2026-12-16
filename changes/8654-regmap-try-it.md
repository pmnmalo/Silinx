In short:

- **Try it for a register map:** a register map's editor has Try it: write and read its registers as the program does
  on the bus, set its read-only inputs, and see the bytes on SPI, I²C or AXI4-Lite, the strobes and the module's
  outputs, a map of the bench included.

In detail:

- **A register map's Try it (#8654):** `core/regmap-try.js` steps the map's slave by transactions with no HDL (a write,
  a burst, a read, an ro input set; AXI4-Lite's words and WSTRB), each step's accesses, bus bytes, strobes and warnings
  said; its reads and outputs checked against the generated module simulated in VHDL and Verilog. The editor's Try it
  panel (`web/js/regmap-try.js`) and the MCP's `try_it` (`file` a `.regs.json`, `transactions`) step it through the same
  functions; its labels and console lines in Portuguese.
