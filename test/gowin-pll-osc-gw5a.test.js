// gowin_pack's PLLA and OSCA on the GW5A-25A (#7041, the Tang Primer 25K): Silinx's port (packages/silinx-fpga/src/fpga/gowin/
// pll-osc.js, place.js, pack.js's slots) against Apicula 0.32's own gowin_pack, run offline on the designs of
// test/fixtures/gowin-pack/designs-gw5a.mjs (GW5A_CLOCKS) routed by the flow on the Tang Primer 25K (apicula-0.32-gw5a-25a.json,
// primitives: the SHA-256 of their routed designs and of Apicula's .fs): the PLLA with one output and three, its VCO under and
// over 1400 MHz, another reference, a phase and a duty, two PLLs (two slots), a PLL and an initialized block SRAM (the slot's
// CRC going on into the block SRAMs' lines); the OSCA by 10, 3 and 128. Each clock checked at its own frequency
// (gowin-clocks.js). The charge pump against Apicula's calc_pll_pump's values; a PLLA's parameters refused as gowin_pack fails.
// (the pins a design uses have their own fuses alone, #11466: its .fs is Apicula 0.32's once an unused pin's are put back, asApicula032)
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { runFlow, nextpnrGowinNode, yosysNode } from '../packages/silinx-fpga/src/node.js';
import { pllPump, pllaAttrs, oscAttrs } from '../packages/silinx-fpga/src/fpga/gowin/pll-osc.js';
import { pllaFrequencies, oscFrequency, gowinClocks } from '../packages/silinx-fpga/src/gowin-clocks.js';
import { loadChipdb } from '../packages/silinx-fpga/src/fpga/gowin/chipdb.js';
import { gowinPack } from '../packages/silinx-fpga/src/fpga/gowin/pack.js';
import { installedPackageFile } from '../packages/silinx-fpga/src/nextpnr-gowin-node.js';
import { apyculaDatabase } from '../packages/silinx-fpga/src/fpga/gowin/gowin-files.js';
import { gowinResourcePart } from '../packages/silinx-fpga/src/nextpnr-gowin-io.js';
import { GW5A_CLOCKS } from './fixtures/gowin-pack/designs-gw5a.mjs';
import { asApicula032 } from './gowin-fs-lib.mjs';

const REF = JSON.parse(fs.readFileSync(new URL('./fixtures/gowin-pack/apicula-0.32-gw5a-25a.json', import.meta.url), 'utf8')).primitives;
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const database = async () => loadChipdb(await apyculaDatabase(i => installedPackageFile('@yowasp/nextpnr-himbaechel-gowin', gowinResourcePart(i)), 'GW5A-25A'));
const b32 = n => n.toString(2).padStart(32, '0');   // (Yosys's integer parameters)

