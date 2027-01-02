// gowin_pack's differential, MIPI and I3C I/O (#4333): Silinx's port (packages/silinx-fpga/src/fpga/gowin/place.js) against
// Apicula 0.32's own gowin_pack, on the designs of test/fixtures/gowin-pack/designs.mjs (DIFF_IO) built by the flow on the Tang
// Nano 9K: the true LVDS (IOR11, pins 62 / 61) and emulated (IOT12, pins 80 / 79) outputs, tristates and inputs, the emulated
// bidirectional buffer, an ODDR on an LVDS pair, MIPI's output and input, I3C's buffer, and the user flash; their .fs byte for
// byte Apicula's. An LVDS input's cell has two fuses fewer than Apicula 0.32's (#11460): with them put back, Apicula's byte for byte;
// the LVDS outputs' bank is at their voltage (#11454), Apicula 0.32's with the fuses of that put back;
// a pin's drive never another cell's matter (#11455), read back from the .fs by test/gowin-fs-lib.mjs. A pair on the wrong pins refused with Apicula's messages. A pair's IO_LOC on its P port with both pins (#4351).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DIFF_IO } from './fixtures/gowin-pack/designs.mjs';
import { REF, sha, cellCounts, checkDesign, build, database } from './gowin-pack-lib.mjs';
import { readFs, tileFuses, withFuses } from './gowin-fs-lib.mjs';
import { gowinPack } from '../packages/silinx-fpga/src/fpga/gowin/pack.js';

// (#11460) the fuses of an unused LVCMOS12 pin, which Apicula 0.32 adds to a differential input's: the cell, the fuses
const UNUSED = { tlvdsi: [11, 47, ['13,62', '23,63']], elvdsi: [1, 12, ['0,48', '3,5']] };
// (#11454) the outputs' bank voltage, 1.2 V in Apicula 0.32: with the fuses that say so put back (Apicula 2b32dffb's reference), its own
const VENDOR = JSON.parse(fs.readFileSync(new URL('./fixtures/gowin-pack/apicula-2b32dffb-fuses.json', import.meta.url), 'utf8')).designs;
// (one of them 0.32 sets too in these, whose bank has two outputs: its voltage as the cells are in order, #12073)
const BOTH = { elvds: ['R29C1', '18,5'], elvdst: ['R29C1', '18,5'], elvdsio: ['R29C1', '18,5'] };
async function checkOutput(name, d) {
  const { r, log, files } = await build(name, d), routed = files['open/routed.json'], db = await database();
  assert.ok(r.ok, r.error);
  assert.deepEqual(cellCounts(routed, Object.keys(d.cells)), d.cells);
  assert.deepEqual(log.filter(l => /warning/i.test(l)), d.warnings || []);
  assert.equal(sha(routed), REF[name].routed, `${name}: the routed design is not the reference's`);
  let text = files[`${name}.fs`];
  for (const [tile, { set, clear }] of Object.entries(VENDOR[name].tiles)) {
    const [, row, col] = /^R(\d+)C(\d+)$/.exec(tile).map(Number);
    const own = set.filter(f => !(BOTH[name]?.[0] === tile && BOTH[name][1] === f));
    if (own.length) text = withFuses(text, db, row, col, own, '0');
    if (clear.length) text = withFuses(text, db, row, col, clear);
  }
  assert.equal(sha(text), REF[name].fs, `${name}: the .fs is not Apicula's but for the bank's voltage`);
}
async function check(name, d) {
  if (VENDOR[name]) return checkOutput(name, d);
  if (!UNUSED[name]) return checkDesign(name, d);
  const { r, log, files } = await build(name, d), routed = files['open/routed.json'], text = files[`${name}.fs`], db = await database();
  assert.ok(r.ok, r.error);
  assert.deepEqual(cellCounts(routed, Object.keys(d.cells)), d.cells);
  assert.deepEqual(log.filter(l => /warning/i.test(l)), d.warnings || []);
  assert.equal(sha(routed), REF[name].routed, `${name}: the routed design is not the reference's`);
  const [row, col, fuses] = UNUSED[name], set = tileFuses(readFs(text, db), db, row, col);
  assert.deepEqual(fuses.filter(f => set.has(f)), []);
  assert.equal(sha(withFuses(text, db, row, col, fuses)), REF[name].fs, `${name}: the .fs is not Apicula's but for the unused pin's fuses`);
}

describe('the differential, MIPI and I3C I/O from HDL to the .fs: Apicula\'s byte for byte', { concurrency: 2 }, () => {
  for (const [name, d] of Object.entries(DIFF_IO)) test(name, { timeout: 120000 }, () => check(name, d));
});

