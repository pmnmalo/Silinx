// gowin_pack's DSPs on the GW5A-25A (#7041, the Tang Primer 25K): Silinx's port (packages/silinx-fpga/src/fpga/gowin/dsp-gw5a.js:
// set_mult12x12_attrs, set_multalu27x18_attrs, set_multaddalu12x12_attrs, their table 5A_DSP; the GW5A's two aux cells, pack.js)
// against Apicula 0.32's own gowin_pack, run offline on the designs of test/fixtures/gowin-pack/designs-gw5a.mjs (GW5A_DSP) routed
// by the flow on the Tang Primer 25K (apicula-0.32-gw5a-25a.json, primitives: the SHA-256 of their routed designs and of Apicula's
// .fs): MULT12X12 (with its registers, the macro's two), MULTALU27X18, MULTADDALU12X12, MULT27X36 (nextpnr's two MULTALU27X18,
// its main and aux). A parameter the table has none for refused; PRE_LOAD's 48 bits.
// (the pins a design uses have their own fuses alone, #11466: its .fs is Apicula 0.32's once an unused pin's are put back, asApicula032)
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { runFlow, nextpnrGowinNode, yosysNode } from '../packages/silinx-fpga/src/node.js';
import { gw5aDspAttrs } from '../packages/silinx-fpga/src/fpga/gowin/dsp-gw5a.js';
import { loadChipdb } from '../packages/silinx-fpga/src/fpga/gowin/chipdb.js';
import { installedPackageFile } from '../packages/silinx-fpga/src/nextpnr-gowin-node.js';
import { apyculaDatabase } from '../packages/silinx-fpga/src/fpga/gowin/gowin-files.js';
import { gowinResourcePart } from '../packages/silinx-fpga/src/nextpnr-gowin-io.js';
import { GW5A_DSP } from './fixtures/gowin-pack/designs-gw5a.mjs';
import { asApicula032 } from './gowin-fs-lib.mjs';

const REF = JSON.parse(fs.readFileSync(new URL('./fixtures/gowin-pack/apicula-0.32-gw5a-25a.json', import.meta.url), 'utf8')).primitives;
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const database = async () => loadChipdb(await apyculaDatabase(i => installedPackageFile('@yowasp/nextpnr-himbaechel-gowin', gowinResourcePart(i)), 'GW5A-25A'));

const gowin = nextpnrGowinNode();
async function build(name) {
  const d = GW5A_DSP[name], log = [], files = {};
  const io = { log: l => log.push(l), sources: () => [{ path: `${name}.v`, lang: 'verilog', text: d.text }], ucf: d.cst, ucfName: `${name}.cst`,
    yosys: yosysNode, nextpnr: { gowin }, write: (n, x) => { files[n] = x; return `build/${n}`; }, read: n => files[n] ?? null, save: () => {} };
  const r = await runFlow({ top: name, family: 'gowin', device: 'gw5a-25a', pkg: 'mg121', speed: '-1', steps: ['synth', 'translate', 'par', 'bitgen'] }, io);
  return { r, log, files };
}
const counts = (routed, types) => {
  const n = Object.fromEntries(types.map(t => [t, 0]));
  for (const c of Object.values(JSON.parse(routed).modules.top.cells)) if (c.type in n) n[c.type]++;
  return n;
};

describe('the DSPs from HDL to the .fs on the GW5A-25A: Apicula\'s byte for byte', { concurrency: 2 }, () => {
  test('every design has its reference', () => assert.deepEqual(Object.keys(GW5A_DSP).filter(k => !(k in REF)), []));
  for (const [name, d] of Object.entries(GW5A_DSP)) {
    test(name, { timeout: 300000 }, async () => {
      const { r, log, files } = await build(name);
      assert.ok(r.ok, r.error);
      const routed = files['open/routed.json'];
      assert.deepEqual(counts(routed, Object.keys(d.cells)), d.cells);
      assert.deepEqual(log.filter(l => /warning/i.test(l)), []);
      assert.equal(sha(routed), REF[name].routed, `${name}: the routed design is not the reference's`);
      const fsText = files[`${name}.fs`];
      assert.equal(fsText.length, REF[name].fsBytes);
      assert.equal(sha(await asApicula032(fsText, routed)), REF[name].fs, `${name}: the .fs is not Apicula's`);
    });
  }
});

test('a GW5A DSP\'s parameter its table has none for refused, as gowin_pack refuses it; PRE_LOAD\'s 48 bits, its last or repeated', async () => {
  const db = await database();
  assert.throws(() => gw5aDspAttrs(db, 'MULT12X12', { NONSENSE: 'BYPASS' }, '00', {}), /^Error: gowin_pack: Unknown NONSENSE parameter for MULT12X12\.$/);
  assert.throws(() => gw5aDspAttrs(db, 'MULTADDALU12X12', { NONSENSE: '0' }, '00', {}), /^Error: gowin_pack: Unknown NONSENSE parameter for MULTADDALU12X12\.$/);
  // (PRE_LOAD 1010 repeated 12 times, or a 60-bit value's last 48: the same bits when they agree)
  const short = gw5aDspAttrs(db, 'MULTADDALU12X12', { PRE_LOAD: '1010' }, '00', {});
  assert.deepEqual([...short], [...gw5aDspAttrs(db, 'MULTADDALU12X12', { PRE_LOAD: `000000000000${'1010'.repeat(12)}` }, '00', {})]);
  assert.notDeepEqual([...short], [...gw5aDspAttrs(db, 'MULTADDALU12X12', { PRE_LOAD: '0' }, '00', {})]);
  // (the macro's first and second 12x12 multipliers: their own enables)
  assert.notDeepEqual([...gw5aDspAttrs(db, 'MULT12X12', {}, '00', {})], [...gw5aDspAttrs(db, 'MULT12X12', {}, '01', {})]);
});
