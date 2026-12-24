// silinx-pic24/pic16-cc - the configuration word of a program's #pragma config (#10325): the settings it gives, the others as an
// erased chip has them. A setting takes a value's name, or a number, the bits' own; CONFIG the whole word.

import { ERASED } from '../device.js';
import { intValue } from './lex.js';

export function configurationWord(device, settings, given, report) {
  const seen = new Map();
  let word = ERASED;
  for (const { name, value, at } of given) {
    const s = Object.hasOwn(settings, name) ? settings[name] : name === 'CONFIG' ? { bits: Array.from({ length: 14 }, (_, i) => i), values: {} } : null;
    if (!s) { report.error(at, `#pragma config: the ${device.name} has no setting ${name}: it has ${Object.keys(settings).join(', ')}`); continue; }
    const n = /^\d/.test(value) ? intValue(value) : null, v = Object.hasOwn(s.values, value) ? s.values[value] : n && !n.wrong ? n.v : null;
    if (v === null || v >= 2 ** s.bits.length) {
      const names = Object.keys(s.values).join(', ');
      report.error(at, `#pragma config ${name} = ${value}: it takes ${names ? `${names}, or ` : ''}a number up to ${2 ** s.bits.length - 1}`);
      continue;
    }
    if (seen.has(name) && seen.get(name) !== v) { report.error(at, `#pragma config: ${name} is set twice, to two values`); continue; }
    seen.set(name, v);
    s.bits.forEach((b, i) => { word = (v >> i) & 1 ? word | (1 << b) : word & ~(1 << b); });
  }
  return word;
}
