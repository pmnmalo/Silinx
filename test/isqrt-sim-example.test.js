// The simulation-only example isqrt-sim (#9116): its kind's rules (core/examples.js SIM_ORDER: started with no device, as the
// Circuit examples, listed after them; refused as a single device or multi-device start; opened on its test bench), and its
// class-based test bench, sim/tb_isqrt_cov.sv: random calls of isqrt.c's hardware (Silinx HLS, in VHDL and in Verilog)
// until its covergroup's bins are all hit, each answer right, no warning; with a wrong C, each error a wrong answer by an
// independent reference (the integer square root of JavaScript's Math). Its UVM test bench: test/uvm-isqrt.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../core/c-hdl-ready.js';   // (viewHdl of a C source)
import fs from 'node:fs';
import { SIM_ORDER, CIRCUIT_ORDER, CIRCUIT_EXAMPLES, NO_DEVICE_EXAMPLES, simulationExample, exampleStarts, exampleBoardType, orderExamples, exampleName } from '../core/examples.js';
import { createRefusal } from '../core/project-start.js';
import { firstDocument } from '../core/first-document.js';
import { simulate } from '../core/compile.js';
import { viewHdl } from '../core/view-hdl.js';
import { loadInterfaces } from '../packages/silinx-hdl/src/verilog/sv-interfaces-lazy.js';

await loadInterfaces();   // (the classes and covergroups, loaded as the app's compiles await them)

const read = f => fs.readFileSync(new URL(`../examples/isqrt-sim/${f}`, import.meta.url), 'utf8');
const C = read('src/isqrt.c'), TB = read('sim/tb_isqrt_cov.sv');

test('#9116 the simulation-only examples: isqrt-sim (and reaction-chip, #11130), started with no device, after the Circuit examples, not a single device\'s nor a multi-device\'s', () => {
  assert.deepEqual(SIM_ORDER, ['isqrt-sim', 'reaction-chip']);
  assert.equal(simulationExample('isqrt-sim'), true);
  for (const n of ['isqrt-fpga', 'gates-circuit', 'uart-avr', 'nothing']) assert.equal(simulationExample(n), false, n);
  assert.deepEqual(exampleStarts('isqrt-sim'), ['circuit']);
  assert.equal(exampleBoardType('isqrt-sim'), null);
  assert.deepEqual(CIRCUIT_EXAMPLES, CIRCUIT_ORDER);   // (the Circuit examples alone)
  assert.deepEqual(NO_DEVICE_EXAMPLES, [...CIRCUIT_ORDER, 'isqrt-sim', 'reaction-chip']);
  assert.equal(exampleName('isqrt-sim'), 'isqrt-sim');
  // (in the listing after the Circuit ones, before the processor boards')
  const order = orderExamples(['blinky-arduino', 'isqrt-sim', 'lock-circuit', 'isqrt-fpga', 'gates-circuit']);
  assert.deepEqual(order, ['isqrt-fpga', 'gates-circuit', 'lock-circuit', 'isqrt-sim', 'blinky-arduino']);
  assert.equal(createRefusal('circuit', 'isqrt-sim'), null);
  for (const s of ['single', 'multi']) assert.equal(createRefusal(s, 'isqrt-sim'), 'isqrt-sim is a simulation-only example, with no device: a circuit starts from it (start circuit)');
  // (the rule's examples in its message: the Circuit ones and it)
  assert.equal(createRefusal('circuit', 'isqrt-fpga'), `a circuit starts empty or from a Circuit or simulation-only example (${[...CIRCUIT_ORDER, 'isqrt-sim', 'reaction-chip'].join(', ')})`);
  // (isqrt-fpga, a single device's as before)
  assert.deepEqual(exampleStarts('isqrt-fpga'), ['single']);
});

test('#9116 the document a project made from a simulation-only example opens on: its test bench, before the bench', () => {
  const files = ['bench.circ.json', 'src/isqrt.c', 'sim/tb_isqrt_cov.sv', 'sim/tb_isqrt_uvm.sv', 'verification.json'];
  assert.equal(firstDocument(files, { circuitProject: true, testBench: 'tb_isqrt_cov' }), 'sim/tb_isqrt_cov.sv');
  assert.equal(firstDocument(files, { circuitProject: true, testBench: 'tb_isqrt_uvm' }), 'sim/tb_isqrt_uvm.sv');
  // (none given, or none of its files: the bench, as before)
  assert.equal(firstDocument(files, { circuitProject: true }), 'bench.circ.json');
  assert.equal(firstDocument(files, { circuitProject: true, testBench: 'tb_other' }), 'bench.circ.json');
  assert.equal(firstDocument(['bench.circ.json', 'src/tb_isqrt_cov.sv'], { circuitProject: true, testBench: 'tb_isqrt_cov' }), 'bench.circ.json');
});

test('#9116 isqrt-sim\'s description: no board, no constraints, its test benches SystemVerilog\'s; its verification plan both', () => {
  const pj = JSON.parse(read('silinx.json'));
  assert.deepEqual([pj.board, pj.constraints, pj.top, pj.simTop], [null, null, '', 'tb_isqrt_cov']);
  assert.deepEqual(pj.files.map(f => [f.path, f.lang, f.role]), [['sim/tb_isqrt_cov.sv', 'verilog', 'sim'], ['sim/tb_isqrt_uvm.sv', 'verilog', 'sim']]);
  assert.deepEqual(JSON.parse(read('verification.json')).items.map(i => [i.id, i.module, i.method, i.check.bench]),
    [['coverage', 'isqrt', 'random', 'tb_isqrt_cov'], ['uvm', 'isqrt', 'random', 'tb_isqrt_uvm']]);
});

function run(c, lang) {
  const hdl = viewHdl('src/isqrt.c', c, { lang });
  assert.deepEqual(hdl.errors ?? [], []);
  const r = simulate([{ path: `src/isqrt.c.${lang === 'vhdl' ? 'vhd' : 'v'}`, lang, text: hdl.text }, { path: 'sim/tb_isqrt_cov.sv', text: TB }], 'tb_isqrt_cov', { until: 1e9 });
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.design.diags.map(d => `${d.severity} ${d.file}:${d.line}: ${d.message}`), [], 'no warnings');
  return r;
}

for (const lang of ['vhdl', 'verilog']) {
  test(`#9116 isqrt's hardware in ${lang} under the class-based test bench: random calls until every bin is hit, each answer right`, () => {
    const r = run(C, lang);
    assert.deepEqual(r.sim.log.map(e => e.text), ['92 calls, 0 wrong, coverage 100.00%', 'simulation finished ($finish) at 29230 ns']);
    assert.equal(r.status.now, 29230000);
  });
}

test('#9116 isqrt\'s C made wrong: the class-based test bench says each wrong answer, each one wrong by Math\'s integer square root', () => {
  const lines = run(C.replace('root = root + 1;', 'root = root + 2;'), 'vhdl').sim.log.map(e => e.text);
  const wrong = lines.filter(l => /^isqrt\(/.test(l) || /gave/.test(l));
  assert.ok(wrong.length > 0, lines.join('\n'));
  for (const l of wrong) {
    const [, n, root, rem] = /isqrt\((\d+)\) gave (\d+) remainder (\d+)$/.exec(l).map(Number);
    const ref = Math.floor(Math.sqrt(n));
    assert.ok(root !== ref || rem !== n - ref * ref, l);
  }
  const summary = lines.find(l => / calls, /.test(l));
  assert.match(summary, new RegExp(`^\\d+ calls, ${wrong.length} wrong, coverage \\d+\\.\\d\\d%$`));
});
