# @silinx/msp430-gcc

TI's MSP430 toolchain compiled to WebAssembly, for [Silinx](https://gh.ali360.cloudns.ch/pmnmalo/Silinx) (#6648): a TI LaunchPad's C
program built to its `.hex` in the browser or in Node, with no native tool.

- **The compiler** is TI's own: msp430-elf-gcc 9.3.1.11 and binutils 2.34 (MSP430-GCC-OPENSOURCE 9.3.1.2), compiled to
  WebAssembly: cc1, as, ld, ar, objcopy. C and assembly (`.S`, `.s`).
- **Its sysroot** is TI's (newlib with its nano formatted I/O, libgcc, the hardware multiplier's libraries, crt0), with
  **TI's support files 1.212**: `msp430.h`, `devices.csv`, and the headers and linker scripts of the two LaunchPads'
  devices, the MSP-EXP430G2ET's **MSP430G2553** and the MSP-EXP430FR2433's **MSP430FR2433**.
- A program built here is the `.hex` TI's `msp430-elf-gcc -mmcu=<device> -Os` builds, byte for byte, but for LTO
  (WebAssembly has no linker plugin): the package's release checks it against TI's native toolchain.

```js
import fs from 'node:fs';
import { createMsp430Gcc } from '@silinx/msp430-gcc';

const gcc = await createMsp430Gcc({ read: (p) => fs.readFileSync(new URL(`./node_modules/@silinx/msp430-gcc/dist/${p}`, import.meta.url)) });
const r = await gcc.build({
  device: 'msp430g2553',
  files: { 'main.c': '#include <msp430.h>\nint main(void) { WDTCTL = WDTPW | WDTHOLD; P1DIR |= BIT0; for (;;) { P1OUT ^= BIT0; __delay_cycles(100000); } }\n' },
});
console.log(r.ok, r.size, r.log);   // r.hex: its Intel HEX, r.elf: its ELF
```

`read(path)` gives a file of the package's `dist/` (its `manifest.json` lists them), so a page can keep them where it likes.
`build({ files, device, debug, optimize, extra })`: `debug` (true) compiles with `-g` and, as TI's driver, links without
`--gc-sections`.

Licences: the tools GPL-3.0-or-later, libgcc with the GCC Runtime Library Exception, newlib and libgloss their BSD-style
licences, TI's support files BSD-3-Clause, the package's JavaScript AGPL-3.0-only (`LICENSE`); the others' texts and
sources in `dist/LICENSES/` and `dist/LICENSES/SOURCES.md`.
