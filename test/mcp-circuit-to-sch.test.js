// The MCP's convert_drawing of a circuit to a schematic (#3901, core/circuit-to-sch-apply.js, as its menu's Convert to
// Schematic): written beside the circuit with its ICs' modules, the circuit as it was, checked with no warning; again, a
// name of its own and the modules used; a Library circuit's in the Library, its HDL file generated; its warnings; refused:
// nothing written, why.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { halfAdder, wiredCircuit } from './circuit-helpers.mjs';

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
const { useProjectParts } = await import('../core/circuit-kicad.js');
const { partDef } = await import('../core/circuit-parts.js');
const { sourcesWithDrawn } = await import('../core/drawn-sources.js');
const { simulate } = await import('../core/compile.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const fails = async (name, args, message) => { const r = await call(name, args); assert.equal(r.isError, true, r.text); assert.equal(r.text, `${name}: ${message}`); };
const convert = (project, path) => ok('convert_drawing', { project, path, to: 'schematic' });

const breadboard = () => JSON.parse(fs.readFileSync(new URL('../examples/breadboard-circuit/bench/bench.circ.json', import.meta.url), 'utf8'));

before(async () => { await scratchEnv('silinx-mcp-circ-sch-'); });

test('#3901 convert_drawing: the breadboard example\'s circuit to a schematic, its ICs\' modules beside it, checked with no warning; again; the circuit as it was', async () => {
  await ok('new_project_from_example', { example: 'breadboard-circuit', name: 'bb' });
  const was = await P.readFile('bb', 'bench.circ.json');
  const r = await convert('bb', 'bench.circ.json');
  assert.equal(r.text, ['Circuit \'bench.circ.json\' -> schematic src/bench_sch.sch.json (module \'bench_sch\', 9 palette symbols and 2 module symbols; not linked to the circuit).',
    'src/sn74ls161.vhd written: the SN74LS161\'s logic, the module of its symbol.', 'src/sn74ls194.vhd written: the SN74LS194\'s logic, the module of its symbol.'].join('\n'));
  assert.deepEqual([r.data.made, r.data.warnings], [['src/bench_sch.sch.json', 'src/sn74ls161.vhd', 'src/sn74ls194.vhd'], []]);
  assert.equal(await P.readFile('bb', 'bench.circ.json'), was);
  assert.equal((await ok('check_drawing', { project: 'bb', file: 'src/bench_sch.sch.json' })).text, 'Process "Check Schematic" of bench_sch.sch.json completed successfully.');
  assert.match((await ok('check_syntax', { project: 'bb', top: 'bench_sch' })).text, /^Process "Check Syntax" of <bench_sch> completed successfully \(\d+ signals, \d+ processes\)\.$/);
  // (again: a module of its own, the ICs' modules there used)
  const again = await convert('bb', 'bench.circ.json');
  assert.deepEqual([again.data.made, again.data.warnings], [['src/bench_sch2.sch.json'], []]);
});

test('#3901 convert_drawing: a Library circuit\'s schematic in the Library, its HDL file generated; a warning said', async () => {
  await ok('new_project', { name: 'lb', start: 'circuit' });
  const m = wiredCircuit([{ id: 'P1', type: 'supply' }, { id: 'U1', type: '7400' }, { id: 'S1', type: 'logic-switch', label: 'a' }, { id: 'D1', type: 'led', label: 'y' }], ['P1.1 U1.14', 'P1.2 U1.7 D1.2', 'S1.1 U1.1', 'U1.3 D1.1'], { name: 'half' });
  await P.writeFile('lb', 'lib/half.circ.json', JSON.stringify(m));
  const r = await convert('lb', 'lib/half.circ.json'), warning = 'the net of U1 pin 2 (1B) is floating: the schematic reads it high (VCC)';
  assert.equal(r.text, ['Circuit \'lib/half.circ.json\' -> schematic lib/half_sch.sch.json (module \'half_sch\', 2 palette symbols and 0 module symbols; not linked to the circuit).',
    'lib/half_sch.vhd generated from lib/half_sch.sch.json', `WARNING: ${warning}`].join('\n'));
  assert.deepEqual([r.data.made, r.data.warnings], [['lib/half_sch.sch.json', 'lib/half_sch.vhd'], [warning]]);
});

test('#3901 convert_drawing: the ICs\' modules in the project\'s language for new HDL, whatever the circuit\'s; a file of theirs changed is kept, the new one under a free name', async () => {
  await ok('new_project', { name: 'bv', start: 'circuit', language: 'verilog' });
  assert.equal((await P.readProject('bv')).preferredLanguage, 'verilog');
  const m = breadboard();
  await P.writeFile('bv', 'src/count.circ.json', JSON.stringify({ ...m, name: 'count', lang: 'vhdl' }));
  const r = await convert('bv', 'src/count.circ.json');
  assert.deepEqual([r.data.made, r.data.warnings], [['src/count_sch.sch.json', 'src/sn74ls161.v', 'src/sn74ls194.v'], []]);
  assert.match((await ok('check_syntax', { project: 'bv', top: 'count_sch' })).text, /^Process "Check Syntax" of <count_sch> completed successfully \(\d+ signals, \d+ processes\)\.$/);
  const mine = `// mine\n${await P.readFile('bv', 'src/sn74ls161.v')}`;
  await P.writeFile('bv', 'src/sn74ls161.v', mine);
  assert.deepEqual((await convert('bv', 'src/count.circ.json')).data.made, ['src/count_sch2.sch.json', 'src/sn74ls161_2.v']);
  assert.equal(await P.readFile('bv', 'src/sn74ls161.v'), mine);
});

// a net's pins, `NET "a" LOC = "P11" …`
const ucf = (pins) => Object.entries(pins).map(([n, l]) => `NET "${n}" LOC = "${l}" | IOSTANDARD = LVCMOS33;`).join('\n') + '\n';
const synthesized = async (project) => (await ok('run_process', { project, process: 'synthesize' })).text;

test('#3901 a converted schematic moved into the FPGA synthesizes with no warning, its ICs\' modules where they were or moved after it', async () => {
  await ok('new_project', { name: 'mv', start: 'single', board: 'basys2' });
  const m = breadboard();
  await P.writeFile('mv', 'src/count.circ.json', JSON.stringify({ ...m, name: 'count' }));
  await convert('mv', 'src/count.circ.json');
  await ok('move_module', { project: 'mv', module: 'count_sch', to: 'basys2' });
  await ok('set_top', { project: 'mv', top: 'count_sch' });
  await P.writeFile('mv', 'basys2/constraints/count_sch.ucf', ucf({ clk: 'B8', btn: 'G12', sw: 'P11', ...Object.fromEntries(['M5', 'M11', 'P7', 'P6', 'N5', 'N4', 'P4', 'G1'].map((p, k) => [`led<${k}>`, p])) }));
  for (const moved of [false, true]) {
    if (moved) for (const x of ['sn74ls161', 'sn74ls194']) await ok('move_module', { project: 'mv', module: x, to: 'basys2' });
    const said = await synthesized('mv');
    assert.match(said, /Process "synthesize" of <count_sch> completed successfully \(Silinx toolchain\)\.$/);
    assert.doesNotMatch(said, /WARNING|ERROR/);
    assert.match(said, /Number of Slice Flip Flops: 8 out of/);
  }
});

test('#3901 a sub-circuit\'s chip: its module\'s symbol, checked with no warning', async () => {
  await ok('new_project', { name: 'sub', start: 'circuit' });
  await P.writeFile('sub', 'src/half_adder.circ.json', JSON.stringify(halfAdder()));
  await useProjectParts(P, 'sub');
  const pins = partDef('module:half_adder').pins, u = (name) => `U1.${pins.find((q) => q.name === name).n}`;
  const io = (id, type, label) => ({ id, type, label });
  await P.writeFile('sub', 'src/outer.circ.json', JSON.stringify(wiredCircuit([{ id: 'P1', type: 'supply' }, { id: 'U1', type: 'module:half_adder' }, io('S1', 'logic-switch', 'x'), io('S2', 'logic-switch', 'y'), io('D1', 'led', 'sum'), io('D2', 'led', 'co')],
    ['P1.2 D1.2 D2.2', `S1.1 ${u('a')}`, `S2.1 ${u('b')}`, `D1.1 ${u('s')}`, `D2.1 ${u('c')}`], { name: 'outer' })));
  assert.equal((await convert('sub', 'src/outer.circ.json')).text, 'Circuit \'src/outer.circ.json\' -> schematic src/outer_sch.sch.json (module \'outer_sch\', 0 palette symbols and 1 module symbol; not linked to the circuit).');
  assert.equal((await ok('check_drawing', { project: 'sub', file: 'src/outer_sch.sch.json' })).text, 'Process "Check Schematic" of outer_sch.sch.json completed successfully.');
  assert.match((await ok('check_syntax', { project: 'sub', top: 'outer_sch' })).text, /^Process "Check Syntax" of <outer_sch> completed successfully \(\d+ signals, \d+ processes\)\.$/);
  // (it does what the half adder does)
  await P.writeFile('sub', 'src/tb.v', 'module tb; reg x, y; wire sum, co; outer_sch dut (.x(x), .y(y), .sum(sum), .co(co)); integer k;\ninitial begin for (k = 0; k < 4; k = k + 1) begin {x, y} = k[1:0]; #100 $display("%b%b", co, sum); end $finish; end endmodule\n');
  const s = simulate(await sourcesWithDrawn(P, 'sub'), 'tb', { until: 1e10 });
  assert.deepEqual([s.errors, s.sim.log.map((l) => String(l.text).trim()).filter((t) => /^[01xz]{2}$/.test(t))], [[], ['00', '01', '01', '10']]);
});

test('#3901 a circuit whose devices are only in its sub-circuits: refused by its name; beside logic of its own, left out with a warning', async () => {
  await ok('new_project', { name: 'dev', start: 'circuit' });
  const station = { format: 'silinx-circuit', version: 1, name: 'station', wires: [], parts: [{ id: 'X1', type: 'arduino-uno', x: 0, y: 0, label: 'uno' }, { id: 'T1', type: 'terminal', x: 30, y: 0, label: 'term' }], cables: [{ id: 'C1', a: 'uno.Serial', b: 'term.serial' }] };
  await P.writeFile('dev', 'src/station.circ.json', JSON.stringify(station));
  await P.writeFile('dev', 'src/room.circ.json', JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'room', wires: [], parts: [{ id: 'U1', type: 'module:station', x: 0, y: 0 }] }));
  const tree = await P.fileTree('dev');
  await fails('convert_drawing', { project: 'dev', path: 'src/room.circ.json', to: 'schematic' }, 'the circuit \'room\' has no LED nor display: a schematic of it would have no output');
  assert.deepEqual(await P.fileTree('dev'), tree);
  const m = wiredCircuit([{ id: 'P1', type: 'supply' }, { id: 'U1', type: '7404' }, { id: 'S1', type: 'logic-switch', label: 'a' }, { id: 'D1', type: 'led', label: 'y' }], ['P1.1 U1.14', 'P1.2 U1.7 D1.2', 'S1.1 U1.1', 'U1.2 D1.1'], { name: 'mixed' });
  m.parts.push({ id: 'U2', type: 'module:station', x: 0, y: 200 });
  await P.writeFile('dev', 'src/mixed.circ.json', JSON.stringify(m));
  const r = await convert('dev', 'src/mixed.circ.json');
  assert.deepEqual([r.data.made, r.data.warnings], [['src/mixed_sch.sch.json'], ['U2 (station) is not converted: no LED nor display depends on its outputs']]);
});

