// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// GNU GCC for the PIC32MX in WebAssembly, the package @silinx/mips-gcc (#11103, packages/silinx-mips-gcc): the version
// Silinx uses, pinned, never shipped nor a dependency: its tarball downloaded from npm's registry by the first build of a
// PIC32's C program, its SHA-512 checked, then kept (the local server's in ~/.silinx/mips-gcc/, server/mips-gcc.js), as
// @silinx/msp430-gcc is (core/msp430-gcc-pin.js). Its JavaScript, the driver, is the package's own source in this
// repository (packages/silinx-mips-gcc/src, the same version's); only its dist/ (the tools, the sysroot) comes from the tarball.

/** The package pinned: its npm name and version, its tarball's URL, SHA-512 (npm's integrity) and SHA-256, its size (MB). */
export const MIPS_GCC = {
  package: '@silinx/mips-gcc', version: '0.1.0', mb: 10,
  url: 'https://registry.npmjs.org/@silinx/mips-gcc/-/mips-gcc-0.1.0.tgz',
  integrity: 'sha512-ZhatNBR8OUnVZUqH3nZWNBYa2yzZMFpPhinem8AU8IIIrqucu08aMW78EXM03haiw02yHS5c3DdNCdbbNoL1fw==',
  sha256: '6639b9a3a8e303edccb6fbe2fc7ca74230361f11af225886e4105e495d4e0c7e',
};
/** What builds a PIC32's program (the console's words): GCC and its version, through the package. */
export const MIPS_GCC_NAME = `Silinx's mipsel-elf-gcc 16.2.0 (GNU GCC in WebAssembly, ${MIPS_GCC.package} ${MIPS_GCC.version})`;
// (followed by the monthly Pins workflow, scripts/check-pins.mjs, #5649: a newer version on npm, the tarball served changed)
const UPDATE = 'MIPS_GCC\'s version, URL, integrity (npm view @silinx/mips-gcc dist.integrity) and SHA-256 after a release of the package, then test/mips-gcc*.test.js and test/pic32-*.test.js';
export const PINNED = [
  { kind: 'npm', name: '@silinx/mips-gcc (a PIC32\'s C program\'s build)', package: MIPS_GCC.package, version: MIPS_GCC.version, update: UPDATE },
  { kind: 'sha256', name: '@silinx/mips-gcc\'s tarball', url: MIPS_GCC.url, sha256: MIPS_GCC.sha256, update: UPDATE },
];
