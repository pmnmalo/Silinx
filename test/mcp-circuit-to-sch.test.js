// The MCP's convert_drawing of a circuit to a schematic (#3901, core/circuit-to-sch-apply.js, as its menu's Convert to
// Schematic): written beside the circuit with its ICs' modules, the circuit as it was, checked with no warning; again, a
// name of its own and the modules used; a Library circuit's in the Library, its HDL file generated; its warnings; refused:
// nothing written, why.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { scratchEnv } from './server-helpers.js';
import { wiredCircuit } from './circuit-helpers.mjs';

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const fails = async (name, args, message) => { const r = await call(name, args); assert.equal(r.isError, true, r.text); assert.equal(r.text, `${name}: ${message}`); };
const convert = (project, path) => ok('convert_drawing', { project, path, to: 'schematic' });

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
