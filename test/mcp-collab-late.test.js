// An editor's changes and its renames at the owner's disk (server/mcp-collab.js): text and drawings edited while its
// connection is lost and the owner renames or deletes their files meanwhile (#9376), over a real room and folder; a
// drawing's generated HDL renamed by follow_project (#9377), its link as rename_file makes it, and its next HDL.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { closable } from './server-close.js';
import { followRoom } from '../core/collab-client.js';
import * as Y from 'yjs';
import { docFile, editFile, putFile, dropFile } from '../core/collab-doc.js';
import { drawingModel, putDrawing, sameModel } from '../core/collab-model.js';
import { parseFollowLink, relayUrl } from '../core/collab-link.js';

const until = async (fn, what, ms = 8000) => { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error(`timed out: ${what}`); await new Promise(r => setTimeout(r, 20)); } };
let tmp, base, closeSrv;
before(async () => {
  tmp = fs.realpathSync(await scratchEnv('silinx-mcp-collab-late-'));
  const { createApp, tokenFile } = await import('../server/server.js');
  const app = await createApp({ host: '127.0.0.1', token: 'tok-mcp' });
  const srv = app.listen(0, '127.0.0.1');
  closeSrv = closable(srv);
  await new Promise(r => srv.once('listening', r));
  base = `http://127.0.0.1:${srv.address().port}`;
  fs.mkdirSync(path.dirname(tokenFile(srv.address().port)), { recursive: true });
  fs.writeFileSync(tokenFile(srv.address().port), 'tok-mcp');
});
after(async () => {
  await (await import('../server/mcp-collab.js')).endCollab();
  await closeSrv();
  fs.rmSync(tmp, { recursive: true, force: true });
});
const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
const ok = async (name, args) => {
  const { result: r } = await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } });
  assert.equal(r.isError, false, r.content[0].text);
  return { text: r.content[0].text, data: r.structuredContent };
};
// an editor whose connection is lost and made again as the test says
async function editor(link, name) {
  const l = parseFollowLink(link);
  let up = true, ws = null, waiting = [];
  const transport = async () => { if (!up) await new Promise(r => waiting.push(r)); return Socket; };
  function Socket(...a) { ws = new WebSocket(...a); return ws; }
  const f = await followRoom({ url: relayUrl(l.base, 'follow'), room: l.room, key: l.key, owner: l.owner ?? null, sign: l.sign, user: { name }, WebSocket: Socket, transport, reconnect: { delays: [5], for: 20_000 } });
  await f.ready;
  await until(() => f.listed, 'listed');
  return { f, doc: f.doc, lose: async () => { up = false; ws.close(); await until(() => !f.connected(), 'offline'); }, back: async () => { up = true; for (const r of waiting.splice(0)) r(); await until(() => f.connected(), 'online'); } };
}
const TIMER = 'basys2/src/timer.vhd', FSM = 'basys2/src/traffic.fsm.json';
const shared = async project => {
  await ok('new_project_from_example', { name: project, example: 'traffic-fpga' });
  const { data } = await ok('share_project', { project, name: 'Ana', server: base, editors: true });
  return { link: data.editLink, at: p => path.join(P.projectDir(project), p), warnings: async () => (await ok('share_project', { project, action: 'status' })).data.warnings };
};

