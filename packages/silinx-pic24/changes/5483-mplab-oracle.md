In detail:

- **MPLAB X's simulator as the emulator's oracle (#5483):** sixteen test programs of Silinx's own
  (`test/fixtures/pic24-mplab/`: the ALU, the shifts, the bit instructions, the moves in every addressing mode, the
  multiplications and divisions under REPEAT, every branch condition, the interrupts, a trap and Idle, and each
  peripheral: the ports, the timers, UART, SPI, I2C, the A/D converter, the EPMP, PPS and the oscillator), built by
  Silinx's XC16, run step by step in MPLAB X's simulator by its command-line debugger (`scripts/pic24-mplab-traces.mjs`,
  on a computer with MPLAB X) and in the emulator; their traces (the PC, W0-W15, SR, RCOUNT and the SFRs each program
  watches) compared row by row, the first divergence said (`test/pic24-mplab-oracle.test.js`). A program with no
  reference trace yet is skipped.
