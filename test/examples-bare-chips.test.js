// Every example on a bare chip of each FPGA family (#8125; Pedro, #8120: "the examples are the test designs and must work on every
// device"): New Project from the example with no board (the MCP's new_project_from_example, board none, as the wizard's
// None Specified) on a chip of each family that has one, then, as the interface and the MCP do it:
//   - its bench (core/chip-bench.js): every part on the top's ports wired to the chip (a pin of the chip on its net), on
//     a package whose pins Silinx knows (core/package-pins.js); on one it knows not (the XC4VLX15 FF676, of which Xilinx
//     publishes no package file; the XC3S250E PQ208 until #8212) none,
//     each input's part joining nothing, and New Project's line says why and what to do;
//   - Check Bench (check_drawing of bench.circ.json): no error, and exactly those warnings (none on a known package);
//   - the example's test bench (simulate): "Simulation finished OK", no ERROR, on the bare XC6SLX4 (#8122: its levels,
//     the bench's, active high); its sources the same on every chip, so it stands for them all.
// The 7-series' CPG236 drawn with its own balls since #8123 (Xilinx's package files, core/package-balls.js), its pins and
// a Zynq's known from them (#8057); the GateMate's FBGA324 by Cologne Chip's pin lists, its I/O balls named by their
// function as its constraints name them (#8124); every Gowin package's by Apicula's chip databases, every ECP5's by
// Project Trellis's (#8057: a CSFBGA285's drawn balls, not all of its own yet, #8153), every MachXO2's and MachXO3's by
// them too (the LCMXO3-4300's CABGA400 by Lattice's pinout file, #8212), every CrossLink-NX's and Certus-NX's by Project
// Oxide's database (#9212), every iCE40's by nextpnr's chip databases (#8057),
// every Intel package's by Intel's pin-out files (#8057); a CB132, a QN84's two rows of pads and a U23 drawn as their
// vendors' pinout files give them (#8159); every Virtex's by Xilinx's package files (#8212: an SF363 drawn with its own
// balls, its centre empty); every Spartan-3's by Xilinx's pinout tables (#8212: the PQ208's inputs on its input-only pins,
// an FG456 drawn with its own balls, a ring empty).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { EXAMPLES } from './examples-lib.mjs';
import { circuitNets } from '../core/circuit-net.js';
import { partDefOf } from '../core/circuit-parts.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-examples-bare-chips-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };

// a chip of each family with one, its package's pins known (its device description's, its package file's, its board's)
const CHIPS = [['xc3s250e', 'cp132'], ['xc3s500e', 'fg320'], ['xc6slx4', 'cpg196'], ['xc6slx9', 'tqg144'], ['xc3s200', 'ft256'],
  ['ice40up5k', 'sg48'], ['lfe5u-85f', 'cabga381'], ['gw1nr-9c', 'qn88'], ['lcmxo2-1200hc', 'mg132'], ['10m50da', 'f484'],
  ['5ceba4', 'f23'], ['ep4ce22', 'f17'], ['xc7a35t', 'cpg236'], ['xc7s6', 'cpga196'], ['xc7z010', 'clg225'], ['ccgm1a1', 'fbga324'], ['gw1nz-1', 'qn48'], ['gw5a-25a', 'mg121'], ['lfe5u-25f', 'tqfp144'], ['lfe5um-45f', 'csfbga285'], ['lcmxo2-1200hc', 'tg100'],
  ['lcmxo3lf-6900e', 'mg256'], ['ice40hx8k', 'ct256'], ['ice40hx1k', 'cb132'], ['ep4ce115', 'f29'], ['5cseba6', 'u23'], ['ice40lp1k', 'qn84'], ['xc4vlx25', 'sf363'], ['lcmxo3l-4300c', 'bg400'],
  ['xc3s250e', 'pq208'], ['xc3s400', 'fg456'], ['lifcl-40', 'bg400'], ['lfd2nx-40', 'bg196']];
// and one whose pins Silinx knows not
const UNKNOWN = ['xc4vlx15', 'ff676'];
const SIM_CHIP = 'xc6slx4-cpg196';

