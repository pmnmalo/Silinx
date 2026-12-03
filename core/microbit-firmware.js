// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The micro:bit node's firmware (#6646's phase 4): MicroPython for the micro:bit v2, the micro:bit Foundation's
// micropython-microbit-v2 release (its .hex: MicroPython and CODAL, MIT; Nordic's SoftDevice and MBR in it, under Nordic's
// 5-Clause licence: for its nRF52833 alone). Silinx does not ship it: the local server downloads it once from its pinned
// address, checks its SHA-256, keeps it (server/microbit-firmware.js) and serves it to the page
// (/vendor/microbit/<file>). A node's Build writes its program and its folder's files into its file system
// (core/microbit-hex.js): the .hex its USB drive takes.
//
// Isomorphic ES module, no DOM, no imports.

/** The firmware: { file (as served), url, sha256 (of what is downloaded), version, what, licence }. */
export const MICROBIT_FIRMWARE = {
  file: 'micropython-microbit-v2.1.2.hex', version: 'v2.1.2',
  url: 'https://github.com/microbit-foundation/micropython-microbit-v2/releases/download/v2.1.2/micropython-microbit-v2.1.2.hex',
  sha256: '66fae07b71777e9e3a6b5122a27930b24cc0be5002ab9a67e92494c54a1645ef',
  what: 'MicroPython v2.1.2 for the micro:bit v2 (MicroPython v1.18 on CODAL)',
  licence: 'MIT (MicroPython, CODAL), with Nordic Semiconductor\'s 5-Clause licence (its SoftDevice and MBR, for its nRF52833 alone)',
};

/** Its file system's size in bytes (its flash-regions table's: 0x6D000 to 0x73000, less MicroPython's persistent page),
 *  the memory report's (core/mcu-memory.js). */
export const MICROBIT_FS_BYTES = 20 * 1024;

// The download, followed by the monthly Pins workflow (scripts/check-pins.mjs, #5649): its release's tag against the
// repository's latest, its file's SHA-256 against the file served (a new release: its file, url, version and SHA-256 above,
// then the micro:bit's .hex tests, test/microbit-hex.test.js)
const UPDATE = 'a newer release: its file, url, version and SHA-256 above, then test/microbit-hex.test.js and test/mcp-microbit-hex.test.js';
export const PINNED = [
  { kind: 'tag', name: 'the micro:bit node\'s MicroPython', repo: 'microbit-foundation/micropython-microbit-v2', tag: MICROBIT_FIRMWARE.version, update: UPDATE },
  { kind: 'sha256', name: `the micro:bit node's ${MICROBIT_FIRMWARE.what}`, url: MICROBIT_FIRMWARE.url, sha256: MICROBIT_FIRMWARE.sha256, update: UPDATE },
];
