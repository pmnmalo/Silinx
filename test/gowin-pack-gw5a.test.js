// gowin_pack on the GW5A-25A (#6642, the Tang Primer 25K): Silinx's port byte for byte against Apicula 0.32's own gowin_pack
// (run offline: gowin_pack --sspi_as_gpio [--cpu_as_gpio] -d GW5A-25A, its .fs's SHA-256 here) on two designs routed by
// nextpnr-himbaechel-gowin 0.11.825 (seed 1, --vopt sspi_as_gpio, synth_gowin -family gw5a -nolutram) on the GW5A-LV25MG121NC1/I0:
// a counter clocked on E2 (its clock's spine and its enable, the GSR's and configuration's tile types 49, 83 and 51, the I/O at
// LVCMOS33 with their fuses in another cell, the transposed frames and the footer's extra command) and twelve initialized ROMs
// (the block SRAMs' initial values, written after the grid by runs of neighbouring blocks, two in a column); the clock wires'
// numbers (wirenames.clknumbers), is_clock_pip, gw5_hclk_idx; the primitives not ported refused (the PLLA, OSCA, I/O logic, CLKDIV and DCS ported: #7041).
// (the pins a design uses have their own fuses alone, #11466: its .fs is Apicula 0.32's once an unused pin's are put back, asApicula032)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { loadChipdb } from '../packages/silinx-fpga/src/fpga/gowin/chipdb.js';
import { gowinPack } from '../packages/silinx-fpga/src/fpga/gowin/pack.js';
import { CLKNUMBERS, isClockPip, hclkIndex, GW5A } from '../packages/silinx-fpga/src/fpga/gowin/gw5a.js';
import { nextpnrGowinNode, installedPackageFile } from '../packages/silinx-fpga/src/nextpnr-gowin-node.js';
import { apyculaDatabase } from '../packages/silinx-fpga/src/fpga/gowin/gowin-files.js';
import { gowinResourcePart } from '../packages/silinx-fpga/src/nextpnr-gowin-io.js';
import { GOWIN_DEVICES } from '../packages/silinx-fpga/src/open-flow-steps.js';
import { asApicula032 } from './gowin-fs-lib.mjs';

const FIX = new URL('./fixtures/gowin-pack/', import.meta.url);
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const routedOf = name => zlib.gunzipSync(fs.readFileSync(new URL(`${name}-gw5a-25a.routed.json.gz`, FIX)));
// (the database decoded for each pack: gowin_pack changes it)
const database = async () => loadChipdb(await apyculaDatabase(i => installedPackageFile('@yowasp/nextpnr-himbaechel-gowin', gowinResourcePart(i)), 'GW5A-25A'));

test('the GW5A-25A\'s clock wires: wirenames.clknumbers_5a25a\'s numbers, which pips are the clock\'s, the HCLK of an edge cell', () => {
  assert.equal(CLKNUMBERS.size, 763);
  assert.deepEqual(['SPINE0', 'SPINE31', 'LWT0', 'P16A', 'P47D', 'VSS', 'PLL4CLKOUT0', 'PLL5CLKOUT7', 'TRBDCLK0', 'BBDHCLK1', 'HCLKDIV00', 'HCLKDIV23',
    'UNK212', 'VCC', 'GT00', 'GT10', 'MPLL4CLKOUT0', 'MPLL5CLKIN7', 'UNK569', 'HCLKMUX0', 'LWSPINETL0', 'LWSPINEB1R7', 'UNK2008'].map(n => CLKNUMBERS.get(n)),
  [0, 31, 32, 48, 79, 80, 81, 128, 129, 178, 185, 200, 212, 277, 291, 292, 501, 566, 569, 1000, 1001, 1048, 2008]);
  // (wires 1001..1009 named HCLKMUX1, HCLKn_BANK_OUTm first, then LWSPINE…: their last names only)
  for (const n of ['HCLKMUX1', 'HCLK0_BANK_OUT0', 'HCLK3_BANK_OUT1']) assert.equal(CLKNUMBERS.has(n), false, n);
  assert.equal(isClockPip('BBDHCLK1', 'SPINE8'), true);
  assert.equal(isClockPip('MPLL4CLKOUT0', 'SPINE0'), true);
  assert.equal(isClockPip('UNK212', 'SPINE0'), false);
  assert.equal(isClockPip('A0', 'SPINE0'), false);
  assert.equal(isClockPip('SPINE0', 'B7'), false);
  assert.equal(isClockPip('LWSPINE0_BOT1', 'X'), true);   // (a wire whose name goes on with _BOT or _TOP after its 8th character)
  const db = { rows: 37 };
  assert.deepEqual([[0, 27], [0, 28], [36, 63], [36, 64], [10, 0], [10, 91]].map(([r, c]) => hclkIndex(db, r, c)), [2, 0, 1, 3, 2, 3]);
  assert.deepEqual([...GW5A], ['GW5A-25A']);
});

