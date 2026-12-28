// gowin_pack's I/O logic and CLKDIV on the GW5A-25A (#7041, the Tang Primer 25K): Silinx's port (packages/silinx-fpga/src/fpga/
// gowin/iologic.js: set_5a_out_attrs, set_5a_in_attrs, the fast clock's FCLKSELn by its HCLK; hclk.js: set_5a_hclk_attrs)
// against Apicula 0.32's own gowin_pack, run offline on the designs of test/fixtures/gowin-pack/designs-gw5a.mjs (GW5A_IOLOGIC)
// routed by the flow on the Tang Primer 25K (apicula-0.32-gw5a-25a.json, primitives: the SHA-256 of their routed designs and of
// Apicula's .fs): ODDR, ODDRC, IDDR, IDDRC; OSER4 / 8 / 10, OVIDEO, IDES4 / 8 / 10, IVIDEO with a PLLA's 200 MHz and their
// CLKDIV by 2, 4, 5, 3.5 (the 10s' and the videos' aux cells by their main cell's mode). CLKDIV2's attributes: none on the GW5A.
// (the pins a design uses have their own fuses alone, #11466: its .fs is Apicula 0.32's once an unused pin's are put back, asApicula032)
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { runFlow, nextpnrGowinNode, yosysNode } from '../packages/silinx-fpga/src/node.js';
import { hclkAttrs } from '../packages/silinx-fpga/src/fpga/gowin/hclk.js';
import { loadChipdb } from '../packages/silinx-fpga/src/fpga/gowin/chipdb.js';
import { installedPackageFile } from '../packages/silinx-fpga/src/nextpnr-gowin-node.js';
import { apyculaDatabase } from '../packages/silinx-fpga/src/fpga/gowin/gowin-files.js';
import { gowinResourcePart } from '../packages/silinx-fpga/src/nextpnr-gowin-io.js';
import { GW5A_IOLOGIC } from './fixtures/gowin-pack/designs-gw5a.mjs';
import { asApicula032 } from './gowin-fs-lib.mjs';

const REF = JSON.parse(fs.readFileSync(new URL('./fixtures/gowin-pack/apicula-0.32-gw5a-25a.json', import.meta.url), 'utf8')).primitives;
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const database = async () => loadChipdb(await apyculaDatabase(i => installedPackageFile('@yowasp/nextpnr-himbaechel-gowin', gowinResourcePart(i)), 'GW5A-25A'));

const gowin = nextpnrGowinNode();
async function build(name) {
  const d = GW5A_IOLOGIC[name], log = [], files = {};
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

describe('the I/O logic and CLKDIV from HDL to the .fs on the GW5A-25A: Apicula\'s byte for byte', { concurrency: 2 }, () => {
  test('every design has its reference', () => assert.deepEqual(Object.keys(GW5A_IOLOGIC).filter(k => !(k in REF)), []));
  for (const [name, d] of Object.entries(GW5A_IOLOGIC)) {
    test(name, { timeout: 300000 }, async () => {
      const { r, log, files } = await build(name);
      assert.ok(r.ok, r.error);
      const routed = files['open/routed.json'];
      assert.deepEqual(counts(routed, Object.keys(d.cells)), d.cells);
      assert.deepEqual(log.filter(l => /warning/i.test(l)), []);
      // (the parallel clock, its CLKDIV's output, checked at the PLLA's 200 MHz by DIV_MODE, never with no constraint, #7133;
      // nextpnr times it in the serialisers oser8, oser10 and ovideo, the issue's)
      const div = /DIV_MODE\("([\d.]+)"\)/.exec(d.text)?.[1], pclk = r.report.par.fmax.filter(f => f.clock === 'pclk');
      if (['oser8', 'oser10', 'ovideo'].includes(name)) assert.equal(pclk.length, 1, name);
      assert.deepEqual(pclk.map(f => f.constraint), pclk.map(() => +(200 / div).toFixed(2)), name);
      assert.equal(sha(routed), REF[name].routed, `${name}: the routed design is not the reference's`);
      const fsText = files[`${name}.fs`];
      assert.equal(fsText.length, REF[name].fsBytes);
      assert.equal(sha(await asApicula032(fsText, routed)), REF[name].fs, `${name}: the .fs is not Apicula's`);
    });
  }
});

test('a CLKDIV\'s attributes on the GW5A-25A: its divider by its bel\'s last digit, as given; a CLKDIV2\'s none; a divider gowin_pack has no code for refused', async () => {
  const db = await database();
  assert.deepEqual(hclkAttrs(db, 'GW5A-25A', { DIV_MODE: '2' }, 'HCLK0_SECT1', 'CLKDIV2', 'u').size, 0);
  const four = hclkAttrs(db, 'GW5A-25A', { DIV_MODE: '4' }, 'HCLK1', 'CLKDIV', 'u');
  assert.ok(four.size > 0);
  assert.notDeepEqual([...four], [...hclkAttrs(db, 'GW5A-25A', { DIV_MODE: '4' }, 'HCLK0', 'CLKDIV', 'u')]);
  assert.throws(() => hclkAttrs(db, 'GW5A-25A', { DIV_MODE: '2.5' }, 'HCLK1', 'CLKDIV', 'u'), /^Error: gowin_pack: Invalid DIV_MODE 2.5 for CLKDIV u on device GW5A-25A$/);
});
