# Changelog

What changed in each version of @silinx/xc16, Microchip's XC16 compiler in WebAssembly for Silinx. The newest version is
first. Its versions are its own (semver, 0.x until its API is stable), apart from Silinx's. What changed since the last
release is in [changes/](changes/).

## 0.3.0

In short:

- A C program can name the working registers `WREG0` to `WREG15`, as with Microchip's XC16.
- The dsPIC33EP512MU810's `#pragma config` gives the bytes Microchip's XC16 gives. The user ID's setting is `UID0`, as XC16's, no longer `FUID0`.

In detail:

- **`WREG0` to `WREG15` in `<xc.h>` (#11822),** for the PIC24FJ1024GB610 and the dsPIC33EP512MU810: the linker scripts placed them and the
  headers did not declare them, so a program that used one did not compile.
- **The dsPIC33EP512MU810's configuration bytes (#11730),** compared with XC16 v2.10's own builds of every value of every setting and of each
  setting alone: `GSSK` and `APLK` had `ON` and `OFF` the other way round; `FCKSM = CSDCMD` is 2, not 3; `ICS = NONE` is added; the user
  ID's setting is `UID0`; the settings left out of a word the program sets take XC16's bits, so `ICS` alone leaves the JTAG port off.
- **The README (#11171)** says what was compared with XC16 and what differs: the start-up code, the vector table, the stack's end.
- **Built with Emscripten 7.0.5 (#11271),** 7.0.1 before: compared on the examples and the oracle's programs, the same `.hex` and the same
  messages.
- **The build's scripts on Windows (#11242):** `gen-runtime.mjs` imported silinx-pic24's modules by a bare path (D:\…), which Node
  refuses there, and `config.mjs`, `devices.mjs` and `gen-fields-program.mjs`, run as programs, did nothing. The files they write are
  the same.

## 0.2.0

In short:

- C programs for the dsPIC33EP512MU810, beside the PIC24FJ1024GB610's: `device: '33EP512MU810'`.
- A C program with an `__eds__` variable above 0x7FFF reaches `main`, on the device as in the emulator.

In detail:

- **The comparison with XC16's own `.hex` (#11063)** links the start-up code XC16's builds were recorded with, kept beside them
  (`build/oracle-crt0.s`): the package's own can change (#11034) without every `.hex` looking different.
- **The dsPIC33EP512MU810 (#11044):** its header, linker script and `#pragma config` table, from its data sheet; its own start-up code,
  GCC's helpers, C library and `<libpic30.h>` delays (`max(cycles, 21)` instruction cycles). It is checked by its programs' results
  on Silinx's emulator, not against XC16's own `.hex`.
- Its stack stays below 0x8000, so that a plain pointer to a local variable is always good; a deeper one is a Stack error.
- The linker is given the libraries of its device only.
- **The start-up code sets DSWPAG (#11034):** each initial data record's destination is written through its own EDS page, which the
  record carries; the page was left as the reset has it, 0 on the PIC24FJ1024GB610, and the write trapped.
- **The running of the tools in a module of its own (#11032):** `src/tools.js`, the same file in @silinx/avr-gcc,
  @silinx/msp430-gcc and @silinx/xc16. What the package exports and what it builds are the same.
- **The tools' functions made by the caller (#7168):** the toolchain's `scriptFunction` option, `(params, body) =>
  function`, makes each tool's function of its module's text, so that a page runs it through its Trusted Types policy;
  `new Function` by default, as before.

## 0.1.2

In detail:

- **The package's repository on github.com (#8921):** package.json's `repository.url`, the README's links and
  build/SOURCES.md named a mirror's host in place of github.com, and npm's provenance check refuses a package whose
  repository is not the one its workflow ran in (E422, as @silinx/xc16's publishing was refused). They now name
  https://github.com/pmnmalo/Silinx. Test: package-repository (every package's repository as provenance expects it).

## 0.1.1

In detail:

- **Published by its release workflow (#7893):** `silinx-xc16.yml` publishes the package with npm's trusted publishing
  (GitHub's OIDC, no token) and its provenance attestation; 0.1.0 was published by hand, the package not yet on npm
  for a trusted publisher to be set.

## 0.1.0

In short:

- The first version: a PIC24 board's C program (the Explorer 16/32's PIC24FJ1024GB610) built to its `.hex` in the browser or
  in Node, by XC16's own compiler built from its GPL source, on Silinx's own runtime (no Microchip library).
- C programs can use the C library: `printf` (on UART1), `sprintf`, `<string.h>`, `<stdlib.h>` (`malloc`, `qsort`,
  `strtod`), `<ctype.h>`, `<math.h>`, `<setjmp.h>`.
- C programs written for XC16 can use the registers' bit fields: `LATAbits.LATA0 = 1`, `T1CONbits.TCKPS = 1`,
  `IFS0bits.T1IF = 0`, `IPC0bits.T1IP = 5`.
- A program builds about ten times faster: the devices' database the tools read on every run holds the board's device
  alone, 19.6 KB where it was 12.9 MB.
- A program may divide 32-bit numbers, use 64-bit integers, `float` and `long double`: the helpers the compiler calls for
  them are in the package, with the results XC16's own give.
- Functions with XC16's `priority(N)` attribute run before `main`, in their order.
- `<libpic30.h>`'s delays, `__delay32`, `__delay_ms` and `__delay_us`, take the cycles XC16's take.
- `#pragma config` sets the configuration words by XC16's names and values (`#pragma config JTAGEN = OFF`).
- A program with no initialised data starts: its crt0 no longer read the reset's jump as data to copy.

In detail:

- **The build's fields read on Windows too (#7871):** `build/fields.mjs` imported silinx-pic24's modules by the
  repository's path as it is, which Windows' `D:\…` (a URL's scheme to the ESM loader) and a path with a `#` broke; it
  imports them by their file URLs. Test: silinx-xc16-bits (a repository reached through a path with a `#`).
- **picolibc, the C library (#7816):** picolibc 1.8.12, downloaded by `build/build.sh` from its GitHub release and
  checked by its SHA-256 (its pin declared for `pins.yml`), built by the package's own cc1, as and ar
  (`build/picolibc.mjs`, no meson: the source lists of its `CMakeLists.txt` files): `libc.a` (ctype, string, stdlib,
  search, errno, tinystdio, libos's fallback: `raise`, `signal`) and `libm.a`, its headers in
  `dist/sysroot/picolibc/include/`, linked after the program's objects (`-lc -lm -lgcc`, a group). Silinx's
  configuration and port (`build/picolibc/`): `picolibc.h` (gcc 4.5.1's missing predefines, `double` 32 bits as
  XC16's, exact float printing), `stdout`, `stderr` and `stdin` on UART1 (dropped while it is off, a read its end of
  file), `sbrk` on the linker's heap (`--heap=<bytes>`), `_exit` a reset as crt0's, `setjmp` and `longjmp`. Its licence
  text in `dist/LICENSES/picolibc.txt`, its source in `LICENSES/SOURCES.md`.
- **XC16's smart IO off:** the driver and the library compile with `-msmart-io=0`, else XC16's cc1 renames `printf`
  and its kin (`__sprintf_cdeEfF…`), their definitions too. Every earlier oracle program's `.hex` is unchanged.
- **Its oracle:** `build/oracle-libc/libc/libc.c` (formats, strings, conversions, sorting, the heap, ctype, maths,
  jumps: 42 cases written as text) built by XC16 v2.10 with its own headers and libraries (`build/oracle.sh`) and by
  the package with picolibc, each run in the PIC24 emulator: the same text at every level (`build/oracle-libc.json`).
- **`%g` as XC16 prints it (Pedro's choice):** its style (`f` or `e`) chosen by the value's exponent before rounding,
  XC16's, not after, C's: `0.0001f` (9.9999997e-05) prints `1e-04` (C's `0.0001`), `999999.5f` `1000000` (C's
  `1e+06`), `%.4g` of `9999.6f` `10000` (C's `1e+04`). A change to picolibc's `vfprintf_float.c` made by
  `build/picolibc.mjs` (`PATCHES`, its text checked), with the exact table of the powers of ten whose nearest float is
  below them (BigInt); `float` and `double`, not `long double`'s `%Lg`.
- **Tests:** silinx-xc16-libc (the oracle's text at every level, no difference, and its notices; UART1's output, and none while it is
  off; `setjmp` and `longjmp` at every level; picolibc's own tests, from its source: strncpy, ffs, setjmp, malloc, put,
  strchr, memchr-simple, strtod, efcvt, atexit, ungetc, fdevopen), silinx-xc16-flags (the include path, `-msmart-io=0`,
  the link's group), silinx-xc16-workflow (the picolibc pin, `SILINX_PICOLIBC_SRC` for the tests),
  silinx-xc16-package (the build folder, the libraries, headers and licence in `dist/`, the package's licence).
- **The header's bit-field structs (#7815):** Silinx's `p24FJ1024GB610.h` declares each register's `REGbits` struct as
  XC16's headers do (a multi-bit field such as `TCKPS` with its single bits, `TCKPS0` and `TCKPS1`, in a union), and the
  linker script places each one at its register's address (`_LATAbits`). 106 registers' fields (`build/fields.mjs`),
  from silinx-pic24's own data: the ports' pins as the emulator implements them (`TRISA0`, `RA0`, `LATA0`, `ODCA0`,
  `ANSA6`), each interrupt's flag, enable and priority bits by its IRQ (`T1IF`, `T1IE`, `T1IP`), the CPU's and the
  peripherals' control bits (the status register, the interrupt controller, the timers, the UARTs, SPI, I2C, the ADC).
- **Their oracle:** `build/oracle-xc/`'s programs built by XC16 v2.10 on its own headers (`build/oracle.sh`; no code of
  Microchip's in them) and by the package on Silinx's, the same `.hex` at every level (`build/oracle-xc.json`): the
  fields program writes and reads every field (`build/gen-fields-program.mjs`), so each name, position and width is
  XC16's; the bits program runs in the PIC24 emulator (its LEDs). XC16's header has the IOC interrupt's `IOCIP` without
  its single bits, and so has Silinx's.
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
- **The devices' database trimmed (#7811):** `build/devices.mjs`, a step of `build.sh`, writes XC16's `c30_device.info`
  with the package's devices' records alone (the PIC24FJ1024GB610's: the device, its vectors, its memories, its
  configuration words' addresses, its CodeGuard settings; and those of no device), byte for byte as the archive's, in its
  order, under the same header. 12,860,785 bytes become 19,645 (gzip 883 KB to 2.3 KB, brotli 215 KB to 1.7 KB); `cc1` on
  an empty file takes 10 ms where it took 101, a small program's build 21 ms where it took 197 (Node, the median of 7).
  Every oracle program's `.hex` and messages are still XC16's own, at every level.
- **The runtime's helpers (#7810):** GCC's own `libgcc2.c` and `config/fp-bit.c` from XC16's GPL source (GPL-3.0 with the
  GCC Runtime Library Exception: a program linked with them may be under any licence; Microchip's libpic30 is not in the
  source), built by the package's own cc1, as and ar (`build/libgcc.mjs`, a step of `build.sh`) with Silinx's
  configuration for the PIC24 (`build/libgcc/`: pic30.h's type sizes, a word of 2 bytes for the 32-bit helpers and of 4
  for the 64-bit ones, XC16's lack of complex types worked around; no change to GCC's sources) into
  `sysroot/silinx/lib/libgcc.a`, 79 functions, which the driver links (`-lgcc`): 32-bit division and remainders, 64-bit
  products, quotients, remainders, shifts, comparisons and bit counts, `float` and `long double` (IEEE single and double;
  `double` is `float`'s size, as in XC16) arithmetic, comparisons and conversions. `ar` reads the devices' database as
  the other tools do (`-mdfp`), without which its archives had no symbol index.
- **Their oracle:** a program of ~8000 results on edge cases (`build/oracle-libs/helpers/`: rounding, denormals,
  infinities, NaNs, signed zeros, the conversions in range), built at each level and run in the PIC24 emulator: the
  package's results and XC16 v2.10's own build's (its libraries' helpers, by `build/oracle.sh` in its image;
  `build/oracle-libs.json`, its results' differences only: none) the reference's word for word (`build/oracle-libs/helpers.mjs`:
  JavaScript's arithmetic, but for `x != NaN`, false as XC16 says where IEEE says true; the package's `__nesf2` and
  `__nedf2` do the same, `build/libgcc/fp-bit-pic24.c`). XC16's own libraries lack the bit counts' helpers
  (`__builtin_clzl` and its kin do not link with XC16); the package has GCC's.
- **crt0's call records (#7810):** the linker's `.dinit` records of the `priority(N)` functions are called, in the
  records' order (before the C data's, as XC16's crt0 does), anywhere in the program memory; a function whose address's
  low word is 0 ends the table, for XC16's crt0 as for Silinx's. The oracle's `init` program: its `.hex` XC16's, its
  functions run in their order (one past the first 64K words). 35 builds of 7 programs, the same `.hex` as XC16's.
- **libpic30's delays (#5938):** Silinx's own `libpic30.a` (`build/libpic30/delay32.s`, assembled by `build/libpic30.mjs`, a
  step of `build.sh`; Microchip's libpic30 is not in the source) and `<libpic30.h>`, which the driver links (`-lpic30`):
  `__delay32(n)` takes `max(n, 12)` instruction cycles from its CALL to its RETURN, as XC16's does; `__delay_ms(d)` and
  `__delay_us(d)` are XC16's macros on the program's `FCY`. The oracle's `delays` program times 28 delays with Timer1 at
  every level: the package's counts are XC16's own (`build/oracle-libc.json`).
- **`#pragma config` (#5938):** the PIC24FJ1024GB610's nine configuration words and 36 settings, with their values and
  XC16's aliases (`build/config.mjs`, written as `bin/config/24FJ1024GB610/configuration.data`, the file XC16's cc1 reads
  for them), checked against the PIC24 emulator's table of the words. 17 programs (`build/oracle-config/`: every value of
  every setting, a number for `BSLIM`) build at every level to XC16's own `.hex` and messages (`build/oracle-config.json`);
  a name or a value unknown, a setting set twice and a number too wide give cc1's errors; a program setting
  `JTAGEN = OFF` and `FWDTEN = OFF` runs in the emulator.
- **The drawings' C (#5938):** the C that Silinx generates from 9 reactive drawings (a traffic light, timers, an alarm,
  edges of each kind, a blink), with their `main.c`, builds at every level with no warning to XC16's own `.hex`
  (`build/oracle-reactive.json`), and runs tick by tick as the model does.
- **crt0 with no `.dinit` (#7881):** a program with no C data to initialise has no `.dinit`, the linker's
  `__dinit_tbloffset` and `__dinit_tblpage` 0; crt0 read the program memory's start, the reset's GOTO, as records, and the
  program did not run. crt0 now skips `__data_init` when the table's address is 0. The oracles were rebuilt on it: every
  `.hex` XC16's.
