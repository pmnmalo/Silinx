In short:

- The Raspberry Pi Pico 2 is emulated: its RP2350 runs MicroPython's own firmware, as the Pico's RP2040 does, with its
  REPL on its USB serial port, its debugger and its firmware's timing; behavioural only where the firmware cannot be
  read (the static site), and said.

In detail:

- **The Pico 2's node emulated (#7038, phase 4):** `core/system-sim-rp2350-emu.js`, the kind `mcu:rp2350`:
  - its RP2350 run by silinx-cortexm on MicroPython's RPI_PICO2 v1.24.1 firmware (downloaded once by the local
    server, as the Pico's), its program typed into its raw REPL over its USB, its console `pico2.repl`;
  - its folder's other files, the debugger and the watched variables, as the Pico's (their methods borrowed from the
    Pico's node); its state saved by replay;
  - its pins' levels, its pulls weak; the part's own messages (a peripheral not modelled yet) its warnings;
  - where the firmware cannot be read, the behavioural node of #6644, with a warning saying why;
  - the Pico's six examples on it give the Pico's results (`test/processor-examples-pico2.test.js`); the Board
    Emulator's note "MicroPython (its firmware on silinx-cortexm)", in Portuguese too; docs/SYSTEMS.md.
