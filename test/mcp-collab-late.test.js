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
import { docFile, editFile } from '../core/collab-doc.js';
import { drawingModel, putDrawing } from '../core/collab-model.js';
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
