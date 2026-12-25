// The MCP server's check_drawing (server/mcp-check.js, #2803): an ASM chart's Validate, a state diagram's and a Petri
// net's Check, as their editors' toolbars check them (the Petri net's token game too); the exact errors and warnings,
// each with its item; a schematic's Check (#6854); a file that is not one of those drawings, or not there.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-check-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const { newPetri } = await import('../core/petri.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const check = file => ok('check_drawing', { project: 't', file });

test('check_drawing: the examples\' charts clean; a Petri net with an error, one with warnings only', async () => {
  await ok('new_project_from_example', { name: 't', example: 'traffic-fpga' });
  assert.deepEqual(await check('basys2/src/traffic.fsm.json'), { isError: false,
    text: 'Process "Check State Diagram" of traffic.fsm.json completed successfully.',
    data: { project: 't', file: 'basys2/src/traffic.fsm.json', ok: true, errors: [], warnings: [] } }, 'its notes (info) are not warnings');
  // a state diagram's error: a state with no name
  const fsm = JSON.parse((await ok('read_file', { project: 't', path: 'basys2/src/traffic.fsm.json' })).text);
  fsm.states[0].name = '';
  await ok('write_file', { project: 't', path: 'basys2/src/bad.fsm.json', text: JSON.stringify(fsm) });
  const f = await check('basys2/src/bad.fsm.json');
  assert.equal(f.data.ok, false);
  assert.deepEqual(f.data.errors[0], { message: 'State has no name', item: fsm.states[0].id });
  assert.match(f.text, /^ERROR: State has no name\n[^]*Process "Check State Diagram" of bad\.fsm\.json failed \(\d+ error\(s\), 0 warning\(s\)\)\.$/);
  // a Petri net: the default one clean; a guard that does not parse; a sequence that ends (the token game's deadlock)
  const pn = newPetri('ctl');
  await ok('write_file', { project: 't', path: 'basys2/src/ctl.pn.json', text: JSON.stringify(pn) });
  assert.equal((await check('basys2/src/ctl.pn.json')).text, 'Process "Check Petri Net" of ctl.pn.json completed successfully.');
  pn.transitions[0].guard = 'go &';
  await ok('write_file', { project: 't', path: 'basys2/src/ctl.pn.json', text: JSON.stringify(pn) });
  const e = await check('basys2/src/ctl.pn.json');
  assert.equal(e.text, 'ERROR: transition start: guard \'go &\': unexpected end of expression\nProcess "Check Petri Net" of ctl.pn.json failed (1 error(s), 0 warning(s)).');
  assert.deepEqual(e.data.errors, [{ message: 'transition start: guard \'go &\': unexpected end of expression', item: 't1' }]);
  // (a guard on a name the net has not, an else, an arc drawn twice, #10793: what the module's file cannot be made of)
  pn.transitions[0].guard = 'zz';
  pn.transitions[1].guard = 'else';
  pn.arcs.push({ ...pn.arcs[0], id: 'a9' });
  await ok('write_file', { project: 't', path: 'basys2/src/ctl.pn.json', text: JSON.stringify(pn) });
  assert.deepEqual((await check('basys2/src/ctl.pn.json')).data.errors, [
    { message: 'transition start: \'zz\' in the guard \'zz\' is not an input', item: 't1' },
    { message: 'transition done: \'else\' is not a guard: leave it empty to fire whatever the inputs', item: 't2' },
    { message: 'transition start takes tokens from place idle by 2 arcs: draw one arc, of weight 2', item: 't1' }]);
  pn.arcs.pop();
  pn.transitions[1].guard = '!go';
  pn.transitions[0].guard = 'go';
  pn.arcs = pn.arcs.filter(a => a.id !== 'a4');   // (done no longer puts the token back)
  await ok('write_file', { project: 't', path: 'basys2/src/ctl.pn.json', text: JSON.stringify(pn) });
  const w = await check('basys2/src/ctl.pn.json');
  assert.equal(w.text, 'WARNING: the net can reach a deadlock, no transition able to fire: after start, done\nProcess "Check Petri Net" of ctl.pn.json completed successfully with 1 warning(s).');
  // (its problems quote the drawing's names: labelled, #4174; a clean drawing's result not)
  const { untrusted, ...data } = w.data;
  assert.deepEqual(data, { project: 't', file: 'basys2/src/ctl.pn.json', ok: true, errors: [], warnings: [{ message: 'the net can reach a deadlock, no transition able to fire: after start, done', item: null }] });
  assert.equal(untrusted.content, 'the drawing\'s problems, which quote its names');
  assert.equal(e.data.untrusted.content, 'the drawing\'s problems, which quote its names');
});

