In short:

- Stopped at `for (;;) { }`, Step Into and Step Over stop again on an STM32 and an MSP430; since 16.0.0 the run went on.

In detail:

- **A step at a loop of one instruction (#10474):** a program stopped at an instruction that branches to itself, as
  `for (;;) { }` is compiled, went on without end at Step Into and Step Over: its debugger told a step by the PC's change. It
  stops at the loop's next turn now. On an STM32 and an MSP430 since 16.0.0; on a Raspberry Pi Pico's and an ESP32-C3's C too,
  not in a release yet. An AVR's and a PIC24's stopped already.
