// The MCP server's rename_signal (#7644, server/mcp-signal.js): a drawing's signal renamed everywhere in it through
// core/signal-rename.js renameSignal, as its Properties rename it: the lock's state diagram's input (its conditions), its
// timer's ASM chart's register (its actions) and its alarm's Petri net's input (its guards); the drawing written and its HDL
// made again with the new name; edit_fsm's action rename_signal the same; the refusals (a signal it lacks, a name taken in
// another letter case, a reserved word, not a drawing) write nothing.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-signal-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const read = async (path) => (await ok('read_file', { project: 'lk', path })).text;

test('#7644 rename_signal: a state diagram\'s input, an ASM chart\'s register, a Petri net\'s input; written, the HDL made again; edit_fsm\'s rename_signal', async () => {
  await ok('new_project_from_example', { name: 'lk', example: 'lock-fpga' });
  const fsm = 'basys2/src/lock.fsm.json', asm = 'basys2/src/timer.asm.json', pn = 'basys2/src/alarm.pn.json';
  const hdl = (f) => f.replace(/\.(fsm|asm|pn)\.json$/, '.vhd');
  // the state diagram's input enter: its conditions, its HDL's port
  let r = await ok('rename_signal', { project: 'lk', file: fsm, from: 'enter', to: 'press' });
  assert.match(r.text.split('\n')[0], /^Input enter renamed press \(\d+ uses renamed\); 1 other file\(s\) updated: basys2\/src\/control\.sch\.json$/);
  assert.deepEqual([r.data.changed, r.data.warnings], [[fsm, 'basys2/src/control.sch.json'], []]);
  // (outside the drawing: its instance in the control schematic, its pin renamed; the schematic's HDL made again)
  assert.ok(JSON.parse(await read('basys2/src/control.sch.json')).symbols.find((x) => x.name === 'u_lock').params.ports.some((p) => p.name === 'press'));
  assert.match(await read('basys2/src/control.vhd'), /\bpress => enter\b/);
  const m = JSON.parse(await read(fsm));
  assert.ok(m.inputs.some((p) => p.name === 'press') && !JSON.stringify(m.transitions).match(/\benter\b/));
  assert.ok(m.transitions.some((t) => /\bpress\b/.test(t.cond)));
  assert.match(await read(hdl(fsm)), /\bpress\s*:\s*in\b/);
  // the ASM chart's register cnt: its actions
  r = await ok('rename_signal', { project: 'lk', file: asm, from: 'cnt', to: 'elapsed' });
  assert.match(r.text, /^Register cnt renamed elapsed \(\d+ uses renamed\)/);
  assert.deepEqual(r.data.changed, [asm]);
  assert.ok(!/\bcnt\b/.test(JSON.stringify(JSON.parse(await read(asm)).nodes)));
  // the Petri net's input fail: its guards
  r = await ok('rename_signal', { project: 'lk', file: pn, from: 'fail', to: 'failed' });
  assert.match(r.text, /^Input fail renamed failed \(3 uses renamed\)/);
  assert.deepEqual(JSON.parse(await read(pn)).transitions.filter((t) => /fail/.test(t.guard)).map((t) => t.guard), ['failed', 'failed', 'failed']);
  // edit_fsm's rename_signal: the same tool
  r = await ok('edit_fsm', { project: 'lk', path: fsm, action: 'rename_signal', signal: 'press', name: 'enter' });
  assert.match(r.text, /^Input press renamed enter \(\d+ uses renamed\); 1 other file\(s\) updated: basys2\/src\/control\.sch\.json/);
  assert.ok(JSON.parse(await read(fsm)).inputs.some((p) => p.name === 'enter'));
});

test('#7644 rename_signal\'s refusals write nothing: a signal it lacks, a name taken, a reserved word, not a drawing', async () => {
  await ok('new_project_from_example', { name: 'lk2', example: 'lock-fpga' });
  const fsm = 'basys2/src/lock.fsm.json';
  const before = (await ok('read_file', { project: 'lk2', path: fsm })).text;
  for (const [from, to, msg] of [['nope', 'x', "rename_signal: lock has no signal 'nope' (not applied)"], ['enter', 'CLEAR', "rename_signal: 'CLEAR' is already a name of lock: choose another name (not applied)"],
    ['enter', 'signal', "rename_signal: 'signal' is a reserved word of VHDL: choose another name (not applied)"]]) {
    const r = await call('rename_signal', { project: 'lk2', file: fsm, from, to });
    assert.deepEqual([r.isError, r.text], [true, msg], `${from} -> ${to}`);
  }
  assert.equal((await ok('read_file', { project: 'lk2', path: fsm })).text, before);
  const e = await call('rename_signal', { project: 'lk2', file: fsm.replace('lock.fsm.json', 'lock.vhd'), from: 'enter', to: 'x' });
  assert.equal(e.isError, true);
  assert.match(e.text, /not a state diagram, an ASM chart or a Petri net/);
});

test('#7644 rename_signal on a port a test bench names: its named association renamed, a version of the project kept before (none for the drawings alone)', async () => {
  await ok('new_project_from_example', { name: 'tb', example: 'lock-fpga' });
  await ok('tool_sets', { enable: ['all'] });
  const versions = async () => JSON.parse(JSON.stringify((await ok('versions', { action: 'list', project: 'tb' })).data));
  const n0 = (await versions()).versions?.length ?? 0;
  // (the lock's alone: drawings changed, no version)
  await ok('rename_signal', { project: 'tb', file: 'basys2/src/lock.fsm.json', from: 'clear', to: 'reset_code' });
  assert.equal((await versions()).versions?.length ?? 0, n0);
  // (a test bench of the lock naming its port enter: changed, a version first)
  await ok('write_file', { project: 'tb', path: 'basys2/sim/tb_lk.vhd', text: 'library ieee; use ieee.std_logic_1164.all;\nentity tb_lk is end tb_lk;\narchitecture t of tb_lk is\n  signal e : std_logic;\nbegin\n  u : entity work.lock port map (enter => e, clk => e, rst => e, reset_code => e, ok => e, done => e, alarm => e);\nend t;\n' });
  const r = await ok('rename_signal', { project: 'tb', file: 'basys2/src/lock.fsm.json', from: 'enter', to: 'press' });
  assert.ok(r.data.changed.includes('basys2/sim/tb_lk.vhd'));
  assert.match(await (await ok('read_file', { project: 'tb', path: 'basys2/sim/tb_lk.vhd' })).text, /port map \(press => e, /);
  const v = (await versions()).versions;
  assert.equal(v.length, n0 + 1);
  assert.match(JSON.stringify(v[0]), /before-rename|before a signal renamed/);
});