test('#3288 a state diagram\'s output assignments (write_file, check_drawing): the editor\'s fields\' errors, the state\'s name before them', async () => {
  await ok('new_project_from_example', { name: 'o', example: 'traffic-fpga' });
  const { parseOutputs } = await import('../core/fsm.js');
  const fsm = JSON.parse((await ok('read_file', { project: 'o', path: 'basys2/src/traffic.fsm.json' })).text);
  const [s] = fsm.states, z = fsm.outputs[0].name;
  // (a comma missing, as the field reads it, and an output the machine does not have)
  s.outputs = { ...s.outputs, ...parseOutputs(`${z}=1z=1, q=1`).outputs };
  const w = await ok('write_file', { project: 'o', path: 'basys2/src/traffic.fsm.json', text: JSON.stringify(fsm) });
  const field = [parseOutputs(`${z}=1z=1`, fsm.outputs).error, parseOutputs('q=1', fsm.outputs).error];
  assert.deepEqual(field, [`the value '1z=1' of ${z} must be a constant (e.g. 0, 1, 4'b1010, 5)`, "'q' is not an output"]);
  const want = field.map(m => `State ${s.name}: ${m}`);
  assert.equal(w.text, `Wrote basys2/src/traffic.fsm.json (${JSON.stringify(fsm).length} characters).\nWARNING: basys2/src/traffic.vhd not updated: basys2/src/traffic.fsm.json has errors: ${want.join('; ')}`);
  const f = await ok('check_drawing', { project: 'o', file: 'basys2/src/traffic.fsm.json' });
  assert.deepEqual(f.data.errors, want.map(message => ({ message, item: s.id })));
  assert.deepEqual(f.data.warnings, []);
  assert.equal(f.text, `${want.map(m => `ERROR: ${m}`).join('\n')}\nProcess "Check State Diagram" of traffic.fsm.json failed (2 error(s), 0 warning(s)).`);
});

test('check_drawing: an ASM chart (the blinky example\'s, clean), a file that is no such drawing or is not there', async () => {
  await ok('new_project_from_example', { name: 'b', example: 'blinky-fpga' });
  assert.equal((await ok('check_drawing', { project: 'b', file: 'basys2/src/speed_ctrl.asm.json' })).text, 'Process "Validate" of speed_ctrl.asm.json completed successfully.');
  const notOne = await call('check_drawing', { project: 'b', file: 'basys2/src/blinky.vhd' });
  assert.equal(notOne.isError, true);
  assert.equal(notOne.text, 'check_drawing: \'basys2/src/blinky.vhd\' is not an ASM chart, a state diagram, a Petri net, a circuit, a register map, a schematic or a part (.asm.json, .fsm.json, .pn.json, .circ.json, .regs.json, .sch.json, .silinx-part.json)');
  const missing = await call('check_drawing', { project: 'b', file: 'basys2/src/none.pn.json' });
  assert.equal(missing.isError, true);
  assert.equal(missing.text, 'check_drawing: no drawing \'basys2/src/none.pn.json\' in the project \'b\'');
});

// a schematic's Check (#6854), as its editor's: the netlist's problems and its HDL generation's. The gates example's clean;
// a CONSTANT of 1010 in 4 bits (decimal, "0010") said, as the console says it; 0b1010 clean; its VHDL file the same values
test('check_drawing: a schematic (the gates example\'s, clean), a CONSTANT\'s Value of 0s and 1s with no prefix said decimal', async () => {
  await ok('new_project_from_example', { name: 's', example: 'gates-fpga' });
  assert.deepEqual(await ok('check_drawing', { project: 's', file: 'basys2/src/gates.sch.json' }), { isError: false,
    text: 'Process "Check Schematic" of gates.sch.json completed successfully.',
    data: { project: 's', file: 'basys2/src/gates.sch.json', ok: true, errors: [], warnings: [] } });
  await ok('new_source', { project: 's', type: 'schematic', name: 'kon' });
  const path = 'basys2/src/kon.sch.json';
  const doc = JSON.parse((await ok('read_file', { project: 's', path })).text);
  // (its output O at (360, 200): the symbol as wide as its text, 1010's 60, 0b1010's 70)
  const write = async (value, x) => {
    doc.symbols = [{ id: 'S1', type: 'constant', x, y: 190, rot: 0, mirror: false, name: 'K1', params: { value, width: 4 } }];
    doc.wires = [{ id: 'W1', points: [{ x: 360, y: 200 }, { x: 600, y: 200 }] }];
    doc.ports = [{ id: 'P1', name: 'y', dir: 'out', width: 4, x: 600, y: 200 }];
    await ok('write_file', { project: 's', path, text: JSON.stringify(doc, null, 1) });
    return { check: await ok('check_drawing', { project: 's', file: path }), hdl: (await ok('read_file', { project: 's', path: 'basys2/src/kon.vhd' })).text };
  };
  const dec = await write('1010', 300);
  const W = 'K1: constant value \'1010\' is decimal 1010, "0010" in 4 bits; for binary write 0b1010';
  const { untrusted, ...data } = dec.check.data;
  assert.equal(dec.check.text, `WARNING: ${W}\nProcess "Check Schematic" of kon.sch.json completed successfully with 1 warning(s).`);
  assert.deepEqual(data, { project: 's', file: path, ok: true, errors: [], warnings: [{ message: W, item: 'S1' }] });
  assert.equal(untrusted.content, 'the drawing\'s problems, which quote its names');
  assert.match(dec.hdl, /\n {2}y <= "0010";\n/);
  const bin = await write('0b1010', 290);
  assert.equal(bin.check.text, 'Process "Check Schematic" of kon.sch.json completed successfully.');
  assert.match(bin.hdl, /\n {2}y <= "1010";\n/);
});
