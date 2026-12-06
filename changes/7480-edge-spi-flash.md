In short:
- The EDGE Spartan 6's SPI flash is programmed from Silinx: select it after the FPGA in iMPACT's chain and click Program Flash, and the board loads your design at every power-up.

In detail:
- The EDGE Spartan 6's W25Q80DV SPI flash written by openFPGALoader through the FPGA's SPI-over-JTAG bridge (`-c ft2232 --fpga-part xc6slx9tqg144 -f`, verified with `--verify` unless verify is off): a board's `programmer.tools.openFPGALoader.spiFlash`, the server's PROM job (`program_prom` op program, the project's `build/<top>_prom.bit`, another device's file refused unless force; the other operations refused, openFPGALoader writing only), and iMPACT's chain showing the flash behind the FPGA with Program Flash and Verify after programming, in English and Portuguese (#7480).
