// The block RAM timing of nextpnr-himbaechel-gowin's chip databases corrected (#6847, packages/silinx-fpga/src/fpga/gowin/
// chipdb-timing.js), on every database of the pinned package, read here by a decoder of this test's own: port B's address checks
// taken from the SPX9 (four of each, nextpnr's fault) and given to the dual-port variants, once each, the same as those the
// package's semi-dual-port ones (SDPB) have always had; every other cell, pin, check and delay the same, every other byte too.
// A database without exactly that fault (corrected already, another format, a cut one) refused; io.nextpnr.gowin gives nextpnr the
// corrected one as a file of the run, read once a family, one resource part at a time and none past the database's, and takes it
// from what the run returns; with a database refused or another version of the package, nextpnr runs on the package's own: a user's
// build does not stop for it, this test does (whoever updates the package: is 538fd34 in it? then chipdb-timing.js goes).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { correctedChipdb, FAULTY_VERSION } from '../packages/silinx-fpga/src/fpga/gowin/chipdb-timing.js';
import { nextpnrChipdb } from '../packages/silinx-fpga/src/fpga/gowin/gowin-files.js';
import { gowinIo, gowinResourcePart } from '../packages/silinx-fpga/src/nextpnr-gowin-io.js';
import { installedPackageFile } from '../packages/silinx-fpga/src/nextpnr-gowin-node.js';
import { GOWIN_DEVICES } from '../packages/silinx-fpga/src/open-flow-steps.js';

const NAME = '@yowasp/nextpnr-himbaechel-gowin';
const FAMILIES = ['GW1N-1', 'GW1NZ-1', 'GW1N-4', 'GW1NS-4', 'GW1N-9', 'GW1N-9C', 'GW2A-18', 'GW2A-18C', 'GW5A-25A', 'GW5AST-138C'];
const parts = new Map();
const part = async i => { if (!parts.has(i)) parts.set(i, await installedPackageFile(NAME, gowinResourcePart(i))); return parts.get(i); };

// nextpnr's own names used here, by their index in its constids.inc (0.11.1); the others are in the database
const KNOWN = { 616: 'CLK', 906: 'DP', 907: 'DPB', 908: 'DPX9B', 909: 'SP', 910: 'SPX9', 912: 'SDPB', 927: 'CLKB' };
/** Every grade's cells: { 'grade/cell': Map(pin -> { flags, comb: [hex], reg: [hex] }) }, and where its timing is written. */
function timing(b) {
  const v = Buffer.from(b.buffer, b.byteOffset, b.length), at = o => o + v.readInt32LE(o), n = o => v.readInt32LE(o + 4);
  const chip = v.readInt32LE(0), ids = chip + 76 + v.readInt32LE(chip + 76), names = { ...KNOWN };
  for (let k = 0; k < n(ids + 4); k++) { const s = at(at(ids + 4) + 4 * k); names[1346 + k] = v.toString('latin1', s, v.indexOf(0, s)); }
  const name = o => names[v.readInt32LE(o)] ?? `#${v.readInt32LE(o)}`, cells = {}, places = {};
  const items = (o, size) => Array.from({ length: n(o) }, (_, k) => v.toString('hex', at(o) + size * k, at(o) + size * (k + 1)));
  for (let g = 0; g < n(chip + 68); g++) {
    const types = at(chip + 68) + 32 * g + 20;
    for (let c = 0; c < n(types); c++) {
      const cell = at(types) + 12 * c, key = `${g}/${name(cell)}`, pins = cells[key] = new Map();
      places[key] = { cell, pins: {} };
      let last = -1;
      for (let p = at(cell + 4), end = p + 24 * n(cell + 4); p < end; p += 24) {
        assert.ok(v.readInt32LE(p) > last, `${key}: its pins in nextpnr's order`);
        last = v.readInt32LE(p);
        pins.set(name(p), { flags: v.readInt32LE(p + 4), comb: items(p + 8, 20), reg: items(p + 16, 56) });
        places[key].pins[name(p)] = p;
      }
    }
  }
  return { cells, places, grades: n(chip + 68) };
}
const ADB = Array.from({ length: 14 }, (_, i) => `ADB${i}`);

