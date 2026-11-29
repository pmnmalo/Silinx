In detail:

- **run_process's toolchain refusals name each node's own compilers (#6352):** the `firmware` process's refusal of a
  `toolchain` names Silinx's avr-gcc or arduino-cli, Silinx's AVR assembler, XC16 and silinx-pic24's assembler (it
  said arduino-cli or XC16), and the `build` process's the FPGA's Silinx toolchain and those (it said the Silinx toolchain
  and arduino-cli); their tests updated.