test('#9376 edited while the connection is lost, the files renamed on the owner\'s disk meanwhile: the changes of two editors in the renamed files; one deleted: kept in a file of its own, said', async () => {
  const s = await shared('late'), read = p => fs.readFileSync(s.at(p), 'utf8');
  const a = await editor(s.link, 'Rui'), b = await editor(s.link, 'Eva');
  const t0 = read(TIMER), CLOCK = 'basys2/constraints/' + fs.readdirSync(s.at('basys2/constraints'))[0], c0 = read(CLOCK);
  await a.lose(); await b.lose();
  editFile(a.doc, TIMER, `${t0}-- Rui's\n`);
  editFile(b.doc, TIMER, `-- Eva's\n${t0}`);
  editFile(b.doc, CLOCK, `${c0}# Eva's\n`);
  const m = drawingModel(a.doc, FSM).model, mine = structuredClone(m);
  mine.states[0].name = 'RUIS';
  putDrawing(a.doc, FSM, mine, { base: m, client: a.doc.clientID });
  await ok('rename_file', { project: 'late', from: TIMER, to: 'basys2/src/tick.vhd' });
  await ok('rename_file', { project: 'late', from: FSM, to: 'basys2/src/lights.fsm.json' });
  fs.rmSync(s.at(CLOCK));
  // (the renames in the room, as a third participant sees them, before the two are back)
  const c = await editor(s.link, 'Ivo');
  await until(() => docFile(c.doc, TIMER) === null && docFile(c.doc, FSM) === null && docFile(c.doc, CLOCK) === null && docFile(c.doc, 'basys2/src/tick.vhd') !== null && docFile(c.doc, 'basys2/src/lights.fsm.json') !== null, 'the renames in the room');
  await b.back(); await a.back();
  const both = `-- Eva's\n${t0}-- Rui's\n`;
  await until(() => read('basys2/src/tick.vhd') === both, 'both in the renamed file');
  await until(() => JSON.parse(read('basys2/src/lights.fsm.json')).states[0].name === 'RUIS', 'the drawing\'s change');
  const late = CLOCK.replace(/(\.[^.]+)$/, '.late$1');
  await until(() => fs.existsSync(s.at(late)) && read(late) === `${c0}# Eva's\n`, 'the deleted one\'s, apart');
  for (const p of [TIMER, FSM, CLOCK]) assert.equal(fs.existsSync(s.at(p)), false, p);
  for (const d of [a, b, c]) await until(() => docFile(d.doc, 'basys2/src/tick.vhd') === both, 'at every participant');
  assert.deepEqual(await s.warnings(), [`${CLOCK}: an editor's change made before it was deleted is kept in ${late}`]);
  for (const d of [a, b, c]) await d.f.close();
  await ok('share_project', { project: 'late', action: 'stop' });
});

test('#9377 follow_project renames a drawing\'s HDL: its link follows, as rename_file\'s, no old file, and a later change of the drawing makes the renamed one', async () => {
  const s = await shared('relink'), read = p => fs.readFileSync(s.at(p), 'utf8');
  const HDL = JSON.parse(read(FSM)).generatedFile, NEW = 'basys2/src/lights.vhd', hdl0 = read(HDL);
  await ok('follow_project', { link: s.link, name: 'Bot', source: { action: 'rename', path: HDL, to: NEW } });
  await until(() => fs.existsSync(s.at(NEW)) && JSON.parse(read(FSM)).generatedFile === NEW, 'renamed, its link too');
  assert.deepEqual([fs.existsSync(s.at(HDL)), read(NEW)], [false, hdl0]);
  await until(() => JSON.parse(read('silinx.json')).files.some(f => f.path === NEW), 'the project\'s entry');
  const m = await until(async () => { const d = JSON.parse((await ok('follow_project', { link: s.link, path: FSM })).data.text); return d.generatedFile === NEW ? d : null; }, 'the link at the client');
  m.states[0].name = 'AFTERWARDS';
  await ok('follow_project', { link: s.link, write: { path: FSM, text: JSON.stringify(m) } });
  await until(() => /AFTERWARDS/i.test(read(NEW)), 'the renamed file made from the drawing');
  assert.equal(fs.existsSync(s.at(HDL)), false);
  assert.deepEqual(await s.warnings(), []);
  await ok('follow_project', { link: s.link, stop: true });
  await ok('share_project', { project: 'relink', action: 'stop' });
});

test('#9377 only a shared file is renamed: one of the folder that is not (too large) stays as it is; a drawing renamed goes as it is shared, whatever names it its generated file', async () => {
  const s = await shared('kept'), read = p => fs.readFileSync(s.at(p), 'utf8');
  await ok('share_project', { project: 'kept', action: 'stop' });
  const BIG = '-- a line\n'.repeat(200_000), DRAWING = 'extra.circ.json', LINK = 'link.json';
  fs.writeFileSync(s.at('big.txt'), BIG);
  fs.writeFileSync(s.at(DRAWING), JSON.stringify({ version: 1, name: 'extra', parts: [{ id: 'S1', type: 'switch', x: 0, y: 0, usb: { serial: 'S-1234', product: 'p' } }], wires: [] }, null, 2));
  const { data } = await ok('share_project', { project: 'kept', name: 'Ana', server: base, editors: true });
  const a = await editor(data.editLink, 'Rui'), c = await editor(data.editLink, 'Eva');
  const put = (p, text) => { const t = new Y.Text(); t.insert(0, text); a.doc.getMap('files').set(p, t); };
  // (each step's end seen by a file made after it: the owner writes the changes in their order)
  let n = 0;
  const done = async () => { const p = `mark${++n}.txt`; putFile(a.doc, p, 'x\n'); await until(() => fs.existsSync(s.at(p)) && docFile(c.doc, p) !== null, p); };
  assert.equal(docFile(a.doc, 'big.txt'), null, 'not shared');
  put('big.txt', 'k');
  a.doc.transact(() => { dropFile(a.doc, 'big.txt'); put('moved.txt', 'k'); });
  await done();
  assert.deepEqual([read('big.txt') === BIG, fs.existsSync(s.at('moved.txt'))], [true, false]);
  put(LINK, JSON.stringify({ generatedFile: DRAWING }));
  await done();
  const text = docFile(a.doc, DRAWING);
  assert.ok(!text.includes('S-1234'), 'a board\'s serial number is not shared');
  a.doc.transact(() => { dropFile(a.doc, DRAWING); put('notes.txt', text); });
  await until(() => fs.existsSync(s.at('notes.txt')) && !fs.existsSync(s.at(DRAWING)), 'renamed');
  await done();
  assert.equal(read('notes.txt'), text);
  for (const e of [a, c]) assert.deepEqual([...e.doc.getMap('files').values()].filter(t => t.toString().includes('S-1234')), []);
  for (const e of [a, c]) await e.f.close();
  await ok('share_project', { project: 'kept', action: 'stop' });
});

