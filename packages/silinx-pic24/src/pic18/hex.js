// silinx-pic24 - a PIC18's Intel HEX (#5506): byte addresses, a program word's low byte first; past the program memory
// the ID locations, the configuration registers and the data EEPROM's bytes, at 0xF00000 (DS39576C).

import { ID_BASE, CONFIG_BASE, EEPROM_BASE, PIC18F452 } from './device.js';
import { DEFAULT_CONFIG } from './config.js';
import { hexBytes } from '../ihex.js';

/** The HEX's contents, for the chip `device`: { program (the flash's words, erased where it has none), config (the 14
 *  configuration bytes, the unprogrammed ones where it has none), ids (the eight ID locations), eeprom (its bytes, 0xFF
 *  where it has none), bytes (how many program bytes it sets), warnings }. Throws on a malformed record. */
export function parseHex(text, device = PIC18F452) {
  const { flashBytes, eepromBytes } = device;
  const flash = new Uint8Array(flashBytes).fill(0xff), ids = new Uint8Array(8).fill(0xff);
  const eeprom = new Uint8Array(eepromBytes).fill(0xff), config = DEFAULT_CONFIG.slice(), warnings = [];
  let bytes = 0, outside = 0, configured = false;
  for (const [a, b] of hexBytes(text)) {
    if (a < flashBytes) { flash[a] = b; bytes++; }
    else if (a >= ID_BASE && a < ID_BASE + ids.length) ids[a - ID_BASE] = b;
    else if (a >= CONFIG_BASE && a < CONFIG_BASE + config.length) { config[a - CONFIG_BASE] = b; configured = true; }
    else if (a >= EEPROM_BASE && a < EEPROM_BASE + eepromBytes) eeprom[a - EEPROM_BASE] = b;
    else outside++;
  }
  if (outside) warnings.push(`${outside} byte(s) outside the ${device.name}'s memories ignored`);
  if (!configured) warnings.push('no configuration bytes (0x300000) in the .hex: the unprogrammed ones are used (the RC oscillator, the watchdog on, RB5 kept for low-voltage programming)');
  const program = Uint16Array.from({ length: flashBytes / 2 }, (_, i) => flash[2 * i] | (flash[2 * i + 1] << 8));
  return { program, config, ids, eeprom, bytes, warnings };
}

/** Bytes written as Intel HEX (16 a record), from each byte address: { 0: bytes, 0x300000: bytes }. */
export function writeHex(blocks) {
  const h2 = (v) => v.toString(16).toUpperCase().padStart(2, '0'), lines = [];
  const record = (addr, type, data) => {
    const r = [data.length, (addr >> 8) & 0xff, addr & 0xff, type, ...data];
    lines.push(`:${r.map(h2).join('')}${h2(-r.reduce((x, y) => x + y, 0) & 0xff)}`);
  };
  let upper = 0;
  for (const [base, bytes] of Object.entries(blocks)) {
    for (let i = 0, n; i < bytes.length; i += n) {
      const a = +base + i;
      n = Math.min(16, bytes.length - i, 0x10000 - (a & 0xffff));   // (a record stays in its 64 KiB)
      if (a >>> 16 !== upper) { upper = a >>> 16; record(0, 4, [upper >> 8, upper & 0xff]); }
      record(a & 0xffff, 0, Array.from(bytes.slice(i, i + n)));
    }
  }
  return `${[...lines, ':00000001FF'].join('\n')}\n`;
}

/** Program words as bytes, the low one first. */
export const wordBytes = (words) => Array.from(words).flatMap((w) => [w & 0xff, w >> 8]);
