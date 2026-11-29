In detail:

- **A PIC24's and a Pico's inputs kept up to a limit (#6250):** a ContractNode (the PIC24's and the RP2040's nodes) kept every
  input event of a run for its replay, without end in the System Emulator; it keeps them up to an AdapterNode's limit
  (1 << 20), then none, and its save says why it cannot be made, as an AdapterNode's does. `test/system-contract.test.js`:
  the limit, the refusal, a restore keeping again.
