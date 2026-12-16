// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// The MCP's side of #8642: a state diagram's ⋮ Coding Style (set_fsm style: 3process or 2process, core/fsm.js FSM_STYLES,
// as the editor's menu sets the diagram's style); the diagram written, its HDL made again in that style (its header's
// Style line and its processes); the same again writes nothing; the refusals and their messages.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-fsm-style-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const no = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, true, r.text); return r.text; };
const read = async (pj, f) => (await ok('read_file', { project: pj, path: f })).text;

const machine = {
  name: 'me', lang: 'verilog', inputs: [{ name: 'go', width: 1 }], outputs: [{ name: 'z', width: 1, default: '0' }],
  states: [{ id: 'a', name: 'A', x: 0, y: 0 }, { id: 'b', name: 'B', x: 0, y: 0 }, { id: 'c', name: 'C', x: 0, y: 0, outputs: { z: '1' } }],
  transitions: [{ id: 't1', from: 'a', to: 'b', cond: 'go' }, { id: 't2', from: 'b', to: 'c', cond: 'go' }, { id: 't3', from: 'c', to: 'a', cond: 'go' }], initial: 'a',
};
const styleLine = (hdl) => hdl.split('\n').find((l) => /Style\s+:/.test(l)).replace(/^\S+\s+Style\s+:\s*/, '');
const processes = (hdl, re) => hdl.split('\n').filter((l) => re.test(l)).length;

for (const [lang, H, proc] of [['verilog', 'src/me.v', /^\s*always\b/], ['vhdl', 'src/me.vhd', /^\s*(\w+\s*:\s*)?process\b/]]) {
  test(`#8642 set_fsm style: a state diagram's Coding Style, 2 processes and back to 3, its HDL made again (${lang})`, async () => {
    const pj = `style-${lang}`, F = 'src/me.fsm.json';
    await ok('new_project', { name: pj });
    await ok('write_file', { project: pj, path: F, text: JSON.stringify({ ...machine, lang }, null, 2) });
    assert.equal(styleLine(await read(pj, H)), '3 processes: state register, next-state logic, output logic');
    assert.equal(processes(await read(pj, H), proc), 3);
    const set = (style) => call('set_fsm', { action: 'style', project: pj, path: F, style });
    assert.deepEqual(await set('2process'), { isError: false, text: `Coding Style set: 2process\n${H} updated from ${F}`,
      data: { project: pj, path: F, style: '2process', hdl: { file: H, written: true } } });
    assert.equal(JSON.parse(await read(pj, F)).style, '2process');
    assert.equal(styleLine(await read(pj, H)), '2 processes: state register + next-state and output logic');
    assert.equal(processes(await read(pj, H), proc), 2);
    // (the same again: nothing written)
    assert.deepEqual(await set('2process'), { isError: false, text: 'The Coding Style is already this: 2process', data: { project: pj, path: F, style: '2process' } });
    assert.equal((await set('3process')).text, `Coding Style set: 3process\n${H} updated from ${F}`);
    assert.equal(processes(await read(pj, H), proc), 3);
    // (Check's, as before: no problem)
    assert.deepEqual((await ok('check_drawing', { project: pj, file: F })).data.problems ?? [], []);
  });
}

test('#8642 set_fsm style refused: a style not one of FSM_STYLES, not a state diagram, a file not there; nothing written', async () => {
  const pj = 'style-no', F = 'src/me.fsm.json';
  await ok('new_project', { name: pj });
  await ok('write_file', { project: pj, path: F, text: JSON.stringify(machine, null, 2) });
  assert.equal(await no('set_fsm', { action: 'style', project: pj, path: F, style: '1process' }), 'set_fsm: style: one of 3process, 2process');
  assert.equal(await no('set_fsm', { action: 'style', project: pj, path: F }), 'set_fsm: missing style');
  assert.equal(await no('set_fsm', { action: 'style', project: pj, path: 'src/me.v', style: '2process' }), 'set_fsm: src/me.v: not a state diagram (.fsm.json)');
  assert.equal(await no('set_fsm', { action: 'style', project: pj, path: 'src/none.fsm.json', style: '2process' }), `set_fsm: no file 'src/none.fsm.json' in the project '${pj}'`);
  assert.equal(await no('set_fsm', { action: 'style', project: pj, path: 'src/ctl.asm.json', style: '2process' }), 'set_fsm: src/ctl.asm.json: not a state diagram (.fsm.json)');
  assert.ok(!('style' in JSON.parse(await read(pj, F))));
});
