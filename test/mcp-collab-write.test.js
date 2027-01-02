// The MCP server's live editing on the disk (server/mcp-collab.js): follow_project's write merged from what its client
// last read (#9374), the owner saving meanwhile; a source in Latin-1 read with its accents and written in its encoding
// (#9375).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { closable } from './server-close.js';
import { noTimersLeft } from './timers-left.js';
import { followRoom } from '../core/collab-client.js';
import { docFile } from '../core/collab-doc.js';
import { parseFollowLink, relayUrl } from '../core/collab-link.js';

const until = async (fn, what, ms = 8000) => { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error(`timed out: ${what}`); await new Promise(r => setTimeout(r, 20)); } };
let tmp, base, closeSrv;
before(async () => {
  tmp = fs.realpathSync(await scratchEnv('silinx-mcp-collab-write-'));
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
  await noTimersLeft();   // (follow_project's limit for the project to arrive, over once it has, #11478)
});
const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const fails = async (name, args, message) => { const r = await call(name, args); assert.equal(r.isError, true, r.text); assert.equal(r.text, `${name}: ${message}`); };
// a project shared with editors, a page in it (a third participant), and the MCP's client
async function shared(project) {
  await ok('new_project_from_example', { name: project, example: 'traffic-fpga' });
  const { data: { link, editLink } } = await ok('share_project', { project, name: 'Ana', server: base, editors: true });
  const l = parseFollowLink(link);
  const page = await followRoom({ url: relayUrl(l.base, 'follow'), room: l.room, key: l.key, owner: l.owner ?? null, user: { name: 'Eva' } });
  await page.ready;
  const at = p => path.join(P.projectDir(project), p);
  const read = async p => (await ok('follow_project', { link: editLink, name: 'Bot', path: p })).data.text;
  const write = (p, text) => call('follow_project', { link: editLink, write: { path: p, text } });
  const warnings = async () => (await ok('share_project', { project, action: 'status' })).data.warnings;
  const stop = async () => { await page.close(); await ok('follow_project', { link: editLink, stop: true }); await ok('share_project', { project, action: 'stop' }); };
  return { page, editLink, at, read, write, warnings, stop };
}
const TIMER = 'basys2/src/timer.vhd', FSM = 'basys2/src/traffic.fsm.json';

test('#9374 follow_project write: what the owner saved since the client read the file is kept, a text\'s and a drawing\'s; the same line refused, then taken once read again; a file never read refused', async () => {
  const s = await shared('stale');
  await fails('follow_project', { link: s.editLink, name: 'Bot', write: { path: TIMER, text: 'x' } }, `write: ${TIMER}: not written: read it here first (path), so that what the others change in it is kept`);
  const t0 = await s.read(TIMER), d0 = JSON.parse(await s.read(FSM));
  // the owner's saves, once at the page (so in the room), not read by the client
  fs.writeFileSync(s.at(TIMER), `-- the owner's\n${t0}`);
  const owners = structuredClone(d0);
  owners.states.push({ ...owners.states[0], id: 'own1', name: 'OWNED', x: 700, y: 500 });
  fs.writeFileSync(s.at(FSM), JSON.stringify(owners, null, 2));
  const has = (doc, p, w) => docFile(doc, p)?.includes(w);
  await until(() => has(s.page.doc, TIMER, 'the owner\'s') && has(s.page.doc, FSM, 'OWNED'), 'the owner\'s saves in the room');
  // (at the client too, whose list of files has one saved after them; no file's text read)
  fs.writeFileSync(s.at('after.txt'), 'x\n');
  await until(async () => (await ok('follow_project', { link: s.editLink })).text.includes('after.txt'), 'at the client');
  const w = await s.write(TIMER, `${t0}-- the client's\n`);
  assert.equal(w.isError, false, w.text);
  assert.ok(w.text.endsWith(`Wrote ${TIMER} (merged as this participant's edit).\n${TIMER}: what the others changed in it since you read it is kept.`), w.text);
  const mine = structuredClone(d0);
  mine.states[0].name = 'RENAMED';
  const wd = await s.write(FSM, JSON.stringify(mine));
  assert.ok(wd.text.endsWith(`${FSM}: what the others changed in it since you read it is kept.\n${FSM}: read it again (path) before you write it again.`), wd.text);
  const both = `-- the owner's\n${t0}-- the client's\n`;
  await until(() => fs.readFileSync(s.at(TIMER), 'utf8') === both, 'both changes on the disk');
  const names = () => JSON.parse(fs.readFileSync(s.at(FSM), 'utf8')).states.map(x => x.name);
  await until(() => names().includes('RENAMED'), 'the drawing on the disk');
  assert.ok(names().includes('OWNED'), names().join());
  await fails('follow_project', { link: s.editLink, write: { path: FSM, text: JSON.stringify(mine) } }, `write: ${FSM}: not written: read it here first (path), so that what the others change in it is kept`);
  // the same line: refused, nothing written; read again, taken
  const mixed = `-- the client's again\n${t0}-- the client's\n`;
  await fails('follow_project', { link: s.editLink, write: { path: TIMER, text: mixed } }, `write: ${TIMER}: not written: the others changed the same part of it since you read it (line 1): read it again (path), then write your change of it`);
  assert.equal(await s.read(TIMER), both);
  assert.equal((await s.write(TIMER, mixed)).isError, false);
  await until(() => fs.readFileSync(s.at(TIMER), 'utf8') === mixed, 'the second write on the disk');
  assert.deepEqual(await s.warnings(), []);
  await s.stop();
});

test('#9375 a source in Latin-1: its accents read, its file still Latin-1 after an editor\'s edit; a character it has not: UTF-8 from then on, said, the accents kept', async () => {
  const s = await shared('latin');
  const t = `-- saída do semáforo\n${fs.readFileSync(s.at(TIMER), 'utf8').replace(/[^\0-\x7f]/g, '')}`;
  fs.writeFileSync(s.at(TIMER), Buffer.from(t, 'latin1'));
  await until(() => docFile(s.page.doc, TIMER) === t, 'the accents at the page');
  await until(async () => (await s.read(TIMER)) === t, 'the accents at the client');
  await s.write(TIMER, `${t}-- não\n`);
  await until(() => fs.readFileSync(s.at(TIMER)).equals(Buffer.from(`${t}-- não\n`, 'latin1')), 'the edit, in Latin-1');
  assert.deepEqual(await s.warnings(), []);
  await s.write(TIMER, `${t}-- não → sim\n`);
  await until(() => fs.readFileSync(s.at(TIMER)).equals(Buffer.from(`${t}-- não → sim\n`, 'utf8')), 'the edit, in UTF-8');
  assert.deepEqual(await until(async () => { const w = await s.warnings(); return w.length ? w : null; }, 'said'), [`${TIMER}: saved in UTF-8 from now on: it was in Latin-1, which does not have '→'; its accents are kept.`]);
  assert.equal(docFile(s.page.doc, TIMER).startsWith('-- saída do semáforo\n'), true);
  await s.stop();
});
