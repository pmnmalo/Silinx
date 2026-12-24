// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A project saved with a clash of names (#9242): a device's own module with the name of a Library module it lists. It opens,
// runs, checks and builds as before, the device's own used, no warnings; Rename asks whose, and renames that one alone.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';

const tmp = await scratchEnv('silinx-names-old-');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
const call = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })).result; return { text: r.content[0].text, data: r.structuredContent, isError: !!r.isError }; };
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, `${name}: ${r.text}`); return r; };
const BENCH = 'bench.circ.json';
const sub = (on) => `module sub(input clk, output q);\n  reg n = 0;\n  always @(posedge clk) n <= ~n;\n  assign q = ${on ? "1'b1 | n" : "1'b0 & n"};\nendmodule\n`;
const TOP = 'module top(input clk, output led);\n  sub u (.clk(clk), .q(led));\nendmodule\n';
const all = async (name) => Object.fromEntries(await Promise.all((await P.fileTree(name)).map(async (f) => [f, await P.readFile(name, f)])));
const parts = (files) => Object.fromEntries(JSON.parse(files[BENCH]).parts.map((p) => [p.label, p]));

async function project(name) {
  await ok('new_project', { name, start: 'multi' });
  await ok('edit_circuit', { project: name, path: BENCH, operations: ['fa', 'fb'].map((label, i) => ({ op: 'add', type: 'fpga-basys2', at: [i * 400, 0], label })) });
  const files = { 'lib/sub.v': sub(0), 'fa/top.v': TOP, 'fb/top.v': TOP };
  for (const d of ['fa', 'fb']) files[`${d}/constraints/top.ucf`] = 'NET "clk" LOC = "B8";\nNET "led" LOC = "M5";\n';
  for (const [p, text] of Object.entries(files)) await ok('write_file', { project: name, path: p, text });
  for (const node of ['fa', 'fb']) await ok('set_top', { project: name, node, top: 'top' });
  const ids = parts(await all(name));
  await ok('edit_circuit', { project: name, path: BENCH, operations: ['fa', 'fb'].map((d) => ({ op: 'set', id: ids[d].id, modules: ['sub'] })) });
  await P.writeFile(name, 'fa/sub.v', sub(1));   // (the clash, as an older project's: fa lists the Library's sub and has its own)
}

test('#9242 a device with its own module of a listed Library module\'s name: opens, runs and builds as before, no warnings', async () => {
  await project('old_open');
  await ok('project_info', { project: 'old_open' });
  const r = await ok('try_it', { project: 'old_open', bench: BENCH, time_ns: 1000 });
  assert.deepEqual([r.data.boards.fa.leds[0], r.data.boards.fb.leds[0], r.data.warnings], [1, 0, []]);
  for (const node of ['fa', 'fb']) {
    const b = await ok('run_process', { project: 'old_open', process: 'synthesize', node });
    assert.doesNotMatch(b.text, /^(WARNING|ERROR)/m, node);
  }
});

for (const [node, file, to] of [['fa', 'fa/sub.v', 'fa/own.v'], ['lib', 'lib/sub.v', 'lib/own.v']]) {
  test(`#9242 its Rename asks whose; ${node}'s renamed alone, with what uses it`, async () => {
    const name = `old_${node}`;
    await project(name);
    const had = await all(name);
    const q = await call('rename_module', { project: name, module: 'sub', to: 'own' });
    assert.match(q.text, /'sub' is a module of (fa and of the Library|the Library and of fa): say whose \(node: (fa or lib|lib or fa)\)$/);
    assert.deepEqual(await all(name), had);
    await ok('rename_module', { project: name, module: 'sub', to: 'own', node });
    const now = await all(name), user = node === 'fa' ? 'fa' : 'fb', other = node === 'fa' ? 'fb' : 'fa';
    assert.equal(now[to], had[file].replace('module sub', 'module own'));
    assert.equal(now[file], undefined);
    assert.equal(now[`${user}/top.v`], TOP.replace('sub u', 'own u'));
    assert.equal(now[`${other}/top.v`], TOP);
    // (the lists hold the Library's: they follow its rename alone)
    assert.deepEqual([parts(now).fa.modules, parts(now).fb.modules], node === 'lib' ? [['own'], ['own']] : [['sub'], ['sub']]);
    const r = await ok('try_it', { project: name, bench: BENCH, time_ns: 1000 });
    assert.deepEqual([r.data.boards.fa.leds[0], r.data.boards.fb.leds[0], r.data.warnings], [1, 0, []]);
  });
}
