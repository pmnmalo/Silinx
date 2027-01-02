// A Gowin .fs read back, for the tests of where Silinx departs from Apicula 0.32 (#11453, #11455, #11456): its lines to the
// device's fuses, written apart from Silinx's gowin_pack (of its modules only chipdb.js, which decodes Apicula 0.32's database),
// so that a test compares what the .fs says with the database, not Silinx's writer with itself. The GW1N's and GW2A's, whose
// lines are the fuses' rows; of the GW5A's, whose lines are the columns, only the pins' fuses (#11466, at the end).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ATTRIDS } from '../packages/silinx-fpga/src/fpga/gowin/attrids.js';
import { loadChipdb } from '../packages/silinx-fpga/src/fpga/gowin/chipdb.js';
import { installedPackageFile } from '../packages/silinx-fpga/src/nextpnr-gowin-node.js';
import { apyculaDatabase } from '../packages/silinx-fpga/src/fpga/gowin/gowin-files.js';
import { gowinResourcePart } from '../packages/silinx-fpga/src/nextpnr-gowin-io.js';

/** A .fs's fuses: { rows: the lines after the header as arrays of 0 / 1, left to right; grid: how many of them are the tiles' }. */
export function readFs(text, db) {
  const lines = (typeof text === 'string' ? text : Buffer.from(text).toString('latin1')).trimEnd().split('\n').slice(db.cmd_hdr.length);
  // (a row's line: the fuses from the right, ones before them up to whole bytes, then 16 bits of CRC and 48 ones)
  const long = lines.filter(l => l.length === Math.ceil(db.width / 8) * 8 + 64);
  return { rows: long.map(l => [...l.slice(0, -64)].reverse().slice(0, db.width).map(Number)), grid: db.height };
}

const offset = (db, along, n) => { let o = 0; for (let i = 0; i < n; i++) o += along === 'x' ? db.tileAt(0, i).get('width') : db.tileAt(i, 0).get('height'); return o; };

/** A tile's fuses set in the .fs, "row,col" each; row and col the tile's, from 1 (R19C2). */
export function tileFuses(fs, db, row, col) {
  const t = db.tileAt(row - 1, col - 1), y0 = offset(db, 'y', row - 1), x0 = offset(db, 'x', col - 1), set = new Set();
  for (let y = 0; y < t.get('height'); y++) for (let x = 0; x < t.get('width'); x++) if (fs.rows[y0 + y][x0 + x]) set.add(`${y},${x}`);
  return set;
}

/** The words INIT_RAM_00 to INIT_RAM_3F (BigInt, 256 bits, the parity bits apart) the .fs gives the block RAM at a tile (from 1). */
export function initWords(fs, db, row, col) {
  const block = [...db.simplio_rows].sort((a, b) => a - b).indexOf(row - 1), x0 = offset(db, 'x', col - 1), words = new Array(64).fill(0n);
  const code = new Map([...db.logicinfo.get('BSRAM_INIT')].map(([k, line]) => [Number(k.split(',')[0]), line]));
  for (let k = 0; k < 256; k++) {
    const line = fs.rows[fs.grid + block * 256 + k], place = 255 - k;
    if (!line) continue;   // (a .fs with no initial values)
    for (let x = 0; x < 180; x++) {
      if (!line[x0 + x]) continue;
      // (the column's code: the bit of 18, its 9th and 18th the parity's, and the address's two high bits)
      const no = code.get(x + 1) >> 2, high = code.get(x + 1) & 3;
      if (no % 9 === 8) continue;
      const address = (high << 12) | ((place & 0x3F) << 6) | ([0, 2, 1, 3][place >> 6] << 4) | (no < 8 ? no : no - 1);
      words[address >> 8] |= 1n << BigInt(address & 0xFF);
    }
  }
  return words;
}

/** The fuses the database gives an attribute's value, by its numbers in Apicula: { tile type: ["row,col"] } of a table (DSP0). */
export function attributeFuses(db, info, table, attr, val) {
  const code = db.logicinfo.get(info).get(`${attr},${val}`), out = {};
  for (const [type, tables] of db.shortval) for (const [key, fuses] of tables.get(table) ?? []) {
    if (key.split(',').map(Number).includes(code)) (out[type] ??= []).push(...fuses.map(f => f.join(',')));
  }
  return out;
}

/** The database without the fuses of an attribute's value, in the tables named by a pattern: in place. */
export function withoutAttribute(db, info, tables, attr, val) {
  const code = db.logicinfo.get(info).get(`${attr},${val}`);
  for (const of of db.shortval.values()) for (const [name, records] of of) {
    if (tables.test(name)) for (const key of [...records.keys()]) if (key.split(',').map(Number).includes(code)) records.delete(key);
  }
}

/** A .fs with more of a tile's fuses set ("row,col"), its lines' CRC (CRC-16/ARC) and the footer's checksum (the tiles' fuses in
 *  bytes, summed as 16-bit words) made again. */
