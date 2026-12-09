In short:

- **Program Flash on the EDGE Spartan 6:** when openFPGALoader cannot find its spiOverJtag bitstreams (built from source,
  not installed), the console says how to fix it: install openFPGALoader, or set `OPENFPGALOADER_SOJ_DIR`. The board's
  SPI flash is marked as checked on a real board.

In detail:

- **openFPGALoader's spiOverJtag bitstream not found (#7922):** the SPI flash's job (`server/programmer.js`, the
  interface's Program Flash and the MCP's program_prom) adds one line when openFPGALoader's output says it cannot open a
  `spiOverJtag_*.bit.gz`: "ERROR: openFPGALoader's spiOverJtag bitstreams were not found: install openFPGALoader (make
  install), or set OPENFPGALOADER_SOJ_DIR to its spiOverJtag/ folder before starting Silinx."; the job still fails with
  its exit code. The EDGE Spartan 6's `flash.verified` is true: programmed, verified and booted after a power cycle on a
  real board (#7148). Docs: the toolchains guide's SPI flash section.
