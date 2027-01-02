// The roles of a room's participants as its owner changes them (core/collab-roles.js, out of core/collab-client.js's shareRoom), mounted
// alone: a viewer made an editor (its own key listed), an editor made a viewer (its key off the list, the editor link's key renewed), the
// editor link renewed (the editors away off the list; a request signed with the link of before taken from who was in the room then); a room of
// before, with one key for every editor; and what each refuses.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ownerRoles } from '../core/collab-roles.js';
import { newSigner, verifierOf } from '../core/collab-sign.js';
import { signEnrol, MAX_EDITORS } from '../core/collab-editors.js';

const ROOM = 'R'.repeat(22);
/** A room's state, its people (client -> { role, key }), and what is sent. */
async function room(people, { older = false, editors = true } = {}) {
  const said = [], map = new Map(), at = { signer: editors ? await newSigner() : null, verifier: null };
  if (at.signer) at.verifier = await verifierOf(at.signer.pub);
  const listed = new Map(people.filter(p => p.role === 'editor').map(p => [p.key, p.client]));
  const roles = ownerRoles({ doc: { getMap: () => map }, ownerKey: older ? null : { pub: 'owner' }, listed, publishList: async () => { said.push(['list', [...listed.keys()]]); },
    keyOfPeer: c => people.find(p => p.client === c)?.key ?? null, room: () => ROOM, peers: () => people, sendRole: async (client, msg) => { said.push([client, msg]); }, control: m => said.push(['relay', m]),
    signer: () => at.signer, setSigner: k => { at.signer = k; }, verifier: () => at.verifier, setVerifier: v => { at.verifier = v; } });
  return { roles, said, listed, at, map };
}
const PEOPLE = () => [{ client: 1, role: 'owner', key: null }, { client: 2, role: 'editor', key: 'k2' }, { client: 3, role: 'editor', key: 'k3' }, { client: 4, role: 'follower', key: 'k4' }, { client: 5, role: 'follower', key: null }];

test('a viewer made an editor: its own key listed, then told; one with no key, or past the most, refused', async () => {
  const r = await room(PEOPLE());
  await r.roles.promote(4);
  assert.deepEqual(r.said, [['list', ['k2', 'k3', 'k4']], [4, { role: 'editor' }]]);
  await assert.rejects(r.roles.promote(5), { message: 'this participant\'s Silinx cannot edit: it should load the page again' });
  await assert.rejects(r.roles.promote(9), { message: 'no such participant' });
  await assert.rejects(r.roles.promote(1), { message: 'no such participant' }, 'the owner');
  const full = await room([...Array.from({ length: MAX_EDITORS }, (_, i) => ({ client: 10 + i, role: 'editor', key: `e${i}` })), { client: 4, role: 'follower', key: 'k4' }]);
  await assert.rejects(full.roles.promote(4), { message: `this shared project has ${MAX_EDITORS} editors already` });
  assert.deepEqual(full.said, []);
});

test('an editor made a viewer: its key off the list, the editor link\'s renewed, the others told nothing', async () => {
  const r = await room(PEOPLE()), was = r.at.signer.text, text = await r.roles.demote(2);
  assert.deepEqual(r.said, [['list', ['k3']], [2, { role: 'viewer' }]]);
  assert.ok(text !== was && text === r.at.signer.text);
});

test('the editor link renewed: the editors away off the list; a request signed with the link of before taken from who was in the room then only', async () => {
  const r = await room(PEOPLE()), before = r.at.signer;
  r.listed.set('away', null);
  const { editKey, removed } = await r.roles.renew();
  assert.deepEqual([removed, editKey === r.at.signer.text, editKey === before.text], [1, true, false]);
  assert.deepEqual(r.said, [['list', ['k2', 'k3']]]);
  const req = await signEnrol(before.key, ROOM, (await newSigner()).pub);
  assert.deepEqual([await r.roles.invitedBefore(req, 4), await r.roles.invitedBefore(req, 7), await r.roles.invitedBefore(req, 1)], [true, false, false]);
  for (let i = 0; i < 4; i++) await r.roles.renew();
  assert.equal(await r.roles.invitedBefore(req, 4), false, 'the last four links only');
});

test('a room with one key for every editor (an older share): the key given, or renewed for the others; a room with no editors refuses', async () => {
  const r = await room(PEOPLE(), { older: true }), was = r.at.signer.text;
  await r.roles.promote(4);
  assert.deepEqual(r.said.splice(0), [[4, { role: 'editor', sign: was }]]);
  const text = await r.roles.demote(2);
  assert.deepEqual(r.said, [['relay', { type: 'rekey', editors: r.at.signer.pub }], [2, { role: 'viewer' }], [3, { role: 'editor', sign: text }]]);
  assert.equal(r.map.get('editors'), r.at.signer.pub);
  await assert.rejects(r.roles.renew(), { message: 'this share was started by an older Silinx: stop sharing and share it again to renew its editor link' });
  const none = await room(PEOPLE(), { editors: false });
  for (const f of ['promote', 'demote', 'renew']) await assert.rejects(none.roles[f](2), { message: 'this project is shared with no editors' });
});
