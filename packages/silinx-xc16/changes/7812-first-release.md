In short:

- The first version: a PIC24 board's C program (the Explorer 16/32's PIC24FJ1024GB610) built to its `.hex` in the browser or
  in Node, by XC16's own compiler built from its GPL source, on Silinx's own runtime (no Microchip library).

In detail:

- **XC16 in WebAssembly (#7812, after the study of #5491):** Microchip's XC16 v2.10 compiler (GCC 4.5.1's pic30 back end)
  and binutils from its pinned GPL source, built with Emscripten 7.0.1 (`build/build.sh`: cc1, as, ld, ar, bin2hex as
  classic modules, their function-pointer casts emulated) with Silinx's eight patches (`build/patches/`: a 64-bit
  `HOST_WIDE_INT` in gcc and libcpp, printf's formats for it, `insn_gen_fn` not variadic and expr.c's copies and stores
  a piece at a time calling it so (a structure's assignment crashed the compiler), gas's `.file` handler and its
  DWARF writer's call to the phantom bytes' function declared (a `-g` program's debugging sections trapped the assembler),
  the free edition's levels). Silinx's runtime for the PIC24FJ1024GB610 (`build/gen-runtime.mjs`, from silinx-pic24's
  register map: `<xc.h>` and the device's header, its linker script, crt0 with the constants' PSV page and the `.dinit`
  records' copy), MIT; gcc's freestanding headers; XC16's devices' database, whole (no licence of its own: it goes with the
  GPL source archive's terms, #7811). The driver (`src/`): xc16-gcc's commands for `-mcpu=24FJ1024GB610 -O<level> [-g]` (`src/flags.js`),
  `createXc16({ read })` and `build({ files, optimize, debug, extra })`, each tool in a WebAssembly instance of its own on a
  file system in memory; C, `.S` and `.s` sources; the program's size from the linker's map. Its tests build every
  program of `build/oracle/` at `-O0`, `-O1`, `-O2`, `-Os` and `-O3`: the same `.hex` as XC16 v2.10's own on the same
  runtime (`build/oracle.json`, by `build/oracle.sh` in XC16's image: 6 programs, 30 builds, the structures' copies
  among them), no warning, and each run in the PIC24 emulator.
