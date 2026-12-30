In short:

- **Program All never writes two devices on one board:** a board picked for one device is no longer offered for the next,
  and a device given a board that another one has is refused, with that one's name.

In detail:

- **A board is one device's in a run of Program (#11752):** with two boards of a kind on the bench, the same connected board
  picked for both was written twice, the second program over the first, and both were said to be programmed. The second
  device is refused now, before anything is written on it, in Program All and the MCP's `program_board`, a micro:bit's and a
  CircuitPython board's drive included. A board stored for one device is not stored for another. A programmer moved from board
  to board (an ST-Link dongle, a USB-serial adapter) still serves several devices, each programmed alone. The browser edition
  does the same over Web Serial and WebUSB.
