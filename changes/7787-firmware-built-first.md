In short:

- Emulate, Simulate and the MCP's simulate build a processor board's firmware first when it is not built yet or its
  sources changed since its last Build, saying so in the console: no need to run Build before each run.

In detail:

- **A microcontroller's firmware built before it runs (#7787, part 1):** Emulate Bench, Emulate Node, Simulate Bench and
  Simulate Node, and the MCP's `simulate`, build first each microcontroller node that runs whose firmware is not built
  or out of date by the record of its last Build (`Building uno's firmware first (no uno/hello.hex yet)`, or `(uno/hello.asm
  changed since its last build)`), by its Build, in both editions; a build that fails stops the run, said. A `.hex` with
  no record (written by hand, or made before Silinx kept records) runs as it is, never overwritten. The browser edition
  keeps the record of its builds as the local server does (`build/nodes/<id>/firmware/built-from.json`), so it knows a
  source edited since. On the local server what runs in its sandbox needs no trust (an AVR's assembly and sketch by
  Silinx's assembler and avr-gcc, an MSP430's C, a PIC24's assembly), and an STM32's C is built by clang-arm in
  WebAssembly when the computer has no arm-none-eabi-gcc or the project is not trusted (where clang-arm is installed).
