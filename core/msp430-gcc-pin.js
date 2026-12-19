// Silinx - TI's MSP430 toolchain in WebAssembly, the package @silinx/msp430-gcc (#6648, packages/silinx-msp430-gcc): the
// version Silinx uses, pinned, never shipped nor a dependency: its tarball downloaded from npm's registry by the first
// build of a LaunchPad's C program, its SHA-512 checked, then kept (the local server's in ~/.silinx/msp430-gcc/,
// server/msp430-gcc.js), as @silinx/avr-gcc is (core/avr-gcc-pin.js). Its JavaScript, the driver, is the package's own
// source in this repository (packages/silinx-msp430-gcc/src, the same version's); only its dist/ (the tools, the sysroot,
// TI's support files) comes from the tarball.

/** The package pinned: its npm name and version, its tarball's URL, SHA-512 (npm's integrity) and SHA-256, its size (MB). */
export const MSP430_GCC = {
  package: '@silinx/msp430-gcc', version: '0.2.1', mb: 7,
  url: 'https://registry.npmjs.org/@silinx/msp430-gcc/-/msp430-gcc-0.2.1.tgz',
  integrity: 'sha512-R7OF+fUuOSTOi6KtG3nnazcVZxqWTNR+mrGifim8r8fK19efYqLGd9yOQQTwv105YVHhdXzi0BNvmihQlVxf3g==',
  sha256: 'd76ff1860673e72b7b30d0f9a34f9cb2d8851a263591a8a7982bf69a4994f15f',
};
/** What builds a LaunchPad's program (the console's words): TI's msp430-elf-gcc and its version, through the package. */
export const MSP430_GCC_NAME = `Silinx's msp430-elf-gcc 9.3.1 (TI's MSP430 toolchain in WebAssembly, ${MSP430_GCC.package} ${MSP430_GCC.version})`;
// (followed by the monthly Pins workflow, scripts/check-pins.mjs, #5649: a newer version on npm, the tarball served changed)
const UPDATE = 'MSP430_GCC\'s version, URL, integrity (npm view @silinx/msp430-gcc dist.integrity) and SHA-256 after a release of the package, then test/msp430-gcc*.test.js';
export const PINNED = [
  { kind: 'npm', name: '@silinx/msp430-gcc (a LaunchPad\'s C program\'s build)', package: MSP430_GCC.package, version: MSP430_GCC.version, update: UPDATE },
  { kind: 'sha256', name: '@silinx/msp430-gcc\'s tarball', url: MSP430_GCC.url, sha256: MSP430_GCC.sha256, update: UPDATE },
];
