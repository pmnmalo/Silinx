// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The device folder's layout (#7013, roadmap #6906's phase 3; Pedro: both layouts kept, the tests of before on the root's,
// this battery on the device's folder): every FPGA example made with SILINX_DEVICE_FOLDERS on, its files in basys2/
// (#7063), against the same example made at its root: Check Syntax, its test bench's simulation and its bitstream the
// same, the same warnings (the root's, which the examples' own tests assert), its .bit byte for byte.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { EXAMPLE_ORDER } from '../core/examples.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-device-folder-examples-'); });
after(() => { delete process.env.SILINX_DEVICE_FOLDERS; fs.rmSync(tmp, { recursive: true, force: true }); });

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
// an example made with the device folders on (`on`) or off
async function made(example, name, on) {
  process.env.SILINX_DEVICE_FOLDERS = on ? '1' : '0';
  try { await ok('new_project_from_example', { example, name }); } finally { process.env.SILINX_DEVICE_FOLDERS = '0'; }
}
// a result's text with its project's name and its device's folder out of it, its times out
const same = (t, name) => t.replaceAll('basys2/', '').replaceAll(name, 'X').replace(/\d+(\.\d+)? ?(ms|s)\b/g, 'T').replace(/\(its estimate: [\d.]+ MHz\)/, '(its estimate)');

for (const example of EXAMPLE_ORDER) {
  test(`#7013 ${example} in basys2/: Check Syntax, its simulation and its bitstream as at its root, the same warnings`, { timeout: 600000 }, async () => {
    const root = `${example}_r`.replace(/-/g, '_'), dev = `${example}_d`.replace(/-/g, '_');
    await made(example, root, false);
    await made(example, dev, true);
    const pj = await P.readProject(dev);
    assert.match(pj.constraints ?? '', /^basys2\/constraints\//, example);
    assert.ok(pj.files.every((f) => /^basys2\/(src|sim)\//.test(f.path)), `${example}: ${pj.files.map((f) => f.path).join(', ')}`);
    assert.equal((await P.readProject(root)).constraints.startsWith('basys2/'), false);
    const steps = [['check_syntax', {}], ...((await P.readProject(root)).simTop ? [['simulate', {}]] : []), ['run_process', { process: 'bitstream' }]];
    for (const [tool, args] of steps) {
      const a = await ok(tool, { project: root, ...args }), b = await ok(tool, { project: dev, ...args });
      const what = `${example} ${tool} ${args.process ?? ''}`;
      assert.deepEqual(b.data.warnings ?? [], a.data.warnings ?? [], `${what}: the same warnings`);
      assert.deepEqual(b.data.errors ?? [], [], `${what}: no errors`);
      assert.equal(same(b.text, dev), same(a.text, root), what);
    }
    const bit = (n) => fs.readdirSync(path.join(P.projectDir(n), 'build')).filter((f) => /\.bit$/.test(f) && !/_prom/.test(f)).map((f) => fs.readFileSync(path.join(P.projectDir(n), 'build', f)));
    const [ba, bb] = [bit(root), bit(dev)];
    assert.equal(ba.length, 1, example);
    assert.ok(bb.length === 1 && ba[0].equals(bb[0]), `${example}: its bitstream byte for byte`);
  });
}
