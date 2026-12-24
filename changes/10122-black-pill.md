In short:

- **The Black Pill (STM32F411CE):** drawn, on the breadboard and on the bench, its LED and its KEY live, programmed in C, with
  six examples (blinky-blackpill … uart-blackpill).

In detail:

- **The Black Pill (#10122):** WeAct Studio's MiniSTM32F4x1 V3.1, from its maker's schematic and board shape. Its STM32F411CE runs
  on Silinx's Cortex-M emulator at up to 100 MHz, with its own `stm32.h`, its debugger, and its program written by an ST-Link or
  its serial bootloader. Its USB, SPI2 to SPI5 and DMA are not simulated. Show inside draws its chip, wired as its
  schematic. Not tried on a real board.
