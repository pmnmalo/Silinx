In short:

- A C program can name the working registers `WREG0` to `WREG15`, as with Microchip's XC16.

In detail:

- **`WREG0` to `WREG15` in `<xc.h>` (#11822),** for the PIC24FJ1024GB610 and the dsPIC33EP512MU810: the linker scripts placed them and the
  headers did not declare them, so a program that used one did not compile.
