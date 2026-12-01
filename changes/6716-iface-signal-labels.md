In short:

- **A board's interface fields say what they hold:** an FPGA board part's UART, SPI and I²C fields in Properties read
  "a pin of the board, or …" of the module, as a migrated bench holds its board's pins there (JA2, JA3).

In detail:

- **An FPGA board part's interface fields' labels (#6716, part of #6590):** "TX (an output of the module)" and the
  others said a module's port, while a bench migrated from a System document (#6477) holds the board's pins there (a
  UART's tx on JA2); both are read (core/system-constraints.js interfacePorts). They now say "TX (a pin of the board, or
  an output of the module)" and the like, in Portuguese too. UI test circuit-node-ifaces: the labels in English and
  Portuguese.
