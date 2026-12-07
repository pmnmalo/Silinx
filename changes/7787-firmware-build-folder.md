In short:

- A new processor board project ships no `.hex`: its firmware is built from its program, in the node's `build/` folder,
  when it first runs or is programmed.

In detail:

- **A microcontroller's built firmware in its node's `build/` (#7787, part 2):** a built `.hex` with no firmware named
  goes to `<id>/build/<name>.hex` (an Arduino's sketch or assembly, a PIC24's, an STM32's and an MSP430's C), git-ignored
  as every project's `build/`. A new Arduino project's starter is its `blink.asm` alone (no `.hex`), and New Project opens
  it; its line names the program (`its program uno/blink.asm, which blinks its LED: Implement's Build makes its firmware
  uno/build/blink.hex`). Check Bench no longer warns that a firmware in `build/` is not built yet: a run builds it first.
  Program and Program All, in both editions and the MCP's `program_board`, build first a node whose firmware is not
  built or out of date, as the runs do (`Building uno's firmware first (no uno/hello.hex yet)`); a build that fails
  programs nothing.
