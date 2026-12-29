// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A drawing's port renamed on a bench whose devices each have a module of one name (#11530, core/rename-signal-project.js):
// its device's instances (HDL, a schematic's pin), symbol file and constraints change, the other device's files are byte for
// byte as they were; a Library module's rename reaches the places with none of their own. By the MCP's rename_signal.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { mcpTools } from './mcp-tools.js';

const tmp = await scratchEnv('silinx-rename-signal-places-');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
const { ok } = mcpTools(handle);

const TOP = 'module top(input clk, input go, output z);\n  ctl u (.clk(clk), .go(go), .z(z));\nendmodule\n';
const SYM = JSON.stringify({ format: 'silinx-symbol', version: 1, module: 'ctl', pins: [{ name: 'go', side: 'left' }] }, null, 2);
const SCH = JSON.stringify({ name: 'draw', symbols: [{ id: 'S1', type: 'module', name: 'u_ctl', x: 0, y: 0, params: { module: 'ctl', ports: [{ name: 'clk', dir: 'in', width: 1 }, { name: 'go', dir: 'in', width: 1 }, { name: 'z', dir: 'out', width: 1 }] } }], wires: [] }, null, 1);
const FSM = (dir) => JSON.stringify({ name: 'ctl', type: 'moore', clock: 'clk', reset: null, inputs: [{ name: 'go', width: 1 }], outputs: [{ name: 'z', width: 1 }],
  states: [{ id: 's0', name: 'A', x: 100, y: 100, initial: true, outputs: { z: '0' } }, { id: 's1', name: 'B', x: 300, y: 100, outputs: { z: '1' } }],
  transitions: [{ id: 't0', from: 's0', to: 's1', condition: 'go' }], generatedFile: `${dir}/ctl.v`, language: 'verilog' }, null, 2);
async function bench(name, files) {
  await ok('new_project', { name, start: 'multi' });
  await ok('edit_circuit', { project: name, path: 'bench.circ.json', operations: ['aa', 'bb'].map((label, i) => ({ op: 'add', type: 'fpga-basys2', at: [i * 300, 0], label })) });
  for (const [f, text] of Object.entries(files)) await ok('write_file', { project: name, path: f, text });
}
const all = async (name, dir) => Object.fromEntries(await Promise.all((await P.fileTree(name)).filter((f) => f.startsWith(dir)).map(async (f) => [f, await P.readFile(name, f)])));
const of = (d) => ({ [`${d}/src/ctl.fsm.json`]: FSM(`${d}/src`), [`${d}/src/top.v`]: TOP, [`${d}/src/ctl.sym.json`]: SYM, [`${d}/src/draw.sch.json`]: SCH });

for (const [d, other] of [['aa', 'bb'], ['bb', 'aa']]) {
  test(`#11530 a port of ${d}'s ctl renamed: ${d}'s files follow, ${other}'s as they were`, async () => {
    const name = `two_${d}`;
    await bench(name, { ...of('aa'), ...of('bb') });
    const was = await all(name, `${other}/`);
    const r = await ok('rename_signal', { project: name, file: `${d}/src/ctl.fsm.json`, from: 'go', to: 'press' });
    assert.deepEqual(await all(name, `${other}/`), was);
    const now = await all(name, `${d}/`);
    assert.match(now[`${d}/src/top.v`], /ctl u \(\.clk\(clk\), \.press\(go\), \.z\(z\)\);/);
    assert.equal(JSON.parse(now[`${d}/src/ctl.sym.json`]).pins[0].name, 'press');
    assert.deepEqual(JSON.parse(now[`${d}/src/draw.sch.json`]).symbols[0].params.ports.map((p) => p.name), ['clk', 'press', 'z']);
    assert.ok(!r.text.includes(`${other}/`), r.text);
  });
}

test('#11530 a Library module\'s port: the places with none of their own follow, a device\'s own ctl does not', async () => {
  await bench('shared', { 'lib/ctl.fsm.json': FSM('lib'), 'aa/src/top.v': TOP, ...of('bb') });
  const was = await all('shared', 'bb/');
  await ok('rename_signal', { project: 'shared', file: 'lib/ctl.fsm.json', from: 'go', to: 'press' });
  assert.deepEqual(await all('shared', 'bb/'), was);
  assert.match(await P.readFile('shared', 'aa/src/top.v'), /\.press\(go\)/);
});

test('#11530 the constraints: of the device whose top is this ctl, not of another\'s', async () => {
  const UCF = 'NET "go" LOC = "P11";\n';
  await bench('pins', { 'aa/src/ctl.fsm.json': FSM('aa/src'), 'bb/src/ctl.fsm.json': FSM('bb/src'), 'aa/constraints/ctl.ucf': UCF, 'bb/constraints/ctl.ucf': UCF });
  for (const node of ['aa', 'bb']) await ok('set_top', { project: 'pins', top: 'ctl', node });
  await ok('rename_signal', { project: 'pins', file: 'aa/src/ctl.fsm.json', from: 'go', to: 'press' });
  const read = (await P.fileTree('pins')).filter((f) => /\.ucf$/.test(f));
  assert.deepEqual(await Promise.all(read.map(async (f) => [f, /press/.test(await P.readFile('pins', f))])), read.map((f) => [f, f.startsWith('aa/')]));
});
