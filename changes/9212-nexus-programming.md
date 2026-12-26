In short:

- **The CrossLink-NX Evaluation Board and the Certus-NX Versa are programmed from Silinx:** *Configure Target Device* loads the
  design's `.bit` into the FPGA, until the board is powered off, by openFPGALoader or from the browser over USB. Not yet tested
  on a real board.

In detail:

- **The Nexus boards programmed (#9212, phase 3):** their `.bit` loaded into the FPGA's SRAM through the board's FT2232H, by the
  local server's openFPGALoader (`-b crosslinknx_evn -m`, `-b certusnx_versa_evn -m`), Program All and Program Device (the board
  picked by its serial number), the MCP's `program_board` and the browser edition over WebUSB (`core/nexus-sram.js`:
  openFPGALoader 1.2.0's steps, at its 1 MHz). Checked on simulated boards only. The SPI flash is not written.
- **A damaged Nexus `.bit` refused before anything is sent (#9212):** the file read whole, the CRC of each of its frames and its
  end checked (`core/nexus-bitstream.js`), then its IDCODE against the project's device; one cut short or damaged is refused
  even forced. The first LIFCL-40 boards' engineering samples have another IDCODE and are refused.
- **Two Nexus boards connected (#9212):** Configure Target Device, which picks no board, refuses to program with several devices
  of the board's USB kind connected, as #9287 does on the bench.
