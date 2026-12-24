// silinx-pic24 - a mid-range PIC's Intel HEX (#5506): two bytes a program word, the low one first, so the HEX's byte
// address is the word's * 2; past the program memory the ID locations, the configuration word and the data EEPROM's
// bytes, one a word (DS39589C sections 2.1 and 4.0).

import { ERASED, ID_BASE, CONFIG_ADDR, CONFIG2_ADDR, EEPROM_BASE, PIC16F877A } from './device.js';
import { hexBytes } from '../ihex.js';

const hex = (v) => `0x${v.toString(16).toUpperCase().padStart(4, '0')}`;

/** The HEX's contents, for the chip `device` (device.js): { program (the flash's words, erased where it has none), config (the configuration word, erased
 *  when it has none), config2 (the PIC16F88's second one, the same), ids (the four ID locations), eeprom (its bytes, 0xFF where it has none), words (the program
 *  words it sets), warnings }. Throws on a malformed record. */
export function parseHex(text, device = PIC16F877A) {
  const { flashWords, eepromBytes } = device;
  const program = new Uint16Array(flashWords).fill(ERASED), ids = new Uint16Array(4).fill(ERASED);
  const eeprom = new Uint8Array(eepromBytes).fill(0xff), warnings = [], seen = new Map();
  for (const [a, b] of hexBytes(text)) {
    const word = a >> 1, v = seen.get(word) ?? ERASED;
    seen.set(word, a & 1 ? (v & 0xff) | (b << 8) : (v & 0xff00) | b);
  }
  let config = null, config2 = ERASED, words = 0, outside = 0, wide = 0;
  for (const [addr, v] of seen) {
    if (addr < flashWords) { program[addr] = v & ERASED; words++; if (v > ERASED) wide++; }
    else if (addr >= ID_BASE && addr < ID_BASE + 4) ids[addr - ID_BASE] = v & ERASED;
    else if (addr === CONFIG_ADDR) config = v & ERASED;
    else if (addr === CONFIG2_ADDR && device.configuration === 'F88') config2 = v & ERASED;
    else if (addr >= EEPROM_BASE && addr < EEPROM_BASE + eepromBytes) eeprom[addr - EEPROM_BASE] = v & 0xff;
    else outside++;
  }
  if (wide) warnings.push(`${wide} program word(s) wider than 14 bits: is the .hex another family's?`);
  if (outside) warnings.push(`${outside} word(s) outside the ${device.name}'s memories ignored`);
  if (config === null) warnings.push(`no configuration word (${hex(CONFIG_ADDR)}) in the .hex: the erased one is used (the RC oscillator, the watchdog on${device.lvpPin ? `, ${device.lvpPin} kept for low-voltage programming` : ''})`);
  return { program, config: config ?? ERASED, config2, ids, eeprom, words, warnings };
}

/** Words written as a mid-range PIC's Intel HEX (16 bytes a record), from each word address: { 0: [words], 0x2007:
 *  [word] }. */
export function writeHex(blocks) {
  const h2 = (v) => v.toString(16).toUpperCase().padStart(2, '0'), lines = [];
  const record = (addr, type, data) => {
    const r = [data.length, (addr >> 8) & 0xff, addr & 0xff, type, ...data];
    lines.push(`:${r.map(h2).join('')}${h2(-r.reduce((x, y) => x + y, 0) & 0xff)}`);
  };
  for (const [base, words] of Object.entries(blocks)) {
    for (let i = 0; i < words.length; i += 8) {
      record((+base + i) * 2, 0, words.slice(i, i + 8).flatMap((w) => [w & 0xff, w >> 8]));
    }
  }
  return `${[...lines, ':00000001FF'].join('\n')}\n`;
}
