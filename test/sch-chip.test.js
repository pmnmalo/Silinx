// A schematic's chip run by its Try it's engine (#8219's phase 2, the maintainer's D1: core/sch-chip.js), not by its HDL's
// live model: proved equal to it on every schematic of the repository (the examples', the test designs', the schematic
// corpus'), the same outputs over the same seeded random stimuli (its clocks among them); its pins named as an HDL chip's;
// one that cannot run says why; withDrawingModels runs a schematic by it (its engine 'sch'), and the project's bench
// through the MCP server's runners.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { schChipModel, schContext } from '../core/sch-chip.js';
import { modelRunners, withDrawingModels, chipRunner } from '../core/circuit-live-model.js';
import { sourcesWithDrawn } from '../core/drawn-sources.js';
import { compile } from '../core/compile.js';
import { viewHdl } from '../core/view-hdl.js';
import { loadPrimitives, primitiveSources } from '../core/unisim-lazy.js';
import { scratchEnv } from './server-helpers.js';
import { diskStore, inputBits, runOver, run } from './chip-equality.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
await loadPrimitives();
const read = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));
// the schematic corpus' schematics' HDL made in memory (its folder read as a project: the full adder's half adders)
const CORPUS = 'test/schematic-corpus/hand';
const corpus = () => fs.readdirSync(path.join(ROOT, CORPUS)).filter((x) => x.endsWith('.sch.json')).sort()
  .map((f) => ({ ...viewHdl(`${CORPUS}/${f}`, fs.readFileSync(path.join(ROOT, CORPUS, f), 'utf8'), { linked: () => false }), role: 'design', drawn: true }));
// the schematic `rel` of the project folder `dir` (null: the corpus') as a chip and as its HDL's live model: the same
// outputs over the same stimuli; its module's name
async function same(dir, rel, seed) {
  const sources = dir ? await sourcesWithDrawn(diskStore(path.join(ROOT, dir)), 'x') : corpus();
  const m = read(dir ? `${dir}/${rel}` : rel);
  const lib = compile([...primitiveSources(sources), ...sources]);
  const name = sources.find((s) => s.path === rel)?.module ?? m.name;   // (one with its file: its name)
  const chip = schChipModel(m, schContext(sources));
  // (one whose HDL has errors, the corpus' tests of them: refused with its first)
  const bad = sources.find((s) => s.path === rel)?.errors?.[0];
  if (bad) { assert.equal(chip.reason, bad.replace(`${rel}: `, ''), rel); return `${name}: refused`; }
  assert.equal(chip.reason, undefined, `${rel}: ${chip.reason}`);
  assert.deepEqual(runOver(chip, inputBits(lib, name), seed), run(lib, name, seed), `${dir ?? ''} ${rel}: the same outputs`);
  return name;
}

test('#8219 every schematic of the examples and the test designs: its chip runs as its HDL', async () => {
  const seen = [];
  for (const top of ['examples', 'test-designs']) {
    for (const p of fs.readdirSync(path.join(ROOT, top))) {
      const dir = `${top}/${p}`;
      if (!fs.existsSync(path.join(ROOT, dir, 'src'))) continue;
      for (const f of fs.readdirSync(path.join(ROOT, dir, 'src')).filter((x) => x.endsWith('.sch.json'))) seen.push(`${p}:${await same(dir, `src/${f}`, seen.length + 1)}`);
    }
  }
  assert.deepEqual(seen.sort(), ['arith:arith', 'bus_join:bus_join', 'bus_taps:bus_taps', 'flipflops:flipflops', 'full_adder:full_adder', 'full_adder:half_adder',
    'gates-fpga:gates', 'gates_inverted:gates_inverted', 'lock-circuit:control', 'lock-circuit:safe', 'lock-fpga:control', 'lock-fpga:sync', 'mux_dec:mux_dec', 'traffic-circuit:crossing'].sort());
});

test('#8219 every schematic of the schematic corpus: its chip runs as its HDL', async () => {
  const seen = [];
  for (const f of fs.readdirSync(path.join(ROOT, CORPUS)).filter((x) => x.endsWith('.sch.json')).sort()) seen.push(await same(null, `${CORPUS}/${f}`, seen.length + 101));
  assert.equal(seen.length, 17);
  assert.deepEqual(seen.filter((x) => /refused/.test(x)), ['tap_range: refused', 'tap_reversed: refused']);
});

