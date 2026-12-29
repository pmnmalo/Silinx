In short:

- **An STM32's, an Uno R4's or an MSP430's C program set as top runs again:** Try it no longer asks for a firmware that was never made.

In detail:

- **Set as Top Module of a C or assembly program names the `.hex` its build makes (#11640),** `<device>/build/<program>.hex`, on the Nucleo boards, the
  Blue Pill, the Black Pill, the Arduino Uno R4 and the MSP430 LaunchPads, as on every other board. It named an `.elf` beside the source, which no
  build has made since #7787, and Try it and Simulate were refused: "its firmware … cannot be read". A project that has such a name is
  corrected by setting its program as top again.
