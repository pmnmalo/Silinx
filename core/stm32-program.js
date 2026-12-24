// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// An STM32 board's program written into its flash by an ST-Link (#6647, phase 4; the probe's protocol: core/stlink.js).
// As ST's programmers and OpenOCD do it, over SWD: the core halted as it leaves a reset (DHCSR's C_HALT, DEMCR's
// VC_CORERESET, AIRCR's SYSRESETREQ), the part identified (DBGMCU_IDCODE's DEV_ID against the board's part, its flash's
// size from F_SIZE), the flash unlocked (KEYR's two keys), the pages (the F1's FPEC, PM0075) or the sectors (the F4's,
// RM0368 3.5) the program's segments fall in erased, the segments programmed (the F1's by halfwords, the F4's by words,
// PSIZE x32), read back and compared, the flash locked again, and the part reset to run its program.
//
//   const link = await openStLink(usb);
//   const r = await programStm32(link, readElf(bytes), { part: 'stm32f401re', log, onProgress });
//
// Isomorphic ES module, no DOM.
import { stm32Part } from './stm32-parts.js';

const DHCSR = 0xe000edf0, DEMCR = 0xe000edfc, AIRCR = 0xe000ed0c, DBGMCU_IDCODE = 0xe0042000;
const FLASH_BASE = 0x08000000;

/** The families' flash interfaces: their registers, their CR's and SR's bits, how they erase and program. */
const FLASH = {
  f1: {
    base: 0x40022000, fSize: 0x1ffff7e0, lock: 0x80, busy: 0x01, errors: { 0x04: 'PGERR: a halfword not erased', 0x10: 'WRPRTERR: write-protected (the option bytes)' },
    clear: 0x34, width: 16, page: 1024, pg: 0x01, erase: 0x02, strt: 0x40,
  },
  f4: {
    base: 0x40023c00, fSize: 0x1fff7a22, lock: 0x80000000, busy: 0x10000,
    errors: { 0x02: 'OPERR', 0x10: 'WRPERR: write-protected (the option bytes)', 0x20: 'PGAERR: misaligned', 0x40: 'PGPERR: the wrong width', 0x80: 'PGSERR: a sequence error' },
    clear: 0xf3, width: 32, pg: 0x01 | (2 << 8), erase: 0x02 | (2 << 8), strt: 0x10000,
    sectors: [16, 16, 16, 16, 64, 128, 128, 128, 128, 128, 128, 128].map(k => k * 1024),
  },
};
const KEYR = 0x04, SR = 0x0c, CR = 0x10, AR = 0x14;
const KEY1 = 0x45670123, KEY2 = 0xcdef89ab;

/** The parts' DBGMCU_IDCODE DEV_ID, and the other parts a board may have (named when found instead). */
const DEV_IDS = { stm32f103c8: 0x410, stm32f401re: 0x433, stm32f411ce: 0x431, stm32f446re: 0x421 };
const OTHER_DEV = {
  0x410: 'an STM32F10x medium-density', 0x412: 'an STM32F10x low-density', 0x414: 'an STM32F10x high-density', 0x418: 'an STM32F105/107',
  0x430: 'an STM32F10x XL-density', 0x413: 'an STM32F405/407', 0x419: 'an STM32F42x/43x', 0x423: 'an STM32F401xB/C', 0x431: 'an STM32F411', 0x433: 'an STM32F401xD/E',
};

const fail = msg => { throw new Error(msg); };
const hex = v => `0x${(v >>> 0).toString(16).toUpperCase().padStart(8, '0')}`;
const KB = n => `${n / 1024} KB`;

/** The image's segments as the flash's: their addresses (the flash aliased at 0 taken as at 0x08000000), refused when
 *  one is outside the flash (`size` bytes). */
