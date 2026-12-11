In short:

- In the System Emulator, a bench's FPGA board now shows its LCD's text, its VGA monitor's picture and its serial
  terminal, as the Board Emulator does.

In detail:

- **A bench's FPGA board shows its LCD, VGA monitor and serial terminal (#8051, phase 3a):** the System Emulator draws
  them under the board, from what its worker says the board showed (`web/js/system-emu-fpga.js`): the LCD's custom
  characters too, the VGA frame asked of the worker at most 30 times a second, the serial terminal's baud rate set in
  its worker (`core/system-host.js`' `run` with `vga`, `baud`); the VGA monitor and the serial terminal on the compiled
  engine only, the console saying so on the event-driven one. Their console lines in Portuguese.
