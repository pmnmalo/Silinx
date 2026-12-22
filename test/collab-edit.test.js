// Shared projects, phase 2 (#3182): an editor, whose link signs its changes (core/collab-sign.js), on the relay of
// Silinx's own server and on a room the owner's page hosts (core/collab-loop.js): an editor's change of a text file
// (core/collab-doc.js editFile, in parts) reaches the owner and the followers, the same text everywhere; a follower's
// edit, or one signed with another room's key, refused and applied nowhere; the signature itself (a frame or its room
// changed: not the room's); the files an editor may change.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import * as Y from 'yjs';
import { scratchEnv } from './server-helpers.js';
import { closable } from './server-close.js';
import { newSigner, signerOf, verifierOf, signFrame, verifyFrame, pubOf, SIGN_RE, PUB_RE } from '../core/collab-sign.js';
import { newKey, seal } from '../core/collab-crypto.js';
import { shareRoom, followRoom, KIND, NOT_INVITED } from '../core/collab-client.js';
import { projectDoc, publishProject, editFile, editablePath, docFile, FILE_MAX, gateEdit } from '../core/collab-doc.js';
import { isTrusted, markEditedByEditor, untrustedMessage, untrustedNotice } from '../core/trust.js';
import { relayUrl, followLink, parseFollowLink } from '../core/collab-link.js';
import { hostedRooms, socketPair } from '../core/collab-loop.js';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, what, ms = 4000) => { const t0 = Date.now(); for (;;) { const v = fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error(`timed out: ${what}`); await sleep(10); } };
const PROJECT = { name: 'traffic', top: 'top', files: [{ path: 'src/top.vhd', lang: 'vhdl' }], device: { part: 'xc3s250e' } };
const FILES = { 'src/top.vhd': 'entity top is end;\n', 'src/top.ucf': 'NET "clk" LOC = "B8";\n', 'src/top.fsm.json': '{"states":[]}\n' };
const owned = () => { const doc = projectDoc(); publishProject(doc, { project: { ...PROJECT, fileTree: Object.keys(FILES) }, files: FILES, owner: 'Ana' }); return doc; };

let tmp, srv, base, closeSrv;
const live = [];
const keep = p => { live.push(p); return p; };
before(async () => {
  tmp = await scratchEnv('silinx-collab-edit-');
  const { createApp } = await import('../server/server.js');
  const app = await createApp({ host: '127.0.0.1', token: 'the-token' });
  srv = app.listen(0, '127.0.0.1');
  closeSrv = closable(srv);
  await new Promise(r => srv.once('listening', r));
  base = `http://127.0.0.1:${srv.address().port}/`;
});
after(async () => {
  for (const p of live) await p.close().catch(() => {});
  await closeSrv();
  const fs = await import('node:fs'); fs.rmSync(tmp, { recursive: true, force: true });
});