test('a differential pair on the wrong pins: refused with Apicula\'s messages', async () => {
  const db = await database();
  const routed = async name => JSON.parse((await build(name, DIFF_IO[name])).files['open/routed.json']);
  const pair = net => Object.values(net.modules.top.cells).filter(c => c.parameters.DIFF);
  const refused = (net, change, message) => { pair(net).forEach(change); assert.throws(() => gowinPack(net, db), message); };
  // (gowin_pack 0.32's ValueErrors on the same routed designs, changed alike)
  refused(await routed('tlvds'), c => { c.parameters.DIFF_TYPE = 'ELVDS_OBUF'; }, /^Error: gowin_pack: Cannot place p_OBUF_O at IOR11A - it is a true lvds pin$/);
  refused(await routed('elvds'), c => { c.parameters.DIFF_TYPE = 'TLVDS_OBUF'; }, /^Error: gowin_pack: Cannot place p_OBUF_O at IOT12A - it is an emulated lvds pin$/);
  refused(await routed('tlvds'), c => { c.attributes.NEXTPNR_BEL = c.attributes.NEXTPNR_BEL.replace(/IOB([AB])$/, (m, x) => (x === 'A' ? 'IOBB' : 'IOBA')); },
    /^Error: gowin_pack: Cannot place p_OBUF_O at IOR11B - not a P pin$/);
  // the ADC's differential input, not ported (Apicula fails on the GW1N-9C with a KeyError)
  refused(await routed('tlvdsi'), c => { c.parameters.DIFF_TYPE = 'TLVDS_IBUF_ADC'; }, /^Error: gowin_pack: the primitive ADC's input \(p_IBUF_I\) is not supported yet$/);
});

// (#4351) Gowin's convention: a differential pair's IO_LOC on its P port names both pins ("p" 62,61), its N port none: the N port
// at the second, the routed design and the .fs the same as with an IO_LOC on each port (an output, an input, a bidirectional pair)
describe('#4351 a differential pair\'s IO_LOC with both pins on its P port: the same .fs as an IO_LOC on each port', { concurrency: 2 }, () => {
  for (const [name, pins] of [['tlvds', '62,61'], ['tlvdsi', '62,61'], ['elvdsio', '80,79']]) {
    test(name, { timeout: 120000 }, () => {
      const d = DIFF_IO[name], [p] = pins.split(',');
      const cst = d.cst.replace(/IO_LOC "p" \d+;\n/, `IO_LOC "p" ${pins};\n`).replace(/IO_LOC "n" \d+;\n/, '');
      assert.match(cst, new RegExp(`IO_LOC "p" ${p},`));
      assert.doesNotMatch(cst, /"n"/);
      return check(name, { ...d, cst });
    });
  }
});

test('#4351 a two-pin IO_LOC on a port no differential buffer pairs, or with its N port elsewhere: refused, named', async () => {
  const d = DIFF_IO.tlvds;
  // the N port's own IO_LOC at the pair's second pin: as before
  assert.ok((await build('tlvds', { ...d, cst: d.cst.replace('IO_LOC "p" 62;', 'IO_LOC "p" 62,61;') })).r.ok);
  const failed = async cst => { const { r, log } = await build('tlvds', { ...d, cst }); assert.equal(r.ok, false); return [r.error, log.filter(l => /warning|error/i.test(l))]; };
  assert.deepEqual(await failed(d.cst.replace('IO_LOC "p" 62;', 'IO_LOC "p" 62,61;').replace('IO_LOC "n" 61;', 'IO_LOC "n" 60;')), [
    'IO_LOC "p" 62,61: its N port n has IO_LOC 60, not 61',
    ['ERROR:Silinx - IO_LOC "p" 62,61: its N port n has IO_LOC 60, not 61']]);
  // (a one-bit vector's led[0] named as nextpnr names it, led)
  assert.deepEqual(await failed(d.cst.replace('IO_LOC "led[0]" 10;', 'IO_LOC "led[0]" 10,11;')), [
    'IO_LOC "led" 10,11: led is no differential buffer\'s P port, so 11 is no port\'s pin',
    ['ERROR:Silinx - IO_LOC "led" 10,11: led is no differential buffer\'s P port, so 11 is no port\'s pin']]);
  // (its N port, not its P port: no buffer's P port either)
  assert.deepEqual((await failed(d.cst.replace('IO_LOC "p" 62;', '').replace('IO_LOC "n" 61;', 'IO_LOC "n" 61,62;')))[0],
    'IO_LOC "n" 61,62: n is no differential buffer\'s P port, so 62 is no port\'s pin');
});

// (#11455) Apicula 0.32 drops every pin's drive when the last cell it places, the first by name, is an LVDS buffer
test('#11455 an output\'s drive with an LVDS output in the design: its fuses in the .fs, whatever the ports\' names', { timeout: 120000 }, async () => {
  // (16 mA's fuses in the pin's cell, by Apicula 0.32's database; the ones of 8 mA among them)
  const MA16 = ['1,67', '5,63', '6,62', '8,64', '9,65', '10,65'];
  const drive = async (out, ma) => {
    const text = `module drv(input x, output ${out}, output p, output n);\n  assign ${out} = x;\n  TLVDS_OBUF u (.I(x), .O(p), .OB(n));\nendmodule\n`;
    const cst = `IO_LOC "x" 25;\nIO_LOC "${out}" 63;\nIO_LOC "p" 62;\nIO_LOC "n" 61;\nIO_PORT "${out}" IO_TYPE=LVCMOS33 DRIVE=${ma};\n`;
    const { r, log, files } = await build('drv', { text, cst });
    assert.ok(r.ok, r.error);
    assert.deepEqual(log.filter(l => /warning/i.test(l)), []);
    const db = await database();
    const set = tileFuses(readFs(files['drv.fs'], db), db, 5, 47);
    return MA16.filter(f => set.has(f));
  };
  assert.deepEqual([await drive('a', 16), await drive('z', 16)], [MA16, MA16]);
  const a8 = await drive('a', 8);
  assert.ok(a8.length < MA16.length);
  assert.deepEqual(await drive('z', 8), a8);
});
