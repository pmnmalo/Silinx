In detail:

- **The PIC16F628A's and the PIC18's comparisons with MPLAB X's simulator made ready (#10878):** Silinx's own test programs
  for each (`test/fixtures/pic16f628a-mplab/`, `pic18-mplab/`), the scripts that run them step by step in MPLAB X's
  command-line debugger (`scripts/pic16-mplab-traces.mjs --chip PIC16F628A`, `scripts/pic18-mplab-traces.mjs`, on a
  computer with MPLAB X) and the tests that compare the traces with the emulators'. MDB is found on macOS inside MPLAB X's
  application too. No reference trace has been made yet: each comparison is skipped until it is.