// the bench's parts on the top's ports (labelled, but the chip) and those of them on no net of the chip's
function benchParts(m) {
  const chip = m.parts.find((p) => partDefOf(p)?.kind === 'chip');
  const { nets, pinNet } = circuitNets(m), onChip = new Set(nets.flatMap((n, i) => (n.pins.some((q) => q.part === chip.id) ? [i] : [])));
  const placed = m.parts.filter((p) => p !== chip && p.label);
  return { chip, placed, unwired: placed.filter((p) => ![...pinNet].some(([k, i]) => k.startsWith(`${p.id}.`) && onChip.has(i))) };
}
// the sources a simulation reads (the device's folder's HDL and test bench), by their path in the folder
async function simSources(name, chip) {
  const files = (await P.fileTree(name)).filter((f) => f.startsWith(`${chip.label}/`) && /\.(vhd|v)$/.test(f));
  return Object.fromEntries(await Promise.all(files.map(async (f) => [f.slice(chip.label.length + 1), await P.readFile(name, f)])));
}

const simmed = new Map();
for (const ex of EXAMPLES) {
  test(`${ex} on a bare chip of each family: every port's part wired to the chip, Check Bench clean, its test bench passing`, { timeout: 15 * 60000 }, async () => {
    let n = 0, sources = null;
    for (const [part, pkg] of CHIPS) {
      const name = `${ex}-${part}-${pkg}`, where = `${ex} on ${part} ${pkg}`;
      const made = await ok('new_project_from_example', { example: ex, name, board: 'none', part, package: pkg });
      assert.doesNotMatch(made.text, /not wired/, where);
      const m = JSON.parse(await P.readFile(name, 'bench.circ.json')), { chip, placed, unwired } = benchParts(m);
      assert.equal(chip.type, `chip:${part}-${pkg}`, where);
      assert.ok(placed.length > 0, where);
      assert.deepEqual(unwired.map((p) => p.label), [], where);
      // (its clock source at the frequency its design is written for, #11163)
      assert.deepEqual(m.parts.filter((p) => p.type === 'clock').map((p) => p.hz), ex === 'gates-fpga' ? [] : [50e6], where);
      const c = await ok('check_drawing', { project: name, file: 'bench.circ.json' });
      assert.deepEqual([c.data.errors, c.data.warnings], [[], []], `${where}: ${c.text}`);
      // (the test bench's sources the same on every chip: one simulation stands for them all)
      const s = await simSources(name, chip);
      if (sources) assert.deepEqual(Object.keys(s).sort(), Object.keys(sources).sort(), where);
      for (const [f, text] of Object.entries(sources ?? {})) if (!/\/constraints\//.test(f)) assert.equal(s[f], text, `${where}: ${f}`);
      sources ??= s;
      if (`${part}-${pkg}` === SIM_CHIP) simmed.set(ex, name);
      n++;
    }
    assert.equal(n, CHIPS.length);
    const r = await ok('simulate', { project: simmed.get(ex), time_ns: ex === 'vga-fpga' ? 30e6 : 5e6, timeout_s: 600 });
    assert.match(r.text, /Simulation finished OK/, `${ex}: ${r.text.slice(-400)}`);
    assert.deepEqual(r.text.match(/^.*ERROR.*$/gm) ?? [], [], ex);
  });

  test(`${ex} on a chip whose pins Silinx knows not (${UNKNOWN.join(' ').toUpperCase()}): its parts placed, none wired, said; Check Bench's warnings each input's`, async () => {
    const [part, pkg] = UNKNOWN, name = `${ex}-${part}-${pkg}`;
    const made = await ok('new_project_from_example', { example: ex, name, board: 'none', part, package: pkg });
    const m = JSON.parse(await P.readFile(name, 'bench.circ.json')), { placed, unwired } = benchParts(m);
    assert.deepEqual(unwired, placed);
    assert.match(made.text, new RegExp(`not wired, its constraints placing them on no pin of the XC4VLX15 FF676 \\(an example's pins are its own board's device's\\): ${placed.map((p) => p.label.replace(/[[\]]/g, '\\$&')).join(', ')}; place them in I/O Pin Planning`));
    // (each input's part, but a button's on its supply and pull-down, joins nothing: a warning each; none else)
    const inputs = placed.filter((p) => p.type === 'clock' || p.type === 'logic-switch');
    const c = await ok('check_drawing', { project: name, file: 'bench.circ.json' });
    assert.deepEqual(c.data.errors, []);
    assert.deepEqual(c.data.warnings.map((w) => w.message), inputs.map((p) => `${p.id} (${partDefOf(p).title}) joins nothing`));
  });
}
