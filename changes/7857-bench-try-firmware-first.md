In detail:

- **The bench's Try it starts when a microcontroller's firmware is built first (#7857):** the Build opened the bench's
  document again, closing the circuit editor whose Try it was starting, and the run stopped at "compiling…". The bench's
  Try it now builds its firmware first without opening its document again (`reopen: false`: prepareBenchRun,
  buildFirmwareFirst, runNodeFirmware, refreshSystem). Test: circuit-shield (the Uno's sketch built first, its shield's
  button pressed in Try it).
