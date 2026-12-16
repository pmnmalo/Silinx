// Silinx - the RP2040 node's firmware (#5494, docs/SPECIFICATION.md): MicroPython's own firmware for the Raspberry Pi Pico
// (its .uf2, MIT, micropython.org's), CircuitPython's (#5697: its .uf2, MIT, Adafruit's) and the RP2040's bootrom
// (Raspberry Pi's, revision B1; BSD-3-Clause but its float library, mufplib, Mark Owen's: for the RP2040 alone or under
// GPLv2); the Pico 2's MicroPython (#7038: its RPI_PICO2 .uf2, MIT, micropython.org's, run on silinx-cortexm's RP2350,
// whose boot ROM is emulated: none to download). Not in the release's zip: the local server downloads each once from
// its pinned address, checks its SHA-256, keeps it (server/rp2040-firmware.js) and serves it to the page
// (/vendor/rp2040/<file>); the browser edition's site publishes them with its assets (#8581:
// assets/vendor/rp2040/<RP2040_FIRMWARE_RELEASE>/, the build's copies of the server's). The bootrom comes as rp2040js's
// copy (a TypeScript array of its 32-bit words).
//
// Isomorphic ES module, no DOM, no imports.

// (the releases pinned: PINNED's tags, and the site's folder of the files, #8581)
const MICROPYTHON_TAG = 'v1.24.1', CIRCUITPYTHON_TAG = '10.3.2';
/** The name of the browser edition's folder of the files (#8581: assets/vendor/rp2040/<it>/): a new release's files a new
 *  folder, which the browser's cache keeps apart. */
export const RP2040_FIRMWARE_RELEASE = `micropython-${MICROPYTHON_TAG}-circuitpython-${CIRCUITPYTHON_TAG}`;
/** Their components' sections of THIRD-PARTY-NOTICES.md (`## <name> <version>`), whose licences' texts the site's
 *  NOTICE.txt beside them holds (#8581). */
export const RP2040_NOTICE_SECTIONS = [`micropython ${MICROPYTHON_TAG}`, `circuitpython ${CIRCUITPYTHON_TAG}`, 'pico-bootrom-rp2040 b1'];

/** The Pico's Python firmwares (#5697): a node's `runtime`, MicroPython when it has none. */
export const RP2040_RUNTIMES = ['micropython', 'circuitpython'];
export const RUNTIME_NAMES = { micropython: 'MicroPython', circuitpython: 'CircuitPython' };

/** The files: { file (as served), url, sha256 (of what is downloaded), what, licence, runtime (a firmware's: one of
 *  RP2040_RUNTIMES), words (a TypeScript Uint32Array to read into bytes), bootOut (CircuitPython's boot_out.txt's first
 *  lines on rp2040js: its version, its board, the UID rp2040js's flash gives) }. */
export const RP2040_FILES = [
  { file: 'micropython-rpi-pico-v1.24.1.uf2', url: 'https://micropython.org/resources/firmware/RPI_PICO-20241129-v1.24.1.uf2', runtime: 'micropython',
    sha256: 'a41b7dbadfe4f399a10bd344002b365427ad033de993cf372c29c884b33a4cdf', what: 'MicroPython v1.24.1 for the Raspberry Pi Pico', licence: 'MIT (MicroPython, with the Pico SDK\'s BSD-3-Clause and TinyUSB\'s MIT)' },
  { file: 'circuitpython-rpi-pico-v10.3.2.uf2', url: 'https://downloads.circuitpython.org/bin/raspberry_pi_pico/en_US/adafruit-circuitpython-raspberry_pi_pico-en_US-10.3.2.uf2', runtime: 'circuitpython',
    sha256: 'e62df4b66a4f2f68c5920dbca151e1a2caccb66bd1de7545e8d3fe19cfc7b913', what: 'CircuitPython 10.3.2 for the Raspberry Pi Pico', licence: 'MIT (CircuitPython, Adafruit\'s, with MicroPython\'s MIT, the Pico SDK\'s BSD-3-Clause and TinyUSB\'s MIT)',
    bootOut: 'Adafruit CircuitPython 10.3.2 on 2026-11-11; Raspberry Pi Pico with rp2040\r\nBoard ID:raspberry_pi_pico\r\nUID:0000000000000000\r\n' },
  { file: 'rp2040-bootrom-b1.bin', url: 'https://raw.githubusercontent.com/wokwi/rp2040js/f9becba867f6d7afbf99551270cc9a2e841742eb/demo/bootrom.ts',
    sha256: '99f8a1f813ce3aa9415884de3fb6c5b962d3c6fa0394b05413ad3c7b3c39ec62', what: 'the RP2040\'s bootrom, revision B1 (Raspberry Pi\'s pico-bootrom)', licence: 'BSD-3-Clause; its mufplib for the RP2040 alone or GPL-2.0', words: true },
];

/** The Pico 2's (#7038): MicroPython's and CircuitPython's own firmware for the RP2350's Arm cores (each a node's
 *  `runtime`'s, as the Pico's). */
