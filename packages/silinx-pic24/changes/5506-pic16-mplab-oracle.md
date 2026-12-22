In detail:

- **The PIC16F877A's comparison with MPLAB X's simulator made ready (#5506):** eight test programs of Silinx's own
  (`test/fixtures/pic16-mplab/`: every instruction, the banks, the interrupts, the ports, the registers' bits, the timers
  and the USART's transmitter), the script that runs them step by step in MPLAB X's command-line debugger
  (`scripts/pic16-mplab-traces.mjs`, on a computer with MPLAB X) and the test that compares the traces with the
  emulator's (`test/pic24-pic16-mplab-oracle.test.js`). No reference trace has been made yet: each comparison is skipped
  until it is.
