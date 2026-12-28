// The GW5A-25A's PLLA's CLKn_IN_SEL and CLKn_OUT_SEL (#11459), which Apicula 0.32's gowin_pack ignores: an output from the input clock, not
// the VCO. In the .fs, its slot read here bit by bit against the fuses Apicula 0.32's database has for each (table 1024, attributes
// 160 to 173); in the clocks nextpnr checks (gowin-clocks.js); and in the simulation (gowin-prims.js), from Verilog and from VHDL.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runFlow, nextpnrGowinNode, yosysNode } from '../packages/silinx-fpga/src/node.js';
import { loadChipdb } from '../packages/silinx-fpga/src/fpga/gowin/chipdb.js';
import { gowinPack } from '../packages/silinx-fpga/src/fpga/gowin/pack.js';
import { installedPackageFile } from '../packages/silinx-fpga/src/nextpnr-gowin-node.js';
import { apyculaDatabase } from '../packages/silinx-fpga/src/fpga/gowin/gowin-files.js';
import { gowinResourcePart } from '../packages/silinx-fpga/src/nextpnr-gowin-io.js';
import { pllaFrequencies } from '../packages/silinx-fpga/src/gowin-clocks.js';
import { simulate } from '../core/compile.js';
import { primitiveSources } from '../core/unisim.js';
import { GW5A_CLOCKS } from './fixtures/gowin-pack/designs-gw5a.mjs';

const database = async () => loadChipdb(await apyculaDatabase(i => installedPackageFile('@yowasp/nextpnr-himbaechel-gowin', gowinResourcePart(i)), 'GW5A-25A'));
const OPTS = { sspi: true, cpu: true, ready: true, done: true };
const gowin = nextpnrGowinNode();
async function build(text) {
  const log = [], files = {};
  const io = { log: l => log.push(l), sources: () => [{ path: 'plla2.v', lang: 'verilog', text }], ucf: GW5A_CLOCKS.plla2.cst, ucfName: 'plla2.cst',
    yosys: yosysNode, nextpnr: { gowin }, write: (n, x) => { files[n] = x; return `build/${n}`; }, read: n => files[n] ?? null, save: () => {} };
  const r = await runFlow({ top: 'plla2', family: 'gowin', device: 'gw5a-25a', pkg: 'mg121', speed: '-1', steps: ['synth', 'translate', 'par', 'bitgen'] }, io);
  assert.ok(r.ok, r.error);
  assert.deepEqual(log.filter(l => /warning/i.test(l)), []);
  return { r, files };
}
// the one slot's fuses ("row,col"): the line after its header, 4 bytes, then a byte a column, row 0 its last bit
function slot(fsText) {
  const lines = Buffer.from(fsText).toString('latin1').split('\n'), at = lines.findIndex(l => /^01101010(00000000){6}000001[01][01]$/.test(l));
  assert.ok(at > 0 && lines[at + 1].startsWith('01101011'));
  const out = [];
  for (let c = 0; c < 35; c++) for (let r = 0; r < 8; r++) if (lines[at + 1][(4 + c) * 8 + 7 - r] === '1') out.push(`${r},${c}`);
  return out;
}
// the database's fuses: [CLKn_OUT_SEL 1, CLKn_IN_SEL 1 (output 4's 2)] of each output, and output 4's cascade
const FUSES = [['0,25 1,25', '1,25'], ['4,27 5,27', '5,27'], ['0,28 1,28', '1,28'], ['4,30 5,30', '5,30'], ['0,31 1,31', '1,31'], ['4,33 5,33', '5,33'], ['0,34 1,34', '1,34']];
const CASCADE = '0,31';