export const RP2350_FILES = [
  { file: 'micropython-rpi-pico2-v1.24.1.uf2', url: 'https://micropython.org/resources/firmware/RPI_PICO2-20241129-v1.24.1.uf2', runtime: 'micropython',
    sha256: '74c701cf706f5690e9d0ea94c49e124207f7a96faab39d72527bfc4625914f8f', what: 'MicroPython v1.24.1 for the Raspberry Pi Pico 2', licence: 'MIT (MicroPython, with the Pico SDK\'s BSD-3-Clause and TinyUSB\'s MIT)' },
  { file: 'circuitpython-rpi-pico2-v10.3.2.uf2', url: 'https://downloads.circuitpython.org/bin/raspberry_pi_pico2/en_US/adafruit-circuitpython-raspberry_pi_pico2-en_US-10.3.2.uf2', runtime: 'circuitpython',
    sha256: '9d3372b23115977950769363390f2f97dac8b8cc3eb6853be47d5911c988e875', what: 'CircuitPython 10.3.2 for the Raspberry Pi Pico 2', licence: 'MIT (CircuitPython, Adafruit\'s, with MicroPython\'s MIT, the Pico SDK\'s BSD-3-Clause and TinyUSB\'s MIT)',
    bootOut: 'Adafruit CircuitPython 10.3.2 on 2026-11-11; Raspberry Pi Pico 2 with rp2350a\r\nBoard ID:raspberry_pi_pico2\r\nUID:0000235000000001\r\n' },
];

/** The Pico 2's firmware file of a runtime (one of RP2040_RUNTIMES, MicroPython's when none); throws for another. */
export function rp2350File(runtime = 'micropython') {
  const f = RP2350_FILES.find(x => x.runtime === (runtime || 'micropython'));
  if (!f) throw new Error(`no Pico 2 firmware '${runtime}' (${RP2040_RUNTIMES.join(', ')})`);
  return f;
}

/** The file `file` of RP2040_FILES or RP2350_FILES, or null. */
export const rp2040File = file => RP2040_FILES.find(f => f.file === file) || RP2350_FILES.find(f => f.file === file) || null;

/** A runtime's files (one of RP2040_RUNTIMES, MicroPython's when none): { uf2, bootrom } (RP2040_FILES' entries); throws
 *  for another. */
export function runtimeFiles(runtime = 'micropython') {
  const uf2 = RP2040_FILES.find(f => f.runtime === (runtime || 'micropython'));
  if (!uf2) throw new Error(`no RP2040 firmware '${runtime}' (${RP2040_RUNTIMES.join(', ')})`);
  return { uf2, bootrom: RP2040_FILES.find(f => f.words) };
}

// The downloads, followed by the monthly Pins workflow (scripts/check-pins.mjs, #5649): each file's SHA-256 against the
// file served (a new release is a new address: its version, its address and SHA-256 above, and CircuitPython's bootOut
// read from a run: test/system-sim-circuitpython.test.js says it when it is not the firmware's)
const UPDATE = 'a newer release: its tag (MICROPYTHON_TAG, CIRCUITPYTHON_TAG), its file, url and SHA-256 above (CircuitPython\'s bootOut too), then the RP2040 node\'s tests (test/system-sim-rp2040.test.js, test/system-sim-circuitpython.test.js)';
export const PINNED = [
  { kind: 'tag', name: 'the RP2040 node\'s MicroPython', repo: 'micropython/micropython', tag: MICROPYTHON_TAG, update: UPDATE },
  { kind: 'tag', name: 'the RP2040 node\'s CircuitPython', repo: 'adafruit/circuitpython', tag: CIRCUITPYTHON_TAG, update: UPDATE },
  ...RP2040_FILES.map(f => ({ kind: 'sha256', name: `the RP2040 node's ${f.what}`, url: f.url, sha256: f.sha256, update: UPDATE })),
  ...RP2350_FILES.map(f => ({ kind: 'sha256', name: `the Pico 2's ${f.what}`, url: f.url, sha256: f.sha256,
    update: 'a newer release: its file, url and SHA-256 above (CircuitPython\'s bootOut too), then the RP2350\'s tests (test/rp2350-micropython.test.js, test/system-sim-rp2350-emu.test.js)' })),
];

/** The NOTICE.txt the browser edition's site publishes beside the files `files` (#8581): each one, where it comes from,
 *  its licence; the bootrom's mufplib's source; then `licences` (RP2040_NOTICE_SECTIONS' texts). */
export function rp2040Notice(files = [...RP2040_FILES, ...RP2350_FILES], licences = '') {
  return ['The files of this folder run a Raspberry Pi Pico and a Pico 2 on Silinx\'s bench (rp2040js, silinx-cortexm), as their',
    'authors publish them; their licences\' texts follow.', '',
    ...files.flatMap(f => [`${f.file}: ${f.what}, from ${f.url}${f.words ? ' (its 32-bit words as bytes, little-endian)' : ''}.`, `  Licence: ${f.licence}.`]),
    '', 'The bootrom\'s float library, mufplib (Mark Owen\'s), is distributed under the GPL-2.0 its author also gives it; its source:',
    'https://github.com/raspberrypi/pico-bootrom-rp2040/tree/b1/bootrom (mufplib.S, mufplib-double.S).', '', licences].join('\n');
}

/** A TypeScript array of 32-bit words (`new Uint32Array([0x…, …])`) as its bytes (little-endian), or null. */
export function wordsBytes(text) {
  const body = /new Uint32Array\(\[([\s\S]*?)\]\)/.exec(String(text))?.[1];
  if (!body) return null;
  const words = [...body.matchAll(/0x[0-9a-f]+/gi)].map(m => parseInt(m[0], 16));
  return new Uint8Array(Uint32Array.from(words).buffer);
}
