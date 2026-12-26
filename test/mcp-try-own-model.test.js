// The MCP's try_it on a lone FPGA's netlist models (#8118), as the interface's Try it: a model not made yet made by its
// project's flow, then run; not made again while it is up to date; made again once a source changed; its Try it Properties'
// (set_process_properties try_nodes) for its device, its bench and its bench's file; the examples' models give what their RTL
// does, no warnings; a family whose toolchain makes one model alone, or none, says which.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';

let tmp, call;
before(async () => {
  tmp = await scratchEnv('silinx-mcp-try-own-model-');
  const { handle } = await import('../server/mcp.js');
  let id = 0;
  call = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result; return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError }; };
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const no = async (name, args, text) => { const r = await call(name, args); assert.deepEqual([r.isError, r.text], [true, text]); };
const example = async (name, ex, more = {}) => { await ok('new_project_from_example', { name, example: ex, ...more }); return (await ok('project_info', { project: name })).data.deviceDetails[0].id; };
const json = (name) => JSON.parse(fs.readFileSync(path.join(tmp, 'ws', name, 'silinx.json'), 'utf8'));
const FIRST = (run, id, m) => `Try it: ${run}: ${id}'s ${m} model was not made yet: its flow made it first.`;
const AGAIN = (run, id, m) => `Try it: ${run}: ${id}'s ${m} model was out of date: its flow made it again.`;
const clean = (r) => assert.deepEqual([r.data.warnings, r.data.errors], [[], []], r.text);

test('#8118 try_it model: gates-fpga on each of its models, made once, its LEDs its RTL\'s; made again after a change', async () => {
  const id = await example('g', 'gates-fpga');
  const run = (model, on) => ok('try_it', { project: 'g', device: id, model, time_ns: 1000, controls: on.map((c) => ({ node: id, control: c, on: true, at_ns: 100 })) });
  // (3 a prime, 15 not: test/mcp-try-it.test.js's)
  for (const [model, said] of [['postsynth', 'post-synthesis'], ['posttrans', 'post-translate'], ['postmap', 'post-map'], ['postpar', 'post-place & route']]) {
    const a = await run(model, ['sw0', 'sw1']);
    assert.ok(a.text.split('\n').includes(FIRST(id, id, said)), a.text);
    assert.deepEqual(a.data.boards[id].leds, [1, 1], model);
    clean(a);
    const b = await run(model, ['sw0', 'sw1', 'sw2', 'sw3']);
    assert.doesNotMatch(b.text, /model was/);
    assert.deepEqual(b.data.boards[id].leds, [0, 0], model);
    clean(b);
  }
  // a source saved after it: its flow run again, once
  const src = json('g').files.find((f) => f.role !== 'sim' && /\.vhd$/.test(f.path)).path, full = path.join(tmp, 'ws', 'g', src);
  fs.writeFileSync(full, `${fs.readFileSync(full, 'utf8')}-- changed\n`);
  const later = new Date(Date.now() + 2000);
  fs.utimesSync(full, later, later);
  const c = await run('postsynth', ['sw0', 'sw1']);
  assert.ok(c.text.split('\n').includes(AGAIN(id, id, 'post-synthesis')), c.text);
  assert.deepEqual(c.data.boards[id].leds, [1, 1]);
  clean(c);
});

test('#8118 a lone FPGA\'s Try it Properties: set_process_properties try_nodes; its device, its bench and its file run it; refusals', async () => {
  const id = await example('p', 'gates-fpga');
  const s = await ok('set_process_properties', { project: 'p', try_nodes: [`${id}@postsynth`] });
  assert.deepEqual([s.text, s.data], [`p: The bench's Try it runs every device, ${id} on its Post-Synthesis model.`, { project: 'p', tryNodes: [id], tryModels: { [id]: 'postsynth' } }]);
  assert.deepEqual(json('p').system, { emulate: { models: { [id]: 'postsynth' } } });
  const at = { project: 'p', time_ns: 1000, controls: [{ node: id, control: 'sw1', on: true, at_ns: 100 }] };
  const d = await ok('try_it', { ...at, device: id });
  assert.ok(d.text.split('\n').includes(FIRST(id, id, 'post-synthesis')), d.text);
  const net = path.join(tmp, 'ws', 'p', 'build/netgen/synthesis'), was = fs.readdirSync(net);
  for (const how of [{ bench: true }, { file: 'bench.circ.json' }]) {
    const r = await ok('try_it', { ...at, ...how });
    assert.deepEqual(r.data.boards[id].leds, [1, 1]);
    clean(r);
  }
  // (the bench runs the model, not the RTL: its netlist gone, it is made again)
  for (const f of was) fs.rmSync(path.join(net, f));
  assert.ok((await ok('try_it', { ...at, bench: true })).text.split('\n').includes(FIRST('bench', id, 'post-synthesis')));
  // (its RTL asked for)
  assert.doesNotMatch((await ok('try_it', { ...at, device: id, model: 'rtl' })).text, /model/);
  await ok('set_process_properties', { project: 'p', try_nodes: [id] });
  assert.equal(json('p').system, undefined);
  await no('set_process_properties', { project: 'p', try_nodes: [] }, 'set_process_properties: try_nodes: no device of p is chosen to run');
  await no('set_process_properties', { project: 'p', try_nodes: ['x'] }, `set_process_properties: try_nodes: x: no such device to run in p (its devices: ${id})`);
  await no('try_it', { ...at, bench: true, model: 'rtl' }, 'try_it: model: a device\'s (device), each bench\'s FPGA its Try it Properties\' (set_process_properties try_nodes)');
});

test('#8118 a clocked example on its models: blinky-fpga\'s post-map LEDs its RTL\'s, no warnings', async () => {
  const id = await example('b', 'blinky-fpga');
  const leds = async (model) => { const r = await ok('try_it', { project: 'b', device: id, model, time_ns: 2e6 }); clean(r); return r.data.boards[id].leds; };
  assert.deepEqual(await leds('postmap'), await leds('rtl'));
});

test('#8118 a family with no model of a kind: refused, its models named', async () => {
  await ok('new_project', { name: 'n', board: 'icebreaker' });
  const id = (await ok('project_info', { project: 'n' })).data.deviceDetails[0].id;
  await no('try_it', { project: 'n', device: id, model: 'postmap' }, `try_it: model: ${id}'s models are rtl, postsynth, postpar`);
});
