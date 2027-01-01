#!/usr/bin/env node
// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The specification's table of the device classes' families and architectures (#7899), made from their registry
// (core/device-classes.js), the devices and the boards:
//   node scripts/device-classes-table.mjs           prints it
//   node scripts/device-classes-table.mjs --write   writes it into docs/SPECIFICATION.md, between its two marks
// test/device-classes-table.test.js fails when the document's is not this one.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BUILDS, DEVICE_CLASSES, MCU_KINDS, PROGRAMMERS, USB_WAYS, programmedSaid } from '../core/device-classes.js';
import { BOARDS, FAMILIES, partsOfFamily, resolveBoard } from '../core/devices.js';
import { deviceFamily } from '../packages/silinx-fpga/src/parts.js';
import { MCU_BOARDS, boardKind } from '../core/bench-doc.js';
import { LANG_NAMES } from '../core/bench-layout.js';
import { silinxImplements, toolchainsFor } from '../core/family-profile.js';
import { usbOf } from '../core/usb-program.js';
import { openStatus } from '../server/open-flow.js';

export const DOC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'SPECIFICATION.md');
const START = '<!-- the device classes\' table: made by `node scripts/device-classes-table.mjs --write`; do not edit by hand -->';
const END = '<!-- the end of the device classes\' table -->';
const VENDORS = { vivado: 'AMD Vivado', quartus: 'Intel Quartus Prime' };

const names = (list) => list.join('; ') || '—';
// (a part the Silinx toolchain builds in one of its packages at least: silinxImplements takes every Spartan-6 LX part, whose
// device descriptions are of three, #12105)
const built = (p) => silinxImplements({ part: p.part }) && Object.keys(p.packages).some((k) => openStatus({ family: p.family, part: p.part, package: k, speed: p.speeds[0] }).available);
// a family's implementation: the Silinx toolchain, of all its parts or of some, and its vendor's tool on the local server
function familyBuilds(family) {
  const parts = partsOfFamily(family).map((p) => ({ part: p.part })), open = partsOfFamily(family).filter(built).length;
  const vendors = new Set(parts.map((d) => VENDORS[toolchainsFor(d).kind]).filter(Boolean));
  return names([...(open ? [`the Silinx toolchain${open < parts.length ? ` (${open} of its ${parts.length} parts)` : ''}`] : []), ...vendors]);
}
// (a board's variants with a VGA adapter are the same board)
const familyBoards = (family) => BOARDS.filter((b) => !/ \+ /.test(b.name) && deviceFamily(resolveBoard(b.id).device) === family);

// a family's: its boards' common way, then each board that has another; with no board, its class's
function familyProgrammed(family, c) {
  const usual = names(c.programmers.map((p) => PROGRAMMERS[p].said)), boards = familyBoards(family).map((b) => [b.name, USB_WAYS[usbOf(b)] ?? usual]);
  const ways = [...new Set(boards.map(([, how]) => how))], common = ways.length === 1 ? ways[0] : usual;
  return names([common, ...boards.filter(([, how]) => how !== common).map(([name, how]) => `${name}: ${how}`)]);
}

/** The table, in Markdown: a row for each family of the FPGAs' and the co-design devices' classes and each architecture of
 *  the microcontrollers', then each of its chips with a row of its own (an ESP32-C3), its boards there alone. */
export function classesTable() {
  const rows = [['Class', 'Family or architecture', 'Boards', 'Languages', 'Built by', 'Programmed']];
  for (const [id, c] of Object.entries(DEVICE_CLASSES)) {
    const mcu = id === 'mcu';
    for (const [sub, r] of Object.entries(mcu ? MCU_KINDS : c.subs)) {
      const f = FAMILIES.find((x) => x.id === sub);
      rows.push([c.name, mcu ? r.text.replace(/^an? /, '') : f.displayName || f.name,
        names(mcu ? MCU_BOARDS.filter((b) => boardKind(b) === sub).map((b) => b.name) : familyBoards(sub).map((b) => b.name)),
        names((r.langs ?? c.langs).map((l) => LANG_NAMES[l])),
        mcu ? names(r.builds.map((b) => BUILDS[b].said)) : familyBuilds(sub),
        mcu ? names([...new Set(r.programmers.flatMap((p) => MCU_BOARDS.filter((b) => boardKind(b) === sub).map((b) => programmedSaid({ programmer: p, pickit: b.pickit }))))]) : familyProgrammed(sub, c)]);
    }
  }
  const line = (cells) => `| ${cells.join(' | ')} |`;
  return [line(rows[0]), line(rows[0].map(() => '---')).replace(/ /g, ''), ...rows.slice(1).map(line)].join('\n');
}

/** The document's text `doc` with the table of today between its marks; no marks: an error. */
export function withTable(doc) {
  const a = doc.indexOf(START), b = doc.indexOf(END);
  if (a < 0 || b < a) throw new Error('docs/SPECIFICATION.md: the device classes\' table\'s marks are missing');
  return `${doc.slice(0, a)}${START}\n\n${classesTable()}\n\n${doc.slice(b)}`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--write')) fs.writeFileSync(DOC, withTable(fs.readFileSync(DOC, 'utf8')));
  else console.log(classesTable());
}