test('#9515 only a shared file is deleted by an editor: one of the folder that is not (too large) stays, the owner told; a shared one goes into the .trash', async () => {
  const s = await shared('stays');
  await ok('share_project', { project: 'stays', action: 'stop' });
  const BIG = '-- a line\n'.repeat(200_000);
  for (const p of ['big.txt', 'big2.txt']) fs.writeFileSync(s.at(p), BIG);
  const { data } = await ok('share_project', { project: 'stays', name: 'Ana', server: base, editors: true });
  const a = await editor(data.editLink, 'Rui');
  // (mark.txt, made last, on the disk: the changes before it were taken)
  a.doc.transact(() => { putFile(a.doc, 'big.txt', 'k'); dropFile(a.doc, 'big.txt'); });
  putFile(a.doc, 'big2.txt', 'k');
  dropFile(a.doc, 'big2.txt');
  dropFile(a.doc, TIMER);
  putFile(a.doc, 'mark.txt', 'x\n');
  await until(() => fs.existsSync(s.at('mark.txt')) && !fs.existsSync(s.at(TIMER)), 'the changes after them');
  for (const p of ['big.txt', 'big2.txt']) assert.equal(fs.readFileSync(s.at(p), 'utf8') === BIG, true, p);
  const trash = path.join(path.dirname(s.at('.')), '.trash');
  assert.deepEqual(fs.readdirSync(trash).filter(d => d.startsWith('stays-')).flatMap(d => fs.readdirSync(path.join(trash, d), { recursive: true })).filter(f => /big|timer/.test(f)).map(f => f.split(path.sep).join('/')), [TIMER]);
  // (big2.txt, in two changes: the first may be undone before the second comes, which then deletes nothing: not told)
  const undone = p => `${p}: an editor's deletion undone: the file is not shared`, said = await s.warnings();
  assert.deepEqual(said, said.length > 1 ? [undone('big.txt'), undone('big2.txt')] : [undone('big.txt')]);
  // (a file an editor made is a shared one: deleted by it)
  dropFile(a.doc, 'mark.txt');
  await until(() => !fs.existsSync(s.at('mark.txt')), 'the editor\'s own file deleted');
  await a.f.close();
  await ok('share_project', { project: 'stays', action: 'stop' });
});

test('#9516 share_project: a file another program changes as an editor\'s line in it arrives: both on the disk and at the editor, whichever is read first', async () => {
  const s = await shared('pulled'), read = p => fs.readFileSync(s.at(p), 'utf8');
  const a = await editor(s.link, 'Rui'), t0 = read(TIMER);
  // (the other program's write and the editor's change with no wait between them: the folder's watch told after)
  fs.writeFileSync(s.at(TIMER), `-- pulled\n${t0}`);
  editFile(a.doc, TIMER, `${t0}-- Rui's\n`);
  const both = `-- pulled\n${t0}-- Rui's\n`;
  await until(() => read(TIMER) === both && docFile(a.doc, TIMER) === both, 'both');
  assert.deepEqual(await s.warnings(), []);
  await a.f.close();
  await ok('share_project', { project: 'pulled', action: 'stop' });
});