test('#11459 CLKn_IN_SEL and CLKn_OUT_SEL in the .fs: each output\'s own fuses in the PLL\'s slot, nothing else changed; 0 as left out; a value with no code refused', { timeout: 180000 }, async () => {
  const { files } = await build(GW5A_CLOCKS.plla2.text), routed = files['open/routed.json'];
  const pack = async set => {
    const json = JSON.parse(routed);
    Object.assign(Object.values(json.modules.top.cells).find(c => c.type === 'PLLA').parameters, set);
    return slot(gowinPack(json, await database(), 'GW5A-25A', OPTS));
  };
  const base = await pack({}), changed = async set => { const now = await pack(set); assert.deepEqual(base.filter(f => !now.includes(f)), []); return now.filter(f => !base.includes(f)).sort().join(' '); };
  for (const [i, [out, own]] of FUSES.entries()) {
    assert.equal(await changed({ [`CLK${i}_OUT_SEL`]: '1' }), out, `CLK${i}_OUT_SEL`);
    assert.equal(await changed({ [`CLK${i}_IN_SEL`]: i === 4 ? '10' : '1' }), own, `CLK${i}_IN_SEL`);
    assert.equal(await changed({ [`CLK${i}_OUT_SEL`]: '0', [`CLK${i}_IN_SEL`]: '0' }), '', `output ${i}: 0`);
  }
  assert.equal(await changed({ CLK4_IN_SEL: '01' }), CASCADE);
  await assert.rejects(pack({ CLK4_IN_SEL: '11' }), /^Error: gowin_pack: the PLLA's CLK4_IN_SEL = 3 has no code$/);
  await assert.rejects(pack({ CLK0_IN_SEL: '10' }), /^Error: gowin_pack: the PLLA's CLK0_IN_SEL = 2 has no code$/);
});

test('#11459 from Verilog: the clocks nextpnr checks are the selected ones, and the fuses in the .fs', { timeout: 180000 }, async () => {
  // (plla2: 50 MHz, its outputs by 15, 20 and 60 from 1500 MHz: 100, 75 and 25 MHz)
  const text = GW5A_CLOCKS.plla2.text.replace('.CLKOUT1_PE_COARSE(2)', '$&, .CLK0_OUT_SEL(1\'b1), .CLK2_IN_SEL(1\'b1)');
  const { r, files } = await build(text);
  assert.deepEqual(r.report.par.fmax.map(f => [f.clock, f.constraint]), [['o', 50], ['p', 75], ['q', 0.83]]);
  const fuses = slot(files['plla2.fs']);
  for (const f of [...FUSES[0][0].split(' '), FUSES[2][1]]) assert.ok(fuses.includes(f), f);
  for (const f of ['4,27', '5,27', '0,28']) assert.ok(!fuses.includes(f), f);
});

const b32 = n => n.toString(2).padStart(32, '0');
const DIVS = { IDIV_SEL: 2, FBDIV_SEL: 1, MDIV_SEL: 32, ODIV0_SEL: 8, ODIV1_SEL: 8, ODIV2_SEL: 4, ODIV4_SEL: 5 };
const parameters = sels => ({ FCLKIN: '50', ...Object.fromEntries(Object.entries(DIVS).map(([k, v]) => [k, b32(v)])), ...sels });

test('#11459 the frequencies: the input clock, the input clock divided (its IDIV_SEL apart), the VCO\'s; the cascade\'s not known', () => {
  const f = pllaFrequencies(parameters({ CLK0_OUT_SEL: '1', CLK1_IN_SEL: '1', CLK4_IN_SEL: '10' }));
  assert.deepEqual([f.CLKOUT0, f.CLKOUT1, f.CLKOUT2, f.CLKOUT4], [50, 6.25, 200, 10]);
  const cascade = pllaFrequencies(parameters({ CLK4_IN_SEL: '01' }));
  assert.deepEqual([cascade.CLKOUT0, 'CLKOUT4' in cascade], [100, false]);
  assert.equal(pllaFrequencies(parameters({ CLK4_IN_SEL: '01', CLK4_OUT_SEL: '1' })).CLKOUT4, 50);
});

test('#11459 the simulation: each output at pllaFrequencies\' own, in Verilog and in VHDL; the cascade a warning', () => {
  const run = (lang, sels) => {
    const outs = [0, 1, 2, 4], gen = [...Object.entries({ FCLKIN: '"50"', ...DIVS }), ...sels.map(([k, v]) => [k, lang === 'vhdl' ? (v.length > 1 ? `"${v}"` : `'${v}'`) : `${v.length}'b${v}`])];
    const text = lang === 'verilog'
      ? `\`timescale 1ps / 1ps\nmodule tb;\n  reg clk = 0;\n  wire ${outs.map(o => `o_${o}`).join(', ')};\n  always #10000 clk = ~clk;\n  PLLA #(${gen.map(([k, v]) => `.${k}(${v})`).join(', ')}) u (.CLKIN(clk), .RESET(1'b0), .PLLPWD(1'b0), ${outs.map(o => `.CLKOUT${o}(o_${o})`).join(', ')});\nendmodule\n`
      : `library IEEE; use IEEE.STD_LOGIC_1164.ALL;\nlibrary gw1n; use gw1n.components.all;\nentity tb is\nend tb;\narchitecture t of tb is\n  signal clk : std_logic := '0';\n  signal ${outs.map(o => `o_${o}`).join(', ')} : std_logic;\nbegin\n  clk <= not clk after 10000 ps;\n  u : PLLA generic map (${gen.map(([k, v]) => `${k} => ${v}`).join(', ')}) port map (CLKIN => clk, RESET => '0', PLLPWD => '0', ${outs.map(o => `CLKOUT${o} => o_${o}`).join(', ')});\nend t;\n`;
    const srcs = [{ path: lang === 'verilog' ? 'tb.v' : 'tb.vhd', lang, text }];
    const r = simulate([...primitiveSources(srcs), ...srcs], 'tb', { until: 2e6 });
    assert.deepEqual([...r.lib.errors, ...r.design.diags].map(d => d.message), [], lang);
    const mhz = Object.fromEntries(outs.map(o => {
      const { wave } = r.design.signals.find(s => s.name.toLowerCase() === `o_${o}`), rise = wave.t.filter((t, i) => t > 4e5 && !wave.v[i].x && /1/.test(String(wave.v[i].v ?? wave.v[i])));
      return [`CLKOUT${o}`, Math.round(1e8 * (rise.length - 1) / (rise.at(-1) - rise[0])) / 100];
    }));
    return { mhz, log: r.sim.log.map(e => `${e.kind}: ${e.text}`) };
  };
  for (const lang of ['verilog', 'vhdl']) {
    for (const sels of [[], [['CLK0_OUT_SEL', '1'], ['CLK1_IN_SEL', '1'], ['CLK4_IN_SEL', '10']], [['CLK2_OUT_SEL', '1'], ['CLK0_IN_SEL', '1']]]) {
      const { mhz, log } = run(lang, sels), want = pllaFrequencies(parameters(Object.fromEntries(sels)));
      assert.deepEqual(log, [], lang);
      for (const [o, f] of Object.entries(mhz)) assert.equal(f, want[o], `${lang} ${JSON.stringify(sels)} ${o}`);
    }
    assert.deepEqual(run(lang, [['CLK4_IN_SEL', '01']]).log, ['warning: PLLA: its cascade (CLK4_IN_SEL 1) is not modelled: CLKOUT4 comes from the VCO'], lang);
  }
});
