In detail:

- **The real compilers' tests that never ran (#9444):** New Source's C program for a PIC24 and the server's build of a C
  program are tested with Silinx's XC16 everywhere, and with Microchip's when asked for; the first one failed, its
  program linked with the example's own. The STM32 build's test can use arm-none-eabi-gcc's Docker image.