test('every device of the flow has its database among those checked; the package\'s version the one corrected', () => {
  for (const d of Object.values(GOWIN_DEVICES)) assert.ok(FAMILIES.includes(d.family), d.family);
  const read = f => JSON.parse(fs.readFileSync(new URL(f, import.meta.url), 'utf8'));
  assert.equal(read(`../node_modules/${NAME}/package.json`).version, FAULTY_VERSION);
  assert.equal(read('../package-lock.json').packages[`node_modules/${NAME}`].version, FAULTY_VERSION);
});

for (const family of FAMILIES) {
  test(`${family}: port B's address checks from the SPX9 to the dual-port block RAMs, nothing else`, async () => {
    const was = await nextpnrChipdb(part, family), is = correctedChipdb(was);
    const a = timing(was), b = timing(is), touched = new Set();
    assert.ok(a.grades >= 5);
    assert.deepEqual(Object.keys(b.cells), Object.keys(a.cells));
    for (const [key, before] of Object.entries(a.cells)) {
      const [g, cell] = key.split('/'), after = b.cells[key];
      if (cell === 'SPX9') {
        for (const p of ADB) {
          assert.equal(before.get(p).reg.length, 4);   // (the fault)
          assert.deepEqual(new Set(before.get(p).reg), new Set(a.cells[`${g}/SDPB`].get(p).reg));
          assert.deepEqual(after.get(p), { flags: 0, comb: [], reg: [] });
          for (let k = 20; k < 24; k++) touched.add(a.places[key].pins[p] + k);
        }
        assert.deepEqual([before.get('CLKB').flags, after.get('CLKB').flags], [1, 0]);
        for (let k = 4; k < 8; k++) touched.add(a.places[key].pins.CLKB + k);
        const rest = m => [...m].filter(([p]) => !ADB.includes(p) && p !== 'CLKB');
        assert.deepEqual(rest(after), rest(before));
      } else if (/^DP/.test(cell)) {
        for (const p of ADB) {
          assert.equal(before.has(p), false);   // (the fault's other half)
          assert.deepEqual(after.get(p), a.cells[`${g}/SDPB`].get(p));
          assert.equal(after.get(p).reg.length, 1);
        }
        assert.deepEqual([...after].filter(([p]) => !ADB.includes(p)), [...before]);
        for (let k = 4; k < 12; k++) touched.add(a.places[key].cell + k);
      } else assert.deepEqual(after, before, key);
    }
    assert.equal(Object.keys(a.cells).filter(k => /\/(SPX9|DP|DPX9|DPB|DPX9B)$/.test(k)).length, 5 * a.grades);
    // (its other bytes the same, the new pins after them)
    let other = 0;
    for (let o = 0; o < was.length; o++) if (was[o] !== is[o] && !touched.has(o)) other++;
    assert.equal(other, 0);
    assert.equal(is.length, Math.ceil(was.length / 4) * 4 + a.grades * 24 * (2 * (158 + 14) + 2 * (174 + 14)));
  });
}

test('a database without exactly that fault is refused, and the bytes given are never changed', async () => {
  const was = await nextpnrChipdb(part, 'GW1N-1'), copy = was.slice(), { places } = timing(was);
  const refused = (bytes, why) => assert.throws(() => correctedChipdb(bytes), new Error(`nextpnr-himbaechel-gowin's chip database is not the one Silinx corrects (${why})`));
  refused(correctedChipdb(was), 'its SPX9\'s port B address');   // (corrected already)
  assert.deepEqual(Buffer.compare(was, copy), 0);
  const chip = new DataView(was.buffer, was.byteOffset).getInt32(0, true);
  const edited = (o, value) => { const x = was.slice(); new DataView(x.buffer).setInt32(o, value, true); return x; };
  refused(edited(chip, 1), 'its format');
  refused(edited(chip + 4, 7), 'its format');
  refused(edited(chip + 76 + new DataView(was.buffer, was.byteOffset).getInt32(chip + 76, true), 1347), 'its names');
  refused(new Uint8Array(0), 'no chip in it');
  refused(was.slice(0, 1000), 'no chip in it');
  // (three checks on one pin; one of the four another hold)
  const adb5 = places['3/SPX9'].pins.ADB5;
  refused(edited(adb5 + 20, 3), 'its SPX9\'s port B address');
  const arcs = adb5 + 16 + new DataView(was.buffer, was.byteOffset).getInt32(adb5 + 16, true);
  refused(edited(arcs + 2 * 56 + 24, 12345), 'its SPX9\'s port B address');
});

