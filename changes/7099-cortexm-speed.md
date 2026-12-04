In short:

- The STM32 and Raspberry Pi Pico 2 boards run in the System Emulator two to five times faster, a Nucleo-F401RE at
  16 MHz faster than real time in Node.

In detail:

- **The Cortex-M emulator's peripherals told lazily (#7099):** silinx-cortexm advances its timers, SysTick, USARTs,
  ADC and the RP2350's blocks only when their next event is due or when the program reads or writes their registers,
  rather than after each instruction, with the same run cycle for cycle (its fragment has the details and the
  measures).