export function withFuses(text, db, row, col, fuses, value = '1') {
  const y0 = offset(db, 'y', row - 1), x0 = offset(db, 'x', col - 1);
  return withBits(text, db.cmd_hdr.length, db.height, db.width, fuses.map(f => f.split(',').map(Number)).map(([y, x]) => [y0 + y, x0 + x]), value);
}
// the text with more bits set (or cleared: value '0'), [line of the grid, bit of the line] each: `count` lines of `bits` bits after the header's `h`
function withBits(text, h, count, bits, set, value = '1') {
  const lines = Buffer.from(text).toString('latin1').split('\n'), width = Math.ceil(bits / 8) * 8, bytes = s => s.match(/.{8}/g).map(b => parseInt(b, 2));
  const by = new Map();
  for (const [line, bit] of set) by.set(line, [...by.get(line) ?? [], bit]);
  for (const [line, own] of by) {
    const l = [...lines[h + line].slice(0, width)];
    for (const bit of own) l[width - 1 - bit] = value;
    // (before the first line, the header's commands after its first three but D2; before another, the six bytes FF of the last)
    const before = line ? new Array(6).fill(0xFF) : lines.slice(3, h).map(bytes).filter(b => b[0] !== 0xD2).flat();
    let crc = 0;
    for (const b of [...before, ...bytes(l.join(''))]) {
      crc ^= b;
      for (let i = 0; i < 8; i++) crc = crc & 1 ? (crc >> 1) ^ 0xA001 : crc >> 1;
    }
    lines[h + line] = `${l.join('')}${[crc & 0xFF, crc >> 8].map(b => b.toString(2).padStart(8, '0')).join('')}${'1'.repeat(48)}`;
  }
  const grid = lines.slice(h, h + count).map(l => l.slice(width - bits, width)).join('');
  let sum = 0;
  for (let i = 0; i < grid.length; i += 16) sum = (sum + parseInt(grid.slice(i, i + 16).padEnd(16, '0'), 2)) & 0xFFFF;
  const at = lines.findLastIndex(l => l.startsWith('00001010') && l.length === 64);
  lines[at] = lines[at].slice(0, 48) + sum.toString(2).padStart(16, '0');
  return lines.join('\n');
}

/** A .fs without the bits a later Apicula sets or clears, as Gowin's tools do, and 0.32 does not: `set` and `clear` ("line,bit" each, the lines
 *  after the header, the bits from the right), which are to be so in it, put back. `columns`: its lines are the columns (the GW5A's). */
function withoutBits(text, db, { set, clear }, columns = false) {
  const h = db.cmd_hdr.length, [count, bits] = columns ? [db.width, db.height] : [db.height, db.width], width = Math.ceil(bits / 8) * 8;
  const lines = Buffer.from(text).toString('latin1').split('\n'), [s, c] = [set, clear].map(list => list.map(b => b.split(',').map(Number)));
  const not = value => ([line, bit]) => lines[h + line][width - 1 - bit] !== value;
  assert.deepEqual([s.filter(not('1')), c.filter(not('0'))], [[], []], 'the bits the later Apicula sets, and clears');
  return withBits(withBits(text, h, count, bits, s, '0'), h, count, bits, c, '1');
}

// a chip's database, by its name
const chipDatabase = async chip => loadChipdb(await apyculaDatabase(i => installedPackageFile('@yowasp/nextpnr-himbaechel-gowin', gowinResourcePart(i)), chip));
/** The GW5A-25A's database. */
export const gw5aDatabase = () => chipDatabase('GW5A-25A');

// (#11454, #11463) where Silinx departs from Apicula 0.32 as Gowin's tools write it, in the designs whose reference is 0.32's: the .fs's bits
// Apicula at 2b32dffbbb0c changes, by its gowin_pack run on the same routed designs. (Here, not in gowin-pack-lib.mjs, which loads every
// family's flow: a change to another's would then select the Gowin examples' tests, #9363.)
const VENDOR = JSON.parse(fs.readFileSync(new URL('./fixtures/gowin-pack/apicula-2b32dffb-bits.json', import.meta.url), 'utf8')).designs;
/** A design's .fs (`name`: a primitive's, or "<board> <example>") as Apicula 0.32 writes it: those bits, checked to be in it, put back. */
export async function asBefore(name, text) {
  const v = VENDOR[name];
  return v ? withoutBits(text, await chipDatabase(v.chip), v, v.chip === 'GW5A-25A') : text;
}

/** The fuses of the PCI clamp of a routed design's single-ended inputs (its JSON's text), [row, column] of the chip each: by the database
 *  alone, the records of the pin's table that CLAMP=ON and PADDI ask for and nothing else (the GW1NZ-1's ask for PCI33 too: none). */