const pkg = (version, runs) => ({ version, Exit: class extends Error {}, runNextpnrHimbaechelGowin: async (args, files) => { runs.push({ args, files }); return { ...files, 'routed.json': '{}' }; } });
const ARGS = ['--device', 'x', '--vopt', 'family=GW2A-18C'], FILES = { 'netlist.json': 'n' };

test('io.nextpnr.gowin: the corrected database a file of the run, read once, a part at a time, not among its results', async () => {
  const runs = [], reads = [];
  const read = async file => { const i = +/\.(\d+)\.tar$/.exec(file)[1]; reads.push(i); return part(i); };
  const io = gowinIo(async () => pkg(FAULTY_VERSION, runs), read);
  assert.deepEqual(await io.run(ARGS, FILES), { ...FILES, 'routed.json': '{}' });
  await io.run([...ARGS, '--timing-allow-fail'], FILES);
  assert.deepEqual(reads, [0, 1]);   // (the GW2A-18C's is in the first two of the four parts; the second run reads none)
  assert.deepEqual(runs.map(r => r.args), [[...ARGS, '--chipdb', 'chipdb.bin'], [...ARGS, '--timing-allow-fail', '--chipdb', 'chipdb.bin']]);
  assert.equal(Buffer.compare(runs[0].files['chipdb.bin'], correctedChipdb(await nextpnrChipdb(part, 'GW2A-18C'))), 0);
  assert.equal(runs[1].files['chipdb.bin'], runs[0].files['chipdb.bin']);
  await io.run(['--vopt', 'family=GW1N-1'], FILES);   // (another family's: its own)
  assert.equal(Buffer.compare(runs[2].files['chipdb.bin'], correctedChipdb(await nextpnrChipdb(part, 'GW1N-1'))), 0);
});

test('a database that could not be read: the run fails, the next one reads it again', async () => {
  const runs = [];
  let fail = true;
  const io = gowinIo(async () => pkg(FAULTY_VERSION, runs), async file => { if (fail) throw new Error('offline'); return part(+/\.(\d+)\.tar$/.exec(file)[1]); });
  await assert.rejects(io.run(ARGS, FILES), /^Error: offline$/);
  fail = false;
  await io.run(ARGS, FILES);
  assert.equal(runs.length, 1);
  await assert.rejects(gowinIo(async () => pkg(FAULTY_VERSION, runs), async () => null).run(ARGS, FILES), /^Error: no resources in nextpnr-himbaechel-gowin's package$/);
});

test('another version of the package, or a database without the fault: nextpnr runs on the package\'s own, the build not stopped', async () => {
  const runs = [];
  await gowinIo(async () => pkg('0.12.0-dev.870', runs), () => assert.fail('its resources read')).run(ARGS, FILES);
  // (a resource part of one file, a database cut short)
  const tar = new Uint8Array(2048), name = 'himbaechel/gowin/chipdb-GW2A-18C.bin';
  tar.set(Buffer.from(name)); tar.set(Buffer.from('00000000144\0'), 124); tar[156] = 0x30; tar.fill(7, 512, 612);
  await gowinIo(async () => pkg(FAULTY_VERSION, runs), async f => (/\.0\.tar$/.test(f) ? tar : null)).run(ARGS, FILES);
  assert.deepEqual(runs, [{ args: ARGS, files: FILES }, { args: ARGS, files: FILES }]);
});
