# @silinx/xc16

Microchip's XC16 compiler built from its GPL source to WebAssembly, for [Silinx](https://github.com/pmnmalo/Silinx)
(#7812, after the study of #5491): a PIC24 board's C program built to its `.hex` in the browser or in Node, with no native
tool and no Microchip library.

- **The compiler** is XC16 v2.10's own: GCC 4.5.1's pic30 back end and the pic30 binutils (as, ld, ar, bin2hex), from
  Microchip's GPL source of XC16 v2.10, with Silinx's patches (`build/patches/`): a 64-bit `HOST_WIDE_INT` on WebAssembly's
  32-bit host and printf's formats for it, function pointers called as they are declared, the free edition's
  optimisation levels with no licence manager (`-O3` as `-O2`, `-Os` without its size optimisation). C and assembly
  (`.S`, `.s`).
- **Its runtime** is Silinx's own: the **PIC24FJ1024GB610**'s header (`<xc.h>`: its special function registers, their
  bits' numbers and their bit-field structs, XC16's names: `LATAbits.LATA0`, `T1CONbits.TCKPS`, `IFS0bits.T1IF`),
  linker script (its memory, the reset and interrupt vectors, the configuration words) and crt0 (the stack, the C data's
  initial values, an `__eds__` variable's through its page, the `priority(N)` functions, `main`), generated from the register map of Silinx's PIC24
  emulator (`silinx-pic24`); gcc's freestanding headers (`<stdint.h>`, `<stdbool.h>`, `<stddef.h>`, `<stdarg.h>`,
  `<limits.h>`); the helpers the compiler calls (`libgcc.a`: 32-bit division, 64-bit integers, `float` and `long double`
  arithmetic, comparisons and conversions, bit counts), GCC's own `libgcc2.c` and `fp-bit.c` built by the package's tools.
  Their results are XC16's own libraries' (`build/oracle-libs.json`): IEEE's, but for `x != NaN`, false as XC16 says (IEEE says
  true).
- **Its C library** is picolibc 1.8.12 (`libc.a`, `libm.a` and its headers: `<stdio.h>`, `<string.h>`, `<stdlib.h>`,
  `<ctype.h>`, `<math.h>`, `<setjmp.h>`…), built from its source by the package's own tools (`build/picolibc.mjs`,
  Silinx's port in `build/picolibc/`): `stdout`, `stderr` and `stdin` on UART1 (nothing sent while UART1 is off),
  `malloc` on the linker's heap (`--heap=<bytes>`), `double` 32 bits as XC16's. XC16's smart IO is off
  (`-msmart-io=0`): the program calls `printf` itself. A program using it gives the same results as with XC16's own
  libraries (`build/oracle-libc.json`), `%g` too: its style (`f` or `e`) chosen by the exponent before rounding, as
  XC16 does (`0.0001f`, 9.9999997e-05, prints `1e-04`, where C says `0.0001`).
- **`<libpic30.h>`'s delays** are Silinx's own (`libpic30.a`, `build/libpic30/`), XC16's names and timing:
  `__delay32(cycles)` takes `max(cycles, 12)` instruction cycles, the call's included; `__delay_ms(d)` and
  `__delay_us(d)` on the instruction clock the program defines first (`#define FCY 2000000UL`). Timed by Timer1 as
  XC16's own libpic30's at every level (`build/oracle-libc.json`).
- **`#pragma config`** sets the configuration words by XC16's names (`#pragma config JTAGEN = OFF, FWDTEN = OFF`): every
  setting of the device's nine words and every value XC16 gives it, its aliases too, or a number (`BSLIM = 8191`), from
  Silinx's own table (`build/config.mjs`, written as the file XC16's cc1 reads); a word the program sets none of stays
  erased. Every value of every setting gives XC16's own `.hex` (`build/oracle-config.json`).
- A program built here is the `.hex` Microchip's `xc16-gcc -mcpu=24FJ1024GB610 -O<level>` builds on the same runtime,
  byte for byte, at each of the free edition's levels: the package's tests check it against the `.hex` files XC16 built
  (`build/oracle.json`). A program using the bit-field structs is the same `.hex` XC16 builds on its own header
  (`build/oracle-xc.json`: every field written and read). The C that Silinx's drawings generate (the reactive model's,
  with the node's `main.c`) is the same `.hex` XC16 builds (`build/oracle-reactive.json`).
- **The dsPIC33EP512MU810** (`device: '33EP512MU810'`, #11044) has the same: its header (969 registers), linker script,
  `#pragma config` and libraries of its own, `__delay32` there `max(cycles, 21)` cycles. **Compared with XC16 v2.10 (#11171):** its `#pragma config` gives the bytes
  XC16 gives, every value of every setting and each setting alone (`test/fixtures/dspic33-config-xc16.json`), and the programs of
  Silinx's drawings and examples do the same as XC16's builds of them on Silinx's dsPIC33 emulator. Their `.hex` files differ: XC16's
  have its own start-up code and a shorter vector table, 52 words fewer. The rest is checked by what programs compute there, at every level.
  **Its stack differs from XC16's:** it ends at 0x7FF0, where XC16's grows to the RAM's end (0xDFF0). Above 0x7FFF a plain
  pointer to a local variable would read another page. So the variables, the heap and the stack share about 28 KB, a deeper stack is
  a Stack error, and the compiler's warning on a local's address ("may require an extended pointer"), untrue here, is off. A large
  array goes above, in the other 24 KB: `__eds__ int samples[10000] __attribute__((eds, space(eds)));`, used by its name or through an
  `__eds__` pointer. (The PIC24's linker keeps its stack below 0x8000 itself.)

```js
import fs from 'node:fs';
import { createXc16 } from '@silinx/xc16';

const xc16 = await createXc16({ read: (p) => fs.readFileSync(new URL(`./node_modules/@silinx/xc16/dist/${p}`, import.meta.url)) });
const r = await xc16.build({
  files: { 'main.c': '#include <xc.h>\nint main(void) { ANSA = 0; TRISA = 0xff00; LATA = 0x55; for (;;); }\n' },
});
console.log(r.ok, r.words, r.log);   // r.hex: its Intel HEX, r.elf: its ELF, r.map: the linker's map
```

`read(path)` gives a file of the package's `dist/` (its `manifest.json` lists them), so a page can keep them where it likes.
`build({ files, device, debug, optimize, extra })`: `optimize` one of `-O0`, `-O1` (the default), `-O2`, `-Os`, `-O3`;
`debug` (true) compiles with `-g`; `extra`, more compiler flags (`-Wall`, `-DNAME`).

Licences: the compiler GPL-3.0-or-later, the binutils GPL-2.0-or-later, gcc's freestanding headers and helpers with the GCC Runtime
Library Exception, Silinx's runtime MIT (a program built with it may be under any licence), picolibc BSD-style (its
`COPYING.picolibc`), the package's JavaScript AGPL-3.0-only (`LICENSE`); the devices' database the tools read (`dist/xc16/bin/c30_device.info`) is Microchip's file from
the same GPL source archive, trimmed to the package's devices (#7811: 19.6 KB of its 12.9 MB, a build of a small program
ten times faster), with no licence of its own: it goes with the archive's terms, as the tools that read it. The
texts and sources are in `dist/LICENSES/` and `dist/LICENSES/SOURCES.md`.
