// silinx-pic24 - a PIC32's Intel HEX (#5506): its bytes by physical address (a kseg0 or kseg1 one taken as the physical it
// stands for), in the program flash, the boot flash and, the boot flash's last four words, the configuration words.

import { FLASH_BASE, BOOT_BASE, PIC32MX360F512L } from './device.js';
import { hexBytes } from '../ihex.js';

const h2 = (v) => v.toString(16).toUpperCase().padStart(2, '0');
const hex = (v) => `0x${v.toString(16).toUpperCase().padStart(8, '0')}`;

/** The HEX's contents, for the chip `device`: { flash, boot (their bytes, erased where it has none), config (the
 *  configuration words by name), bytes (how many it sets), warnings }. Throws on a malformed record. */
export function parseHex(text, device = PIC32MX360F512L) {
  const flash = new Uint8Array(device.flashBytes).fill(0xff), boot = new Uint8Array(device.bootBytes).fill(0xff);
  const warnings = [], set = new Set();
  let outside = 0;
  for (const [address, b] of hexBytes(text)) {
    const a = address >= 0x80000000 && address < 0xc0000000 ? address % 0x20000000 : address;
    if (a >= FLASH_BASE && a < FLASH_BASE + flash.length) flash[a - FLASH_BASE] = b;
    else if (a >= BOOT_BASE && a < BOOT_BASE + boot.length) boot[a - BOOT_BASE] = b;
    else { outside++; continue; }
    set.add(a);
  }
  const view = new DataView(boot.buffer), missing = [], config = {};
  for (const [name, a] of Object.entries(device.config)) {
    config[name] = view.getUint32(a - BOOT_BASE, true);
    if (![0, 1, 2, 3].some((i) => set.has(a + i))) missing.push(name);
  }
  if (outside) warnings.push(`${outside} byte(s) outside the ${device.name}'s memories ignored`);
  if (missing.length) warnings.push(`no ${missing.sort().join(', ')} in the .hex: the erased configuration is used there`);
  if (![0, 1, 2, 3].some((i) => set.has(BOOT_BASE + i))) warnings.push(`no program at ${hex(BOOT_BASE)}, where the ${device.name} starts`);
  return { flash, boot, config, bytes: set.size, warnings };
}

/** Bytes written as Intel HEX, 16 a record, from each physical address: { 0x1fc00000: [bytes], … }. */
export function writeHex(blocks) {
  const lines = [];
  const record = (address, type, data) => {
    const r = [data.length, (address >> 8) & 0xff, address & 0xff, type, ...data];
    lines.push(`:${r.map(h2).join('')}${h2(-r.reduce((x, y) => x + y, 0) & 0xff)}`);
  };
  let upper = 0;
  for (const [base, bytes] of Object.entries(blocks)) {
    for (let i = 0, n; i < bytes.length; i += n) {
      const a = +base + i, u = Math.floor(a / 0x10000);
      if (u !== upper) { upper = u; record(0, 4, [u >> 8, u & 0xff]); }
      n = Math.min(16, 0x10000 - (a & 0xffff), bytes.length - i);
      record(a & 0xffff, 0, Array.from(bytes.slice(i, i + n)));
    }
  }
  return `${[...lines, ':00000001FF'].join('\n')}\n`;
}
