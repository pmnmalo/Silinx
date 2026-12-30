// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// A project of several devices shared live (#11641): a device that has files is renamed by its owner alone, its folder being
// its name; an editor's rename is not written, the bench as it was and at everyone, the reason among the share's warnings.
// What else an editor does to the bench is written: a device added, moved, one with no file yet renamed. Before, the
// device was renamed and its folder was not: it had no sources, with nothing said. On this computer's own server.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { closable } from './server-close.js';
import { mcpTools } from './mcp-tools.js';
import { projectDoc, putFile } from '../core/collab-doc.js';
import { renameNotKept, whyNotWritten } from '../core/collab-shared.js';

const BENCH = 'bench.circ.json';
let tmp, base, closeSrv;
before(async () => {
  tmp = fs.realpathSync(await scratchEnv('silinx-collab-device-'));
  const { createApp, tokenFile } = await import('../server/server.js');
  const srv = (await createApp({ host: '127.0.0.1', token: 'tok' })).listen(0, '127.0.0.1');
  closeSrv = closable(srv);
  await new Promise(r => srv.once('listening', r));
  base = `http://127.0.0.1:${srv.address().port}`;
  fs.mkdirSync(path.dirname(tokenFile(srv.address().port)), { recursive: true });
  fs.writeFileSync(tokenFile(srv.address().port), 'tok');
});
after(async () => {
  await (await import('../server/mcp-collab.js')).endCollab();
  await closeSrv();
  fs.rmSync(tmp, { recursive: true, force: true });
});
const { handle } = await import('../server/mcp.js');
const { ok } = mcpTools(handle);
const P = await import('../server/projects.js');
const until = async (fn, what) => { const t0 = Date.now(); while (!await fn()) { if (Date.now() - t0 > 15000) throw new Error(`timed out: ${what}`); await new Promise(r => setTimeout(r, 50)); } };
const why = d => `the device ${d} is renamed by the project's owner, its folder with it`;

test('#11641 whyNotWritten: a device with files renamed, in its case alone too; two exchanged; one with none, a gate, a move: written', () => {
  const doc = projectDoc(), files = ['d1/src/top.v', 'D2/src/top.v', 'src/m.v'];
  const bench = (...parts) => JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'bench', wires: [], parts: parts.map(([id, label, type = 'fpga-basys2', x = 0]) => ({ id, label, type, x, y: 0 })) });
  const was = bench(['A', 'd1'], ['B', 'd2'], ['C', 'd3'], ['S', 'src', 'sw']);
  const at = text => whyNotWritten(doc, BENCH, text, { files: files.filter(f => f !== BENCH), was });
  assert.equal(at(bench(['A', 'one'], ['B', 'd2'], ['C', 'd3'])), why('d1'));
  assert.equal(at(bench(['A', 'D1'], ['B', 'd2'], ['C', 'd3'])), why('d1'));
  assert.equal(at(bench(['A', 'd1'], ['B', 'two'], ['C', 'd3'])), why('d2'));
  assert.equal(at(bench(['A', 'd2'], ['B', 'd1'], ['C', 'd3'])), why('d1'));
  assert.equal(at(bench(['A', 'd1', 'fpga-basys2', 90], ['B', 'd2'], ['C', 'three'], ['S', 'sel', 'sw'], ['N', 'new'])), null);
  for (const bad of ['{', 'null', '[]']) assert.equal(at(bad), null, bad);
  assert.equal(whyNotWritten(doc, 'src/x.circ.json', bench(['A', 'one']), { files, was }), null, 'another circuit');
});

test('#11688 renameNotKept: what an editor is told of a device renamed, by the files it is shown; a move, one with no file, another drawing: nothing', () => {
  const doc = projectDoc(), bench = (...parts) => ({ parts: parts.map(([id, label, x = 0]) => ({ id, label, type: 'fpga-basys2', x, y: 0 })) });
  putFile(doc, 'd1/src/top.v', 'module top; endmodule\n');
  const was = bench(['A', 'd1'], ['B', 'd2']), told = (now, path = BENCH, before = was) => renameNotKept(doc, path, before, now);
  assert.equal(told(bench(['A', 'one'], ['B', 'd2'])), `${BENCH}: your change is not written, and is put back: ${why('d1')}`);
  assert.deepEqual([told(bench(['A', 'd1', 90], ['B', 'd2'])), told(bench(['A', 'd1'], ['B', 'two'])), told(bench(['A', 'one']), 'src/x.circ.json'), told(bench(['A', 'one']), BENCH, null)], [null, null, null, null]);
});

test('#11641 shared live: an editor\'s rename of a device not written, said; a device added, and the owner\'s own rename with its folder', async () => {
  await ok('new_project', { name: 'p', start: 'multi' });
  await ok('edit_circuit', { project: 'p', path: BENCH, operations: ['d1', 'd2'].map((label, i) => ({ op: 'add', type: 'fpga-basys2', at: [i * 500, 0], label })) });
  for (const d of ['d1', 'd2']) await ok('write_file', { project: 'p', path: `${d}/src/top.v`, text: 'module top(input a, output y);\n  assign y = a;\nendmodule\n' });
  const { data: { editLink: link } } = await ok('share_project', { project: 'p', name: 'Ana', server: base, editors: true });
  const read = async () => JSON.parse((await ok('follow_project', { link, name: 'Bot', path: BENCH })).data.text);
  const write = async change => { const m = await read(); change(m); return (await ok('follow_project', { link, write: { path: BENCH, text: JSON.stringify(m, null, 2) } })).text.split('\n').filter(l => /^WARNING/.test(l)); };
  const labels = m => m.parts.map(p => p.label), disk = async () => labels(JSON.parse(await P.readFile('p', BENCH)));
  const warnings = async () => (await ok('share_project', { project: 'p', action: 'status' })).data.warnings;
  assert.deepEqual(await write(m => { m.parts.push({ id: 'N1', type: 'arduino-uno', x: 1500, y: 0, label: 'uno' }); }), []);
  await until(async () => (await disk()).includes('uno'), 'the device added');
  assert.deepEqual(await warnings(), []);
  // (the editor told the owner's reason, #11688)
  assert.deepEqual(await write(m => { m.parts.find(p => p.label === 'd2').label = 'two'; }), [`WARNING: ${BENCH}: your change is not written, and is put back: ${why('d2')}.`]);
  await until(async () => (await warnings()).length, 'the refusal');
  assert.deepEqual(await warnings(), [`${BENCH}: an editor's change not written: ${why('d2')}`]);
  assert.deepEqual(await disk(), ['d1', 'd2', 'uno']);
  await until(async () => labels(await read()).join() === 'd1,d2,uno', 'the editor\'s bench as it was');
  assert.ok((await P.fileTree('p')).includes('d2/src/top.v'));
  await ok('edit_circuit', { project: 'p', path: BENCH, operations: [{ op: 'set', id: JSON.parse(await P.readFile('p', BENCH)).parts[1].id, label: 'two' }] });
  assert.deepEqual([await disk(), (await P.fileTree('p')).filter(f => /top\.v$/.test(f))], [['d1', 'two', 'uno'], ['d1/src/top.v', 'two/src/top.v']]);
  await until(async () => labels(await read()).join() === 'd1,two,uno', 'the owner\'s rename at the editor');
  await ok('follow_project', { link, stop: true });
  await ok('share_project', { project: 'p', action: 'stop' });
});
