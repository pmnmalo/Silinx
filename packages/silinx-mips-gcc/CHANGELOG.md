# Changelog

What changed in each version of @silinx/mips-gcc, GCC for the PIC32MX in WebAssembly for Silinx. The newest version is
first. Its versions are its own (semver, 0.x until its API is stable), apart from Silinx's. What changed since the last
release is in [changes/](changes/).

## 0.1.0

In short:

- The first version: a C program of the PIC32MX360F512L (the Explorer 16/32's) built to its `.hex` in the browser or in Node.

In detail:

- **GCC 16.2.0 and GNU binutils 2.45 in WebAssembly (#11103):** the GNU Project's sources with no change, for a bare MIPS32
  release 2 with no floating-point unit; the driver's JavaScript (`createMipsGcc`), its commands compared with the native
  gcc's: every program of `build/oracle/` is the same `.hex`, byte for byte, at six levels.
- **picolibc 1.8.12 for the PIC32 (#11103):** its printf with double and `long long`, malloc on the linker script's heap,
  libm, its standard streams on UART2 or UART1.
- **Two interrupt handlers of one vector are an error of the build (#11103):** the linker took both, and only the first ran.
- **The PIC32MX360F512L's own C runtime (#11103):** `<xc.h>` and `<sys/attribs.h>` (the 246 registers with their CLR, SET
  and INV ones, their bit fields and masks, the interrupts' vectors and `__ISR`, the core's registers), the linker script
  and the start-up code, generated from a table made of the chip's data sheet (DS61143H), whose misprints are corrected and
  said there; no file of Microchip's compiler was read. An interrupt's handler is a plain C function, called through common
  code that saves the interrupted program and lets a higher priority interrupt it, priority 7's shadow registers included.
- **`#pragma config` read by the build (#11103):** `src/config.js` makes the four configuration words of the pragmas of each
  preprocessed source, says a setting or a value that the chip does not have at its file and line, and gives the compiler
  the source with those lines blank, so that no warning is left of a pragma it does not know.
