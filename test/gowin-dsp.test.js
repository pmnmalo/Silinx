// gowin_pack's DSPs (#4333): Silinx's port (packages/silinx-fpga/src/fpga/gowin/dsp.js, dsp-multalu.js) against Apicula 0.32's
// own gowin_pack, on the designs of test/fixtures/gowin-pack/designs.mjs (DSP) built by the flow on the Tang Nano 9K:
// MULTALU18X18 in its three modes (one design with two of them on two clocks, their enables and resets), MULTALU36X18,
// MULTADDALU18X18, MULT36X36, ALU54D, PADD9 and PADD18, registered or not, synchronous or asynchronous; their .fs byte for byte
// Apicula's. Where Silinx departs from Apicula 0.32 on purpose (a reset mode or a BSEL_MODE left out, #11456), the .fs is Apicula's
// once that is taken back; what it says instead is read in test/gowin-dsp-registers.test.js. An ALU54D without its B_ADD_SUB refused
// (Apicula fails on it). The GW5A's DSPs: test/gowin-dsp-gw5a.test.js (#7041).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { DSP } from './fixtures/gowin-pack/designs.mjs';
import { REF, sha, build, cellCounts, database } from './gowin-pack-lib.mjs';
import { withoutAttribute, withoutClamp } from './gowin-fs-lib.mjs';
import { gowinPack } from '../packages/silinx-fpga/src/fpga/gowin/pack.js';

// Apicula 0.32 takes a reset mode left out as asynchronous, and writes neither value of a BSEL_MODE left out
const RESET = { MULT: 'MULT_RESET_MODE', PADD: 'PADD_RESET_MODE', ALU5: 'ALU_RESET_MODE' };
describe('the DSPs from HDL to the .fs: Apicula\'s byte for byte', { concurrency: 2 }, () => {
  for (const [name, d] of Object.entries(DSP)) test(name, { timeout: 120000 }, async () => {
    const { r, log, files } = await build(name, d);
    assert.ok(r.ok, r.error);
    const text = files['open/routed.json'], routed = JSON.parse(text), db = await database();
    assert.deepEqual(cellCounts(text, Object.keys(d.cells)), d.cells);
    assert.deepEqual(log.filter(l => /warning/i.test(l)), d.warnings || []);
    assert.equal(sha(text), REF[name].routed, `${name}: the routed design is not the reference's`);
    let departs = false;
    for (const c of Object.values(routed.modules.top.cells)) {
      const mode = RESET[c.type.slice(0, 4)];
      if (!(c.type in d.cells) || !mode) continue;
      if (!(mode in c.parameters)) { c.parameters[mode] = 'ASYNC'; departs = true; }
      if (/^PADD/.test(c.type) && !('BSEL_MODE' in c.parameters)) { for (const n of [182, 184]) withoutAttribute(db, 'DSP', /^DSP/, n, 2); departs = true; }
    }
    const fsText = departs ? gowinPack(routed, db) : files[`${name}.fs`];
    assert.equal(fsText.length, REF[name].fsBytes);
    assert.equal(sha(await withoutClamp(fsText, text, 'GW1N-9C')), REF[name].fs, `${name}: the .fs is not Apicula's`);
  });
});

test('an ALU54D without B_ADD_SUB refused', async () => {
  const db = await database();
  const routed = JSON.parse((await build('alu54', DSP.alu54)).files['open/routed.json']);
  const alu = Object.values(routed.modules.top.cells).find(c => c.type === 'ALU54D');
  delete alu.parameters.B_ADD_SUB;
  assert.throws(() => gowinPack(routed, db), /^Error: gowin_pack: the ALU54D has no parameter B_ADD_SUB$/);
});
