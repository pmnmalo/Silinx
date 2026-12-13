// Delete File / Delete Folder into the workspace's .trash (#3364, server/projects.js deleteFile { trash }): the
// interface's route (trash=1) and the MCP's delete_file move a file or a folder to .trash/<project>-<time>/<its path>,
// as delete_project moves a project, from where it can be moved back; the project's other files as they were, its
// silinx.json without the files; a deletion of Silinx's own (a drawing's HDL made again: no trash=1) deletes.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, startApp, ROOT } from './server-helpers.js';


let tmp, ws;
const P = await import('../server/projects.js');
const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const read = (...p) => fs.readFileSync(path.join(...p), 'utf8');
const example = (...p) => read(ROOT, 'examples', 'stopwatch-fpga', ...p);
// (a copy's file's in the example: its constraints file named after its top, #8302)
const source = f => f.replace(/^basys2\//, '').replace(/^constraints\/stopwatch\.ucf$/, 'constraints/top.ucf');
// (a single device project's bench, its Basys2 on it: made with it, #6834)
const BENCH = 'bench.circ.json';
// (its board's part holding its device's settings, #7191: its top, constraints, language, VHDL standard)
const bench = `${JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'bench', lang: 'vhdl', parts: [{ id: 'F1', type: 'fpga-basys2', x: 0, y: 0, label: 'basys2', variant: '250', module: 'stopwatch', constraints: 'basys2/constraints/stopwatch.ucf', lang: 'vhdl', vhdlStandard: '2008' }], wires: [] }, null, 2)}\n`;
// every file of a folder, its path with '/'
// (a project's hidden folder, .silinx/: its versions kept before a deletion, #5740, not among its files)
const tree = dir => fs.readdirSync(dir, { recursive: true }).map(f => f.split(path.sep).join('/')).filter(f => !f.startsWith('.silinx/') && fs.statSync(path.join(dir, f)).isFile()).sort();

before(async () => {
  tmp = fs.realpathSync(await scratchEnv('silinx-delete-trash-'));
  ws = process.env.SILINX_WORKSPACE;
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('the interface\'s Delete: a file and a folder into the workspace\'s .trash, the other files as they were; Silinx\'s own deletion deletes', async () => {
  await P.createProject({ name: 'sw', template: 'stopwatch-fpga' });
  const dir = P.projectDir('sw'), before = tree(dir);
  const app = await startApp();
  try {
    let r = await app.call('DELETE', `/projects/sw/file?path=${encodeURIComponent('basys2/src/debounce.vhd')}&trash=1`);
    assert.equal(r.status, 200);
    assert.match(r.body.trashed, /^\.trash\/sw-\d+\/basys2\/src\/debounce\.vhd$/);
    assert.deepEqual(r.body, { ok: true, trashed: r.body.trashed });
    assert.equal(read(ws, r.body.trashed), example('src', 'debounce.vhd'));
    assert.equal(fs.existsSync(path.join(dir, 'basys2/src', 'debounce.vhd')), false);
    assert.equal((await P.readProject('sw')).files.some(f => f.path === 'basys2/src/debounce.vhd'), false);
    // a folder: the whole of it, at its path
    r = await app.call('DELETE', `/projects/sw/file?path=basys2/sim&trash=1`);
    assert.match(r.body.trashed, /^\.trash\/sw-\d+(-\d+)?\/basys2\/sim$/);
    assert.deepEqual(tree(path.join(ws, r.body.trashed)), fs.readdirSync(path.join(ROOT, 'examples', 'stopwatch-fpga', 'sim')).sort());
    assert.equal(fs.existsSync(path.join(dir, 'basys2/sim')), false);
    // the project's other files as they were
    const left = before.filter(f => f !== 'basys2/src/debounce.vhd' && !f.startsWith('basys2/sim/') && f !== 'silinx.json');
    assert.deepEqual(tree(dir).filter(f => f !== 'silinx.json'), left);
    // (the example's files, and its bench, made with the project: #6834)
    for (const f of left) assert.equal(read(dir, f), f === BENCH ? bench : example(source(f)), f);
    // no trash=1 (a drawing's HDL made again, a conversion): deleted, nothing in .trash
    const trashed = tree(path.join(ws, '.trash'));
    r = await app.call('DELETE', `/projects/sw/file?path=${encodeURIComponent('basys2/src/sevenseg.vhd')}`);
    assert.deepEqual([r.status, r.body], [200, { ok: true }]);
    assert.equal(fs.existsSync(path.join(dir, 'basys2/src', 'sevenseg.vhd')), false);
    assert.deepEqual(tree(path.join(ws, '.trash')), trashed);
    // refused as before: silinx.json, the folder itself, a hidden file
    assert.deepEqual(await app.call('DELETE', '/projects/sw/file?path=silinx.json&trash=1').then(x => [x.status, x.body]), [400, { error: 'silinx.json cannot be deleted' }]);
    assert.deepEqual(await app.call('DELETE', '/projects/sw/file?path=.&trash=1').then(x => [x.status, x.body]), [400, { error: "'.': invalid path: the project's folder, not a file's path" }]);
  } finally { await app.close(); }
});

test('the MCP\'s delete_file: a folder into the workspace\'s .trash, said where; the project\'s other files as they were', async () => {
  await P.createProject({ name: 'm', template: 'stopwatch-fpga' });
  const dir = P.projectDir('m');
  const r = await call('delete_file', { project: 'm', path: 'basys2/src' });
  assert.equal(r.isError, false, r.text);
  assert.match(r.data.trashed, /^\.trash\/m-\d+\/basys2\/src$/);
  assert.equal(r.text, `INFO: The top-level module 'stopwatch' is no longer in the project, nor any other module.\nbasys2/src deleted (a folder: 4 file(s); moved to the workspace's .trash folder: ${r.data.trashed}).`);
  assert.deepEqual(tree(path.join(ws, r.data.trashed)), ['debounce.vhd', 'sevenseg.vhd', 'stopwatch.vhd', 'to_decimal.vhd']);
  for (const f of tree(path.join(ws, r.data.trashed))) assert.equal(read(ws, r.data.trashed, f), example('src', f));
  assert.equal(fs.existsSync(path.join(dir, 'basys2/src')), false);
  // (its top gone with its module: none on its board's part, #7191)
  for (const f of tree(dir).filter(x => x !== 'silinx.json')) assert.equal(read(dir, f), f === BENCH ? bench.replace('"module": "stopwatch"', '"module": ""') : example(source(f)), f);
  assert.deepEqual((await P.readProject('m')).files.map(f => f.path), ['basys2/sim/tb_stopwatch.vhd']);
  // (a version of the project kept before it, #5740: src's files in it)
  const { serverVersions } = await import('../server/versions.js');
  const [v] = await serverVersions(P).list('m');
  assert.deepEqual([v.reason, v.author], ['before-delete', 'MCP']);
  assert.equal((await serverVersions(P).read('m', v.id)).files['basys2/src/stopwatch.vhd'], example('src', 'stopwatch.vhd'));
});
