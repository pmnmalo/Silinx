In detail:

- **The dsPIC33's comparison with MPLAB X's simulator made ready (#10949):** Silinx's own test programs
  (`test/fixtures/dspic33-mplab/`), the script that runs them step by step in MPLAB X's command-line debugger
  (`scripts/dspic33-mplab-traces.mjs`, on a computer with MPLAB X) and the test that compares the traces with the
  emulator's. No reference trace has been made yet: the comparison is skipped until it is.