export function clampFuses(routed, db) {
  const code = (k, v) => db.logicinfo.get('IOB').get(id(k, v)), on = code('CLAMP', 'ON'), wanted = new Set([on, code('PADDI', 'PADDI')]), out = [];
  for (const c of Object.values(JSON.parse(routed).modules.top.cells)) {
    if (c.type !== 'IBUF' || c.parameters.DIFF || 'MIPI_IBUF' in c.parameters || '&PCI_CLAMP=OFF' in c.attributes) continue;
    const [, x, y, ab] = /^X(\d+)Y(\d+)\/IOB([A-J])$/.exec(c.attributes.NEXTPNR_BEL);
    for (const [key, fuses] of db.longval.get(db.grid[+y][+x]).get(`IOB${ab}`)) {
      const codes = key.split(',').map(Number).filter(Boolean);
      if (codes.includes(on) && codes.every(n => wanted.has(n))) out.push(...fuses.map(([r, k]) => [offset(db, 'y', +y) + r, offset(db, 'x', +x) + k]));
    }
  }
  return out;
}
/** A .fs of the GW1N or GW2A without those (#11835: Apicula 0.32 leaves the inputs' clamp off): checked to be in it, taken out. */
export const withoutClamp = async (text, routed, chip) => {
  const db = await chipDatabase(chip);
  return withoutBits(text, db, { set: clampFuses(routed, db).map(b => b.join(',')), clear: [] });
};

// Apicula's numbers (attrids.py) of what its gowin_pack 0.32 gives an unused configuration pin of the GW5A at LVCMOS33: IO_TYPE,
// BANK_VCCIO 3.3, OPENDRAIN off, DRIVE 8, DRIVE_LEVEL 8, and by the pin's functions its input buffer, its pull or its output
const id = (k, v) => `${ATTRIDS.iob.ids[k]},${ATTRIDS.iob.vals[v]}`;
const UNUSED = [id('IO_TYPE', 'LVCMOS33'), id('BANK_VCCIO', '3.3'), id('OPENDRAIN', 'OFF'), id('DRIVE', '8'), id('DRIVE_LEVEL', '8')];
const INPUT = pull => [id('PADDI', 'PADDI'), id('PULLMODE', pull)];
const unusedOf = cfg => [...UNUSED, ...(cfg.some(c => c === 'TDO' || c === 'DOUT') ? [id('TO', 'INV'), id('ODMUX_1', '1'), id('PULLMODE', 'UP')]
  : cfg.some(c => /^(RDWR(_B)?|PUDC_B)$/.test(c)) ? INPUT('DOWN') : cfg.some(c => /^(D(0[89]|[12]\d|3[01])|INITDLY[01])$/.test(c)) ? INPUT('NONE') : INPUT('UP'))];

/** The fuses the database gives a GW5A's pin ("IOT6A") for attributes by name ({ DRIVE: '8' }), in the fuses' map: [row, column] each. */
export const pinFuses = (db, name, attrs) => fusesOf(db, name, Object.entries(attrs).map(([k, v]) => id(k, v)));
/** Those Apicula 0.32's gowin_pack gives it when it is not used; none to a pin with no configuration function. */
export const unusedPinFuses = (db, name) => (db.io_cfg.has(name) && db.pin_bank.has(name) && !/^IOR4[AB]$/.test(name) ? fusesOf(db, name, unusedOf(db.io_cfg.get(name))) : []);
function fusesOf(db, name, pairs) {
  const [, side, n, ab] = /^IO([TBLR])(\d+)([AB])$/.exec(name), k = Number(n) - 1;
  const [row, col] = { T: [0, k], B: [db.rows - 1, k], L: [k, 0], R: [k, db.cols - 1] }[side];
  const [dr, dc] = db.tileAt(row, col).get('bels').get(`IOB${ab}`).get('fuse_cell_offset') || [0, 0];
  const codes = new Set(pairs.map(p => db.logicinfo.get('IOB').get(p)).filter(Boolean)), out = [];
  for (const [key, fuses] of db.longval.get(db.grid[row + dr][col + dc]).get(`IOB${name === 'IOR3B' ? 'A' : ab}`)) {
    if (key.split(',').map(Number).every(c => (c < 0 ? !codes.has(-c) : !c || codes.has(c)))) out.push(...fuses);
  }
  return out.map(([y, x]) => [offset(db, 'y', row + dr) + y, offset(db, 'x', col + dc) + x]);
}

/** The names of the pins a routed design of the GW5A uses (its JSON's text). */
export const usedPins = (routed, db) => Object.values(JSON.parse(routed).modules.top.cells).filter(c => /^(IBUF|OBUF|TBUF|IOBUF)$/.test(c.type)).map(c => {
  const [, x, y, ab] = /^X(\d+)Y(\d+)\/IOB([AB])$/.exec(c.attributes.NEXTPNR_BEL);
  return `IO${+y === 0 ? `T${+x + 1}` : +y === db.rows - 1 ? `B${+x + 1}` : +x === 0 ? `L${+y + 1}` : `R${+y + 1}`}${ab}`;
});

/** A GW5A's .fs as Apicula 0.32's gowin_pack writes it: the used pins with an unused pin's fuses too (#11466). Its lines are the columns. */
export async function asApicula032(text, routed) {
  const db = await gw5aDatabase();
  return withBits(text, db.cmd_hdr.length, db.width, db.height, usedPins(routed, db).flatMap(p => unusedPinFuses(db, p)).map(([y, x]) => [x, y]));
}