test('#9532 share_project: a state diagram and the bench that another program changes as an editor\'s change of each arrives: both changes on the disk and at the editor, nothing said', async () => {
  const s = await shared('drawnpull'), read = p => JSON.parse(fs.readFileSync(s.at(p), 'utf8')), BENCH = 'bench.circ.json';
  const a = await editor(s.link, 'Rui');
  const go = async (p, theirs, mine, want) => {
    const d = read(p), m = drawingModel(a.doc, p).model, x = structuredClone(m);
    theirs(d); mine(x);
    fs.writeFileSync(s.at(p), JSON.stringify(d, null, 2));
    putDrawing(a.doc, p, x, { base: m, client: a.doc.clientID });
    await until(() => want(read(p)) && want(drawingModel(a.doc, p).model), p);
  };
  await go(FSM, d => { d.states[0].name = 'PULLED'; }, m => { m.states[1].name = 'EDITED'; }, m => m.states[0].name === 'PULLED' && m.states[1].name === 'EDITED');
  await go(BENCH, d => { d.parts[0].x += 100; }, m => { m.parts.push({ id: 'S88', type: 'switch', x: 50, y: 900 }); }, m => m.parts[0].x === 100 && m.parts.some(q => q.type === 'switch' && q.y === 900));
  assert.deepEqual(await s.warnings(), []);
  await a.f.close();
  await ok('share_project', { project: 'drawnpull', action: 'stop' });
});

test('share_project: only a shared file is changed: a text, a drawing, a drawing\'s HDL over one that is not (too large) stay as they are, said', async () => {
  const s = await shared('mine'), read = p => fs.readFileSync(s.at(p), 'utf8');
  await ok('share_project', { project: 'mine', action: 'stop' });
  const BIG = '-- a line\n'.repeat(200_000), TEXT = 'notes.txt', DRAWING = 'extra.circ.json', SOURCE = 'basys2/src/big.vhd';
  const drawn = JSON.stringify({ version: 1, name: 'extra', parts: [], wires: [], note: 'z'.repeat(1_200_000) });
  const files = { [TEXT]: BIG, [DRAWING]: drawn, [SOURCE]: BIG };
  for (const [p, t] of Object.entries(files)) fs.writeFileSync(s.at(p), t);
  const pj = JSON.parse(read('silinx.json'));
  pj.files.push({ path: SOURCE, lang: 'vhdl', role: 'design' });
  fs.writeFileSync(s.at('silinx.json'), JSON.stringify(pj));
  const { data } = await ok('share_project', { project: 'mine', name: 'Ana', server: base, editors: true });
  const a = await editor(data.editLink, 'Rui');
  for (const p of Object.keys(files)) assert.equal(docFile(a.doc, p), null, p);
  putFile(a.doc, TEXT, 'a');
  putFile(a.doc, TEXT, 'mine');
  putDrawing(a.doc, DRAWING, { version: 1, name: 'mine', parts: [], wires: [] });
  const said = async (re, n) => until(async () => (await s.warnings()).filter(w => re.test(w)).length >= n, String(re));
  await said(/^extra\.circ\.json: an editor's change not written: the file is not shared$/, 1);
  await said(/^An editor's change undone \(.*\): notes\.txt/, 1);
  // (a shared drawing's link, in either language)
  const link = /^basys2\/src\/traffic\.fsm\.json: an editor's change not written: its HDL would be made in basys2\/src\/big\.vhd, which is not shared$/;
  const m = drawingModel(a.doc, FSM).model, was = read(FSM);
  putDrawing(a.doc, FSM, { ...m, generatedFile: SOURCE });
  await said(link, 1);
  await until(() => drawingModel(a.doc, FSM).model.generatedFile === m.generatedFile, 'the link undone at the editor\'s');
  putDrawing(a.doc, FSM, { ...m, generatedFile: SOURCE, lang: 'verilog' });
  await until(() => sameModel(drawingModel(a.doc, FSM).model, m), 'undone again: the editor\'s copy what the owner\'s disk has');
  await until(() => drawingModel(a.doc, DRAWING) === null && docFile(a.doc, TEXT) === null, 'neither file at the editor\'s');
  for (const [p, t] of Object.entries(files)) assert.ok(read(p) === t, `${p} as it was`);
  assert.equal(read(FSM), was);
  // (a shared drawing changed still, its HDL made again)
  const next = structuredClone(drawingModel(a.doc, FSM).model);
  next.states[0].name = 'STILL';
  putDrawing(a.doc, FSM, next);
  await until(() => /STILL/i.test(read(m.generatedFile)), 'the drawing\'s own HDL');
  await a.f.close();
  await ok('share_project', { project: 'mine', action: 'stop' });
});