test('#8219 a schematic\'s chip: its pins named as an HDL chip\'s, X in X out, its registers its own; one that cannot run says why', () => {
  // (a 4-bit bus in, one out: the full adder's corpus schematic, and the flip-flops' registers)
  const fa = schChipModel(read('test/schematic-corpus/hand/arith.sch.json'), schContext());
  const out = fa.run({ 'a[3]': '0', 'a[2]': '0', 'a[1]': '1', 'a[0]': '1', 'b[3]': '0', 'b[2]': '0', 'b[1]': '0', 'b[0]': '1', ci: '0' });
  assert.deepEqual(['s[3]', 's[2]', 's[1]', 's[0]', 'co'].map((k) => out[k]).join(''), '01000', '3 + 1 = 4');
  assert.equal(fa.run({}).co, 'X', 'its inputs unknown: its outputs too');
  assert.equal(fa.stopped(), null);
  // (two copies, each its own state)
  const ff = read('test-designs/flipflops/src/flipflops.sch.json');
  assert.notEqual(schChipModel(ff, schContext()), schChipModel(ff, schContext()));
  // (an empty schematic, one whose module symbol is nowhere)
  assert.deepEqual(schChipModel({ name: 'e', symbols: [], wires: [], ports: [] }, schContext()), { reason: 'The schematic is empty: nothing to simulate.' });
  assert.match(schChipModel(read('examples/lock-circuit/src/control.sch.json'), schContext()).reason, /'digit_ok' not found/);
});

test('#8219 withDrawingModels: a schematic by its engine (sch); one that cannot run (its sub-modules nowhere): a bench\'s refused, its reason (no HDL file), a device\'s its HDL\'s', async () => {
  const sources = await sourcesWithDrawn(diskStore(path.join(ROOT, 'examples/lock-circuit')), 'x');
  const lib = compile(sources);
  const drawings = Object.fromEntries(['control', 'safe', 'lock'].map((n) => [`src/${n}.${n === 'lock' ? 'fsm' : 'sch'}.json`, fs.readFileSync(path.join(ROOT, `examples/lock-circuit/src/${n}.${n === 'lock' ? 'fsm' : 'sch'}.json`), 'utf8')]));
  const r = withDrawingModels(modelRunners(lib), drawings, { sources });
  assert.deepEqual(['safe', 'control', 'lock', 'digit_ok'].map((n) => r(n).engine), ['sch', 'sch', 'fsm', undefined]);
  assert.deepEqual(runOver(r('safe').make(), inputBits(lib, 'safe'), 5), run(lib, 'safe', 5));
  // (no sources: its sub-modules nowhere; a drawing of the bench refused, no HDL to run it instead, #8219 phase 5)
  const bare = withDrawingModels(modelRunners(lib), drawings);
  assert.deepEqual(bare('control'), { reason: 'generated control.vhd:32: module/entity \'digit_ok\' not found (instance \'u_check\')' });
  // (a device's drawing, its HDL file its generatedFile: its HDL's live model then)
  const dev = Object.fromEntries(Object.entries(drawings).map(([p, t]) => [p, JSON.stringify({ ...JSON.parse(t), generatedFile: p.replace(/\..*$/, '.vhd') })]));
  const onDevice = withDrawingModels(modelRunners(lib), dev);
  assert.equal(onDevice('control').engine, undefined);
  assert.equal(typeof onDevice('control').make, 'function');
  // (chipRunner, a multi-device bench's run: its schematics too)
  assert.equal(chipRunner({ hdl: sources, drawings })('safe').engine, 'sch');
});

// ---- the MCP server's runners: a Circuit example's bench, its top a schematic
let tmp;
before(async () => { tmp = await scratchEnv('silinx-sch-chip-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('#8219 the crossing\'s and the lock\'s benches: their top schematic\'s chip run by its engine, Check Circuit clean', async () => {
  const { handle } = await import('../server/mcp.js');
  const P = await import('../server/projects.js');
  const { projectHdl } = await import('../server/drawing-sync.js');
  let id = 0;
  const call = async (name, args) => (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  for (const [ex, top] of [['traffic-circuit', 'crossing'], ['lock-circuit', 'safe']]) {
    const name = ex.replace('-', '_');
    assert.equal((await call('new_project_from_example', { example: ex, name })).isError, false);
    assert.equal((await projectHdl(P, name)).runner(top).engine, 'sch', ex);
    const c = await call('check_drawing', { project: name, file: 'bench.circ.json' });
    assert.equal(c.content[0].text.replace(/\n?\[End of untrusted[\s\S]*$/, ''), 'Process "Check Circuit" of bench.circ.json completed successfully.');
  }
});
