// Silinx - Microchip's XC16 in WebAssembly, the package @silinx/xc16 (#7812, packages/silinx-xc16): the version Silinx uses
// to build a PIC24's or a dsPIC33's C (#7813, #11044), pinned, never shipped nor a dependency (its tools are 4 MB packed): its tarball
// downloaded from npm's registry by the first build, its SHA-512 checked, then kept (the local server's in
// ~/.silinx/xc16/, server/xc16-open.js; the browser's in Cache Storage, web/js/xc16-worker.js), as @silinx/avr-gcc's
// (core/avr-gcc-pin.js). Its JavaScript, the driver, is the package's own source in this repository
// (packages/silinx-xc16/src, the same version's); only its dist/ (the tools, the device's database, the runtime, picolibc)
// comes from the tarball.

/** The package pinned: its npm name and version, its tarball's URL, SHA-512 (npm's integrity) and SHA-256, its size (MB). */
export const XC16_OPEN = {
  package: '@silinx/xc16', version: '0.3.0', mb: 4,
  url: 'https://registry.npmjs.org/@silinx/xc16/-/xc16-0.3.0.tgz',
  integrity: 'sha512-8W2CTgpZu6uRxIDYt8RbzLlLPRnSchoCO/9P8K5g0pCICUzzL2XByWfyDhiNy3X04/59ClMvEsp2e4gRinhdDQ==',
  sha256: '436f8faf4fa715c53bade864bc76c87ca82fcf4a35aa83c401a26cc94255e0d7',
};
/** What builds a PIC24's or a dsPIC33's C (the console's words): XC16 and its version, through the package. */
export const XC16_OPEN_NAME = `Silinx's XC16 v2.10 (Microchip's XC16 in WebAssembly, ${XC16_OPEN.package} ${XC16_OPEN.version})`;
// (followed by the monthly Pins workflow, scripts/check-pins.mjs, #5649: a newer version on npm, the tarball served changed)
const UPDATE = 'XC16_OPEN\'s version, URL, integrity (npm view @silinx/xc16 dist.integrity) and SHA-256 after a release of the package, then test/xc16-open*.test.js';
export const PINNED = [
  { kind: 'npm', name: '@silinx/xc16 (a PIC24\'s and a dsPIC33\'s C)', package: XC16_OPEN.package, version: XC16_OPEN.version, update: UPDATE },
  { kind: 'sha256', name: '@silinx/xc16\'s tarball', url: XC16_OPEN.url, sha256: XC16_OPEN.sha256, update: UPDATE },
];
