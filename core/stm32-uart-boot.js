// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// An STM32's program loaded through its system bootloader over USART1 (#6647, phase 4): the Blue Pill with no ST-Link,
// a USB-serial adapter on PA9 (TX) and PA10 (RX), its BOOT0 jumper at 1 and its reset pressed. ST's AN3155 protocol,
// 8 data bits with even parity: 0x7F for the bootloader to find the baud rate (ACK 0x79, NACK 0x1F), then each command
// as its byte and its complement; Get (the bootloader's version and commands), Get ID (the part's PID: the DEV_ID
// checked against the project's part), Erase (0x43, the F1's bootloader: the pages the program touches) or Extended
// Erase (0x44, the F4's: its sectors), Write Memory (256 bytes at most, a multiple of 4, its XOR checksum), Read Memory
// (read back and compared), Go (the program started at the flash). Over the transport core/stk500.js's serialTransport
// gives (opened with parity 'even'): { write(bytes), read(n, timeoutMs), drain(), setSignals(), delay(ms) }.
//
//   const t = await serialTransport(port, 115200, { parity: 'even' });
//   const r = await uartBootUpload(t, readElf(bytes), { part: 'stm32f103c8', log, onProgress });
//
// Isomorphic ES module, no DOM.

export const ACK = 0x79, NACK = 0x1f, INIT = 0x7f;
export const BOOT = { GET: 0x00, GET_ID: 0x02, READ: 0x11, GO: 0x21, WRITE: 0x31, ERASE: 0x43, EXT_ERASE: 0x44 };
/** The parts' PIDs (Get ID's, their DEV_ID), their erase units: the F1's 1 KB pages, the F4's sectors (in KB). */
export const BOOT_PARTS = {
  stm32f103c8: { name: 'STM32F103C8', pid: 0x410, flash: 64 * 1024, page: 1024 },
  stm32f401re: { name: 'STM32F401RE', pid: 0x433, flash: 512 * 1024, sectors: [16, 16, 16, 16, 64, 128, 128, 128] },
  stm32f411ce: { name: 'STM32F411CE', pid: 0x431, flash: 512 * 1024, sectors: [16, 16, 16, 16, 64, 128, 128, 128] },
  stm32f446re: { name: 'STM32F446RE', pid: 0x421, flash: 512 * 1024, sectors: [16, 16, 16, 16, 64, 128, 128, 128] },
};
const FLASH_BASE = 0x08000000, TIMEOUT = 1000, ERASE_TIMEOUT = 30000, INIT_TRIES = 5, CHUNK = 256;

const hex = (v, n = 8) => `0x${(v >>> 0).toString(16).toUpperCase().padStart(n, '0')}`;
const xor = bytes => bytes.reduce((a, b) => a ^ b, 0);
/** An address's four bytes, most significant first, and their checksum. */
export const addressBytes = a => { const b = [(a >>> 24) & 0xff, (a >>> 16) & 0xff, (a >>> 8) & 0xff, a & 0xff]; return [...b, xor(b)]; };

/** The answer byte read: ACK, or why not (`what`: the step). */
async function ack(t, what, ms = TIMEOUT) {
  let b;
  try { [b] = await t.read(1, ms); } catch { throw new Error(`${what}: the bootloader did not answer`); }
  if (b === NACK) throw new Error(`${what}: the bootloader refused it (NACK)`);
  if (b !== ACK) throw new Error(`${what}: the bootloader answered ${hex(b, 2)}, not ACK (0x79)`);
}

/** A command (its byte and complement) sent and acknowledged. */
async function command(t, cmd, what) {
  await t.write([cmd, cmd ^ 0xff]);
  await ack(t, what);
}

/** The bootloader found: 0x7F until it answers ACK (or NACK: already found, at an earlier try); the tries. */
async function init(t) {
  for (let i = 1; ; i++) {
    t.drain?.();
    await t.write([INIT]);
    let b = null;
    try { [b] = await t.read(1, 200); } catch { /* (no answer yet) */ }
    if (b === ACK || (b === NACK && i > 1)) return i;
    if (i >= INIT_TRIES) {
      throw new Error(`no STM32 bootloader answered after ${INIT_TRIES} tries: is the adapter on PA9 and PA10, the board's BOOT0 at 1 and its reset pressed? (8 data bits, even parity)`);
    }
    await t.delay(50);
  }
}

/** Get: { version (its major in the high nibble), commands }. */
async function get(t) {
  await command(t, BOOT.GET, 'Get');
  const [n] = await t.read(1, TIMEOUT);
  const bytes = await t.read(n + 1, TIMEOUT);
  await ack(t, 'Get');
  return { version: bytes[0], commands: bytes.slice(1) };
}

async function getId(t) {
  await command(t, BOOT.GET_ID, 'Get ID');
  const [n] = await t.read(1, TIMEOUT);
  const b = await t.read(n + 1, TIMEOUT);
  await ack(t, 'Get ID');
  return (b[0] << 8) | b[1];
}

/** The units (the F1's pages, the F4's sectors: their numbers) the segments touch. */
export function bootUnits(spec, segments) {
  const sizes = spec.page ? Array.from({ length: spec.flash / spec.page }, () => spec.page) : spec.sectors.map(k => k * 1024);
  const out = [];
  for (let i = 0, a = FLASH_BASE; i < sizes.length; a += sizes[i], i++) {
    if (segments.some(s => s.address < a + sizes[i] && s.address + s.bytes.length > a)) out.push(i);
  }
  return out;
}

