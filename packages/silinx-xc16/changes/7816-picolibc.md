In short:

- C programs can use the C library: `printf` (on UART1), `sprintf`, `<string.h>`, `<stdlib.h>` (`malloc`, `qsort`,
  `strtod`), `<ctype.h>`, `<math.h>`, `<setjmp.h>`.

In detail:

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
