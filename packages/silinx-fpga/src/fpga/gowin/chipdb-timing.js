// Silinx toolchain - the block RAM timing of nextpnr-himbaechel-gowin's chip databases, corrected (#6847). The generator of the
// databases (nextpnr's gowin_arch_gen.py) gave the dual-port block RAMs' port B address checks (clkb_adb) to the SPX9, once for each
// of the four dual-port variants, its `sp` for `dp`: a 32/36-bit single-port block RAM, whose port B nextpnr's packer makes a copy
// of port A, failed hold checks four times over that are not real, and a dual-port one's port B address was not checked at all.
// nextpnr corrected that line in 538fd34 (2026-11-19), after YoWASP's package Silinx pins. The databases of that package are
// corrected here to the same timing, in memory, as the flow gives them to nextpnr (--chipdb, nextpnr-gowin-io.js): the package's
// files stay as they are and Silinx ships none of them. Only that fault is corrected: a database that does not have it exactly is
// refused, and the flow then gives nextpnr the package's own, as with another version of the package; the test
// (test/gowin-chipdb-timing.test.js) fails on either. When the package is updated to one with 538fd34, this module goes.
// The format: nextpnr's himbaechel/chipdb.h, version 6 (little-endian; a slice: its offset from itself, its length).

/** The version of @yowasp/nextpnr-himbaechel-gowin whose databases have the fault. */
export const FAULTY_VERSION = '0.11.825';

const MAGIC = 0x00ca7ca7, VERSION = 6;
// the names nextpnr itself knows (constids.inc) are not in the database, only their count: the indices of those used here
const KNOWN = 1346, IDS = { DP: 906, DPB: 907, DPX9B: 908, SPX9: 910, CLKB: 927 };
const DUAL = ['DP', 'DPX9', 'DPB', 'DPX9B'], ADB = Array.from({ length: 14 }, (_, i) => `ADB${i}`);
const GRADE = 32, CELL = 12, PIN = 24, ARC = 56;   // (the sizes of SpeedGradePOD, CellTimingPOD, CellPinTimingPOD, CellPinRegArcPOD)

/** A chip database (chipdb-<family>.bin's bytes) with port B's address checks on the dual-port block RAMs and none on the SPX9: new bytes,
 *  the dual-port variants' pins written again at their end. An Error when it does not have the fault as FAULTY_VERSION's do. */
export function correctedChipdb(bytes) {
  const bad = why => new Error(`nextpnr-himbaechel-gowin's chip database is not the one Silinx corrects (${why})`);
  const src = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), i32 = o => src.getInt32(o, true);
  const slice = o => ({ at: o + i32(o), n: i32(o + 4) });
  if (bytes.length < 4 || i32(0) < 0 || i32(0) + 84 > bytes.length) throw bad('no chip in it');
  const chip = i32(0), constids = chip + 76 + i32(chip + 76);
  if (i32(chip) !== MAGIC || i32(chip + 4) !== VERSION) throw bad('its format');
  if (i32(constids) !== KNOWN) throw bad('its names');
  const id = names(bytes, slice(constids + 4), i32), adb = ADB.map(id);
  if (adb.includes(undefined) || !id('DPX9')) throw bad('its names');

  const pinsOf = cell => { const { at, n } = slice(cell + 4); return Array.from({ length: n }, (_, k) => at + PIN * k); };
  const grades = slice(chip + 68), edits = [];
  for (let g = 0; g < grades.n; g++) {
    const { at, n } = slice(grades.at + GRADE * g + 20), cells = new Map();
    for (let k = 0; k < n; k++) cells.set(i32(at + CELL * k), at + CELL * k);
    const spx9 = cells.get(IDS.SPX9), duals = DUAL.map(d => cells.get(id(d)));
    if (spx9 === undefined || duals.includes(undefined)) throw bad('its block RAMs');
    // the SPX9's: on each address pin the same check four times, from port B's clock's rising edge
    const wrong = pinsOf(spx9).filter(p => adb.includes(i32(p)));
    const arcs = new Map(wrong.map(p => [i32(p), slice(p + 16)]));
    const same = ({ at: a, n: count }) => count === DUAL.length && i32(a) === IDS.CLKB && i32(a + 4) === 0
      && Array.from({ length: ARC * (count - 1) }, (_, k) => bytes[a + k] === bytes[a + ARC + k]).every(Boolean);
    const clkb = pinsOf(spx9).find(p => i32(p) === IDS.CLKB);
    if (wrong.length !== ADB.length || clkb === undefined || ![...arcs.values()].every(same)) throw bad('its SPX9\'s port B address');
    if (duals.some(d => pinsOf(d).some(p => adb.includes(i32(p))))) throw bad('its dual-port block RAMs\' port B address');
    edits.push({ wrong, clkb, arcs, duals: duals.map(cell => ({ cell, pins: pinsOf(cell) })) });
  }

  // (each dual-port variant's pins again, sorted by name as nextpnr searches them, with port B's address)
  const start = Math.ceil(bytes.length / 4) * 4;
  const out = new Uint8Array(start + PIN * edits.flatMap(e => e.duals).reduce((sum, d) => sum + d.pins.length + ADB.length, 0));
  out.set(bytes);
  const dst = new DataView(out.buffer), put = (o, v) => dst.setInt32(o, v, true);
  const putSlice = (o, { at, n }) => { put(o, at - o); put(o + 4, n); };
  let end = start;
  for (const { wrong, clkb, arcs, duals } of edits) {
    for (const p of wrong) put(p + 20, 0);
    put(clkb + 4, 0);   // (no more a clock of the SPX9)
    for (const { cell, pins } of duals) {
      const all = [...pins.map(p => ({ pin: i32(p), flags: i32(p + 4), comb: slice(p + 8), reg: slice(p + 16) })),
        ...[...arcs].map(([pin, { at }]) => ({ pin, flags: 0, comb: { at, n: 0 }, reg: { at, n: 1 } }))].sort((a, b) => a.pin - b.pin);
      putSlice(cell + 4, { at: end, n: all.length });
      for (const { pin, flags, comb, reg } of all) {
        put(end, pin); put(end + 4, flags); putSlice(end + 8, comb); putSlice(end + 16, reg);
        end += PIN;
      }
    }
  }
  return out;
}

// the index of a name: IDS's, or its place in the database's own names (after the known ones)
function names(bytes, { at, n }, i32) {
  const td = new TextDecoder(), wanted = new Set([...ADB, 'DPX9']), found = new Map(Object.entries(IDS));
  for (let k = 0; k < n; k++) {
    const o = at + 4 * k + i32(at + 4 * k), s = td.decode(bytes.subarray(o, bytes.indexOf(0, o)));
    if (wanted.has(s)) found.set(s, KNOWN + k);
  }
  return name => found.get(name);
}
