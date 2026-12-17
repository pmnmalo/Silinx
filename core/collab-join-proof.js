// A follower's join answered only once it proves it holds the link's key (the shared project's id alone, which a relay
// or a link's first part gives, would otherwise make the owner send the whole project at every join, #6933's pacing
// aside). At a join the owner sends that follower a one-time challenge sealed with the link's key (KIND.role, for it
// only); the follower puts it in its presence (its awareness's `proof`), which it seals with the same key; the owner
// answers the join (the whole document) when that presence, from that client, carries that challenge. A follower that
// does not within PROOF_WAIT is dropped: the room told to close its connection (`{ type: 'drop', client }`), so that
// joins with no key fill no follower's place.
import { b64url } from './collab-sign.js';

/** How long a follower has to prove it holds the link's key (ms). */
export const PROOF_WAIT = 15_000;

/** The owner's joins waiting for their proof: join(client, c) sends the challenge; seen(client, proof) answers it when the
 *  proof is that client's challenge (true); leave(client), stop(). challenge(c, client, nonce), admit(c, client),
 *  drop(c, client) do the sending. */
export function joinProofs({ challenge, admit, drop, wait = PROOF_WAIT }) {
  const pending = new Map();   // client -> { nonce, c, timer }
  const clear = client => { const p = pending.get(client); if (p) { clearTimeout(p.timer); pending.delete(client); } };
  return {
    join(client, c) {
      clear(client);
      const nonce = b64url(crypto.getRandomValues(new Uint8Array(16)));
      const timer = setTimeout(() => { if (pending.get(client)?.nonce === nonce) { pending.delete(client); drop(c, client); } }, wait);
      timer.unref?.();
      pending.set(client, { nonce, c, timer });
      return challenge(c, client, nonce);
    },
    seen(client, proof) {
      const p = pending.get(client);
      if (!p || typeof proof !== 'string' || proof !== p.nonce) return false;
      clear(client);
      admit(p.c, client);
      return true;
    },
    waiting: client => pending.has(client),
    leave: clear,
    stop() { for (const client of [...pending.keys()]) clear(client); },
  };
}

/** The challenge of an owner's word to this follower (null: not one). */
export const challengeOf = msg => (msg && msg.type === 'challenge' && typeof msg.nonce === 'string' && /^[\w-]{16,64}$/.test(msg.nonce) ? msg.nonce : null);
