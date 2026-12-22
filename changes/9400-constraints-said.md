In short:

- **A constraint that changes nothing is now a warning:** an XDC command Silinx does not read, a drive on the Nexus boards, a clock on a
  misspelt port, a UCF's jitter. One pin given to two ports of a 7-series design is an error that names them.
- **A UCF PERIOD with a jitter or a HIGH time in ns is read**, and each clock of a Nexus design is judged against its own period.

In detail:

- **XDC (#9400):** a command Silinx does not read is a warning of Place & Route quoting it (it vanished); a `set_property -dict` with a
  property it does not know keeps the others, the pin among them; a line ending in a backslash goes on in the next.
- **Nexus, `ldc_set_port` (#9401):** DRIVE, OPENDRAIN and the other keys nextpnr-nexus does not write are warnings, port by port.
- **Nexus, two clocks (#9402):** each is judged against its own period, not the fastest one asked.
- **UCF, PERIOD (#9403):** one with an INPUT_JITTER, a PRIORITY or a HIGH / LOW time in ns is read (it was lost, and the log said 0 PERIOD
  constraints); the jitter, which the timing analysis does not count, and a PERIOD derived from another are warnings of Translate.
- **Nexus, Gowin, GateMate (#9404):** a clock on a name that is no port of the design is a warning, and constrains nothing.
- **7-series (#9405):** one pin given to several ports is an error naming the pin and the ports.
- **I/O Pin Planning (#9401):** no DRIVE is offered on the Nexus boards.
- **Check Constraints (#9403):** a PERIOD with a HIGH or LOW time in ns is no longer "invalid".
