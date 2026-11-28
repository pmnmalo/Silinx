In short:

- **A processor's C is its own:** a PIC24's, an Arduino's or a Zynq PS program's C and C++ are no longer checked as
  Silinx HLS's (an FPGA's): `#include <xc.h>` and the processor's registers are no errors, and their editor has no C
  Simulation, Co-simulation or HLS template.

In detail:

- **A PIC24's C checked as XC16's (#6127):** core/cpu-c.js says which processor a source is for (its System's or its
  processor board's node, or a Zynq board's ps/ folder) and checks its syntax as its compiler reads it: its comments,
  strings and characters, its brackets, its preprocessor's directives and its headers (the processor's own: xc.h,
  libpic30.h, the device's; the C library's; the project's, by the source's folder), a header it does not know a
  warning (Compile Firmware says whether XC16 has it), no rule of HLS's. The editor's live checks and Check Syntax
  ("Analyzing XC16 C file") use it; the editor shows no HLS button nor template for it.
- **An Arduino's C, C++ and sketch checked as avr-gcc's (#6128):** Arduino.h, the core's libraries, avr-libc's avr/
  and util/ headers; a sketch (.ino) and a node's headers open as C with the same checks.
- **A Zynq PS program's C checked as arm-none-eabi-gcc's (#6129):** its C library's headers; Compile PS Program
  builds it, as before.
