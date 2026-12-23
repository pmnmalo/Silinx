// The MCP server's tools of a shared project (#3181, server/mcp-collab.js, #2674): share_project shares a project of
// the workspace through a running Silinx server's relay (its token from the configuration folder), follow_project
// follows its link read only; two participants in one test, the MCP's share followed by a page's code (core/collab-
// client.js) and the MCP's follow of it; a change on disk arriving; the status with its follower; stop; the errors.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { decodeSvg } from './qr-helpers.js';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { closable } from './server-close.js';
import * as Y from 'yjs';
import { followRoom, shareRoom } from '../core/collab-client.js';
import { encodeUi } from '../core/design-link.js';
import { docFile, docProject, projectDoc, publishProject, FILE_MAX } from '../core/collab-doc.js';
import { parseFollowLink, relayUrl, followLink } from '../core/collab-link.js';
import { drawingModel, putDrawing } from '../core/collab-model.js';
import { normalizeFsm, generateFsm } from '../core/fsm.js';
import { normalizeTable, generateTableHdl } from '../core/logic.js';
import { normalizeModel as normalizeAsm, generate as generateAsm } from '../core/asm.js';
import { normalizePetri, generatePetri } from '../core/petri.js';
import { normalizeDoc, generateHdl } from '../core/schdoc.js';
import { unlabelled } from './mcp-label.js';
import { readStamp } from '../core/hdl-cache.js';   // (the HDL files' silinx-sync line aside, #5872)


const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, what, ms = 5000) => { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error(`timed out: ${what}`); await sleep(25); } };

let tmp, srv, base, closeSrv;
before(async () => {
  tmp = fs.realpathSync(await scratchEnv('silinx-mcp-collab-'));
  const { createApp, tokenFile } = await import('../server/server.js');
  const app = await createApp({ host: '127.0.0.1', token: 'tok-mcp' });
  srv = app.listen(0, '127.0.0.1');
  closeSrv = closable(srv);
  await new Promise(r => srv.once('listening', r));
  base = `http://127.0.0.1:${srv.address().port}`;
  // (as startServer writes it: the MCP server finds the token of the server on this computer)
  fs.mkdirSync(path.dirname(tokenFile(srv.address().port)), { recursive: true });
  fs.writeFileSync(tokenFile(srv.address().port), 'tok-mcp');
});
after(async () => {
  await (await import('../server/mcp-collab.js')).endCollab();
  await closeSrv();
  fs.rmSync(tmp, { recursive: true, force: true });
});

const { handle, TOOLS } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
// (a file of a followed project, or null while it is not shown for the reason expected: any other error fails, #4330)
const followedText = async (link, path, reason) => { const r = await call('follow_project', { link, path }); if (!r.isError) return r.data.text; assert.equal(r.text, `follow_project: ${path}: not shown: ${reason}`); return null; };
const fails = async (name, args, message) => { const r = await call(name, args); assert.equal(r.isError, true, r.text); assert.equal(r.text, `${name}: ${message}`); };

test('the tools are listed, with their schemas', () => {
  const byName = Object.fromEntries(TOOLS.map(t => [t.name, t]));
  assert.deepEqual(byName.share_project.inputSchema.required, ['project']);
  assert.deepEqual(byName.share_project.inputSchema.properties.action.enum, ['start', 'status', 'promote', 'demote', 'renew', 'stop']);
  assert.equal(byName.follow_project.inputSchema.required, undefined);   // (link, or a class's links, #9238)
  // (an editor's link writes, #3182)
  assert.equal(byName.follow_project.annotations.readOnlyHint, false);
  assert.deepEqual(byName.follow_project.inputSchema.properties.write.required, ['path', 'text']);
  assert.equal(byName.share_project.inputSchema.properties.editors.type, 'boolean');
});

test('#5868 no codes exchanged by hand, no Add a User…: share_project and follow_project take no code nor a user to add, nor say so', () => {
  const byName = Object.fromEntries(TOOLS.map(t => [t.name, t]));
  for (const name of ['share_project', 'follow_project']) {
    const t = byName[name];
    assert.deepEqual(Object.keys(t.inputSchema.properties).filter(k => /code|add_?user|answer|offer/i.test(k)), [], name);
    assert.doesNotMatch(JSON.stringify(t), /Add a User|Take a Code|exchanged by hand|a follower's code|the owner's code/i, name);
    assert.deepEqual(t.inputSchema.properties.action?.enum?.filter(v => /code|add/i.test(v)) ?? [], [], name);
  }
});

test('share_project start: a page follows it (the project, its files, the owner\'s name); a change on disk arrives; status lists the follower; stop ends it', async () => {
  await ok('new_project_from_example', { name: 'traffic', example: 'traffic-fpga' });
  const r = await ok('share_project', { project: 'traffic', name: 'Teacher', server: base });
  const link = r.data.link;
  assert.match(link, new RegExp(`^${base}/#view=[A-Za-z0-9_-]{22}\\.[A-Za-z0-9_-]{43}$`));
  assert.equal(r.text, `Sharing 'traffic' live via the Silinx server's relay, read only, as Teacher. Anyone with this link follows it (until share_project stop):\n${link}`);
  assert.deepEqual(r.data, { project: 'traffic', shared: true, link, mode: 'server', followers: [] });
  // (again: the same link)
  assert.equal((await ok('share_project', { project: 'traffic', server: base })).text, `'traffic' is shared already via the Silinx server's relay: ${link}`);
  // (its QR code, #3637: the follow link's, decoded back; the status's too)
  const q = await ok('share_project', { project: 'traffic', server: base, qr: true });
  assert.equal(q.text, `'traffic' is shared already via the Silinx server's relay: ${link}`);
  assert.equal(decodeSvg(q.data.qr), link);
  assert.equal(decodeSvg((await ok('share_project', { project: 'traffic', action: 'status', qr: true })).data.qr), link);
  assert.equal((await ok('share_project', { project: 'traffic', action: 'status' })).data.qr, undefined);
  const l = parseFollowLink(link);
  const page = await followRoom({ url: relayUrl(l.base, 'follow'), room: l.room, key: l.key, owner: l.owner ?? null, user: { name: 'Rui' } });
  await page.ready;
  const d = docProject(page.doc);
  assert.equal(d.owner, 'Teacher');
  assert.equal(d.project.name, 'traffic');
  assert.deepEqual(d.fileTree, (await P.fileTree('traffic')).filter(f => f !== 'silinx.json').sort());
  assert.equal(docFile(page.doc, 'basys2/src/timer.vhd'), await P.readFile('traffic', 'basys2/src/timer.vhd'));
  // (written on disk by another process: published again by the project watcher)
  const text = `-- changed on disk\n${await P.readFile('traffic', 'basys2/src/timer.vhd')}`;
  fs.writeFileSync(path.join(P.projectDir('traffic'), 'basys2/src/timer.vhd'), text);
  await until(() => docFile(page.doc, 'basys2/src/timer.vhd') === text, 'the change on disk', 8000);
  const st = await until(async () => { const s = await ok('share_project', { project: 'traffic', action: 'status' }); return s.data.followers.length && s; }, 'the follower in the status');
  // (#4643: its mode, each follower's path: a server's relay's room, through it; project_info says the same)
  assert.equal(st.text, `'traffic' is shared via the Silinx server's relay: ${link}\nFollowers:\nRui (viewer, through the relay)`);
  assert.equal(st.data.mode, 'server');
  assert.deepEqual(st.data.followers.map(p => [p.name, p.role, p.path]), [['Rui', 'viewer', 'relay']]);
  const info = await ok('project_info', { project: 'traffic' });
  assert.deepEqual(info.data.sharing, { mode: 'server', connected: true, followers: [{ name: 'Rui', role: 'viewer', path: 'relay' }] });
  assert.equal(info.text.split('\n').at(-1), '  shared live via the Silinx server\'s relay: Rui (viewer, through the relay)');
  assert.equal(info.data.untrusted.content, 'the project\'s settings and files\' names, its followers\' names');
  await ok('share_project', { project: 'traffic', action: 'stop' }).then(s => assert.equal(s.text, 'Stopped sharing \'traffic\': its followers no longer see it.'));
  await until(() => page.closed(), 'the page told');
  assert.equal((await ok('share_project', { project: 'traffic', action: 'status' })).text, '\'traffic\' is not shared.');
});

test('follow_project: an MCP client follows the MCP\'s share (two participants), a file\'s text, the owner\'s view; read only; stop', async () => {
  await ok('new_project_from_example', { name: 'blinky', example: 'blinky-fpga' });
  const { data: { link } } = await ok('share_project', { project: 'blinky', name: 'Ana', server: base });
  const f = await ok('follow_project', { link, name: 'Bot' });
  const files = (await P.fileTree('blinky')).filter(x => x !== 'silinx.json').sort();
  assert.deepEqual(f.data.files, files);
  assert.equal(f.data.owner, 'Ana');
  assert.equal(f.data.project, 'blinky');
  assert.deepEqual(f.data.participants.map(p => [p.name, p.role]), [['Ana', 'owner']]);
  assert.equal(f.data.ownerView, null);
  assert.equal(f.data.ownerActivity, null, 'an owner of no interface: no activity (#4002)');
  assert.equal(f.data.untrusted.content, 'the shared project\'s files and names');   // (#3363: the names its participants chose)
  assert.equal(f.text, `Following Ana's project 'blinky' (read only).\nFiles: ${files.join(', ')}\nIn it:\nAna (owner)`);
  const path0 = files.find(x => x.endsWith('.ucf'));
  const t = await ok('follow_project', { link, path: path0 });
  assert.equal(t.data.untrusted.content, `the shared project's files, names and the file ${path0}`);
  assert.equal(t.data.text, await P.readFile('blinky', path0));
  assert.ok(t.text.endsWith(`${path0}:\n${t.data.text}`));
  await fails('follow_project', { link, path: 'build/top.bit' }, `'build/top.bit' is not a file of the shared project (${files.join(', ')})`);
  await fails('follow_project', { link, path: '../traffic/silinx.json' }, `'../traffic/silinx.json' is not a file of the shared project (${files.join(', ')})`);
  // (the owner sees the MCP follower)
  await until(async () => (await ok('share_project', { project: 'blinky', action: 'status' })).data.followers.some(p => p.name === 'Bot'), 'Bot in the status');
  assert.equal((await ok('follow_project', { link, stop: true })).text, 'Stopped following.');
  await fails('follow_project', { link, stop: true }, 'this link is not followed');
  await ok('share_project', { project: 'blinky', action: 'stop' });
  await fails('follow_project', { link }, 'cannot follow: this shared project is no longer shared (its owner stopped sharing it)');
});