test('the GW5A-25A in the flow\'s devices: the Tang Primer 25K\'s part, its SSPI pins as GPIO for nextpnr and gowin_pack, its CPU pins, READY and DONE too', () => {
  // (#6642: READY and DONE the Tang Primer 25K's LEDs, as LiteX's ready_as_gpio and done_as_gpio)
  assert.deepEqual(GOWIN_DEVICES['gw5a-25a/mg121-1'], { device: 'GW5A-LV25MG121NC1/I0', family: 'GW5A-25A', vopts: ['sspi_as_gpio'], pack: { sspi: true, cpu: true, ready: true, done: true } });
});

test('gowin_pack on the GW5A-25A: a counter on E2, Apicula 0.32\'s .fs byte for byte, with the CPU pins as GPIO and without', async () => {
  const routed = routedOf('count');
  assert.equal(sha(routed), '67ef63d897a4439e689e1c5c8af22c47fe279757184d097b64860f2131610e30');
  const db = await database();
  assert.deepEqual([db.rows, db.cols], [37, 92]);
  const fsText = gowinPack(JSON.parse(routed), db, 'GW5A-25A', { sspi: true, cpu: true });
  assert.equal(fsText.length, 5946754);
  assert.equal(sha(await asApicula032(fsText, routed)), '8960d462a65824a0c14c60d3b974d44b74cfe8975a24b969371b2e0454f792db');
  // (gowin_pack --sspi_as_gpio alone; the SSPI's as GPIO always on the GW5A-25A, as gowin_pack forces it)
  assert.equal(sha(await asApicula032(gowinPack(JSON.parse(routed), await database(), 'GW5A-25A'), routed)), '89885fae406ffdfd2a2f928a142cf849f46a96f964579a720480e644449f78c6');
  // (its frames the map's columns: 92 cells' widths, the footer's 0x68 command before its checksum's)
  const lines = fsText.trimEnd().split('\n'), again = await database();
  assert.equal(lines.length, again.cmd_hdr.length + again.width + again.cmd_ftr.length + 1);
  assert.equal(lines[again.cmd_hdr.length].length, again.height + (8 - again.height % 8) % 8 + 16 + 48);
  assert.ok(lines.at(-again.cmd_ftr.length).startsWith('01101000'));
});

test('gowin_pack on the GW5A-25A: twelve initialized ROMs, their initial values after the grid by runs of blocks, Apicula\'s byte for byte', async () => {
  const routed = routedOf('roms12');
  assert.equal(sha(routed), '88a1b271969354e1d857eb82790a3d352439cfb71a4f7136adfb8e9997bbd387');
  const json = JSON.parse(routed);
  const blocks = Object.values(json.modules.top.cells).filter(c => c.type === 'SP').map(c => c.attributes.NEXTPNR_BEL).sort();
  // (four neighbouring columns 3 cells apart, two blocks in each; four more alone)
  assert.equal(blocks.length, 12);
  assert.deepEqual(blocks.filter(b => /Y27\//.test(b)).length, 4);
  const fsText = gowinPack(json, await database(), 'GW5A-25A', { sspi: true, cpu: true });
  assert.equal(fsText.length, 6375062);
  assert.equal(sha(await asApicula032(fsText, routed)), 'bdde0be46eb9bd9aa053e68a6b4674e241bed3d827698d4b77d6c3bfcee075dd');
  // (each run: its address command, its empty columns, its count, 256 rows per block, then its end)
  assert.equal(fsText.split('\n').filter(l => /^00010010000000000000000000000000$/.test(l)).length, 2);
});

test('io.nextpnr.gowin\'s pack with gowin_pack\'s options; the GW5A\'s primitives not ported refused, not written as the GW1N\'s', async () => {
  const routed = routedOf('count').toString('utf8');
  assert.equal(sha(await asApicula032(await nextpnrGowinNode().pack(routed, 'GW5A-25A', { sspi: true, cpu: true }), routed)), '8960d462a65824a0c14c60d3b974d44b74cfe8975a24b969371b2e0454f792db');
  // (ported since #7041: the OSCA and the PLLA, test/gowin-pll-osc-gw5a.test.js; the I/O logic and CLKDIV, gowin-iologic-gw5a.test.js;
  // the DCS, gowin-dcs-gw5a.test.js)
  for (const [type, bel] of [['RAM16SDP4', 'X10Y10/RAM16SDP4'], ['DQCE', 'X10Y0/DQCE0']]) {
    const json = JSON.parse(routed);
    json.modules.top.cells.extra = { type, parameters: {}, attributes: { NEXTPNR_BEL: bel }, port_directions: {}, connections: {} };
    const db = await database();
    assert.throws(() => gowinPack(json, db, 'GW5A-25A'), new RegExp(`^Error: gowin_pack: the primitive (${type}|IOLOGIC|DCS|CLKDIV) \\(extra\\) is not supported on the GW5A-25A yet$`), type);
  }
  // (the SSPI's settings must agree: nextpnr's PINCFG has them, gowin_pack's options too)
  const db = await database(), json = JSON.parse(routed);
  for (const c of Object.values(json.modules.top.cells)) if (c.type === 'PINCFG') delete c.parameters.SSPI;
  assert.throws(() => gowinPack(json, db, 'GW5A-25A'), /sspi_as_gpio has conflicting settings in nexpnr and gowin_pack/);
});
