In short:

- The Mimas V2's flash bitstream (`build/<top>_prom.bin`, for Numato's MimasV2Config) is written by the Silinx toolchain,
  and the console says how to program it.

In detail:

- **A board's flash .bin from the Silinx toolchain (#6956, #7066's phase 6):** on a board whose maker's tool writes its
  SPI flash over its USB (the Numato Mimas V2's MimasV2Config, `core/vendor-flash.js`), *Generate Programming File* and
  the MCP's `run_process bitstream` write the PROM bitstream (StartUpClk Cclk) as a binary too, `build/<top>_prom.bin`,
  in the local server and in the browser edition, and the log's last line says how to program it, as the ISE flow did
  before #6940. The `.bin` is the `_prom.bit`'s configuration data, byte for byte ISE's `bitgen -g Binary:yes` for the
  same routing: `npm run check:open-flow` compares it on the Spartan-6. Tests: `s6-bitstream` (`bitBinary`),
  `mcp-mimas-v2`, the UI's `mimas-v2-toolchain`, and the nightly ISE examples.