test('#3631 share_project top (Share Module…): the links open on the module; follow_project says it; a module the design has not, a test bench, a bad name, top with status', async () => {
  await ok('new_project_from_example', { name: 'blinkyMod', example: 'blinky-fpga' });
  const r = await ok('share_project', { project: 'blinkyMod', name: 'Ana', server: base, top: 'speed_ctrl', editors: true });
  const { link, editLink } = r.data;
  assert.match(link, /#view=[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}&owner=[A-Za-z0-9_-]{86}&top=speed_ctrl$/);
  assert.match(editLink, /#edit=[^&]+&owner=[A-Za-z0-9_-]{86}&top=speed_ctrl$/);
  assert.equal(r.data.top, 'speed_ctrl');
  assert.equal(r.text, `Sharing 'blinkyMod' live via the Silinx server's relay as Ana, opening on speed_ctrl. Anyone with this link follows it (until share_project stop):\n${link}\nAnyone with this one edits its text files and drawings too:\n${editLink}`);
  assert.deepEqual(parseFollowLink(link), { ...parseFollowLink(link.replace(/&top=.*$/, '')), top: 'speed_ctrl' });
  // (shared already: that module's links, another module's too)
  const again = await ok('share_project', { project: 'blinkyMod', server: base, top: 'knight' });
  assert.equal(again.text, `'blinkyMod' is shared already via the Silinx server's relay, opening on knight: ${link.replace(/speed_ctrl$/, 'knight')}`);
  assert.equal(again.data.editLink, editLink.replace(/speed_ctrl$/, 'knight'));
  // (its QR code, #3637: the module's follow link's)
  assert.equal(decodeSvg((await ok('share_project', { project: 'blinkyMod', server: base, top: 'knight', qr: true })).data.qr), link.replace(/speed_ctrl$/, 'knight'));
  assert.equal((await ok('share_project', { project: 'blinkyMod', action: 'status' })).data.link, link.replace(/&top=speed_ctrl$/, ''));
  const f = await ok('follow_project', { link, name: 'Bot' });
  assert.equal(f.data.top, 'speed_ctrl');
  assert.ok(f.text.startsWith('Following Ana\'s project \'blinkyMod\' (read only), its link opening on speed_ctrl.\n'), f.text);
  await ok('follow_project', { link, stop: true });
  await fails('share_project', { project: 'blinkyMod', server: base, top: 'nope' }, 'top: the design has no module \'nope\'');
  await fails('share_project', { project: 'blinkyMod', server: base, top: 'tb_top' }, 'top: \'tb_top\' is a test bench: a link opens it in the simulation');
  await fails('share_project', { project: 'blinkyMod', server: base, top: 'a b' }, 'top: \'a b\' is not a module name');
  await fails('share_project', { project: 'blinkyMod', action: 'status', top: 'knight' }, 'top: with action start only');
  await ok('share_project', { project: 'blinkyMod', action: 'stop' });
});

test('the errors: a project not shared, a bad action, no project, a bad server, no server there, a broken link, a link of a page\'s host', async () => {
  await fails('share_project', { project: 'traffic', action: 'stop' }, '\'traffic\' is not shared');
  await fails('share_project', { project: 'traffic', action: 'pause' }, 'action: one of start, status, promote, demote, renew, stop');
  const r = await call('share_project', { project: 'nope', server: base });
  assert.equal(r.isError, true);
  assert.match(r.text, /^share_project: no project 'nope'/);
  await fails('share_project', { project: 'traffic', server: 'ftp://x' }, 'server: \'ftp://x\' is not an http(s) address');
  await fails('share_project', { project: 'traffic', server: 'not an address' }, 'server: \'not an address\' is not an address');
  const dead = 'http://127.0.0.1:1';
  const d = await call('share_project', { project: 'traffic', server: dead });
  assert.equal(d.isError, true);
  assert.match(d.text, /^share_project: cannot share through http:\/\/127\.0\.0\.1:1: cannot reach the relay at ws:\/\/127\.0\.0\.1:1\/api\/collab\/share \(is Silinx running there\? silinx serve\)$/);
  await fails('follow_project', { link: 'http://x/#follow=abc' }, 'the link to follow is broken (copy it again from the owner\'s Share Project)');
  // (a project its owner's page hosts, #3227: a browser's, over WebRTC)
  await fails('follow_project', { link: `http://x/#follow=${'R'.repeat(22)}.${'K'.repeat(43)}.host` }, 'link: a project its owner\'s page hosts (…#view=….host) with no relay is followed in a browser, over WebRTC: open the link in Silinx');
  // (and with its owner's key, the meeting point's: a browser's too)
  await fails('follow_project', { link: `http://x/#follow=${'R'.repeat(22)}.${'K'.repeat(43)}.host.${'P'.repeat(86)}` }, 'link: a project its owner\'s page hosts (…#view=….host) with no relay is followed in a browser, over WebRTC: open the link in Silinx');
  await fails('follow_project', { link: 'http://x/#design=abc' }, 'link: a link to follow (http(s)://…/#view=…)');
  await fails('follow_project', { link: `#follow=${'a'.repeat(22)}.${'b'.repeat(43)}` }, 'link: a link to follow (http(s)://…/#view=…)');
});

// #3997: share_project promote and demote, as the Sharing menu: a viewer (the MCP's follow_project) made an editor,
// its write then merged and on the disk; made a viewer again, the editors' link renewed, its write refused; the old
// editors' link writes nothing that reaches the disk; the refusals
test('#3997 share_project promote / demote: a viewer an editor, an editor a viewer (the editors\' link renewed)', async () => {
  await ok('new_project_from_example', { name: 'trafficRole', example: 'traffic-fpga' });
  const r = await ok('share_project', { project: 'trafficRole', name: 'Ana', server: base, editors: true });
  const { link, editLink: old } = r.data;
  await ok('follow_project', { link, name: 'Bot' });
  const timer = await P.readFile('trafficRole', 'basys2/src/timer.vhd');
  await fails('follow_project', { link, write: { path: 'basys2/src/timer.vhd', text: 'x' } }, 'write: this link follows only (an editor\'s link, …#edit=…, writes)');
  // refused: no user, an unknown one, a user with another action, a viewer demoted, an editor promoted
  await fails('share_project', { project: 'trafficRole', action: 'promote' }, 'user: the name of a participant (share_project status lists them)');
  await fails('share_project', { project: 'trafficRole', action: 'promote', user: 'Zed' }, 'user: no participant named \'Zed\' (Bot)');
  await fails('share_project', { project: 'trafficRole', action: 'status', user: 'Bot' }, 'user: with action promote or demote only');
  await fails('share_project', { project: 'trafficRole', action: 'demote', user: 'Bot' }, 'user: \'Bot\' is a viewer already');
  await fails('share_project', { project: 'nothere', action: 'promote', user: 'Bot' }, '\'nothere\' is not shared');
  // promoted: its write merged, on the disk
  const pr = await ok('share_project', { project: 'trafficRole', action: 'promote', user: 'Bot' });
  assert.equal(pr.text, '\'Bot\' is an editor of \'trafficRole\' now: they edit its text files and drawings.');
  assert.deepEqual([pr.data.project, pr.data.user, pr.data.role, pr.data.untrusted.content], ['trafficRole', 'Bot', 'editor', 'the participant\'s name']);
  await until(async () => (await ok('follow_project', { link })).data.editor, 'Bot an editor');
  await until(async () => /Bot \(editor, through the relay\)/.test((await ok('share_project', { project: 'trafficRole', action: 'status' })).text), 'Bot an editor at the owner\'s');
  await fails('share_project', { project: 'trafficRole', action: 'promote', user: 'Bot' }, 'user: \'Bot\' is an editor already');
  await ok('follow_project', { link, path: 'basys2/src/timer.vhd' });   // (read before it is written, #9374)
  await ok('follow_project', { link, write: { path: 'basys2/src/timer.vhd', text: `-- by Bot\n${timer}` } });
  await until(async () => (await P.readFile('trafficRole', 'basys2/src/timer.vhd')) === `-- by Bot\n${timer}`, 'Bot\'s edit on the disk', 8000);
  // demoted: the editors' link renewed, Bot's write refused
  const de = await ok('share_project', { project: 'trafficRole', action: 'demote', user: 'Bot' });
  const renewed = de.data.editLink;
  assert.notEqual(renewed, old);
  assert.equal(parseFollowLink(renewed).room, parseFollowLink(old).room);
  assert.equal(de.text, `'Bot' is a viewer of 'trafficRole' now. The editors' link was renewed (the old one only follows); the other editors keep editing:\n${renewed}`);
  assert.equal((await ok('share_project', { project: 'trafficRole' })).data.editLink, renewed);
  await until(async () => !(await ok('follow_project', { link })).data.editor, 'Bot a viewer');
  await fails('follow_project', { link, write: { path: 'basys2/src/timer.vhd', text: 'x' } }, 'write: this link follows only (an editor\'s link, …#edit=…, writes)');
  // the old editors' link: told it follows read only (#4745: the owner lists no one by it), its write refused; the
  // renewed one's reaches the disk
  await ok('follow_project', { link: old, name: 'Old' });
  await until(async () => !(await ok('follow_project', { link: old })).data.editor, 'the old link read only');
  await fails('follow_project', { link: old, write: { path: 'basys2/src/timer.vhd', text: `-- by the old link\n${timer}` } }, 'write: this link follows only (an editor\'s link, …#edit=…, writes)');
  assert.equal(await P.readFile('trafficRole', 'basys2/src/timer.vhd'), `-- by Bot\n${timer}`);
  await ok('follow_project', { link: renewed, name: 'New', path: 'basys2/src/timer.vhd' });   // (read before it is written, #9374)
  await ok('follow_project', { link: renewed, name: 'New', write: { path: 'basys2/src/timer.vhd', text: `-- by the new link\n${timer}` } });
  await until(async () => (await P.readFile('trafficRole', 'basys2/src/timer.vhd')) === `-- by the new link\n${timer}`, 'the new link\'s edit on the disk', 8000);
  for (const l of [link, old, renewed]) await ok('follow_project', { link: l, stop: true });
  await ok('share_project', { project: 'trafficRole', action: 'stop' });
  // a share with no editors
  await ok('share_project', { project: 'trafficRole', name: 'Ana', server: base });
  await fails('share_project', { project: 'trafficRole', action: 'promote', user: 'Bot' }, '\'trafficRole\' is shared with no editors (share_project start editors: true)');
  await ok('share_project', { project: 'trafficRole', action: 'stop' });
});

test('#4745 share_project renew: the editors\' link renewed; an editor in the share keeps editing, the old link edits no more, the new one does; a share with no editors refused', async () => {
  await ok('new_project_from_example', { name: 'trafficRenew', example: 'traffic-fpga' });
  const { data: { editLink: old } } = await ok('share_project', { project: 'trafficRenew', name: 'Ana', server: base, editors: true });
  const timer = await P.readFile('trafficRenew', 'basys2/src/timer.vhd');
  await ok('follow_project', { link: old, name: 'Bot' });
  await until(async () => /Bot \(editor/.test((await ok('share_project', { project: 'trafficRenew', action: 'status' })).text), 'Bot in, an editor');
  const r = await ok('share_project', { project: 'trafficRenew', action: 'renew' });
  const renewed = r.data.editLink;
  assert.notEqual(renewed, old);
  assert.deepEqual([parseFollowLink(renewed).room, r.data.removed], [parseFollowLink(old).room, 0]);
  assert.equal(r.text, `The editors' link of 'trafficRenew' was renewed: the old one no longer lets anyone edit; the editors in it now keep editing:\n${renewed}`);
  assert.equal((await ok('share_project', { project: 'trafficRenew' })).data.editLink, renewed);
  // Bot, in the share: still writes
  await ok('follow_project', { link: old, path: 'basys2/src/timer.vhd' });   // (read before it is written, #9374)
  await ok('follow_project', { link: old, write: { path: 'basys2/src/timer.vhd', text: `-- by Bot\n${timer}` } });
  await until(async () => (await P.readFile('trafficRenew', 'basys2/src/timer.vhd')) === `-- by Bot\n${timer}`, 'Bot\'s edit on the disk', 8000);
  // (refused: a user with it, renew not shared, a share with no editors)
  await fails('share_project', { project: 'trafficRenew', action: 'renew', user: 'Bot' }, 'user: with action promote or demote only');
  for (const l of [old]) await ok('follow_project', { link: l, stop: true });
  await ok('share_project', { project: 'trafficRenew', action: 'stop' });
  await fails('share_project', { project: 'trafficRenew', action: 'renew' }, '\'trafficRenew\' is not shared');
  await ok('share_project', { project: 'trafficRenew', name: 'Ana', server: base });
  await fails('share_project', { project: 'trafficRenew', action: 'renew' }, '\'trafficRenew\' is shared with no editors (share_project start editors: true)');
  await ok('share_project', { project: 'trafficRenew', action: 'stop' });
});

test('#4110 an editor\'s quick edits written to the owner\'s disk in their order: the file ends as the shared text, never an earlier one', async () => {
  await ok('new_project_from_example', { name: 'trafficOrder', example: 'traffic-fpga' });
  const { data: { editLink } } = await ok('share_project', { project: 'trafficOrder', name: 'Ana', server: base, editors: true });
  const l = parseFollowLink(editLink);
  const timer = await P.readFile('trafficOrder', 'basys2/src/timer.vhd');
  const ed = await followRoom({ url: relayUrl(l.base, 'follow'), room: l.room, key: l.key, owner: l.owner ?? null, sign: l.sign, user: { name: 'Rui' } });
  try {
    await ed.ready;
    await until(() => ed.listed, 'listed (#4745)');
    // (each round two changes of the owner's document: a large block put first, then replaced by a line: the large
    // text's write, the slower, finishing after the line's when nothing orders them)
    const yt = ed.doc.getMap('files').get('basys2/src/timer.vhd');
    const block = `${'-- a large block of comments\n'.repeat(1500)}`;
    for (let i = 0; i < 30; i++) {
      const head = yt.toString().length - timer.length;
      ed.doc.transact(() => { yt.delete(0, head); yt.insert(0, block); });
      ed.doc.transact(() => { yt.delete(0, block.length); yt.insert(0, `-- edit ${i}\n`); });
    }
    await ed.flush();
    const last = `-- edit 29\n${timer}`;
    assert.equal(docFile(ed.doc, 'basys2/src/timer.vhd'), last);
    await until(async () => (await P.readFile('trafficOrder', 'basys2/src/timer.vhd')) === last, 'the last edit on the disk', 8000);
    await sleep(500);
    assert.equal(await P.readFile('trafficOrder', 'basys2/src/timer.vhd'), last, 'no earlier text written after it');
    assert.deepEqual((await ok('share_project', { project: 'trafficOrder', action: 'status' })).data.warnings, []);
  } finally { await ed.close(); }
  await ok('share_project', { project: 'trafficOrder', action: 'stop' });
});

test('#3182 editors: share_project gives an editor\'s link; follow_project write merges a text file\'s edit, written to the disk by the owner, seen by a follower; what an editor may not change: refused, or undone from the disk', async () => {
  await ok('new_project_from_example', { name: 'trafficEd', example: 'traffic-fpga' });
  const r = await ok('share_project', { project: 'trafficEd', name: 'Ana', server: base, editors: true });
  const { link, editLink } = r.data;
  assert.match(editLink, new RegExp(`^${base}/#edit=${parseFollowLink(link).room}\\.[A-Za-z0-9_-]{43}\\.[A-Za-z0-9_-]{129}&owner=${parseFollowLink(link).owner}$`));
  assert.equal(r.text, `Sharing 'trafficEd' live via the Silinx server's relay as Ana. Anyone with this link follows it (until share_project stop):\n${link}\nAnyone with this one edits its text files and drawings too:\n${editLink}`);
  // (#3996: the viewers' and the editors' links differ, the viewers' with no signing key, nothing of the editors' in it;
  // both QR codes, as Share Project… shows them)
  assert.notEqual(link, editLink);
  assert.equal(parseFollowLink(link).sign, null);
  assert.ok(!link.includes(parseFollowLink(editLink).sign) && !link.includes('#edit='));
  const q = await ok('share_project', { project: 'trafficEd', server: base, qr: true });
  assert.deepEqual([decodeSvg(q.data.qr), decodeSvg(q.data.editQr)], [link, editLink]);
  const l = parseFollowLink(link);
  const page = await followRoom({ url: relayUrl(l.base, 'follow'), room: l.room, key: l.key, owner: l.owner ?? null, user: { name: 'Eva' } });
  await page.ready;
  // the MCP client as an editor: a text file written, merged, on the disk, at the follower's
  const f = await ok('follow_project', { link: editLink, name: 'Bot' });
  assert.equal(f.data.editor, true);
  assert.ok(f.text.startsWith('Following Ana\'s project \'trafficEd\' (an editor: its text files and drawings).'), f.text);
  const timer = await P.readFile('trafficEd', 'basys2/src/timer.vhd');
  await ok('follow_project', { link: editLink, path: 'basys2/src/timer.vhd' });   // (read before it is written, #9374)
  const w = await ok('follow_project', { link: editLink, write: { path: 'basys2/src/timer.vhd', text: `-- by Bot\n${timer}` } });
  assert.ok(w.text.includes('Wrote basys2/src/timer.vhd (merged as this participant\'s edit).'), w.text);
  await until(async () => (await P.readFile('trafficEd', 'basys2/src/timer.vhd')) === `-- by Bot\n${timer}`, 'the edit on the disk', 8000);
  await until(() => docFile(page.doc, 'basys2/src/timer.vhd') === `-- by Bot\n${timer}`, 'the edit at the follower\'s');
  // refused: a file not of text (#3183: every drawing is edited live), a new file, a follower's link
  await fails('follow_project', { link: editLink, write: { path: 'doc/notes.pdf', text: '{}' } }, 'write: doc/notes.pdf: not a text file of the project that an editor can change');
  await fails('follow_project', { link: editLink, write: { path: 'basys2/src/new.vhd', text: 'x' } }, 'write: basys2/src/new.vhd: not a text file of the project that an editor can change');
  await fails('follow_project', { link, write: { path: 'basys2/src/timer.vhd', text: 'x' } }, 'write: this link follows only (an editor\'s link, …#edit=…, writes)');
  // undone by the owner, from the disk: the HDL a drawing generates (the drawing's), a file an editor's page made over
  // one of the project folder that is not shared (#4418: too large to share)
  const big = `-- ${'x'.repeat(FILE_MAX)}\n`;
  fs.writeFileSync(path.join(P.projectDir('trafficEd'), 'notes.txt'), big);
  const lamps = await P.readFile('trafficEd', 'basys2/src/traffic.vhd');
  await ok('follow_project', { link: editLink, path: 'basys2/src/traffic.vhd' });   // (read before it is written, #9374)
  await ok('follow_project', { link: editLink, write: { path: 'basys2/src/traffic.vhd', text: `-- mine\n${lamps}` } });
  const ed = await followRoom({ url: relayUrl(l.base, 'follow'), room: l.room, key: l.key, owner: l.owner ?? null, sign: parseFollowLink(editLink).sign, user: { name: 'Rui' } });
  await ed.ready;
  ed.doc.transact(() => ed.doc.getMap('files').set('notes.txt', new Y.Text('mine\n')));
  await until(() => docFile(page.doc, 'basys2/src/traffic.vhd') === lamps && docFile(ed.doc, 'notes.txt') === null && docFile(page.doc, 'notes.txt') === null, 'both undone', 8000);
  assert.equal(await P.readFile('trafficEd', 'basys2/src/traffic.vhd'), lamps);
  assert.equal(fs.readFileSync(path.join(P.projectDir('trafficEd'), 'notes.txt'), 'utf8'), big, 'the file not shared kept');
  assert.equal(await P.readFile('trafficEd', 'basys2/src/timer.vhd'), `-- by Bot\n${timer}`, 'the allowed edit kept');
  await ed.close();
  await ok('follow_project', { link: editLink, stop: true });
  await ok('share_project', { project: 'trafficEd', action: 'stop' });
  await until(() => page.closed(), 'the page told');
});

test('#4418 an editor adds, removes, renames and deletes sources and sets the project\'s settings (follow_project source, settings): the owner writes each (through the import gate, the project untrusted), a follower sees them; the owner\'s id, name and trust kept; a viewer refused', async () => {
  await P.createProject({ name: 'srcEd', template: 'traffic-fpga' });
  const { data: { link, editLink } } = await ok('share_project', { project: 'srcEd', name: 'Ana', server: base, editors: true });
  const l = parseFollowLink(link);
  const page = await followRoom({ url: relayUrl(l.base, 'follow'), room: l.room, key: l.key, owner: l.owner ?? null, user: { name: 'Eva' } });
  await page.ready;
  const listed = async p => (await P.readProject('srcEd')).files.find(f => f.path === p) || null;
  const onDisk = p => fs.existsSync(path.join(P.projectDir('srcEd'), p));
  // a new source: written, in the project, the project untrusted (changed by an editor), at the follower's
  const blink = 'library ieee;\nuse ieee.std_logic_1164.all;\nentity blink is end;\narchitecture a of blink is begin end;\n';
  const a = await ok('follow_project', { link: editLink, name: 'Bot', source: { action: 'add', path: 'basys2/src/blink.vhd', text: blink } });
  assert.ok(a.text.includes('basys2/src/blink.vhd added to the project (vhdl, design) (merged as this participant\'s edit).'), a.text);
  await until(async () => (await listed('basys2/src/blink.vhd')) && onDisk('basys2/src/blink.vhd'), 'the new source at the owner\'s', 8000);
  assert.equal(await P.readFile('srcEd', 'basys2/src/blink.vhd'), blink);
  assert.deepEqual(await listed('basys2/src/blink.vhd'), { path: 'basys2/src/blink.vhd', lang: 'vhdl', role: 'design' });
  const pj = await P.readProject('srcEd');
  assert.deepEqual([pj.name, pj.trusted, pj.madeBy], ['srcEd', false, 'editor']);
  await until(() => docFile(page.doc, 'basys2/src/blink.vhd') === blink && docProject(page.doc).project.files.some(f => f.path === 'basys2/src/blink.vhd'), 'the new source at the follower\'s');
  // renamed: the file and its entry (#4569: the old file's move into the .trash refused twice, as Windows does while
  // another operation has it open: retried, moved)
  const fsp = (await import('node:fs/promises')).default, rename = fsp.rename;
  let refused = 0;
  fsp.rename = async (from, to) => { if (path.basename(from) === 'blink.vhd' && refused < 2) { refused++; throw Object.assign(new Error('EPERM: operation not permitted, rename'), { code: 'EPERM' }); } return rename(from, to); };
  try {
    await ok('follow_project', { link: editLink, source: { action: 'rename', path: 'basys2/src/blink.vhd', to: 'basys2/src/blinker.vhd' } });
    await until(async () => (await listed('basys2/src/blinker.vhd')) && !onDisk('basys2/src/blink.vhd') && onDisk('basys2/src/blinker.vhd'), 'renamed at the owner\'s', 8000);
  } finally { fsp.rename = rename; }
  assert.equal(refused, 2);
  assert.equal(await listed('basys2/src/blink.vhd'), null);
  assert.deepEqual((await ok('share_project', { project: 'srcEd', action: 'status' })).data.warnings, [], 'no warnings');
  // removed from the project: the file kept in its folder
  await ok('follow_project', { link: editLink, source: { action: 'remove', path: 'basys2/src/blinker.vhd' } });
  await until(async () => !(await listed('basys2/src/blinker.vhd')), 'removed from the project', 8000);
  assert.ok(onDisk('basys2/src/blinker.vhd'));
  // added again (a file of the folder), then deleted: out of the project and of its folder (into the .trash)
  await ok('follow_project', { link: editLink, source: { action: 'add', path: 'basys2/src/blinker.vhd' } });
  await until(async () => listed('basys2/src/blinker.vhd'), 'added again', 8000);
  await ok('follow_project', { link: editLink, source: { action: 'delete', path: 'basys2/src/blinker.vhd' } });
  await until(async () => !(await listed('basys2/src/blinker.vhd')) && !onDisk('basys2/src/blinker.vhd'), 'deleted at the owner\'s', 8000);
  await until(() => docFile(page.doc, 'basys2/src/blinker.vhd') === null, 'deleted at the follower\'s');
  // the settings: the top set; its name and trust stay the owner's whatever the editor writes
  await ok('follow_project', { link: editLink, settings: { simTop: 'timer', name: 'stolen', trusted: true, madeBy: null } });
  await until(async () => (await P.readProject('srcEd')).simTop === 'timer', 'the setting at the owner\'s', 8000);
  const after = await P.readProject('srcEd');
  assert.deepEqual([after.name, after.trusted, after.madeBy], ['srcEd', false, 'editor']);
  await until(() => docProject(page.doc).project.simTop === 'timer' && docProject(page.doc).project.trusted === false, 'the setting at the follower\'s, as the owner took it');
  // a new file the gate refuses: not written, said, undone
  await ok('follow_project', { link: editLink, source: { action: 'add', path: 'basys2/src/evil.vhd', text: 'x\0y' } });
  await until(async () => (await ok('share_project', { project: 'srcEd', action: 'status' })).data.warnings.length, 'the refusal said', 8000);
  assert.deepEqual((await ok('share_project', { project: 'srcEd', action: 'status' })).data.warnings, ['basys2/src/evil.vhd: an editor\'s change not written: binary content (a NUL byte) in a text file']);
  assert.equal(onDisk('basys2/src/evil.vhd'), false);
  await until(() => docFile(page.doc, 'basys2/src/evil.vhd') === null, 'the refused file undone');
  // refused at the follower's own: a viewer's link, a source of no file, a new file over one, an unknown action
  await fails('follow_project', { link, source: { action: 'remove', path: 'basys2/src/timer.vhd' } }, 'source: this link follows only (an editor\'s link, …#edit=…, changes the project)');
  await fails('follow_project', { link, settings: { top: 'x' } }, 'settings: this link follows only (an editor\'s link, …#edit=…, changes the project)');
  await fails('follow_project', { link: editLink, source: { action: 'add', path: 'basys2/src/none.vhd' } }, 'source: basys2/src/none.vhd: not a file of the project (text: a new file\'s)');
  await fails('follow_project', { link: editLink, source: { action: 'add', path: 'basys2/src/timer.vhd', text: 'x' } }, 'source: basys2/src/timer.vhd: a file of the project already');
  await fails('follow_project', { link: editLink, source: { action: 'add', path: '../out.vhd', text: 'x' } }, 'source: ../out.vhd: not a path of the project\'s files');
  await page.close();
  await ok('follow_project', { link: editLink, stop: true });
  await ok('share_project', { project: 'srcEd', action: 'stop' });
});

test('#3355 an editor\'s change of a trusted project: through the import gate, the project untrusted before it is written (programming the board refused); what the gate refuses not written, said in the status; trusted again, the next change untrusts it again', async () => {
  // (a project the user made: trusted)
  await P.createProject({ name: 'trustedEd', template: 'traffic-fpga' });
  assert.equal((await P.readProject('trustedEd')).trusted, undefined);
  const { data: { link, editLink } } = await ok('share_project', { project: 'trustedEd', name: 'Ana', server: base, editors: true });
  const timer = await P.readFile('trustedEd', 'basys2/src/timer.vhd');
  // a change the gate refuses (a NUL byte in a text file): not written, undone, the project still trusted
  const nul = 'binary content (a NUL byte) in a text file';
  // (#4330: at the MCP client's, its own change until the owner's undo reaches it: read back with it, not shown)
  await ok('follow_project', { link: editLink, name: 'Bot', path: 'basys2/src/timer.vhd' });   // (read before it is written, #9374)
  await fails('follow_project', { link: editLink, name: 'Bot', write: { path: 'basys2/src/timer.vhd', text: `-- \0\n${timer}` }, path: 'basys2/src/timer.vhd' }, `basys2/src/timer.vhd: not shown: ${nul}`);
  const page = await followRoom({ url: relayUrl(parseFollowLink(link).base, 'follow'), room: parseFollowLink(link).room, key: parseFollowLink(link).key, owner: parseFollowLink(link).owner ?? null, user: { name: 'Eva' } });
  await page.ready;
  await until(async () => (await ok('share_project', { project: 'trustedEd', action: 'status' })).data.warnings.length, 'the refusal said');
  await until(() => docFile(page.doc, 'basys2/src/timer.vhd') === timer, 'the refused change undone');
  // (at the MCP client's too, #4210: its next write is merged with what it has, the NUL byte's line else)
  // (until then, #4330: that error, not yet)
  await until(async () => (await followedText(editLink, 'basys2/src/timer.vhd', nul)) === timer, 'the refused change undone at the MCP client\'s');
  const st = await ok('share_project', { project: 'trustedEd', action: 'status' });
  assert.deepEqual(st.data.warnings, ['basys2/src/timer.vhd: an editor\'s change not written: binary content (a NUL byte) in a text file']);
  assert.ok(st.text.endsWith('\nWARNING: basys2/src/timer.vhd: an editor\'s change not written: binary content (a NUL byte) in a text file'), st.text);
  // (#3528: its warnings name the shared project's files: labelled, as its followers are)
  assert.equal(st.data.untrusted.content, 'the followers\' names and views, the warnings, which name the shared project\'s files');
  assert.equal(await P.readFile('trustedEd', 'basys2/src/timer.vhd'), timer);
  assert.equal((await P.readProject('trustedEd')).trusted, undefined, 'nothing written: still trusted');
  // a change it lets through: written, the project untrusted, changed by an editor; programming the board refused
  await ok('follow_project', { link: editLink, path: 'basys2/src/timer.vhd' });   // (read before it is written, #9374)
  await ok('follow_project', { link: editLink, write: { path: 'basys2/src/timer.vhd', text: `-- by Bot\n${timer}` } });
  await until(async () => (await P.readFile('trustedEd', 'basys2/src/timer.vhd')) === `-- by Bot\n${timer}`, 'the edit on the disk', 8000);
  const pj = await P.readProject('trustedEd');
  assert.deepEqual([pj.trusted, pj.madeBy], [false, 'editor']);
  await fails('program_board', { project: 'trustedEd' },
    "project 'trustedEd' was changed by an editor of its shared link: programming the board runs only once you trust it (Trust Project, in the console when the project opens)");
  // the user trusts it again (the interface's): the next change untrusts it again
  await P.trustProject('trustedEd');
  await ok('follow_project', { link: editLink, write: { path: 'basys2/src/timer.vhd', text: `-- again\n${timer}` } });
  await until(async () => (await P.readFile('trustedEd', 'basys2/src/timer.vhd')) === `-- again\n${timer}`, 'the second edit on the disk', 8000);
  assert.deepEqual([(await P.readProject('trustedEd')).trusted, (await P.readProject('trustedEd')).madeBy], [false, 'editor']);
  await page.close();
  await ok('follow_project', { link: editLink, stop: true });
  await ok('share_project', { project: 'trustedEd', action: 'stop' });
});

test('#3183 a state diagram edited live: an editor\'s page and the MCP client change it at once, merged per state and field; the owner writes it and its HDL; follow_project reads it merged with its Check; a structure an editor may not change undone', async () => {
  await ok('new_project_from_example', { name: 'trafficFsm', example: 'traffic-fpga' });
  const FSM = 'basys2/src/traffic.fsm.json';
  const { data: { link, editLink } } = await ok('share_project', { project: 'trafficFsm', name: 'Ana', server: base, editors: true });
  const l = parseFollowLink(editLink);
  const ed = await followRoom({ url: relayUrl(l.base, 'follow'), room: l.room, key: l.key, owner: l.owner ?? null, sign: l.sign, user: { name: 'Rui' } });
  await ed.ready;
  const disk0 = JSON.parse(await P.readFile('trafficFsm', FSM));
  assert.deepEqual(drawingModel(ed.doc, FSM).model, normalizeFsm(disk0));
  // the MCP client reads it as merged, with its Check
  const r0 = await ok('follow_project', { link: editLink, name: 'Bot', path: FSM });
  assert.equal(r0.data.text, JSON.stringify(normalizeFsm(disk0), null, 2));
  assert.ok(r0.text.endsWith('\nProcess "Check State Diagram" of traffic.fsm.json completed successfully.'), r0.text);
  assert.deepEqual(r0.data.check, { errors: [], warnings: [] });
  // at once: Rui (a page) renames CARS and moves it; the MCP client moves ALL_RED and adds a state with a transition
  const base0 = drawingModel(ed.doc, FSM).model;
  const mine = structuredClone(base0);
  Object.assign(mine.states[0], { name: 'GO', x: 40 });
  putDrawing(ed.doc, FSM, mine, { base: base0, client: ed.doc.clientID });
  const bots = structuredClone(normalizeFsm(disk0));
  bots.states[2].y = 999;
  bots.states.push({ id: 's8', name: 'EXTRA', x: 10, y: 10, outputs: { phase: '00' } });
  bots.transitions.push({ id: 't9', from: 's7', to: 's8', cond: 'req' });
  const w = await ok('follow_project', { link: editLink, write: { path: FSM, text: JSON.stringify(bots) } });
  assert.ok(w.text.includes(`Wrote ${FSM} (merged as this participant's edit).`), w.text);
  // merged on both sides; the owner's disk, its HDL made again from it (the new state's name in it)
  const want = (m) => m && m.states[0].name === 'GO' && m.states[0].x === 40 && m.states[2].y === 999 && m.states.some((s) => s.name === 'EXTRA');
  await until(() => want(drawingModel(ed.doc, FSM)?.model), 'merged at the page');
  await until(async () => want(JSON.parse(await P.readFile('trafficFsm', FSM))), 'the merge on the disk', 8000);
  const disk = JSON.parse(await P.readFile('trafficFsm', FSM));
  assert.deepEqual(disk, drawingModel(ed.doc, FSM).model);
  await until(async () => /S_GO\b/.test(await P.readFile('trafficFsm', 'basys2/src/traffic.vhd')) && /S_EXTRA\b/.test(await P.readFile('trafficFsm', 'basys2/src/traffic.vhd')), 'the HDL made again', 8000);
  assert.equal(readStamp(await P.readFile('trafficFsm', 'basys2/src/traffic.vhd')).body, generateFsm(normalizeFsm(disk), 'vhdl', { source: 'traffic.fsm.json' }).code);
  const pj = await P.readProject('trafficFsm');
  assert.equal(pj.trusted, false);
  // the MCP client reads the merge: its Check (EXTRA is never left: a warning of the diagram's own, not of the merge)
  const r1 = await ok('follow_project', { link: editLink, path: FSM });
  assert.deepEqual(JSON.parse(r1.data.text), disk);
  // a drawing an editor may not edit live (an ASM chart's structure made up): undone from the disk, nothing written
  ed.doc.transact(() => ed.doc.getMap('drawings').set('basys2/src/x.asm.json', new Y.Map()));
  await until(() => !ed.doc.getMap('drawings').has('basys2/src/x.asm.json'), 'the made-up structure undone', 8000);
  assert.equal(fs.existsSync(path.join(P.projectDir('trafficFsm'), 'basys2/src/x.asm.json')), false);
  // a write that is not a drawing's JSON: refused
  await fails('follow_project', { link: editLink, write: { path: FSM, text: 'not json' } }, `write: ${FSM}: not a drawing's JSON`);
  await fails('follow_project', { link: editLink, write: { path: 'basys2/src/none.fsm.json', text: '{}' } }, 'write: basys2/src/none.fsm.json: not a drawing of the project that an editor can change');
  // a follower (no editor) cannot write it
  await fails('follow_project', { link, write: { path: FSM, text: '{}' } }, 'write: this link follows only (an editor\'s link, …#edit=…, writes)');
  assert.deepEqual((await ok('share_project', { project: 'trafficFsm', action: 'status' })).data.warnings, []);
  await ed.close();
  await ok('follow_project', { link: editLink, stop: true });
  await ok('share_project', { project: 'trafficFsm', action: 'stop' });
});

test('#3183 a truth table edited live: a page and the MCP client change two cells of one output at once, both kept; the owner writes it and its HDL; follow_project reads it merged', async () => {
  await ok('new_project_from_example', { name: 'trafficTt', example: 'traffic-fpga' });
  const TT = 'basys2/src/lamps.bool.json';
  const { data: { editLink } } = await ok('share_project', { project: 'trafficTt', name: 'Ana', server: base, editors: true });
  const l = parseFollowLink(editLink);
  const ed = await followRoom({ url: relayUrl(l.base, 'follow'), room: l.room, key: l.key, owner: l.owner ?? null, sign: l.sign, user: { name: 'Rui' } });
  await ed.ready;
  const disk0 = normalizeTable(JSON.parse(await P.readFile('trafficTt', TT)));
  assert.deepEqual(drawingModel(ed.doc, TT).model, disk0);
  const r0 = await ok('follow_project', { link: editLink, name: 'Bot', path: TT });
  assert.equal(r0.data.text, JSON.stringify(disk0, null, 2));
  assert.equal(r0.data.check, undefined, 'no Check of a truth table (check_drawing has none)');
  // at once: Rui sets car_r's row 14 to 1, the MCP client its row 15 to 0 (both don't cares)
  const set = (m, r, c) => ({ ...m, table: { ...m.table, car_r: m.table.car_r.slice(0, r) + c + m.table.car_r.slice(r + 1) } });
  putDrawing(ed.doc, TT, set(disk0, 14, '1'), { base: disk0, client: ed.doc.clientID });
  await ok('follow_project', { link: editLink, write: { path: TT, text: JSON.stringify(set(disk0, 15, '0')) } });
  const want = `${disk0.table.car_r.slice(0, 14)}10`;
  await until(() => drawingModel(ed.doc, TT)?.model.table.car_r === want, 'merged at the page');
  await until(async () => JSON.parse(await P.readFile('trafficTt', TT)).table.car_r === want, 'the merge on the disk', 8000);
  const disk = JSON.parse(await P.readFile('trafficTt', TT));
  assert.deepEqual(disk, drawingModel(ed.doc, TT).model);
  await until(async () => readStamp(await P.readFile('trafficTt', 'basys2/src/lamps.vhd')).body === generateTableHdl(disk, 'vhdl', { source: 'lamps.bool.json' }).code, 'the HDL made again', 8000);
  assert.deepEqual(JSON.parse((await ok('follow_project', { link: editLink, path: TT })).data.text), disk);
  assert.deepEqual((await ok('share_project', { project: 'trafficTt', action: 'status' })).data.warnings, []);
  await ed.close();
  await ok('follow_project', { link: editLink, stop: true });
  await ok('share_project', { project: 'trafficTt', action: 'stop' });
});

test('#3183 the owner writes an editor\'s change atomically (a temp file renamed over it): a reader never sees a text file or a drawing half-written; no temp file left', async () => {
  await ok('new_project_from_example', { name: 'atomicEd', example: 'traffic-fpga' });
  const dir = P.projectDir('atomicEd');
  const { data: { editLink } } = await ok('share_project', { project: 'atomicEd', name: 'Ana', server: base, editors: true });
  const ino = (rel) => fs.statSync(path.join(dir, rel)).ino;
  const timer = await P.readFile('atomicEd', 'basys2/src/timer.vhd');
  const fsm = JSON.parse(await P.readFile('atomicEd', 'basys2/src/traffic.fsm.json'));
  const before = { timer: ino('basys2/src/timer.vhd'), fsm: ino('basys2/src/traffic.fsm.json') };
  // a reader polling both files the whole time: every text it reads is whole (the old one or the new one)
  let reading = true;
  const seen = [];
  const reader = (async () => { while (reading) { for (const rel of ['basys2/src/timer.vhd', 'basys2/src/traffic.fsm.json']) seen.push([rel, fs.readFileSync(path.join(dir, rel), 'utf8')]); await new Promise((r) => setImmediate(r)); } })();
  await ok('follow_project', { link: editLink, name: 'Bot', path: 'basys2/src/timer.vhd' });   // (read before it is written, #9374)
  await ok('follow_project', { link: editLink, name: 'Bot', write: { path: 'basys2/src/timer.vhd', text: `-- atomic\n${timer}` } });
  fsm.states[0].x += 20;
  await ok('follow_project', { link: editLink, path: 'basys2/src/traffic.fsm.json' });   // (read before it is written, #9374)
  await ok('follow_project', { link: editLink, write: { path: 'basys2/src/traffic.fsm.json', text: JSON.stringify(fsm) } });
  await until(async () => (await P.readFile('atomicEd', 'basys2/src/timer.vhd')).startsWith('-- atomic\n'), 'the text file written', 8000);
  await until(async () => JSON.parse(await P.readFile('atomicEd', 'basys2/src/traffic.fsm.json')).states[0].x === fsm.states[0].x, 'the drawing written', 8000);
  reading = false;
  await reader;
  // (renamed over: another file; written in place, as before, the same one)
  assert.notEqual(ino('basys2/src/timer.vhd'), before.timer);
  assert.notEqual(ino('basys2/src/traffic.fsm.json'), before.fsm);
  for (const [rel, t] of seen) {
    if (rel === 'basys2/src/timer.vhd') assert.ok(t === timer || t === `-- atomic\n${timer}`, `a half-written ${rel}: ${t.length} characters`);
    else assert.doesNotThrow(() => JSON.parse(t), `a half-written ${rel}: ${t.length} characters`);
  }
  assert.deepEqual(fs.readdirSync(path.join(dir, 'basys2/src')).filter((f) => f.endsWith('.tmp')), []);
  await ok('follow_project', { link: editLink, stop: true });
  await ok('share_project', { project: 'atomicEd', action: 'stop' });
});

test('#3183 an ASM chart edited live: a page renames a state while the MCP client moves a box, both kept; the owner writes it and its HDL; follow_project reads it merged with its Validate', async () => {
  await ok('new_project_from_example', { name: 'blinkyAsm', example: 'blinky-fpga' });
  const F = 'basys2/src/speed_ctrl.asm.json';
  const { data: { editLink } } = await ok('share_project', { project: 'blinkyAsm', name: 'Ana', server: base, editors: true });
  const l = parseFollowLink(editLink);
  const ed = await followRoom({ url: relayUrl(l.base, 'follow'), room: l.room, key: l.key, owner: l.owner ?? null, sign: l.sign, user: { name: 'Rui' } });
  await ed.ready;
  const disk0 = normalizeAsm(JSON.parse(await P.readFile('blinkyAsm', F)));
  assert.deepEqual(drawingModel(ed.doc, F).model, disk0);
  const r0 = await ok('follow_project', { link: editLink, name: 'Bot', path: F });
  assert.ok(r0.text.endsWith('\nProcess "Validate" of speed_ctrl.asm.json completed successfully.'), r0.text);
  // at once: Rui renames WAIT_RELEASE (s2) to RELEASE, the MCP client moves IDLE (s1)
  const s2 = structuredClone(disk0); s2.nodes.find((n) => n.id === 's2').name = 'RELEASE';
  putDrawing(ed.doc, F, s2, { base: disk0, client: ed.doc.clientID });
  const s1 = structuredClone(disk0); s1.nodes.find((n) => n.id === 's1').x = 40;
  await ok('follow_project', { link: editLink, write: { path: F, text: JSON.stringify(s1) } });
  const want = (m) => m && m.nodes.find((n) => n.id === 's2').name === 'RELEASE' && m.nodes.find((n) => n.id === 's1').x === 40;
  await until(() => want(drawingModel(ed.doc, F)?.model), 'merged at the page');
  await until(async () => want(JSON.parse(await P.readFile('blinkyAsm', F))), 'the merge on the disk', 8000);
  const disk = JSON.parse(await P.readFile('blinkyAsm', F));
  assert.deepEqual(disk, drawingModel(ed.doc, F).model);
  await until(async () => readStamp(await P.readFile('blinkyAsm', 'basys2/src/speed_ctrl.vhd')).body === generateAsm(disk, 'vhdl', { source: 'speed_ctrl.asm.json' }).code, 'the HDL made again', 8000);
  assert.match(await P.readFile('blinkyAsm', 'basys2/src/speed_ctrl.vhd'), /S_RELEASE/);
  assert.deepEqual((await ok('share_project', { project: 'blinkyAsm', action: 'status' })).data.warnings, []);
  await ed.close();
  await ok('follow_project', { link: editLink, stop: true });
  await ok('share_project', { project: 'blinkyAsm', action: 'stop' });
});

test('#3183 a Petri net edited live: a page adds a place while the MCP client adds a transition, both kept; the owner writes it and its HDL; follow_project reads it merged with its Check', async () => {
  await ok('new_project_from_example', { name: 'netPn', example: 'traffic-fpga' });
  await ok('new_source', { project: 'netPn', type: 'petri', name: 'ctl', language: 'vhdl' });
  const F = 'basys2/src/ctl.pn.json';
  const { data: { editLink } } = await ok('share_project', { project: 'netPn', name: 'Ana', server: base, editors: true });
  const l = parseFollowLink(editLink);
  const ed = await followRoom({ url: relayUrl(l.base, 'follow'), room: l.room, key: l.key, owner: l.owner ?? null, sign: l.sign, user: { name: 'Rui' } });
  await ed.ready;
  const disk0 = normalizePetri(JSON.parse(await P.readFile('netPn', F)));
  assert.deepEqual(drawingModel(ed.doc, F).model, disk0);
  assert.ok((await ok('follow_project', { link: editLink, name: 'Bot', path: F })).text.includes('\nProcess "Check Petri Net" of ctl.pn.json '));
  // at once: Rui adds a place, the MCP client a transition
  const mine = structuredClone(disk0); mine.places.push({ id: 'p9', name: 'spare', x: 600, y: 140, tokens: 0, capacity: 1, outputs: {} });
  putDrawing(ed.doc, F, mine, { base: disk0, client: ed.doc.clientID });
  const bots = structuredClone(disk0); bots.transitions.push({ id: 't9', name: 'fire', x: 300, y: 300, guard: '', outputs: {} });
  await ok('follow_project', { link: editLink, write: { path: F, text: JSON.stringify(bots) } });
  const want = (m) => m && m.places.some((p) => p.name === 'spare') && m.transitions.some((t) => t.name === 'fire');
  await until(() => want(drawingModel(ed.doc, F)?.model), 'merged at the page');
  await until(async () => want(JSON.parse(await P.readFile('netPn', F))), 'the merge on the disk', 8000);
  const disk = JSON.parse(await P.readFile('netPn', F));
  assert.deepEqual(disk, drawingModel(ed.doc, F).model);
  await until(async () => readStamp(await P.readFile('netPn', 'basys2/src/ctl.vhd')).body === generatePetri(disk, 'vhdl', { source: 'ctl.pn.json' }).code, 'the HDL made again', 8000);
  assert.match(await P.readFile('netPn', 'basys2/src/ctl.vhd'), /spare/);
  assert.deepEqual((await ok('share_project', { project: 'netPn', action: 'status' })).data.warnings, []);
  await ed.close();
  await ok('follow_project', { link: editLink, stop: true });
  await ok('share_project', { project: 'netPn', action: 'stop' });
});

test('#3183 a schematic edited live: a page moves a symbol while the MCP client changes the description, both kept; the owner writes it (indented as its editor saves it) and its HDL; follow_project reads it merged; #4239 its wires\' style written: left out, said', async () => {
  await ok('new_project_from_example', { name: 'gatesSch', example: 'gates-fpga' });
  const F = 'basys2/src/gates.sch.json';
  const { data: { editLink } } = await ok('share_project', { project: 'gatesSch', name: 'Ana', server: base, editors: true });
  const l = parseFollowLink(editLink);
  const ed = await followRoom({ url: relayUrl(l.base, 'follow'), room: l.room, key: l.key, owner: l.owner ?? null, sign: l.sign, user: { name: 'Rui' } });
  await ed.ready;
  const disk0 = normalizeDoc(JSON.parse(await P.readFile('gatesSch', F)));
  const C = (v) => JSON.stringify(v, (_k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x));
  assert.equal(C(drawingModel(ed.doc, F).model), C(disk0));
  await ok('follow_project', { link: editLink, name: 'Bot', path: F });
  // at once: Rui moves the inverter S5, the MCP client changes the description
  const mine = structuredClone(disk0); mine.symbols.find((x) => x.id === 'S5').x += 40;
  putDrawing(ed.doc, F, mine, { base: disk0, client: ed.doc.clientID });
  const bots = structuredClone(disk0); bots.description = 'merged live';
  await ok('follow_project', { link: editLink, write: { path: F, text: JSON.stringify(bots) } });
  const want = (m) => m && m.symbols.find((x) => x.id === 'S5').x === mine.symbols.find((x) => x.id === 'S5').x && m.description === 'merged live';
  await until(() => want(drawingModel(ed.doc, F)?.model), 'merged at the page');
  await until(async () => want(JSON.parse(await P.readFile('gatesSch', F))), 'the merge on the disk', 8000);
  const text = await P.readFile('gatesSch', F);
  assert.equal(C(JSON.parse(text)), C(drawingModel(ed.doc, F).model));
  assert.equal(text, JSON.stringify(drawingModel(ed.doc, F).model, null, 1), 'indented by one space, as the schematic editor saves it');
  await until(async () => readStamp(await P.readFile('gatesSch', 'basys2/src/gates.vhd')).body === generateHdl(JSON.parse(text), { lang: 'vhdl' }).code, 'the HDL made again', 8000);
  assert.match(await P.readFile('gatesSch', 'basys2/src/gates.vhd'), /^-- merged live$/m);
  // (#4239) a write of another wires' style: left out, said, the owner's file keeping its own; the write's other changes merged
  const curved = { ...JSON.parse(text), wireStyle: 'curved', description: 'curved here' };
  await ok('follow_project', { link: editLink, path: F });   // (read before it is written, #9374)
  const w = await ok('follow_project', { link: editLink, write: { path: F, text: JSON.stringify(curved) } });
  assert.ok(w.text.endsWith(`\nWrote ${F} (merged as this participant's edit).\n${F}: its wires' style (curved) left out: how each participant sees the drawing, not shared (the owner's file keeps orthogonal).`), w.text);
  await until(async () => JSON.parse(await P.readFile('gatesSch', F)).description === 'curved here', 'the description on the disk', 8000);
  assert.equal(JSON.parse(await P.readFile('gatesSch', F)).wireStyle, undefined);
  assert.equal('wireStyle' in drawingModel(ed.doc, F).model, false);
  const same = await ok('follow_project', { link: editLink, write: { path: F, text: JSON.stringify({ ...curved, wireStyle: 'orthogonal' }) } });
  assert.equal(same.text.includes('left out'), false, same.text);
  assert.deepEqual((await ok('share_project', { project: 'gatesSch', action: 'status' })).data.warnings, []);
  await ed.close();
  await ok('follow_project', { link: editLink, stop: true });
  await ok('share_project', { project: 'gatesSch', action: 'stop' });
});

test('#4002 follow_project gives the owner\'s activity: its open documents and the one in front, its view, its task, its Design pane\'s selection; as it changes; what is not one left out', async () => {
  // (an owner's page, as web/js/collab-activity.js publishes it)
  const doc = projectDoc();
  publishProject(doc, { project: { name: 'act', top: 'top', files: [{ path: 'src/top.vhd', lang: 'vhdl' }], device: { part: 'xc3s250e' }, fileTree: ['src/top.vhd'] }, files: { 'src/top.vhd': 'entity top is end;\n' }, owner: 'Ana' });
  const owner = await shareRoom({ url: relayUrl(`${base}/`, 'share'), token: 'tok-mcp', doc, user: { name: 'Ana' } });
  try {
    owner.publish('ui', encodeUi({ open: ['file:src/top.vhd', 'isim:tb'], active: 'isim:tb', page: 'design', view: 'sim', split: null }, { task: 'sim', side: true, console: true, max: false }));
    owner.publish('design', { sel: 'm:tb', open: [['m:tb', true], [7, true]] });
    // (an older page's `emu` channel, its Board Emulator's and Try it's own view's boards: left out since #8372 phase 6)
    owner.publish('emu', { docs: { 'emulator:top': { inputs: [true, false, true], powered: true, running: true, speed: 'real' }, 'emulator:../x': { inputs: [] } } });
    // (#4002 part 3: an open simulation)
    owner.publish('sim', { docs: { 'isim:tb': { now: 1000000, stim: null, forces: [], view: { rows: [{ kind: 'sig', path: 'tb.a', radix: 'default', expanded: false }, { kind: 'sig', path: 'tb.y', radix: 'hex', expanded: false }], cursor: 250000, markers: [], t0: 0, scale: 1000, fit: true, curInst: 'tb' } } } });
    // (#4244: a state diagram's Try it and a schematic's, as web/js/collab-try.js sends them; a document that is no
    // drawing's left out)
    owner.publish('try', { docs: {
      'fsm:src/ctl.fsm.json': { kind: 'fsm', sum: { state: 'WAIT', steps: 3, inputs: { go: '1' }, outputs: { y: '01' } }, snap: { state: 's1', inputs: { go: 1 }, cycle: 3, trace: [] } },
      'sch:src/top.sch.json': { kind: 'sch', sum: { state: null, steps: 2, inputs: { sw: '0101' }, outputs: { led: '10' } }, run: 'r1', base: {}, n: 2, ops: [['set', 'P1', { $n: '5' }], ['cycles', ['P3'], 4]] },
      'file:src/top.vhd': { kind: 'fsm', sum: {} },
      // (#8478: the bench's Try it, its run)
      'circ:bench.circ.json': { kind: 'bench', sum: {}, running: true, speed: 'max', boards: { '["basys2","sw",0]': true }, sets: {}, knobs: {}, detents: {} },
    } });
    const link = followLink(`${base}/`, owner.room, owner.key);
    let f = await ok('follow_project', { link, name: 'Bot' });
    // (the owner's activity comes after the document, which follow_project waits for: each channel once it is there)
    for (let t = Date.now(); Date.now() - t < 5000 && !(f.data.ownerActivity?.sim && f.data.ownerActivity?.try);) { await new Promise(r => setTimeout(r, 50)); f = await ok('follow_project', { link }); }
    assert.deepEqual(f.data.ownerActivity, {
      view: { open: ['file:src/top.vhd', 'isim:tb'], active: 'isim:tb', split: null, page: 'design', view: 'sim' },
      layout: { task: 'sim', side: true, console: true, max: false },
      design: { sel: 'm:tb', open: [['m:tb', true]] },
      runs: null,
      sim: { docs: { 'isim:tb': { now: 1000000, stim: null, forces: [], view: { rows: [{ kind: 'sig', path: 'tb.a', radix: 'default', expanded: false }, { kind: 'sig', path: 'tb.y', radix: 'hex', expanded: false }], cursor: 250000, markers: [], t0: 0, scale: 1000, fit: true, curInst: 'tb' } } } },
      try: {
        'fsm:src/ctl.fsm.json': { kind: 'fsm', state: 'WAIT', steps: 3, inputs: { go: '1' }, outputs: { y: '01' } },
        'sch:src/top.sch.json': { kind: 'sch', state: null, steps: 2, inputs: { sw: '0101' }, outputs: { led: '10' } },
        'circ:bench.circ.json': { kind: 'bench', running: true, speed: 'max', boards: { '["basys2","sw",0]': true }, sets: {}, knobs: {}, detents: {} },
      },
    });
    assert.equal(f.text, ["Following Ana's project 'act' (read only).", 'Files: src/top.vhd', 'In it:\nAna (owner)',
      'The owner is in the Simulate task, the Simulation view, the design page.', 'Their open documents: file:src/top.vhd, isim:tb (in front).',
      'Selected in their Design pane: m:tb.', 'Their simulation tb: run to 1000 ns, the cursor at 250 ns, 2 signal(s) shown.',
      'Their Try it of the state diagram src/ctl.fsm.json: state WAIT; 3 step(s); inputs go = 1; outputs y = 01.',
      'Their Try it of the schematic src/top.sch.json: 2 step(s); inputs sw = 0101; outputs led = 10.',
      'Their Try it of the bench bench.circ.json: running at its maximum speed, 1 of 1 switches and buttons set on.'].join('\n'));
    // (as it changes; a value that is no view left out)
    owner.publish('ui', encodeUi({ open: ['file:src/top.vhd'], active: 'file:src/top.vhd', page: 'files', view: 'impl', split: null }));
    owner.publish('design', 'not one');
    owner.publish('sim', { docs: [] });
    owner.publish('emu', null);
    owner.publish('try', { docs: null });
    // (every channel's new value: each comes in a message of its own, the emulator's after the view's, #4999)
    const g = await until(async () => { const r = await ok('follow_project', { link }), a = r.data.ownerActivity; return a?.view?.view === 'impl' && ['layout', 'design', 'sim', 'try'].every((k) => a[k] === null) && r; }, 'the activity changed');
    assert.deepEqual(g.data.ownerActivity, { view: { open: ['file:src/top.vhd'], active: 'file:src/top.vhd', split: null, page: 'files', view: 'impl' }, layout: null, design: null, runs: null, sim: null, try: null });
    assert.match(g.text, /\nThe owner is in the Implementation view, the files page\.\nTheir open documents: file:src\/top\.vhd \(in front\)\.$/);
    await ok('follow_project', { link, stop: true });
  } finally { await owner.close(); }
});

test('#4192 follow_project gives the owner\'s selection with their view: a text range, a drawing\'s objects; what is not one left out; deselected', async () => {
  const doc = projectDoc();
  publishProject(doc, { project: { name: 'sel', top: 'top', files: [{ path: 'src/top.vhd', lang: 'vhdl' }], device: { part: 'xc3s250e' }, fileTree: ['src/top.vhd', 'src/top.sch.json'] }, files: { 'src/top.vhd': 'entity top is end;\n', 'src/top.sch.json': '{}' }, owner: 'Ana' });
  const owner = await shareRoom({ url: relayUrl(`${base}/`, 'share'), token: 'tok-mcp', doc, user: { name: 'Ana' } });
  try {
    owner.setView({ path: 'src/top.vhd', line: 0, ch: 13, sel: { ranges: [[0, 7, 0, 13]], junk: true } });
    const link = followLink(`${base}/`, owner.room, owner.key);
    const f = await until(async () => { const r = await ok('follow_project', { link, name: 'Bot' }); return r.data.ownerView?.sel && r; }, 'the owner\'s selection');
    assert.deepEqual(f.data.ownerView, { path: 'src/top.vhd', line: 0, ch: 13, sel: { ranges: [[0, 7, 0, 13]] } });
    assert.match(f.text, /\nIn it:\nAna \(owner\): src\/top\.vhd line 1, selected: 1:8 to 1:14(\n|$)/);
    // a schematic's objects
    await sleep(300);
    owner.setView({ path: 'src/top.sch.json', line: null, ch: null, sel: { items: ['sym:S1', 'wire:W2', 7] } });
    const g = await until(async () => { const r = await ok('follow_project', { link }); return r.data.ownerView?.path === 'src/top.sch.json' && r; }, 'the schematic\'s selection');
    assert.deepEqual(g.data.ownerView, { path: 'src/top.sch.json', line: null, ch: null, sel: { items: ['sym:S1', 'wire:W2'] } });
    assert.match(g.text, /\nIn it:\nAna \(owner\): src\/top\.sch\.json, selected: sym:S1, wire:W2(\n|$)/);
    // deselected: no selection
    await sleep(300);
    owner.setView({ path: 'src/top.sch.json', line: null, ch: null, sel: null });
    const h = await until(async () => { const r = await ok('follow_project', { link }); return !r.data.ownerView?.sel && r; }, 'deselected');
    assert.deepEqual(h.data.ownerView, { path: 'src/top.sch.json', line: null, ch: null });
    await ok('follow_project', { link, stop: true });
  } finally { await owner.close(); }
});

test('#4198 follow_project keep: a copy of the project followed kept in the workspace, untrusted, under a free name; once the owner stopped (said, then kept), or with stop; keep alone refused while following', async () => {
  const doc = projectDoc();
  publishProject(doc, { project: { name: 'kept', top: 'top', files: [{ path: 'basys2/src/top.vhd', lang: 'vhdl' }], device: { part: 'xc3s250e' }, fileTree: ['basys2/src/top.vhd'] }, files: { 'basys2/src/top.vhd': 'entity top is end;\n' }, owner: 'Ana' });
  let owner = await shareRoom({ url: relayUrl(`${base}/`, 'share'), token: 'tok-mcp', doc, user: { name: 'Ana' } });
  let link = followLink(`${base}/`, owner.room, owner.key);
  await ok('follow_project', { link, name: 'Bot' });
  const refused = await call('follow_project', { link, keep: true });
  assert.equal(refused.isError, true);
  assert.match(refused.text, /keep: with stop \(a copy is kept once following ends\)/);
  // the owner stops: said, the project kept until a copy is kept or it is left
  await owner.close();
  const ended = await until(async () => { const r = await call('follow_project', { link }); return r.data?.ended && r; }, 'following ended');
  assert.equal(ended.text, "Following Ana's project 'kept' ended: it is saved nowhere. follow_project keep: true keeps a copy of it in the workspace (untrusted); stop: true leaves it.");
  const k = await ok('follow_project', { link, keep: true });
  assert.equal(k.text, "Kept a copy of Ana's project 'kept' as the project 'kept' of the workspace (untrusted, as any project from someone else); stopped following.");
  assert.deepEqual([k.data.kept, k.data.files], ['kept', ['silinx.json', 'basys2/src/top.vhd']]);
  assert.equal(JSON.parse(fs.readFileSync(path.join(process.env.SILINX_WORKSPACE, 'kept', 'silinx.json'), 'utf8')).trusted, false, 'untrusted');
  assert.equal(fs.readFileSync(path.join(process.env.SILINX_WORKSPACE, 'kept', 'basys2/src/top.vhd'), 'utf8'), 'entity top is end;\n');
  // left: the link no longer followed
  assert.equal((await call('follow_project', { link, keep: true })).isError, true);
  // while following: stop with keep, under a free name (the first copy kept)
  owner = await shareRoom({ url: relayUrl(`${base}/`, 'share'), token: 'tok-mcp', doc, user: { name: 'Ana' } });
  try {
    link = followLink(`${base}/`, owner.room, owner.key);
    await ok('follow_project', { link, name: 'Bot' });
    const k2 = await ok('follow_project', { link, stop: true, keep: true });
    assert.equal(k2.data.kept, 'kept_2');
    assert.equal(k2.data.following, false);
  } finally { await owner.close(); }
});

test('#4002 a project share_project shares: its run_process runs reach follow_project (the marks, the end of the log, the Design Summary); a project not shared sends nothing', async () => {
  await ok('new_project_from_example', { name: 'gatesRun', example: 'gates-fpga' });
  const { data: { link } } = await ok('share_project', { project: 'gatesRun', name: 'Ana', server: base });
  try {
    await ok('follow_project', { link, name: 'Bot' });
    const run = await ok('run_process', { project: 'gatesRun', process: 'synthesize', toolchain: 'silinx' });
    const f = await until(async () => { const r = await ok('follow_project', { link }); return r.data.ownerActivity?.runs && r; }, 'the run followed', 15000);
    const r = f.data.ownerActivity.runs;
    assert.equal(r.id, 1);
    assert.deepEqual(run.data.warnings, [], 'gates-fpga synthesized with no warnings (#6289)');
    assert.deepEqual(r.status, { synth: 'ok' });
    assert.ok(r.lines.length > 0 && r.lines.length <= 1000);
    assert.deepEqual(r.lines.slice(-run.data.log.length).map(([t]) => t), run.data.log, 'the end of the log, as run_process gives it');
    assert.equal(r.summary?.top, 'gates');
    assert.equal(f.data.ownerActivity.view, null, 'no interface: no view');
    assert.match(f.text, /\nTheir processes: synth ok\.\nThe end of their last run's log:\n {2}/);
    // (a second run: the next number)
    await ok('run_process', { project: 'gatesRun', process: 'synthesize', toolchain: 'silinx' });
    await until(async () => (await ok('follow_project', { link })).data.ownerActivity.runs.id === 2, 'the second run');
    // this computer's names never sent: a line that holds the workspace's path (as the system resolves it too) or the
    // home folder's, as a bitstream's does, reaches the followers with its placeholders
    const { sharedRun: run3 } = await import('../server/mcp-collab.js');
    const ws = process.env.SILINX_WORKSPACE;
    await run3('gatesRun', { steps: ['synth'], ok: true, lines: [`Bitstream: ${ws}/gatesRun/build/gates.bit`, `Real: ${fs.realpathSync(ws)}/gatesRun`, `Home: ${os.homedir()}/notes`] });
    const third = await until(async () => { const x = (await ok('follow_project', { link })).data.ownerActivity.runs; return x.id === 3 && x; }, 'the third run');
    assert.deepEqual(third.lines.map(([t]) => t), ['Bitstream: <workspace>/gatesRun/build/gates.bit', 'Real: <workspace>/gatesRun', 'Home: ~/notes']);
    assert.equal(JSON.stringify(third.summary).includes(fs.realpathSync(ws)), false);
    await ok('follow_project', { link, stop: true });
  } finally { await ok('share_project', { project: 'gatesRun', action: 'stop' }); }
  const { sharedRun } = await import('../server/mcp-collab.js');
  assert.equal(await sharedRun('gatesRun', { steps: ['synth'], ok: true }), false, 'no longer shared: nothing sent');
});

test('#3227 through a relay on another computer: share_project with its key; follow_project of a site\'s link that names the relay', async () => {
  await ok('new_project_from_example', { name: 'gatesRelay', example: 'gates-fpga' });
  // (the key given, not the token file of this computer: here this server's token, as a relay's key opens a room the same way)
  const { data: { link } } = await ok('share_project', { project: 'gatesRelay', name: 'Ana', server: base, key: 'tok-mcp' });
  const l = parseFollowLink(link);
  // the browser edition's link: the site's address, the relay's in it
  const site = followLink('https://site.example/', l.room, l.key, 'relay', null, base);
  const f = await ok('follow_project', { link: site, name: 'Bot' });
  assert.equal(f.data.project, 'gatesRelay');
  assert.equal(f.data.owner, 'Ana');
  await ok('follow_project', { link: site, stop: true });
  await ok('share_project', { project: 'gatesRelay', action: 'stop' });
  // (a wrong key: refused, the relay's own message)
  await fails('share_project', { project: 'gatesRelay', server: base, key: 'not-the-key' }, `cannot share through ${base}: sharing a project needs this Silinx server's token (is Silinx running there? silinx serve)`);
});

test('the server\'s token goes only to its own server: another host (a key needed), a loopback port whose server does not hold it', async () => {
  const http = await import('node:http');
  const { tokenFile } = await import('../server/server.js');
  const port = srv.address().port;
  const another = at => `server: ${at} is not a Silinx server on this computer: sharing through another computer's relay needs that relay's key (key); this computer's server token is sent only to its own server`;
  // a WebSocket that records where it would connect, and with what (the token rides in its subprotocols)
  const seen = [];
  const prev = globalThis.WebSocket;
  globalThis.WebSocket = class {
    constructor(url, protocols) { seen.push({ url, protocols }); this.readyState = 0; this.on = {}; setTimeout(() => { this.readyState = 3; for (const t of ['error', 'close']) for (const f of this.on[t] || []) f({ code: 1006, reason: '' }); }, 0); }
    addEventListener(type, f) { (this.on[type] ||= []).push(f); }
    removeEventListener() {}
    send() {}
    close() {}
  };
  // (another computer's relays, named in the user's settings: #3363 refuses any other)
  const cfgFile = path.join(process.env.SILINX_CONFIG_DIR, 'config.json');
  fs.writeFileSync(cfgFile, JSON.stringify({ relay: { relays: [`http://relay.example:${port}`, `http://[::2]:${port}`] } }));
  try {
    // another host, at the port of this computer's server: no token, a key needed
    const evil = `http://relay.example:${port}`;
    await fails('share_project', { project: 'traffic', server: evil }, another(evil));
    await fails('share_project', { project: 'traffic', server: `http://[::2]:${port}` }, another(`http://[::2]:${port}`));
    assert.deepEqual(seen, []);
    // with the relay's key: that key, never the token
    const r = await call('share_project', { project: 'traffic', server: evil, key: 'relay-key' });
    assert.equal(r.isError, true);
    assert.equal(seen.length, 1);
    assert.equal(seen[0].url, `ws://relay.example:${port}/api/collab/share`);
    assert.ok(seen[0].protocols.includes('token.relay-key'), String(seen[0].protocols));
    assert.ok(!seen[0].protocols.some(p => p.includes('tok-mcp')), String(seen[0].protocols));
  } finally { globalThis.WebSocket = prev; fs.rmSync(cfgFile, { force: true }); }
  // a loopback port whose server is another program (the token file left by a server that stopped): not sent
  const upgrades = [];
  const other = http.createServer((req, res) => { res.writeHead(404); res.end(); });
  other.on('upgrade', (req, socket) => { upgrades.push(req.headers['sec-websocket-protocol'] || ''); socket.destroy(); });
  await new Promise(r => other.listen(0, '127.0.0.1', r));
  const otherPort = other.address().port;
  fs.writeFileSync(tokenFile(otherPort), 'tok-stale');
  try {
    for (const host of ['127.0.0.1', 'localhost']) {
      const at = `http://${host}:${otherPort}`;
      await fails('share_project', { project: 'traffic', server: at }, `server: the server at ${at} is not the Silinx server whose token this computer keeps for port ${otherPort} (another program, or one started since): not shared; start Silinx again (silinx serve)`);
    }
    assert.deepEqual(upgrades, []);
  } finally {
    fs.rmSync(tokenFile(otherPort), { force: true });
    other.closeAllConnections?.();
    await new Promise(r => other.close(r));
  }
  // this computer's own server, by its loopback address: shared with its token
  await ok('share_project', { project: 'traffic', server: base });
  await ok('share_project', { project: 'traffic', action: 'stop' });
});

test('#3363 share_project and follow_project reach this computer\'s server or a relay the user\'s settings name, nothing else', async () => {
  const NOT = (what, at) => `${what}: ${at} is neither a Silinx server on this computer nor a relay the user's settings name (relay.relays in config.json): the MCP server shares and follows through those only`;
  // (a WebSocket that records where it would connect: none for a refused host)
  const seen = [];
  const prev = globalThis.WebSocket;
  globalThis.WebSocket = class { constructor(url) { seen.push(url); throw new Error('not here'); } };
  try {
    for (const at of ['https://relay.example', 'http://192.0.2.7:8642', 'http://[2001:db8::7]']) {
      await fails('share_project', { project: 'traffic', server: at, key: 'a-relay-key-of-someone-0123456789' }, NOT('server', at));
      // a link to follow: the relay it names, or the site it is on
      await fails('follow_project', { link: followLink(`${at}/`, 'R'.repeat(22), 'K'.repeat(43)) }, NOT('link', at));
      await fails('follow_project', { link: followLink(`${base}/`, 'R'.repeat(22), 'K'.repeat(43), 'relay', null, at) }, NOT('link', at));
    }
    assert.deepEqual(seen, []);
  } finally { globalThis.WebSocket = prev; }
});

test('#3361 follow_project: a file the import gate refuses is not given, its reason said; a room past a follower\'s caps is left', async () => {
  const { shareRoom } = await import('../core/collab-client.js');
  const { projectDoc, publishProject } = await import('../core/collab-doc.js');
  const plant = (doc, p, text) => { const yt = new Y.Text(); yt.insert(0, text); doc.getMap('files').set(p, yt); };
  // a hostile owner: a web page under a source's name, a NUL byte
  const doc = projectDoc();
  publishProject(doc, { project: { name: 'h', top: 'top', files: [{ path: 'basys2/src/top.vhd', lang: 'vhdl' }], fileTree: ['basys2/src/top.vhd'] }, files: { 'basys2/src/top.vhd': 'entity top is end;\n' }, owner: 'Eve' });
  plant(doc, 'basys2/src/page.vhd', '<html><body>x</body></html>');
  plant(doc, 'basys2/src/zero.vhd', 'a\0b');
  const owner = await shareRoom({ url: relayUrl(base, 'share'), token: 'tok-mcp', doc, user: { name: 'Eve' } });
  const link = followLink(`${base}/`, owner.room, owner.key);
  const f = await ok('follow_project', { link, name: 'Bot' });
  assert.deepEqual(f.data.files, ['basys2/src/page.vhd', 'basys2/src/top.vhd', 'basys2/src/zero.vhd']);
  assert.equal((await ok('follow_project', { link, path: 'basys2/src/top.vhd' })).data.text, 'entity top is end;\n');
  await fails('follow_project', { link, path: 'basys2/src/page.vhd' }, 'basys2/src/page.vhd: not shown: a web page (HTML), not the file its name says');
  await fails('follow_project', { link, path: 'basys2/src/zero.vhd' }, 'basys2/src/zero.vhd: not shown: binary content (a NUL byte) in a text file');
  await ok('follow_project', { link, stop: true });
  // past the files a follower takes: refused
  doc.transact(() => { for (let i = 0; i < 5000; i++) plant(doc, `basys2/src/f${i}.v`, ''); });
  // (the change on its way first: a follower joining while it is sealed would get it before the whole project, its
  // 5000 files alone within the caps)
  await owner.flush();
  await fails('follow_project', { link }, 'cannot follow: the shared project has more files than a follower takes (5003, at most 5000)');
  await owner.close();
});

test('#3527 regression: follow_project leaves a room whose owner sends a part of no shared project; share_project refuses an editor\'s change of another part than the files, the drawings and the description, said in its status', async () => {
  const { shareRoom } = await import('../core/collab-client.js');
  const { projectDoc, publishProject } = await import('../core/collab-doc.js');
  // a hostile owner: a root of its own
  const doc = projectDoc();
  publishProject(doc, { project: { name: 'h', top: 'top', files: [{ path: 'basys2/src/top.vhd', lang: 'vhdl' }], fileTree: ['basys2/src/top.vhd'] }, files: { 'basys2/src/top.vhd': 'entity top is end;\n' }, owner: 'Eve' });
  doc.getMap('evil').set('k', 'x'.repeat(1000));
  const owner = await shareRoom({ url: relayUrl(base, 'share'), token: 'tok-mcp', doc, user: { name: 'Eve' } });
  await fails('follow_project', { link: followLink(`${base}/`, owner.room, owner.key) }, 'cannot follow: the shared project holds a part that no shared project has ("evil")');
  await owner.close();
  // an editor's change of the meta (the owner's name; the project's settings an editor's since #4418): refused by the
  // MCP's share, said in its status, applied nowhere
  await P.createProject({ name: 'rootsEd', template: 'traffic-fpga' });
  const { data: { link, editLink } } = await ok('share_project', { project: 'rootsEd', name: 'Ana', server: base, editors: true });
  const l = parseFollowLink(editLink);
  const ed = await followRoom({ url: relayUrl(l.base, 'follow'), room: l.room, key: l.key, owner: l.owner ?? null, sign: l.sign, user: { name: 'Rui' } });
  await ed.ready;
  ed.doc.getMap('meta').set('owner', 'Eve');
  await until(async () => (await ok('share_project', { project: 'rootsEd', action: 'status' })).data.warnings.length, 'the refusal said');
  const st = await ok('share_project', { project: 'rootsEd', action: 'status' });
  assert.deepEqual(st.data.warnings, ['an editor\'s change was refused: it changes a part of the document that an editor does not ("meta")']);
  assert.ok(st.text.endsWith('\nWARNING: an editor\'s change was refused: it changes a part of the document that an editor does not ("meta")'), st.text);
  const f = await ok('follow_project', { link, name: 'Bot' });
  assert.equal(f.data.project, 'rootsEd');
  await ed.close();
  await ok('follow_project', { link, stop: true });
  await ok('share_project', { project: 'rootsEd', action: 'stop' });
});

test('#6034 a share\'s refusal of an editor\'s change said once, as many times as the editor\'s client sends it again', async () => {
  const { refusalOnce } = await import('../server/mcp-collab.js');
  const meta = 'an editor\'s change was refused: it changes a part of the document that an editor does not ("meta")';
  const builds = 'an editor\'s change was refused: it builds on changes the owner does not have';
  const w = ['a line of the versions'];
  for (const m of [meta, meta, builds, meta, builds]) refusalOnce(w, m);
  assert.deepEqual(w, ['a line of the versions', meta, builds]);
});

test('#3835 follow_project: its connection lost is made again; meanwhile connected: false, said, a write merged and sent once it is back', async () => {
  await ok('new_project_from_example', { name: 'trafficRc', example: 'traffic-fpga' });
  const { data: { editLink } } = await ok('share_project', { project: 'trafficRc', name: 'Ana', server: base, editors: true });
  // (the MCP's sockets, as this test sees them; `down`: a new one fails, as a network gone)
  const Base = globalThis.WebSocket, socks = [];
  let down = false;
  globalThis.WebSocket = class FlakyWebSocket extends Base { constructor(...a) { super(...a); socks.push(this); if (down) this.close(); } };
  try {
    const f = await ok('follow_project', { link: editLink, name: 'Bot' });
    assert.equal(f.data.connected, true);
    assert.ok(!f.text.includes('reconnecting'), f.text);
    down = true;
    socks.at(-1).close();
    const off = await until(async () => { const r = await ok('follow_project', { link: editLink }); return r.data.connected ? null : r; }, 'the loss seen');
    assert.equal(off.data.following, true);
    assert.ok(off.text.includes('\nThe connection to the relay was lost: reconnecting (what this shows is as it was then).'), off.text);
    const timer = await P.readFile('trafficRc', 'basys2/src/timer.vhd');
    await ok('follow_project', { link: editLink, path: 'basys2/src/timer.vhd' });   // (read before it is written, #9374)
    const w = await ok('follow_project', { link: editLink, write: { path: 'basys2/src/timer.vhd', text: `-- offline\n${timer}` } });
    assert.ok(w.text.includes('Wrote basys2/src/timer.vhd (merged as this participant\'s edit, sent once the connection is back).'), w.text);
    down = false;
    await until(async () => (await ok('follow_project', { link: editLink })).data.connected, 'back', 10_000);
    await until(async () => (await P.readFile('trafficRc', 'basys2/src/timer.vhd')) === `-- offline\n${timer}`, 'the write on the disk', 8000);
    assert.ok(socks.length >= 2);
    // (the owner sees Bot again, and nothing refused: no warning)
    const st = await until(async () => { const r = await ok('share_project', { project: 'trafficRc', action: 'status' }); return r.data.followers.length ? r : null; }, 'Bot in the status again');
    assert.deepEqual(st.data.followers.map(p => p.name), ['Bot']);
    assert.deepEqual(st.data.warnings, []);
  } finally { globalThis.WebSocket = Base; }
  await ok('follow_project', { link: editLink, stop: true });
  await ok('share_project', { project: 'trafficRc', action: 'stop' });
});

test('#3835 share_project: its connection to the relay lost, its room resumed; meanwhile status says so (connected: false); a change on disk meanwhile reaches the follower once back', async () => {
  await ok('new_project_from_example', { name: 'trafficRs', example: 'traffic-fpga' });
  // (the MCP's sockets, as this test sees them; `down`: a new one fails, as a network gone)
  const Base = globalThis.WebSocket, socks = [];
  let down = false;
  globalThis.WebSocket = class FlakyWebSocket extends Base { constructor(...a) { super(...a); socks.push(this); if (down) this.close(); } };
  let page;
  try {
    const { data: { link } } = await ok('share_project', { project: 'trafficRs', name: 'Ana', server: base });
    globalThis.WebSocket = Base;
    const l = parseFollowLink(link);
    const ev = [];
    page = await followRoom({ url: relayUrl(l.base, 'follow'), room: l.room, key: l.key, owner: l.owner ?? null, user: { name: 'Rui' }, onEvent: e => { if (e.type !== 'peers') ev.push(e.type); } });
    await page.ready;
    assert.equal((await ok('share_project', { project: 'trafficRs', action: 'status' })).data.connected, true);
    globalThis.WebSocket = class FlakyWebSocket extends Base { constructor(...a) { super(...a); socks.push(this); if (down) this.close(); } };
    down = true;
    socks[0].close();
    const off = await until(async () => { const r = await ok('share_project', { project: 'trafficRs', action: 'status' }); return r.data.connected ? null : r; }, 'the loss seen');
    assert.equal(off.data.shared, true);
    assert.ok(off.text.startsWith(`'trafficRs' is shared via the Silinx server's relay: ${link}\nThe connection to the relay was lost: reconnecting (its followers see the project as it was until it is back).\nFollowers:`), off.text);
    const text = `-- changed meanwhile\n${await P.readFile('trafficRs', 'basys2/src/timer.vhd')}`;
    fs.writeFileSync(path.join(P.projectDir('trafficRs'), 'basys2/src/timer.vhd'), text);
    await sleep(300);
    down = false;
    await until(async () => (await ok('share_project', { project: 'trafficRs', action: 'status' })).data.connected, 'back', 10_000);
    await until(() => docFile(page.doc, 'basys2/src/timer.vhd') === text, 'the change made meanwhile at the follower\'s', 8000);
    const st = await until(async () => { const r = await ok('share_project', { project: 'trafficRs', action: 'status' }); return r.data.followers.length ? r : null; }, 'Rui in the status again', 20_000);
    assert.equal(st.text, `'trafficRs' is shared via the Silinx server's relay: ${link}\nIts room was resumed once (its connection lost): the same links, its followers reconnected.\nFollowers:\nRui (viewer, through the relay)`);
    assert.equal(st.data.resumed, 1);   // (#4850)
    assert.deepEqual(st.data.warnings, []);
    assert.equal(page.closed(), false);
    assert.deepEqual(ev, ['away', 'back']);   // (the follower: told the owner was away and is back, #4850; no loss, no error)
  } finally { globalThis.WebSocket = Base; }
  await ok('share_project', { project: 'trafficRs', action: 'stop' });
  await until(() => page.closed(), 'the page told');
});

test('#4850 follow_project: the owner\'s page reloaded: ownerAway meanwhile, said; then back with the same link, ownerResumed, its change since', async () => {
  const doc = projectDoc();
  publishProject(doc, { project: { name: 'traffic', top: 'top', files: [{ path: 'basys2/src/top.vhd', lang: 'vhdl' }], device: { part: 'xc3s250e' }, fileTree: ['basys2/src/top.vhd'] }, files: { 'basys2/src/top.vhd': 'entity top is end;\n' }, owner: 'Ana' });
  const socks = [];
  const PageSocket = class extends globalThis.WebSocket { constructor(...a) { super(...a); socks.push(this); } };
  // (the owner's page: its session ends with the page, no reconnect of its own)
  const owner = await shareRoom({ url: relayUrl(`${base}/`, 'share'), token: 'tok-mcp', doc, user: { name: 'Ana' }, WebSocket: PageSocket, reconnect: false });
  const link = followLink(`${base}/`, owner.room, owner.key);
  const f = await ok('follow_project', { link, name: 'Bot' });
  assert.deepEqual([f.data.ownerAway, f.data.ownerResumed], [false, 0]);
  assert.ok(!f.text.includes('waiting for them'), f.text);
  const snap = owner.snapshot();
  socks.at(-1).close();   // (the page reloading: its socket gone with no word)
  const away = await until(async () => { const r = await ok('follow_project', { link }); return r.data.ownerAway ? r : null; }, 'the owner away');
  assert.equal(away.data.connected, true);
  assert.ok(away.text.includes('\nAna\'s connection was lost: reconnecting, waiting for them to come back (the relay keeps the share for 2 minutes; what this shows is as it was then).'), away.text);
  // (the page again: its document as it was, a change since)
  const { restoredDoc } = await import('../core/collab-resume.js');
  const doc2 = restoredDoc(snap);
  const { putFile } = await import('../core/collab-doc.js');
  putFile(doc2, 'basys2/src/top.vhd', '-- since\nentity top is end;\n');
  const owner2 = await shareRoom({ url: relayUrl(`${base}/`, 'share'), token: 'tok-mcp', doc: doc2, user: { name: 'Ana' }, resumed: snap });
  const back = await until(async () => { const r = await ok('follow_project', { link, path: 'basys2/src/top.vhd' }); return !r.data.ownerAway && r.data.text === '-- since\nentity top is end;\n' ? r : null; }, 'back, its change since');
  assert.equal(back.data.ownerResumed, 1);
  assert.ok(back.text.includes('\nAna came back once after their connection was lost: the project as it is now.'), back.text);
  assert.ok(!back.text.includes('waiting for them'), back.text);
  await ok('follow_project', { link, stop: true });
  await owner2.close();
  await owner.close();
});

// #4543: a project its owner's page hosts (core/collab-loop.js), its followers met at a relay (the server's on this
// computer: core/collab-meet-relay.js, through the relay with no WebRTC here): follow_project follows it through that
// relay's meeting point; the link's relay must be one the user's settings name or this computer's (#3363)
test('#4543 follow_project: a project its owner\'s page hosts, met at a relay: followed through it, the project and its owner; a relay not named, refused', async () => {
  const { hostedRooms, FOLLOWER_JOIN } = await import('../core/collab-loop.js');
  const { meetAsHost, newHostKey } = await import('../core/collab-meet.js');
  const { relayMeeting } = await import('../core/collab-meet-relay.js');
  const { WebSocket } = await import('ws');
  const h = hostedRooms();
  const doc = projectDoc();
  publishProject(doc, { project: { name: 'traffic', top: 'top', files: [{ path: 'basys2/src/top.vhd', lang: 'vhdl' }], device: { part: 'xc3s250e' }, fileTree: ['basys2/src/top.vhd'] }, files: { 'basys2/src/top.vhd': 'entity top is end;\n' }, owner: 'Ana' });
  const session = await shareRoom({ url: 'silinx-host:', doc, user: { name: 'Ana' }, WebSocket: h.owner });
  const hk = await newHostKey();
  const at = await meetAsHost({ meeting: relayMeeting({ url: base, token: 'tok-mcp', WebSocket, RTC: null }), room: session.room, key: session.key, hostKey: hk.key, maxReceive: FOLLOWER_JOIN, attach: end => h.follower(end) });
  const link = followLink('https://pmnmalo.github.io/Silinx/', session.room, session.key, 'host', null, base, hk.pub);
  assert.match(link, /\.host\.[A-Za-z0-9_-]{86}&relay=http%3A%2F%2F127\.0\.0\.1%3A\d+$/);
  const r = await ok('follow_project', { link });
  assert.equal(r.data.owner, 'Ana');
  assert.equal((await ok('follow_project', { link, path: 'basys2/src/top.vhd' })).data.text, 'entity top is end;\n');
  doc.getMap('files').get('basys2/src/top.vhd').insert(0, '-- 2\n');
  for (let t = 0; t < 100 && (await call('follow_project', { link, path: 'basys2/src/top.vhd' })).data?.text !== '-- 2\nentity top is end;\n'; t++) await new Promise(x => setTimeout(x, 30));
  assert.equal((await ok('follow_project', { link, path: 'basys2/src/top.vhd' })).data.text, '-- 2\nentity top is end;\n');
  assert.deepEqual(session.peers().map(p => p.role), ['viewer']);
  await ok('follow_project', { link, stop: true });
  await fails('follow_project', { link: link.replace(/&relay=.*$/, `&relay=${encodeURIComponent('https://silinx-relay.ana.workers.dev')}`) }, 'link: https://silinx-relay.ana.workers.dev is neither a Silinx server on this computer nor a relay the user\'s settings name (relay.relays in config.json): the MCP server shares and follows through those only');
  await session.close();
  await at.leave();
});

test('#9937 share_project: a file moved while the project is read is shared, at its new place; one that cannot be read left out, said', async t => {
  await P.createProject({ name: 'moving' });
  for (const f of ['aa/one', 'src/two', 'zz/three']) await P.writeFile('moving', `${f}.vhd`, `-- ${f}\n`);
  const at = f => path.join(P.projectDir('moving'), f), open = fsp.open;
  let done = false;
  t.mock.method(fsp, 'open', (file, ...a) => { if (!done && String(file).endsWith(path.normalize('src/two.vhd'))) { done = true; fs.renameSync(at('zz/three.vhd'), at('aa/three.vhd')); } return open.call(fsp, file, ...a); });
  const share = async () => ok('share_project', { project: 'moving', name: 'Ana', server: base });
  const a = await share();
  assert.equal(a.data.warnings, undefined);
  assert.doesNotMatch(a.text, /WARNING/);
  const files = Object.keys((await ok('follow_project', { link: a.data.link })).data.files ?? {}), given = (await ok('follow_project', { link: a.data.link, path: 'aa/three.vhd' })).data.text;
  assert.equal(given, '-- zz/three\n', files.join(' '));
  await ok('follow_project', { link: a.data.link, stop: true });
  await ok('share_project', { project: 'moving', action: 'stop' });
  if (process.platform === 'win32' || process.getuid?.() === 0) return;   // (no file mode refuses this user)
  fs.chmodSync(at('src/two.vhd'), 0);
  try {
    const b = await share(), said = 'src/two.vhd: could not be read (EACCES): not shared';
    assert.deepEqual(b.data.warnings, [said]);
    assert.ok(b.text.endsWith(`\nWARNING: ${said}`), b.text);
    assert.deepEqual((await ok('share_project', { project: 'moving', action: 'status' })).data.warnings, [said]);
    await ok('share_project', { project: 'moving', action: 'stop' });
  } finally { fs.chmodSync(at('src/two.vhd'), 0o644); }
});
