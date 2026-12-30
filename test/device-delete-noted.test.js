// A device deleted from the bench as one noted change (#11717, core/device-remove-apply.js): the MCP's edit_circuit, its folder put in the trash
// last; what a note may say; one a stop left halfway finished, taken back when another program changed the bench since, and
// neither when its folder is gone already. (Each stop: test/module-moves-noted.test.js; the page: test/ui/device-delete.test.js.)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { devicesGone, deletionNote } from '../core/device-remove-apply.js';
import { readChange, settleWhole } from '../core/whole-change.js';
import { programs } from './fixtures/module-moves-cases.mjs';
import { mcpTools } from './mcp-tools.js';
import { scratchEnv } from './server-helpers.js';

const BENCH = 'bench.circ.json';
let env, P, tools;
before(async () => { env = await scratchEnv('off-noted'); P = await import('../server/projects.js'); tools = mcpTools((await import('../server/mcp.js')).handle); });
after(async () => { await env?.cleanup?.(); });
const parts = async (n) => JSON.parse(await P.readFile(n, BENCH)).parts, folder = async (n, d) => (await P.fileTree(n)).filter((f) => f.startsWith(`${d}/`));

test('#11717 the devices gone from a bench: a board, a microcontroller; not an ordinary part; none, no note', () => {
  const p = (id, type, label) => ({ id, type, x: 0, y: 0, label }), m = { parts: [p('F1', 'fpga-basys2', 'main'), p('A1', 'arduino-uno', 'uno'), p('R1', 'resistor', 'R1')] };
  assert.deepEqual(devicesGone(m, { parts: [] }), ['main', 'uno']);
  assert.deepEqual([devicesGone(m, { parts: m.parts.slice(0, 2) }), deletionNote([])], [[], null]);
});

test('#11717 the MCP: noted once, no note left; its folder kept or, with delete_folders, in the trash, said where', async () => {
  await programs(P, 'D1');
  const { rename } = fs.promises, id = async (l) => (await parts('D1')).find((x) => x.label === l).id;
  let noted = 0;
  const del = async (l, more = {}) => {
    noted = 0;
    fs.promises.rename = (a, b) => { if (/command\.json$/.test(String(b))) noted++; return rename(a, b); };
    try { return (await tools.ok('edit_circuit', { project: 'D1', path: BENCH, operations: [{ op: 'delete', id: await id(l) }], ...more })).text; } finally { fs.promises.rename = rename; }
  };
  const said = await del('two', { delete_folders: true });
  const at = said.match(/^folder two\/ moved to the trash \((.+)\)$/m)?.[1];
  assert.ok(at && fs.existsSync(path.join(path.dirname(P.projectDir('D1')), at)), said);
  assert.deepEqual([noted, await folder('D1', 'two'), (await parts('D1')).some((x) => x.label === 'two')], [1, [], false]);
  await del('uno');
  assert.deepEqual([noted, (await folder('D1', 'uno')).length > 0], [1, true]);
  assert.ok(!fs.existsSync(path.join(P.projectDir('D1'), '.silinx', 'command.json')));
});

test('#11717 stopped halfway: finished; taken back, its folder whole; neither, its folder gone already', async () => {
  const at = async (n) => {
    await programs(P, n);
    const was = await P.readFile(n, BENCH), m = JSON.parse(was), text = JSON.stringify({ ...m, parts: m.parts.filter((x) => x.label !== 'two') }, null, 2);
    const c = readChange({ op: 'off', from: 'two', to: 'bench', moves: [], writes: [{ path: BENCH, was, text }], removes: [], drops: ['two'], left: [], aside: [], roles: {}, settings: {} });
    assert.ok(c);
    return { c, text, other: JSON.stringify({ ...m, name: 'other' }) };
  };
  const a = await at('S1');
  await P.writeFile('S1', BENCH, a.text);
  assert.deepEqual(await settleWhole(P, 'S1', a.c), { line: 'Project "S1": the deletion of the device two from the bench, stopped halfway, was finished.', keep: false });
  assert.deepEqual(await folder('S1', 'two'), []);
  const b = await at('S2'), files = await folder('S2', 'two');
  await P.writeFile('S2', BENCH, b.other);
  assert.equal((await settleWhole(P, 'S2', b.c)).line, `WARNING: Project "S2": the deletion of the device two from the bench, stopped halfway, could not be finished (${BENCH} changed since by another program): taken back.`);
  assert.deepEqual([await folder('S2', 'two'), await P.readFile('S2', BENCH)], [files, b.other]);
  const g = await at('S3');
  await P.deleteFile('S3', 'two', { trash: true });
  await P.writeFile('S3', BENCH, g.other);
  assert.equal((await settleWhole(P, 'S3', g.c)).line, `WARNING: Project "S3": the deletion of the device two from the bench, stopped halfway, could be neither finished nor taken back (${BENCH} changed since by another program): look for its folder and its board on the bench.`);
  assert.equal(await P.readFile('S3', BENCH), g.other);
  const { c } = g;
  for (const bad of [{ to: 'lib' }, { drops: ['uno'] }, { drops: ['two/src'] }, { drops: ['..'] }, { from: '../two' }, { moves: [['a', 'b']] }, { removes: [{ path: 'a', was: '' }] }, { writes: [{ path: 'n', was: null, text: '' }] }, { op: 'copy' }]) assert.equal(readChange({ ...c, ...bad }), null, JSON.stringify(bad));
});
