# @silinx/mips-gcc

GCC for the PIC32MX compiled to WebAssembly, for [Silinx](https://github.com/pmnmalo/Silinx) (#11103): a C program of the
**PIC32MX360F512L** (the Explorer 16/32's) built to its `.hex` in the browser or in Node, with no native tool.

- **The compiler** is the GNU Project's: GCC 16.2.0 and binutils 2.45 with no change, compiled to WebAssembly: cc1, as, ld,
  ar, objcopy. C and assembly (`.S`, `.s`).
- **The chip's part** is Silinx's own, written from its public data sheet: `<xc.h>` (the registers with their CLR, SET and
  INV ones, their bit fields), `<sys/attribs.h>` (`__ISR`), the linker script, the start-up code. No file of Microchip's
  compiler is in it.
- **The C library** is picolibc 1.8.12: `printf` writes on UART2 (UART1 with `__XC_UART = 1`) once the program has turned it
  on. libgcc does the floating-point arithmetic, which this chip has no unit for.
- **`#pragma config`** is read by the build itself, a setting or a value the chip does not have an error at its file and line;
  so are two interrupt handlers of one vector.
- A program built here is the `.hex` the same GCC and binutils build natively, byte for byte: the package's release checks it.

```js
import fs from 'node:fs';
import { createMipsGcc } from '@silinx/mips-gcc';

const gcc = await createMipsGcc({ read: (p) => fs.readFileSync(new URL(`./node_modules/@silinx/mips-gcc/dist/${p}`, import.meta.url)) });
const r = await gcc.build({
  files: { 'main.c': '#include <xc.h>\n#pragma config FNOSC = FRC, FWDTEN = OFF\nint main(void) { TRISACLR = 1; for (;;) LATAINV = 1; }\n' },
  extra: ['-Wall'],
});
console.log(r.ok, r.size, r.log);   // r.hex: its Intel HEX, r.elf: its ELF, r.config: its configuration words
```

`read(path)` gives a file of the package's `dist/` (its `manifest.json` lists them), so a page can keep them where it likes.
`build({ files, device, debug, optimize, extra })`: `debug` (true) compiles with `-g`, `optimize` is `-Os`.

Licences: the tools GPL-3.0-or-later (GMP 6.3.0, MPFR 4.2.2 and MPC 1.4.1 in the compiler LGPL-3.0-or-later), libgcc with
the GCC Runtime Library Exception, picolibc its BSD-style licences, the chip's part MIT, the package's JavaScript
AGPL-3.0-only (`LICENSE`); the others' texts and sources in `dist/LICENSES/` and `dist/LICENSES/SOURCES.md`.