const gowin = nextpnrGowinNode();
async function build(name) {
  const d = GW5A_CLOCKS[name], log = [], files = {};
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

describe('the PLLA and the OSCA from HDL to the .fs on the GW5A-25A: Apicula\'s byte for byte', { concurrency: 2 }, () => {
  test('every design has its reference', () => assert.deepEqual(Object.keys(GW5A_CLOCKS).filter(k => !(k in REF)), []));
  for (const [name, d] of Object.entries(GW5A_CLOCKS)) {
    test(name, { timeout: 300000 }, async () => {
      const { r, log, files } = await build(name);
      assert.ok(r.ok, r.error);
      const routed = files['open/routed.json'];
      assert.deepEqual(counts(routed, Object.keys(d.cells)), d.cells);
      // each clock at its own frequency, met; no warning
      assert.deepEqual(r.report.par.fmax.map(f => [f.clock, f.constraint]), d.clocks);
      assert.deepEqual(log.filter(l => /^Clock /.test(l)).map(l => l.replace(/: [\d.]+ MHz/, ': N MHz')), d.clocks.map(([c, f]) => `Clock ${c}: N MHz (met, ${f} MHz asked)`));
      assert.deepEqual(log.filter(l => /warning/i.test(l)), []);
      assert.equal(sha(routed), REF[name].routed, `${name}: the routed design is not the reference's`);
      const fsText = files[`${name}.fs`];
      assert.equal(fsText.length, REF[name].fsBytes);
      assert.equal(sha(await asApicula032(fsText, routed)), REF[name].fs, `${name}: the .fs is not Apicula's`);
      // (a PLL's slot after the grid: its preamble, then each slot's header, slot_idx 6 the PLL at X0Y27's)
      const lines = Buffer.from(fsText).toString().split('\n'), pre = lines.indexOf('0110101000000000000000000000000000000000000000000000000011111111');
      assert.equal(pre >= 0, name.startsWith('plla'));
      if (pre >= 0) assert.equal(lines.filter(l => /^01101010(00000000){6}000001[01][01]$/.test(l)).length, d.cells.PLLA);
    });
  }
});

test('the charge pump on the GW5A-25A: Apicula\'s calc_pll_pump\'s (input range, current, resistor)', () => {
  // (calc_pll_pump(fref, fvco) run in Apicula 0.32 with device GW5A-25A: its K1 120, or 240 from a VCO of 1400 MHz)
  const want = [[25, 800, [16, 230, 4]], [25, 1500, [16, 210, 4]], [10, 900, [16, 180, 5]], [50, 1600, [32, 110, 4]], [6.25, 800, [16, 70, 6]],
    [100, 1200, [64, 80, 4]], [400, 1600, [224, 220, 2]]];
  for (const [fref, fvco, w] of want) assert.deepEqual(pllPump('GW5A-25A', fref, fvco), w, `${fref} ${fvco}`);
});

test('the PLLA\'s parameters: every divider binary, as gowin_pack reads them; an unknown one refused; the OSCA by 3, odd, its code 0', async () => {
  const db = await database(), ok = { FCLKIN: '50', IDIV_SEL: b32(1), FBDIV_SEL: b32(1), MDIV_SEL: b32(16), ...Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map(i => [`ODIV${i}_SEL`, b32(8)])) };
  assert.ok(pllaAttrs(db, ok).size > 30);
  // (gowin_pack's own defaults, 8 written in decimal: it fails with a ValueError on a PLLA without its MDIV_SEL or an ODIVn_SEL)
  const { MDIV_SEL, ...noMdiv } = ok, { ODIV4_SEL, ...noOdiv4 } = ok;
  assert.throws(() => pllaAttrs(db, noMdiv), /^Error: gowin_pack: the PLLA's MDIV_SEL is 8, not a binary number \(gowin_pack's defaults' 8s are not: give the PLLA its MDIV_SEL and every ODIVn_SEL\)$/);
  assert.throws(() => pllaAttrs(db, noOdiv4), /the PLLA's ODIV4_SEL is 8, not a binary number/);
  assert.throws(() => pllaAttrs(db, { ...ok, IDIV_SEL: b32(0) }), /^Error: gowin_pack: the PLLA's IDIV_SEL is 0 \(gowin_pack divides by it\)$/);
  // (an attribute gowin_pack has no id for: its KeyError)
  assert.throws(() => pllaAttrs(db, { ...ok, CLKIN0_SEL: b32(1) }), /^Error: gowin_pack: the PLLA's A_CLKIN0_SEL = 1 has no code$/);
  // (an input frequency out of its range: 100 MHz, as gowin_pack takes it)
  assert.deepEqual([...pllaAttrs(db, { ...ok, FCLKIN: '900' })], [...pllaAttrs(db, { ...ok, FCLKIN: '100' })]);
  assert.deepEqual([...oscAttrs(db, 'OSCA', { FREQ_DIV: b32(3) }, 'GW5A-25A')], [...oscAttrs(db, 'OSCA', { FREQ_DIV: b32(0) }, 'GW5A-25A')]);
  assert.throws(() => oscAttrs(db, 'OSCA', { FREQ_DIV: b32(5) }, 'GW5A-25A'), /^Error: gowin_pack: Divisor of OSCA must be even$/);
  assert.throws(() => oscAttrs(db, 'OSC', { FREQ_DIV: b32(3) }, 'GW1N-9C'), /^Error: gowin_pack: Divisor of OSC must be even$/);
});

test('the PLLA\'s and the OSCA\'s frequencies: VCO = FCLKIN / IDIV x FBDIV x MDIV, CLKOUTn = VCO / ODIVn, those on; OSCA 210 MHz / FREQ_DIV', () => {
  const odivs = o => Object.fromEntries(o.map((v, i) => [`ODIV${i}_SEL`, b32(v)]));
  // (every output on by default, as gowin_pack has them)
  assert.deepEqual(pllaFrequencies({ FCLKIN: '50', IDIV_SEL: b32(1), FBDIV_SEL: b32(1), MDIV_SEL: b32(16), ...odivs([8, 8, 8, 8, 8, 8, 8]) }),
    { CLKOUT0: 100, CLKOUT1: 100, CLKOUT2: 100, CLKOUT3: 100, CLKOUT4: 100, CLKOUT5: 100, CLKOUT6: 100 });
  assert.deepEqual(pllaFrequencies({ FCLKIN: '50 ', IDIV_SEL: b32(1), FBDIV_SEL: b32(1), MDIV_SEL: b32(30), ...odivs([15, 20, 60]),
    CLKOUT3_EN: 'FALSE', CLKOUT4_EN: 'false', CLKOUT5_EN: 'FALSE', CLKOUT6_EN: 'FALSE' }), { CLKOUT0: 100, CLKOUT1: 75, CLKOUT2: 25 });
  assert.deepEqual(pllaFrequencies({ FCLKIN: '50', IDIV_SEL: b32(5), MDIV_SEL: b32(90), ...odivs([9]), CLKOUT1_EN: 'FALSE', CLKOUT2_EN: 'FALSE',
    CLKOUT3_EN: 'FALSE', CLKOUT4_EN: 'FALSE', CLKOUT5_EN: 'FALSE', CLKOUT6_EN: 'FALSE' }), { CLKOUT0: 100 });
  // (FCLKIN out of its range: 100 MHz; a fractional divider or an external feedback: not known)
  assert.equal(pllaFrequencies({ FCLKIN: '2', MDIV_SEL: b32(8), ...odivs([8]) }).CLKOUT0, 100);
  assert.equal(pllaFrequencies({ FCLKIN: '50', MDIV_FRAC_SEL: b32(2) }), null);
  assert.equal(pllaFrequencies({ FCLKIN: '50', ODIV0_FRAC_SEL: b32(1) }), null);
  assert.equal(pllaFrequencies({ FCLKIN: '50', CLKFB_SEL: 'EXTERNAL' }), null);
  assert.equal(pllaFrequencies({ FCLKIN: '50', IDIV_SEL: b32(0) }), null);
  assert.equal(oscFrequency('OSCA', { FREQ_DIV: b32(10) }, 'GW5A-25A'), 21);
  assert.equal(oscFrequency('OSCA', {}, 'GW5A-25A'), 2.1);
  // (the SDC: the connected outputs only)
  const netlist = { modules: { top: { cells: {
    u: { type: 'PLLA', parameters: { FCLKIN: '50', IDIV_SEL: b32(1), FBDIV_SEL: b32(1), MDIV_SEL: b32(16), ...odivs([8, 16]) }, connections: { CLKOUT0: [5], CLKOUT1: [6], CLKOUT2: [] } },
    o: { type: 'OSCA', parameters: { FREQ_DIV: b32(3) }, connections: { OSCOUT: [7] } } } } } };
  assert.deepEqual(gowinClocks(netlist, 'top', 'GW5A-25A').clocks.map(c => [c.name, c.mhz]), [['u/CLKOUT0', 100], ['u/CLKOUT1', 50], ['o/OSCOUT', 70]]);
});

test('the GW5A\'s other primitives still refused by name', async () => {
  const routed = JSON.parse(zlib.gunzipSync(fs.readFileSync(new URL('./fixtures/gowin-pack/count-gw5a-25a.routed.json.gz', import.meta.url))));
  const [name, cell] = Object.entries(routed.modules.top.cells).find(([, c]) => c.type === 'LUT4');
  cell.type = 'RAM16SDP4';
  const db = await database();
  assert.throws(() => gowinPack(routed, db, 'GW5A-25A'), err => err.message === `gowin_pack: the primitive RAM16SDP4 (${name}) is not supported on the GW5A-25A yet`);
});
