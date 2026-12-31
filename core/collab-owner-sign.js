// The owner's frames signed with the owner's key, the one its links carry (`owner=`, #4745): every participant holds
// the link's key, which seals the frames, so a sealed frame alone does not say who sealed it; a participant who runs
// the relay could otherwise send its own frames as the owner's (the project, who is in, a role). The owner follows
// each of its frames with its signature (KIND.sig: the signature of the room and the sealed frame, sealed too, so that
// a follower of before, which ignores a kind it does not know, is not stopped by it); a follower whose link has the
// owner's key takes an owner's frame only once its signature, which comes next, is the owner's.
import { KIND } from './collab-wire.js';
import { seal, unseal } from './collab-crypto.js';
import { signFrame, verifyFrame, SIG } from './collab-sign.js';

/** Why a follower refuses the owner's frames. */
export const NOT_SIGNED = 'a frame of this shared project\'s owner came without its signature (an older Silinx\'s, or changed on the way): it is not taken';

/** The owner's frame and its signature's, sealed with the link's key `key`: [frame, signature]. */
export async function ownerSigned(ownerKey, key, room, frame) {
  const sig = (await signFrame(ownerKey, room, frame)).subarray(frame.length);
  return [frame, await seal(key, room, KIND.sig, sig)];
}

/** A follower's check of the owner's frames, each held till its signature arrives (the frames are opened in their
 *  order): take(frame) -> the frame to go on with, null while it waits for its signature or when the signature is not
 *  the owner's (refused(why) told, once a refusal); a signature that comes first on a connection, its frame sent before
 *  this follower was in the room, left (#9350: no frame is taken by it); `conn`: the connection it came by. A frame whose
 *  signature never came, the owner's connection lost between the two, is dropped, never taken, and only a second one in a row is refused (#12011). `verifier`: the owner's key (core/collab-sign.js verifierOf). */
export function ownerFrames({ key, room, verifier, refused = () => {} }) {
  let held = null, on = null, first = true, missed = false;   // (the frame waiting, and the connection it came by: one lost between them, forgotten)
  return {
    async take(frame, conn = null) {
      if (on !== conn) { held = null; on = conn; first = true; missed = false; }
      const starts = first;
      first = false;
      if (frame[0] !== KIND.sig) {
        if (held) { if (missed) refused(NOT_SIGNED); missed = true; }
        held = frame;
        return null;
      }
      if (starts) return null;
      const f = held;
      held = null;
      let sig = null;
      try { const m = await unseal(key, room, frame); if (m.kind === KIND.sig && m.bytes.length === SIG) sig = m.bytes; } catch { /* below */ }
      if (!f || !sig) { refused(NOT_SIGNED); return null; }
      const signed = new Uint8Array(f.length + SIG);
      signed.set(f);
      signed.set(sig, f.length);
      if (await verifyFrame(await verifier, room, signed)) { missed = false; return f; }
      refused(NOT_SIGNED);
      return null;
    },
  };
}
