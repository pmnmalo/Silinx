In short:

- A program may divide 32-bit numbers, use 64-bit integers, `float` and `long double`: the helpers the compiler calls for
  them are in the package, with the results XC16's own give.
- Functions with XC16's `priority(N)` attribute run before `main`, in their order.

In detail:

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
