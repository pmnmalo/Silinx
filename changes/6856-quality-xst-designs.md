In detail:

- **docs/QUALITY.md: ISE's numbers for the 11 designs XST now reads (#6856):** nandland-spi (Verilog and VHDL), serv,
  picorv32, femtorv32-quark, verilog-axis-fifo, verilog-lfsr-crc, verilog-lfsr-prbs and secworks-sha1, -sha256 and -aes,
  at Area, Speed and Fast, after #6720, #6738, #6798 and #6835 made XST read them: 36 designs now built by both flows,
  and XST no longer listed as unable to read femtorv32-quark. The Silinx toolchain is smaller than ISE on most of them;
  larger on secworks-aes (4517 slices against 3742), nandland-spi and femtorv32-quark at Area, and slower on
  secworks-aes, femtorv32-quark and nandland-spi.