test('the signature: a signed frame checks with its room\'s key only; a frame, a room or a signature changed does not', async () => {
  const s = await newSigner();
  assert.match(s.text, SIGN_RE);
  assert.match(s.pub, PUB_RE);
  assert.equal(pubOf(s.text), s.pub);
  assert.equal(pubOf('short'), null);
  const v = await verifierOf(s.pub);
  const { key } = await newKey();
  const frame = await seal(key, 'R'.repeat(22), KIND.edit, Uint8Array.from([1, 2, 3]));
  const signed = await signFrame(await signerOf(s.text), 'R'.repeat(22), frame);
  assert.equal(signed.length, frame.length + 64);
  assert.deepEqual(await verifyFrame(v, 'R'.repeat(22), signed), frame);
  assert.equal(await verifyFrame(v, 'S'.repeat(22), signed), null, 'another room');
  const bad = signed.slice(); bad[5] ^= 1;
  assert.equal(await verifyFrame(v, 'R'.repeat(22), bad), null, 'the frame changed');
  const badSig = signed.slice(); badSig[badSig.length - 1] ^= 1;
  assert.equal(await verifyFrame(v, 'R'.repeat(22), badSig), null, 'the signature changed');
  assert.equal(await verifyFrame(await verifierOf((await newSigner()).pub), 'R'.repeat(22), signed), null, 'another room\'s key');
  assert.equal(await verifyFrame(v, 'R'.repeat(22), new Uint8Array(10)), null, 'too short');
  await assert.rejects(signerOf('x'.repeat(10)), /the editor link's key is not valid/);
  await assert.rejects(verifierOf('A'.repeat(86)), /the room's editors' key is not valid/);
});

test('an editor\'s link: the signing key after the room\'s key, through a relay or the owner\'s page; a link broken refused', async () => {
  const s = await newSigner(), room = 'R'.repeat(22), key = 'K'.repeat(43);
  for (const via of ['relay', 'host']) {
    const l = followLink('https://silinx.example.org/', room, key, via, s.text);
    assert.equal(l, `https://silinx.example.org/#edit=${room}.${key}.${s.text}${via === 'host' ? '.host' : ''}`);
    assert.deepEqual(parseFollowLink(l), { base: 'https://silinx.example.org/', room, key, via, sign: s.text });
  }
  for (const bad of [`#edit=${room}.${key}`, `#edit=${room}.${key}.host`, `#follow=${room}.${key}.${s.text}`, `#edit=${room}.${key}.${s.text.slice(1)}`]) assert.throws(() => parseFollowLink(bad), /the link to follow is broken/, bad);
  assert.throws(() => followLink('http://x/', room, key, 'relay', 'short'), /not an editor's key/);
});

test('#3355 gateEdit: an editor\'s text through the import gate (its text, or the gate\'s reason); markEditedByEditor: untrusted, changed by an editor, its messages; one untrusted already kept', () => {
  assert.equal(gateEdit('src/top.vhd', FILES['src/top.vhd']), FILES['src/top.vhd']);
  assert.equal(gateEdit('notes.md', '﻿notes\n'), 'notes\n', 'the byte order mark left out, as an import does');
  const reason = (p, t) => { try { gateEdit(p, t); } catch (e) { assert.equal(e.gate, true); return e.reason; } return null; };
  assert.equal(reason('src/top.vhd', 'entity\0top'), 'binary content (a NUL byte) in a text file');
  assert.equal(reason('src/top.vhd', '<html><script>x</script></html>'), 'a web page (HTML), not the file its name says');
  assert.equal(reason('src/top.vhd', `-- ${'x'.repeat(1 << 20)}\n`), 'line longer than 1 MB');
  assert.equal(reason('src/top.vhd', `${'('.repeat(300)}${')'.repeat(300)}\n`), 'nesting deeper than 256 brackets');
  assert.equal(reason('src/../top.vhd', 'x'), "path leaves the project ('..')");
  assert.equal(reason('src//top.vhd', 'x'), 'not a file of the project');
  const pj = { name: 'p', top: 'top' };
  assert.deepEqual(markEditedByEditor(pj), { name: 'p', top: 'top', trusted: false, madeBy: 'editor' });
  assert.deepEqual(pj, { name: 'p', top: 'top' }, 'the description given unchanged');
  for (const u of [{ trusted: false }, { trusted: false, madeBy: 'mcp' }]) assert.equal(markEditedByEditor(u), u);
  assert.equal(isTrusted(markEditedByEditor(pj)), false);
  assert.equal(untrustedMessage('p', 'AMD Vivado', { madeBy: 'editor' }), "project 'p' was changed by an editor of its shared link: AMD Vivado runs only once you trust it (Trust Project, in the console when the project opens)");
  assert.equal(untrustedNotice('p', { madeBy: 'editor' }), 'Project "p" was changed by an editor of its shared link: it is edited, checked, simulated and implemented with the Silinx toolchain; AMD Vivado, Intel Quartus Prime and programming a board or a PROM run only once you trust it.');
});

test('editFile: an editable file\'s text, in parts (no pair of surrogates split); a drawing, a new file, too large: refused', () => {
  const doc = owned();
  assert.equal(editablePath('src/top.vhd') && editablePath('src/top.ucf') && editablePath('notes.md'), true);
  assert.equal(editablePath('src/top.fsm.json') || editablePath('silinx.json') || editablePath('build/top.v') || editablePath('../x.vhd'), false);
  const updates = [];
  doc.on('update', u => updates.push(u.length));
  const text = `-- ${'😀a'.repeat(5000)}\n${FILES['src/top.vhd']}`;
  assert.equal(editFile(doc, 'src/top.vhd', text, { part: 1000 }), true);
  assert.equal(docFile(doc, 'src/top.vhd'), text);
  assert.ok(updates.length >= 15 && Math.max(...updates) < 8000, `${updates.length} updates, ${Math.max(...updates)} bytes at most`);
  assert.equal(editFile(doc, 'src/top.vhd', text), false, 'the same text: nothing');
  // (a change in the middle: what differs only)
  updates.length = 0;
  editFile(doc, 'src/top.vhd', text.replace('entity top', 'entity top2'));
  assert.equal(docFile(doc, 'src/top.vhd'), text.replace('entity top', 'entity top2'));
  assert.ok(updates.length <= 2 && Math.max(...updates) < 200);
  assert.throws(() => editFile(doc, 'src/top.fsm.json', '{}'), /src\/top\.fsm\.json: not a text file of the project that an editor can change/);
  assert.throws(() => editFile(doc, 'src/new.vhd', 'x'), /src\/new\.vhd: not a text file of the project that an editor can change/);
  assert.throws(() => editFile(doc, 'src/top.vhd', 'x'.repeat(FILE_MAX + 1)), /too large to share \(1 MB at most\)/);
});

// an owner with editors, an editor, a follower and a pretender (a follower's link, edits forged), on a transport
async function scene(open, join) {
  const doc = owned();
  const owner = keep(await open({ doc, user: { name: 'Ana' }, editors: true }));
  assert.match(owner.editKey, SIGN_RE);
  const errors = { ed: [], fol: [], pre: [] };
  const on = k => e => { if (e.type === 'error') errors[k].push(e.message); };
  const ed = keep(await join({ room: owner.room, key: owner.key, owner: owner.ownerKey, sign: owner.editKey, user: { name: 'Rui' }, onEvent: on('ed') }));
  const fol = keep(await join({ room: owner.room, key: owner.key, owner: owner.ownerKey, user: { name: 'Eva' }, onEvent: on('fol') }));
  // (a pretender: the room's key, and the editor key of another room)
  const pre = keep(await join({ room: owner.room, key: owner.key, owner: owner.ownerKey, sign: (await newSigner()).text, user: { name: 'Bo' }, onEvent: on('pre') }));
  await Promise.all([ed.ready, fol.ready, pre.ready]);
  assert.equal(ed.editor, true);
  assert.equal(fol.editor, false);
  return { doc, owner, ed, fol, pre, errors };
}
async function edits(t) {
  const { doc, owner, ed, fol, pre, errors } = t;
  // the editor's change: at the owner's and the follower's, the same text
  editFile(ed.doc, 'src/top.vhd', 'entity top is\nend entity;\n');
  await until(() => docFile(doc, 'src/top.vhd') === 'entity top is\nend entity;\n', 'the edit at the owner\'s');
  await until(() => docFile(fol.doc, 'src/top.vhd') === 'entity top is\nend entity;\n', 'the edit at the follower\'s');
  // the owner's change after it: at the editor's
  editFile(doc, 'src/top.ucf', 'NET "clk" LOC = "C8";\n');
  await until(() => docFile(ed.doc, 'src/top.ucf') === 'NET "clk" LOC = "C8";\n', 'the owner\'s change at the editor\'s');
  // a large change, in parts: every part through (no frame past a follower's maximum)
  const big = `${'-- a line of a large file\n'.repeat(8000)}entity top is\nend entity;\n`;
  editFile(ed.doc, 'src/top.vhd', big);
  await until(() => docFile(fol.doc, 'src/top.vhd') === big && docFile(doc, 'src/top.vhd') === big, 'the large edit at the follower\'s and the owner\'s', 8000);
  assert.equal(ed.closed(), false);
  // the presence: the editor as an editor
  await until(() => owner.peers().length === 3 && owner.peers().find(p => p.name === 'Bo').role === 'viewer', 'all in');
  assert.deepEqual(owner.peers().map(p => [p.name, p.role]), [['Bo', 'viewer'], ['Eva', 'viewer'], ['Rui', 'editor']]);   // (as they say; a follower a viewer, #3997; #4745: Bo's link not the room's, told so, a viewer)
  // a follower's own update (its link reads only): refused, applied nowhere
  const forged = new Y.Doc();
  Y.applyUpdate(forged, Y.encodeStateAsUpdate(fol.doc));
  const sv = Y.encodeStateVector(forged);
  forged.getMap('files').get('src/top.vhd').insert(0, '-- hacked\n');
  const u = Y.encodeStateAsUpdate(forged, sv);
  await fol.send(KIND.update, u);
  await until(() => errors.fol.length === 1, 'the update refused');
  assert.deepEqual(errors.fol, ['read only: a follower cannot change the shared project']);
  // an edit not signed, and one signed with another room's key: refused by the room, applied nowhere
  await fol.send(KIND.edit, u);
  await until(() => errors.fol.length === 2, 'the unsigned edit refused');
  // (#4745: the pretender's request to be listed refused, said; its changes never sent)
  editFile(pre.doc, 'src/top.vhd', '-- hacked\n');
  await until(() => errors.pre.length, 'the pretender told');
  const NOT = 'read only: this link cannot change the shared project (not an editor\'s)';
  assert.deepEqual([errors.fol[1], ...errors.pre], [NOT, NOT_INVITED]);
  assert.equal(pre.editor, false);
  await sleep(50);
  for (const [who, d] of [['owner', doc], ['editor', ed.doc], ['follower', fol.doc]]) assert.ok(docFile(d, 'src/top.vhd') === big, `never applied (${who}'s: ${JSON.stringify(docFile(d, 'src/top.vhd').slice(0, 30))}, ${docFile(d, 'src/top.vhd').length} for ${big.length})`);
  assert.deepEqual(errors.ed, []);
  await owner.close();
  await until(() => ed.closed() && fol.closed(), 'the room ended');
}

test('an editor on the server\'s relay: its changes reach everyone, the same text; a follower\'s and a pretender\'s refused', async () => {
  const t = await scene(
    o => shareRoom({ url: relayUrl(base, 'share'), token: 'the-token', ...o }),
    o => followRoom({ url: relayUrl(base, 'follow'), ...o }));
  await edits(t);
});

test('an editor in a room the owner\'s page hosts: the same', async () => {
  const h = hostedRooms();
  const t = await scene(
    o => shareRoom({ url: 'silinx-host:', WebSocket: h.owner, ...o }),
    o => followRoom({ url: 'silinx-host:', WebSocket: function S() { const { client, room } = socketPair(); h.follower(room); return client; }, ...o }));
  await edits(t);
});

// #3997: a participant's role changed by the owner: a viewer promoted (#4745: its own key listed, no key sent to it: its
// edits then reach everyone); an editor demoted (#4745: its key out of the list, the editor link's key renewed: the
// demoted one a viewer again, its edits refused by the room and by every participant; the other editors keep their own
// keys, told nothing, their edits through; the old editor link lists no one again, said); the owner's editKey the new
// one; a share with no editors refuses both
async function roles(open, join) {
  const doc = owned();
  const owner = keep(await open({ doc, user: { name: 'Ana' }, editors: true }));
  const events = { eva: [], rui: [], bo: [] };
  const on = k => e => { if (e.type === 'role' || e.type === 'error') events[k].push(e.type === 'role' ? `${e.role}${e.renewed ? ' (renewed)' : ''}` : e.message); };
  const old = owner.editKey;
  const eva = keep(await join({ room: owner.room, key: owner.key, owner: owner.ownerKey, user: { name: 'Eva' }, onEvent: on('eva') }));
  const rui = keep(await join({ room: owner.room, key: owner.key, owner: owner.ownerKey, sign: old, user: { name: 'Rui' }, onEvent: on('rui') }));
  const bo = keep(await join({ room: owner.room, key: owner.key, owner: owner.ownerKey, sign: old, user: { name: 'Bo' }, onEvent: on('bo') }));
  await Promise.all([eva.ready, rui.ready, bo.ready]);
  await until(() => owner.peers().length === 3 && rui.listed && bo.listed, 'all in, the editors listed');
  const client = n => owner.peers().find(p => p.name === n).client;
  // promoted: Eva an editor, her own key listed, her edit at everyone's
  await owner.promote(client('Eva'));
  await until(() => eva.editor && eva.listed, 'Eva an editor');
  assert.deepEqual(events.eva, ['editor']);
  assert.equal(eva.sign(), null, 'no key sent to her');
  await until(() => owner.peers().find(p => p.name === 'Eva').role === 'editor', 'Eva an editor at the owner\'s');
  editFile(eva.doc, 'src/top.vhd', 'entity top is -- Eva\nend;\n');
  for (const d of [doc, rui.doc, bo.doc]) await until(() => docFile(d, 'src/top.vhd') === 'entity top is -- Eva\nend;\n', 'Eva\'s edit');
  // demoted: Rui a viewer, the editor link's key renewed; Eva and Bo told nothing, their keys the same
  const renewed = await owner.demote(client('Rui'));
  assert.match(renewed, SIGN_RE);
  assert.notEqual(renewed, old);
  assert.equal(owner.editKey, renewed);
  await until(() => !rui.editor, 'Rui a viewer');
  assert.deepEqual([events.rui, events.eva, events.bo], [['viewer'], ['editor'], []]);
  await until(() => owner.peers().find(p => p.name === 'Rui').role === 'viewer', 'Rui a viewer at the owner\'s');
  assert.equal(bo.sign(), old);
  // Bo's edit, with his own key, as before: through
  editFile(bo.doc, 'src/top.ucf', 'NET "clk" LOC = "C8"; -- Bo\n');
  for (const d of [doc, rui.doc, eva.doc]) await until(() => docFile(d, 'src/top.ucf') === 'NET "clk" LOC = "C8"; -- Bo\n', 'Bo\'s edit');
  // the old editor link (a new page with it): listed no more, said; its changes sent nowhere
  const errs = [];
  const stale = keep(await join({ room: owner.room, key: owner.key, owner: owner.ownerKey, sign: old, user: { name: 'Old' }, onEvent: e => { if (e.type === 'error') errs.push(e.message); } }));
  await stale.ready;
  editFile(stale.doc, 'src/top.vhd', '-- the old link\n');
  await until(() => errs.length, 'the old link refused');
  assert.deepEqual(errs, [NOT_INVITED]);
  // the new one: listed
  const fresh = keep(await join({ room: owner.room, key: owner.key, owner: owner.ownerKey, sign: renewed, user: { name: 'New' } }));
  await until(() => fresh.listed, 'the new link\'s editor listed');
  await sleep(50);
  for (const d of [doc, rui.doc, eva.doc, bo.doc]) assert.equal(docFile(d, 'src/top.vhd'), 'entity top is -- Eva\nend;\n');
  // Rui, a viewer: nothing of his sent
  editFile(rui.doc, 'src/top.vhd', '-- Rui, a viewer now\n');
  await sleep(100);
  assert.equal(docFile(doc, 'src/top.vhd'), 'entity top is -- Eva\nend;\n');
  // refused: the owner itself, a client not in the room
  await assert.rejects(owner.promote(424242), /no such participant/);
  await assert.rejects(owner.demote(doc.clientID), /no such participant/);
  await owner.close();
  // a share with no editors: neither
  const plain = keep(await open({ doc: owned(), user: { name: 'Ana' } }));
  await assert.rejects(plain.promote(1), /this project is shared with no editors/);
  await assert.rejects(plain.demote(1), /this project is shared with no editors/);
  await plain.close();
}

test('#3997 roles on the server\'s relay: a viewer promoted, an editor demoted (the key renewed, the old refused)', async () => {
  await roles(
    o => shareRoom({ url: relayUrl(base, 'share'), token: 'the-token', ...o }),
    o => followRoom({ url: relayUrl(base, 'follow'), ...o }));
});

test('#3997 roles in a room the owner\'s page hosts: the same', async () => {
  const h = hostedRooms();
  await roles(
    o => shareRoom({ url: 'silinx-host:', WebSocket: h.owner, ...o }),
    o => followRoom({ url: 'silinx-host:', WebSocket: function S() { const { client, room } = socketPair(); h.follower(room); return client; }, ...o }));
});

test('#3527 regression: an editor\'s change of another part than the files, the drawings and the description, or past the total a follower takes: refused at the owner\'s, said, applied nowhere', async () => {
  const doc = owned();
  const errors = [];
  const owner = keep(await shareRoom({ url: relayUrl(base, 'share'), token: 'the-token', doc, user: { name: 'Ana' }, editors: true, limits: { total: 8192 }, onEvent: e => { if (e.type === 'error') errors.push(e.message); } }));
  const editor = async () => { const e = keep(await followRoom({ url: relayUrl(base, 'follow'), room: owner.room, key: owner.key, owner: owner.ownerKey, sign: owner.editKey, user: { name: 'Rui' } })); await e.ready; await until(() => e.listed, 'listed (#4745)'); return e; };
  // (a follower whose limit is the owner's: what the owner refuses, it refuses too)
  const fol = keep(await followRoom({ url: relayUrl(base, 'follow'), room: owner.room, key: owner.key, owner: owner.ownerKey, user: { name: 'Eva' }, limits: { files: 5000, total: 8192 } }));
  await fol.ready;
  const REFUSED = 'an editor\'s change was refused: ';
  // (a root of its own, the meta: refused; what the editor inserts after it, built on a refused change, refused too;
  // after a deletion refused, which takes no place of its own, applied; the project's settings an editor's since #4418,
  // core/collab-files.js taking them at the owner's)
  const steps = [
    [d => d.getMap('evil').set('k', 'x'.repeat(100)), 'it changes a part of the document that an editor does not ("evil")'],
    [d => d.getMap('meta').set('owner', 'Eve'), 'it changes a part of the document that an editor does not ("meta")'],
    [d => d.getMap('meta').delete('version'), 'it changes a part of the document that an editor does not ("meta")', false],
  ];
  for (const [change, why, after = true] of steps) {
    const ed = await editor();
    errors.length = 0;
    change(ed.doc);
    editFile(ed.doc, 'src/top.ucf', '-- after it\n');
    if (after) await until(() => errors.length === 2, why);
    else await until(() => docFile(fol.doc, 'src/top.ucf') === '-- after it\n', 'the change after it');
    assert.deepEqual(errors, [REFUSED + why, ...(after ? [`${REFUSED}it builds on changes the owner does not have`] : [])]);
    await ed.close();
  }
  // (a text past the total: its insertion refused; one within it applied)
  errors.length = 0;
  const ed = await editor();
  editFile(ed.doc, 'src/top.vhd', `-- ${'x'.repeat(9000)}\n`);
  // (in two parts of 8192 characters at most: the first past the total, the second built on it)
  await until(() => errors.length === 2, 'the large one refused');
  assert.match(errors[0], /^an editor's change was refused: the shared project is larger than a follower takes \(\d+ KB, at most 8 KB\)$/);
  assert.equal(errors[1], `${REFUSED}it builds on changes the owner does not have`);
  await ed.close();
  errors.length = 0;
  const ed2 = await editor();
  editFile(ed2.doc, 'src/top.ucf', 'NET "clk" LOC = "C8";\n');
  await until(() => docFile(fol.doc, 'src/top.ucf') === 'NET "clk" LOC = "C8";\n' && docFile(doc, 'src/top.ucf') === 'NET "clk" LOC = "C8";\n', 'the small edit at the owner\'s and the follower\'s');
  assert.deepEqual(errors, []);
  // (applied nowhere: the owner's and the follower's documents as they were)
  for (const d of [doc, fol.doc]) {
    assert.deepEqual([...d.share.keys()].sort(), ['drawings', 'files', 'meta', 'project']);
    assert.deepEqual([d.getMap('meta').get('owner'), d.getMap('meta').get('version'), JSON.parse(d.getMap('project').get('json')).name], ['Ana', 1, 'traffic']);
    // (the large change whole: what it deletes is in the update of what it inserts, #9374)
    assert.equal(docFile(d, 'src/top.vhd'), 'entity top is end;\n');
  }
  assert.equal(fol.closed(), false);
  await owner.close();
});
