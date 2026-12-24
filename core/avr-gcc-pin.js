// Silinx - Arduino's AVR toolchain in WebAssembly, the package @silinx/avr-gcc (#5934, packages/silinx-avr-gcc): the version
// Silinx uses, pinned, never shipped nor a dependency (its tools are 11 MB packed): its tarball downloaded from npm's
// registry by the first Compile Firmware of a sketch, its SHA-512 checked, then kept (the local server's in ~/.silinx/avr-gcc/,
// server/avr-gcc.js; the browser's in Cache Storage, web/js/avr-gcc-browser.js), as ngspice's and the open families' nextpnr
// are. Its JavaScript, the driver, is the package's own source in this repository (packages/silinx-avr-gcc/src, the same
// version's); only its dist/ (the tools, the sysroot, the Arduino core) comes from the tarball.

/** The package pinned: its npm name and version, its tarball's URL, SHA-512 (npm's integrity) and SHA-256, its size (MB). */
export const AVR_GCC = {
  package: '@silinx/avr-gcc', version: '0.3.0', mb: 11,
  url: 'https://registry.npmjs.org/@silinx/avr-gcc/-/avr-gcc-0.3.0.tgz',
  integrity: 'sha512-9EtTaWynsA6TKS+fhpig8bFELcA9E/Wu+sq1Cw3urwAKUBo+tHosRZaNyykUyACVM6kNL6Bvh2pqHtuavWxBuw==',
  sha256: '2f00f57f2bb942ffca6942323478ad2176830a2dda07447f38a7bf8ac0946c44',
};
/** What builds a sketch (the console's words): Arduino's avr-gcc and its version, through the package. */
export const AVR_GCC_NAME = `Silinx's avr-gcc 7.3.0 (Arduino's toolchain in WebAssembly, ${AVR_GCC.package} ${AVR_GCC.version})`;
// (followed by the monthly Pins workflow, scripts/check-pins.mjs, #5649: a newer version on npm, the tarball served changed)
const UPDATE = 'AVR_GCC\'s version, URL, integrity (npm view @silinx/avr-gcc dist.integrity) and SHA-256 after a release of the package, then test/avr-gcc*.test.js';
export const PINNED = [
  { kind: 'npm', name: '@silinx/avr-gcc (an Arduino sketch\'s build)', package: AVR_GCC.package, version: AVR_GCC.version, update: UPDATE },
  { kind: 'sha256', name: '@silinx/avr-gcc\'s tarball', url: AVR_GCC.url, sha256: AVR_GCC.sha256, update: UPDATE },
];
