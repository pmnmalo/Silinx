// A drive a Gowin pin does not have at its I/O standard (#11472): refused with those the pin has, where the .fs had the pin's drive with no
// fuses, another one, and no word. The drives are each I/O tile type's own: on the GW1N-9C 20 and 24 mA at LVCMOS33 are not on every pin. The
// drives expected are the chip databases' (Apicula's), read here apart from place.js. The GW5A's: gowin-gw5a-pins.test.js (#11466).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build, database, sha } from './gowin-pack-lib.mjs';
import { gowinPack } from '../packages/silinx-fpga/src/fpga/gowin/pack.js';
import { ATTRIDS } from '../packages/silinx-fpga/src/fpga/gowin/attrids.js';

const PASS = 'module t(input a, output z); assign z = a; endmodule';
const N9 = { device: 'gw1nr-9c', pkg: 'qn88', speed: '-6' }, N20 = { device: 'gw2ar-18c', pkg: 'qn88', speed: '-8' };
const cst = (a, z, std, d) => `IO_LOC "a" ${a};\nIO_LOC "z" ${z};\nIO_PORT "a" IO_TYPE=${std};\nIO_PORT "z" IO_TYPE=${std}${d ? ` DRIVE=${d}` : ''};\n`;
const warnings = log => log.filter(l => /warning/i.test(l));

test('#11472 the Tang Nano 9K\'s and 20K\'s pins: a drive the pin has not is refused with those it has; each it has has a .fs of its own', { timeout: 240000 }, async () => {
  for (const [part, a, z, std, has, not] of [[N9, 27, 26, 'LVCMOS33', [4, 8, 12, 16], [2, 24]], [N9, 27, 26, 'LVCMOS18', [4, 8, 12], [16, 24]], [N20, 26, 25, 'LVCMOS33', [4, 8, 12, 16, 20, 24], [2]]]) {
    const run = d => build('t', { text: PASS, cst: cst(a, z, std, d) }, part), files = new Set();
    for (const d of has) {
      const { r, log, files: f } = await run(d);
      assert.ok(r.ok, `${std} ${d}: ${r.error}`);
      assert.deepEqual(warnings(log), []);
      files.add(sha(f['t.fs']));
    }
    assert.equal(files.size, has.length, `${part.device} ${std}`);
    for (const d of not) {
      const { r, log } = await run(d);
      assert.equal(r.ok, false, `${std} ${d}`);
      assert.match(r.error, new RegExp(`gowin_pack: \\S+: the ${part === N9 ? 'GW1N-9C' : 'GW2A-18C'}'s pin has no DRIVE=${d} at ${std}: ${has.join(', ')} \\(mA\\)$`));
      assert.deepEqual(warnings(log), []);
    }
  }
});

test('#11472 no drive asked for, or a standard by its other name: as before', { timeout: 120000 }, async () => {
  const fs = async (std, d) => { const { r, log, files } = await build('t', { text: PASS, cst: cst(27, 26, std, d) }, N9); assert.ok(r.ok, r.error); assert.deepEqual(warnings(log), []); return sha(files['t.fs']); };
  assert.equal(await fs('LVCMOS33'), await fs('LVCMOS33', 8));
  assert.equal(await fs('LVCMOS18'), await fs('LVCMOS18', 8));
  // (LVTTL33 is LVCMOS33's fuses: the same drives)
  assert.match((await build('t', { text: PASS, cst: cst(27, 26, 'LVTTL33', 24) }, N9)).r.error, /has no DRIVE=24 at LVTTL33: 4, 8, 12, 16 \(mA\)$/);
});

test('#11472 the drives of every I/O table: 8 mA, the default, among them wherever a table has any but at 1.2 V; a table with none takes any', async () => {
  const drives = {};
  for (const chip of ['GW1N-9C', 'GW1NZ-1', 'GW1NS-4', 'GW2A-18C']) {
    const db = await database(chip), code = (k, v) => db.logicinfo.get('IOB').get(`${ATTRIDS.iob.ids[k]},${ATTRIDS.iob.vals[v]}`);
    for (const std of ['LVCMOS33', 'LVCMOS25', 'LVCMOS18', 'LVCMOS15']) for (const tables of db.longval.values()) for (const [name, records] of tables) {
      if (!/^IOB[A-J]$/.test(name)) continue;
      const own = [...records.keys()].map(k => k.split(',').map(Number)).filter(k => k.includes(code('IO_TYPE', std)));
      const has = [2, 4, 6, 8, 12, 16, 20, 24].filter(d => own.some(k => k.includes(code('DRIVE', String(d)))));
      assert.ok(!has.length || has.includes(8), `${chip} ${name} ${std}`);
      (drives[`${chip} ${std}`] ??= new Set()).add(has.join(' '));
    }
  }
  assert.deepEqual([...drives['GW1N-9C LVCMOS33']].sort(), ['4 8 12 16', '4 8 12 16 20 24']);
  assert.deepEqual([...drives['GW1N-9C LVCMOS18']], ['4 8 12']);
  // (a table with none: the GW1NZ-1's tile type 92; its pin's drive is not known, so any is taken)
  const { files } = await build('t', { text: PASS, cst: cst(27, 26, 'LVCMOS33', 8) }, N9), db = await database();
  const set = drive => { const routed = JSON.parse(files['open/routed.json']); for (const c of Object.values(routed.modules.t?.cells ?? routed.modules.top.cells)) for (const k of Object.keys(c.attributes)) if (/DRIVE=/.test(k)) { delete c.attributes[k]; c.attributes[`&DRIVE=${drive}`] = '1'; } return routed; };
  assert.throws(() => gowinPack(set(24), db), /has no DRIVE=24 at LVCMOS33: 4, 8, 12, 16 \(mA\)$/);
  for (const tables of db.longval.values()) for (const [name, records] of tables) if (/^IOB/.test(name)) for (const k of [...records.keys()]) if (['2', '4', '6', '8', '12', '16', '20', '24'].some(d => k.split(',').map(Number).includes(db.logicinfo.get('IOB').get(`${ATTRIDS.iob.ids.DRIVE},${ATTRIDS.iob.vals[d]}`)))) records.delete(k);
  assert.doesNotThrow(() => gowinPack(set(24), db));
});
