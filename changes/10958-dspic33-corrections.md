In short:

- **The dsPIC33 on the bench:** a program that walks through data or constants longer than a page (`[Wn++]` past 0xFFFF) goes on
  in the next page, as on the device.

In detail:

- **Four corrections of the dsPIC33's emulator, found with MPLAB X's simulator and settled by the data sheet:** a pointer that
  leaves its page turns DSRPAG or DSWPAG (#10958); the traps have the dsPIC33E's own levels, the address error's 14 (#10957);
  INTCON3 keeps its three bits alone (#10955); XMODEND and YMODEND are 0x0001 after a reset (#10954).
