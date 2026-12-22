In detail:

- **The bench's real-time boundary (#5501, for #9248 too):** the part a bench needs for a device outside the simulation (a
  real board on a serial port, a QEMU on the local server), joined by its UART: the simulation paced to the wall clock, how
  far it falls behind measured, said in the console and read by a program, the bytes carried both ways at the UART's baud.
  No device uses it yet: nothing changes in the interface.