test('#3901 convert_drawing: refused, nothing written', async () => {
  await ok('new_project', { name: 'no', start: 'circuit' });
  await P.writeFile('no', 'src/dark.circ.json', JSON.stringify(wiredCircuit([{ id: 'P1', type: 'supply' }, { id: 'U1', type: '7404' }], ['P1.1 U1.14', 'P1.2 U1.7'], { name: 'dark' })));
  const tree = await P.fileTree('no');
  await fails('convert_drawing', { project: 'no', path: 'src/dark.circ.json', to: 'schematic' }, 'the circuit \'dark\' has no LED nor display: a schematic of it would have no output');
  await fails('convert_drawing', { project: 'no', path: 'src/x.fsm.json', to: 'schematic' }, 'src/x.fsm.json: a circuit (.circ.json) becomes a schematic (an HDL file\'s module: convert_module)');
  await fails('convert_drawing', { project: 'no', path: 'src/none.circ.json', to: 'schematic' }, 'no drawing \'src/none.circ.json\' in the project \'no\'');
  await fails('convert_drawing', { project: 'no', path: 'src/dark.circ.json', to: 'asm' }, 'src/dark.circ.json: a state diagram (.fsm.json) becomes an ASM chart or Boolean algebra');
  assert.deepEqual(await P.fileTree('no'), tree);
});