export function flashSegments(image, size) {
  const out = [];
  for (const s of image.segments || []) {
    if (!s.bytes.length) continue;
    const address = s.address < size ? FLASH_BASE + s.address : s.address;
    if (address < FLASH_BASE || address + s.bytes.length > FLASH_BASE + size) fail(`the program's segment at ${hex(s.address)} (${s.bytes.length} bytes) is not in the part's flash (${hex(FLASH_BASE)}, ${KB(size)})`);
    out.push({ address, bytes: s.bytes });
  }
  if (!out.length) fail('the program has nothing to write into the flash');
  return out.sort((a, b) => a.address - b.address);
}

/** The erase units (the F1's pages, the F4's sectors: { index, address, size }) the segments touch. */
export function eraseUnits(family, segments, size) {
  const f = FLASH[family], units = [];
  if (f.page) for (let a = 0; a < size; a += f.page) units.push({ index: a / f.page, address: FLASH_BASE + a, size: f.page });
  else for (let i = 0, a = 0; i < f.sectors.length && a < size; a += f.sectors[i], i++) units.push({ index: i, address: FLASH_BASE + a, size: f.sectors[i] });
  return units.filter(u => segments.some(s => s.address < u.address + u.size && s.address + s.bytes.length > u.address));
}

/** `bytes` padded with 0xFF to a multiple of `n`. */
function padded(bytes, n) {
  if (bytes.length % n === 0) return bytes;
  const b = new Uint8Array(bytes.length + n - (bytes.length % n)).fill(0xff);
  b.set(bytes);
  return b;
}

/** The flash's SR polled until it is not busy, its errors said (`what`: the operation). */
async function waitFlash(link, f, what, tries = 2000) {
  for (let i = 0; i < tries; i++) {
    const sr = await link.readReg(f.base + SR);
    if (sr & f.busy) continue;
    const errs = Object.entries(f.errors).filter(([bit]) => sr & Number(bit)).map(([, name]) => name);
    if (errs.length) { await link.writeReg(f.base + SR, f.clear); fail(`${what} failed: ${errs.join(', ')}`); }
    return;
  }
  fail(`${what}: the flash stayed busy`);
}

/** The core halted as it leaves a reset (its program not run before it is replaced). */
export async function haltAtReset(link, tries = 100) {
  await link.writeReg(DHCSR, 0xa05f0003);
  await link.writeReg(DEMCR, (await link.readReg(DEMCR)) | 1);
  await link.writeReg(AIRCR, 0x05fa0004);
  for (let i = 0; i < tries; i++) if ((await link.readReg(DHCSR)) & (1 << 17)) return;
  fail('the core did not halt after its reset (DHCSR\'s S_HALT): is its NRST held, or the part read-protected?');
}

/** The part reset to run its program, the probe's debug session left. */
export async function runAfterReset(link) {
  await link.writeReg(DEMCR, (await link.readReg(DEMCR)) & ~1);
  await link.writeReg(DHCSR, 0xa05f0000);
  await link.writeReg(AIRCR, 0x05fa0004);
  await link.exitDebug();
}

/** The part checked against the board's: { devId, rev, flash (bytes, F_SIZE's) }. */
async function identify(link, partId) {
  const part = stm32Part(partId) || fail(`no STM32 part ${partId}`);
  const id = await link.readReg(DBGMCU_IDCODE), devId = id & 0xfff, rev = id >>> 16;
  if (devId !== DEV_IDS[partId]) fail(`the board's part is ${OTHER_DEV[devId] || `unknown (DEV_ID 0x${devId.toString(16)})`}, not the project's ${part.name} (DEV_ID 0x${DEV_IDS[partId].toString(16)})`);
  const fs = FLASH[part.family].fSize, word = await link.readReg(fs & ~3);
  const kb = (word >>> ((fs & 3) * 8)) & 0xffff;
  return { part, devId, rev, flash: kb ? kb * 1024 : part.flash };
}

async function unlock(link, f) {
  if (!((await link.readReg(f.base + CR)) & f.lock)) return;
  await link.writeReg(f.base + KEYR, KEY1);
  await link.writeReg(f.base + KEYR, KEY2);
  if ((await link.readReg(f.base + CR)) & f.lock) fail('the flash stayed locked after its keys (FLASH->KEYR): reset the board and try again');
}