/** Erase (one byte a page) or Extended Erase (two bytes a page or sector), as the bootloader has it. */
async function erase(t, units, extended) {
  if (extended) {
    await command(t, BOOT.EXT_ERASE, 'Extended Erase');
    const n = units.length - 1, body = [(n >> 8) & 0xff, n & 0xff, ...units.flatMap(u => [(u >> 8) & 0xff, u & 0xff])];
    await t.write([...body, xor(body)]);
  } else {
    await command(t, BOOT.ERASE, 'Erase');
    const body = [units.length - 1, ...units];
    await t.write([...body, xor(body)]);
  }
  await ack(t, `erasing ${units.length} ${extended ? 'sector' : 'page'}${units.length > 1 ? 's' : ''}`, ERASE_TIMEOUT);
}

async function writeBlock(t, address, data) {
  await command(t, BOOT.WRITE, `Write Memory at ${hex(address)}`);
  await t.write(addressBytes(address));
  await ack(t, `the address ${hex(address)}`);
  const body = [data.length - 1, ...data];
  await t.write([...body, xor(body)]);
  await ack(t, `writing ${data.length} bytes at ${hex(address)}`);
}

async function readBlock(t, address, n) {
  await command(t, BOOT.READ, `Read Memory at ${hex(address)}`);
  await t.write(addressBytes(address));
  await ack(t, `the address ${hex(address)}`);
  await t.write([n - 1, (n - 1) ^ 0xff]);
  await ack(t, `reading ${n} bytes at ${hex(address)}`);
  return t.read(n, TIMEOUT);
}

/** The image's segments in the flash, each padded with 0xFF to a multiple of 4 (Write Memory's), sorted. */
export function bootSegments(image, flash) {
  const out = [];
  for (const s of image.segments || []) {
    if (!s.bytes.length) continue;
    const address = s.address < flash ? FLASH_BASE + s.address : s.address;
    if (address < FLASH_BASE || address + s.bytes.length > FLASH_BASE + flash) throw new Error(`the program's segment at ${hex(s.address)} (${s.bytes.length} bytes) is not in the part's flash (${hex(FLASH_BASE)}, ${flash / 1024} KB)`);
    const bytes = new Uint8Array(Math.ceil(s.bytes.length / 4) * 4).fill(0xff);
    bytes.set(s.bytes);
    out.push({ address, bytes });
  }
  if (!out.length) throw new Error('the program has nothing to write into the flash');
  return out.sort((a, b) => a.address - b.address);
}

/**
 * `image` ({ segments }: image.js's) loaded into the flash of `part` ('stm32f103c8', 'stm32f401re', 'stm32f411ce', 'stm32f446re') through its
 * bootloader on the transport `t`: { bytes, units, version, tries }. log(line), onProgress({ phase, done, total }).
 */
export async function uartBootUpload(t, image, { part, log = () => {}, onProgress = () => {} } = {}) {
  const spec = BOOT_PARTS[part];
  if (!spec) throw new Error(`no STM32 bootloader for the part ${part}`);
  const segments = bootSegments(image, spec.flash);
  const tries = await init(t);
  const { version, commands } = await get(t);
  const pid = await getId(t);
  log(`the STM32 bootloader ${version >> 4}.${version & 15} answered (PID 0x${pid.toString(16)})`);
  if (pid !== spec.pid) throw new Error(`the board's part has the PID 0x${pid.toString(16)}, not the project's ${spec.name}'s (0x${spec.pid.toString(16)})`);
  const extended = commands.includes(BOOT.EXT_ERASE);
  if (!extended && !commands.includes(BOOT.ERASE)) throw new Error('the bootloader has no Erase command');
  const units = bootUnits(spec, segments);
  await erase(t, units, extended);
  onProgress({ phase: 'erase', done: units.length, total: units.length });
  const total = segments.reduce((n, s) => n + s.bytes.length, 0);
  let done = 0;
  for (const s of segments) {
    for (let off = 0; off < s.bytes.length; off += CHUNK) {
      const data = s.bytes.subarray(off, off + CHUNK);
      await writeBlock(t, s.address + off, data);
      onProgress({ phase: 'write', done: (done += data.length), total });
    }
  }
  done = 0;
  for (const s of segments) {
    for (let off = 0; off < s.bytes.length; off += CHUNK) {
      const want = s.bytes.subarray(off, off + CHUNK), got = await readBlock(t, s.address + off, want.length);
      const at = want.findIndex((b, i) => got[i] !== b);
      if (at >= 0) throw new Error(`verify failed at ${hex(s.address + off + at)}: ${hex(got[at], 2)} read, ${hex(want[at], 2)} written`);
      onProgress({ phase: 'verify', done: (done += want.length), total });
    }
  }
  await command(t, BOOT.GO, 'Go');
  await t.write(addressBytes(FLASH_BASE));
  await ack(t, `Go to ${hex(FLASH_BASE)}`);
  const bytes = image.segments.reduce((n, s) => n + s.bytes.length, 0);
  log(`${bytes} bytes loaded and verified (${units.length} ${extended ? 'sector' : 'page'}${units.length > 1 ? 's' : ''} erased), the program started: set BOOT0 back to 0 for it to start at the next reset`);
  return { bytes, units: units.length, version, tries };
}
