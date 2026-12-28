// A Gowin .fs read back, for the tests of where Silinx departs from Apicula 0.32 (#11453, #11455, #11456): its lines to the
// device's fuses, written apart from Silinx's gowin_pack (of its modules only chipdb.js, which decodes Apicula 0.32's database),
// so that a test compares what the .fs says with the database, not Silinx's writer with itself. The GW1N's and GW2A's, whose
// lines are the fuses' rows; not the GW5A's, whose lines are the columns.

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
export function withFuses(text, db, row, col, fuses) {
  const lines = Buffer.from(text).toString('latin1').split('\n'), y0 = offset(db, 'y', row - 1), x0 = offset(db, 'x', col - 1), h = db.cmd_hdr.length;
  const width = Math.ceil(db.width / 8) * 8;
  for (const f of fuses) {
    const [y, x] = f.split(',').map(Number), at = h + y0 + y, l = [...lines[at].slice(0, width)];
    l[width - 1 - (x0 + x)] = '1';
    // (before the first line, the header's commands after its first three but D2; before another, the six bytes FF of the last)
    const bytes = s => s.match(/.{8}/g).map(b => parseInt(b, 2)), first = lines.slice(3, h).map(bytes).filter(b => b[0] !== 0xD2).flat();
    let crc = 0;
    for (const b of [...(at === h ? first : new Array(6).fill(0xFF)), ...bytes(l.join(''))]) {
      crc ^= b;
      for (let i = 0; i < 8; i++) crc = crc & 1 ? (crc >> 1) ^ 0xA001 : crc >> 1;
    }
    lines[at] = `${l.join('')}${[crc & 0xFF, crc >> 8].map(b => b.toString(2).padStart(8, '0')).join('')}${'1'.repeat(48)}`;
  }
  const grid = lines.slice(h, h + db.height).map(l => l.slice(width - db.width, width)).join('');
  let sum = 0;
  for (let i = 0; i < grid.length; i += 16) sum = (sum + parseInt(grid.slice(i, i + 16).padEnd(16, '0'), 2)) & 0xFFFF;
  const at = lines.findIndex((l, i) => i > h && l.startsWith('00001010') && l.length === 64);
  lines[at] = lines[at].slice(0, 48) + sum.toString(2).padStart(16, '0');
  return lines.join('\n');
}
