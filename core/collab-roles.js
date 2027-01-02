// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The roles of a room's participants, as its owner changes them (out of core/collab-client.js's shareRoom, #12224): a viewer made an
// editor, an editor made a viewer, the editor link renewed, and the editor links' keys of before.
//   ownerRoles(ctx) -> { promote(client), demote(client), renew(), invitedBefore(req, client) }
// ctx: doc, ownerKey, listed (the editors' keys: public key -> client id), publishList(), keyOfPeer(client), room(), peers(), sendRole(client,
// msg), control(msg); and the editor link's key, which a change renews: signer(), setSigner(k), verifier(), setVerifier(v).
import { newSigner, verifierOf } from './collab-sign.js';
import { checkEnrol, MAX_EDITORS } from './collab-editors.js';

export function ownerRoles({ doc, ownerKey, listed, publishList, keyOfPeer, room, peers, sendRole, control, signer, setSigner, verifier, setVerifier }) {
  // (#5115: the editor link's keys before its renewals, each with the participants in the room then: their requests to be
  // listed signed with it, one handled after the renewal, or sent again at a rejoin, still taken; the last few)
  const before = [];
  const invitedBefore = async (req, client) => {
    for (const b of before) if (b.clients.has(client) && await checkEnrol(b.verifier, room(), req)) return true;
    return false;
  };
  // a participant's role changed (#3997): the editors' key given to one viewer (promote); or the room's signing key
  // renewed (demote): the document's and the room's public key the new one, every other editor given it, the one
  // demoted told it is a viewer (its key, the old one, no longer the room's: the old editors' link then only views);
  // #4745, a room whose owner lists its editors: the viewer's own key listed (promote), or the editor's out of the list
  // and the editor link's key renewed, the other editors told nothing (demote)
  const known = client => peers().find(x => x.client === client && x.role !== 'owner');
  const roles = {
    promote: async client => {
      if (!signer()) throw new Error('this project is shared with no editors');
      if (!known(client)) throw new Error('no such participant');
      if (!ownerKey) return sendRole(client, { role: 'editor', sign: signer().text });
      // (#4745: its own key listed, the one its awareness gives; no key sent to it)
      const k = keyOfPeer(client);
      if (!k) throw new Error('this participant\'s Silinx cannot edit: it should load the page again');
      if (!listed.has(k) && listed.size >= MAX_EDITORS) throw new Error(`this shared project has ${MAX_EDITORS} editors already`);
      listed.set(k, client);
      await publishList();
      await sendRole(client, { role: 'editor' });
    },
    demote: async client => {
      if (!signer()) throw new Error('this project is shared with no editors');
      if (!known(client)) throw new Error('no such participant');
      const others = peers().filter(x => x.role === 'editor' && x.client !== client).map(x => x.client);
      setSigner(await newSigner());
      setVerifier(await verifierOf(signer().pub));
      if (ownerKey) {
        // (#4745: its key out of the list, and the editor link's renewed, so that the old one lists no one again; the
        // other editors keep their own keys, told nothing)
        const k = keyOfPeer(client);
        for (const [pub, c] of listed) if (pub === k || c === client) listed.delete(pub);
        await publishList();
        await sendRole(client, { role: 'viewer' });
        return signer().text;
      }
      doc.getMap('meta').set('editors', signer().pub); control({ type: 'rekey', editors: signer().pub });
      await sendRole(client, { role: 'viewer' });
      for (const c of others) await sendRole(c, { role: 'editor', sign: signer().text });
      return signer().text;
    },
  };
  // (#4745: the editor link renewed, the editors not in the room now out of the list: copies of the old link, and the
  // editors away, edit no more; those in it keep their keys. Returns the editor link's new key and how many were out.)
  const renew = async () => {
    if (!signer()) throw new Error('this project is shared with no editors');
    if (!ownerKey) throw new Error('this share was started by an older Silinx: stop sharing and share it again to renew its editor link');
    const here = new Set(peers().map(x => keyOfPeer(x.client)).filter(Boolean));
    let out = 0;
    for (const pub of [...listed.keys()]) if (!here.has(pub)) { listed.delete(pub); out++; }
    before.push({ verifier: verifier(), clients: new Set(peers().filter(x => x.role !== 'owner').map(x => x.client)) });
    if (before.length > 4) before.shift();
    setSigner(await newSigner());
    setVerifier(await verifierOf(signer().pub));
    await publishList();
    return { editKey: signer().text, removed: out };
  };
  return { ...roles, renew, invitedBefore };
}