async function erase(link, family, units, onProgress) {
  const f = FLASH[family];
  for (const [i, u] of units.entries()) {
    if (family === 'f1') { await link.writeReg(f.base + CR, f.erase); await link.writeReg(f.base + AR, u.address); await link.writeReg(f.base + CR, f.erase | f.strt); }
    else { const cr = f.erase | (u.index << 3); await link.writeReg(f.base + CR, cr); await link.writeReg(f.base + CR, cr | f.strt); }
    await waitFlash(link, f, `erasing ${family === 'f1' ? 'page' : 'sector'} ${u.index} (${hex(u.address)})`);
    onProgress({ phase: 'erase', done: i + 1, total: units.length });
  }
}

async function program(link, family, segments, onProgress) {
  const f = FLASH[family], total = segments.reduce((n, s) => n + s.bytes.length, 0), step = 1024;
  let done = 0;
  await link.writeReg(f.base + CR, f.pg);
  for (const s of segments) {
    const bytes = padded(s.bytes, f.width / 8);
    for (let off = 0; off < bytes.length; off += step) {
      await link.writeMem(s.address + off, bytes.subarray(off, off + step), f.width);
      await waitFlash(link, f, `programming ${hex(s.address + off)}`);
      done = Math.min(total, done + step);
      onProgress({ phase: 'program', done, total });
    }
  }
  await link.writeReg(f.base + CR, 0);
}

async function verify(link, segments, onProgress) {
  const total = segments.reduce((n, s) => n + s.bytes.length, 0);
  let done = 0;
  for (const s of segments) {
    const got = await link.readMem(s.address, padded(s.bytes, 4).length, 32);
    const i = s.bytes.findIndex((b, k) => got[k] !== b);
    if (i >= 0) fail(`verify failed at ${hex(s.address + i)}: 0x${got[i].toString(16).padStart(2, '0')} read, 0x${s.bytes[i].toString(16).padStart(2, '0')} written`);
    done += s.bytes.length;
    onProgress({ phase: 'verify', done, total });
  }
}

/**
 * `image` ({ segments: [{ address, bytes }] }: image.js's) written into the flash of the board's part (`part`:
 * 'stm32f103c8', 'stm32f401re', 'stm32f411ce', 'stm32f446re') through an open probe (core/stlink.js openStLink): { bytes, units, part, devId, rev,
 * flash }. log(line): what it found and did; onProgress({ phase, done, total }).
 */
export async function programStm32(link, image, { part, log = () => {}, onProgress = () => {} } = {}) {
  const v = link.version;
  if (v) log(`${link.name} (firmware V${v.stlink}J${v.jtag})`);
  const volts = await link.voltage();
  if (volts < 1.6) log(`warning: the target's voltage reads ${volts.toFixed(2)} V: is the board powered?`);
  const dp = await link.enterSwd();
  await haltAtReset(link);
  const id = await identify(link, part);
  const family = id.part.family, f = FLASH[family];
  log(`${id.part.name} found (DP IDCODE ${hex(dp)}, DEV_ID 0x${id.devId.toString(16)}, revision 0x${id.rev.toString(16)}), ${KB(id.flash)} of flash`);
  const segments = flashSegments(image, Math.max(id.flash, id.part.flash));
  const units = eraseUnits(family, segments, id.flash);
  if (family === 'f1' && link.need16) link.need16();
  await unlock(link, f);
  await link.writeReg(f.base + SR, f.clear);
  try {
    await erase(link, family, units, onProgress);
    await program(link, family, segments, onProgress);
  } finally {
    await link.writeReg(f.base + CR, f.lock);
  }
  await verify(link, segments, onProgress);
  const bytes = segments.reduce((n, s) => n + s.bytes.length, 0);
  log(`${bytes} bytes programmed and verified (${units.length} ${family === 'f1' ? 'page' : 'sector'}${units.length > 1 ? 's' : ''} erased)`);
  await runAfterReset(link);
  return { bytes, units: units.length, part: id.part.name, devId: id.devId, rev: id.rev, flash: id.flash };
}
