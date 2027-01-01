// A shared project's wire (#4541: out of core/collab-client.js, so that the room's logic, core/collab-room.js, imports
// nothing but WebCrypto's modules and runs as it is in the Cloudflare relay, packages/silinx-relay-cloudflare/): the
// protocol's version, the WebSockets' subprotocol, the binary frames' kinds and the frames the room marks with a
// participant's client id. The protocol itself: core/collab-client.js.

export const PROTOCOL = 5;   // (2: an editor's signed edits, #3182; 3: a follower's awareness marked with its sender, #3360; 4: the owner's frame for one follower, #3529; 5: the editors the owner lists, each with a key of its own, #4745)
/** The version before (#4745): its participants still taken, its owner's rooms as they were (one key for every editor). */
export const OLDER_PROTOCOL = 4;
export const SUBPROTOCOL = 'silinx-collab';   // (the WebSockets', server/collab-relay.js's)
/** A room's id (128 bits, base64url). */
export const ROOM_RE = /^[A-Za-z0-9_-]{22}$/;
export const KIND = Object.freeze({ update: 1, awareness: 2, edit: 3, from: 4, to: 5, role: 6, activity: 7, enrol: 8, sig: 9 });

/** A follower's frame as the room forwards it (#3360): marked with the client id it joined with. */
export function fromFrame(client, frame) {
  const out = new Uint8Array(frame.length + 5);
  out[0] = KIND.from;
  new DataView(out.buffer).setUint32(1, client);
  out.set(frame, 5);
  return out;
}

/** The owner's frame for one follower (#3529): the room gives `frame` to the follower of that client id only. */
export function toFrame(client, frame) {
  const out = fromFrame(client, frame);
  out[0] = KIND.to;
  return out;
}

/** A frame the room marked: { client, frame } (null: not one); kind KIND.to: the owner's frame for one follower. */
export function senderOf(frame, kind = KIND.from) {
  if (frame[0] !== kind || frame.length < 6) return null;
  return { client: new DataView(frame.buffer, frame.byteOffset).getUint32(1), frame: frame.subarray(5) };
}

/** A room its owner no longer shares, as the room says it to a follower that joins (core/collab-room.js). */
export const NOT_SHARED = 'this shared project is no longer shared (its owner stopped sharing it)';
/** What a follower the owner dropped is told: it did not show the link's key in time (core/collab-join-proof.js). */
export const NOT_PROVEN = 'this follower did not show the shared project\'s key in time: open its link again';

/** What a relay says to a connection past what it lets start at once from one address (server/collab-relay.js, #4736, #6924), and a room to
 *  a follower that more joins came to than its rate lets (core/collab-room.js, #6933). */
export const BUSY = 'this relay has too many connections starting: try again';
export const JOINS_REFUSED = 'too many joins of this shared project at once: try again in a moment';
/** Whether a join was refused only for now: the relay asks to try again (#12213). */
export const askedAgain = message => message === BUSY || message === JOINS_REFUSED;
/** How long the try number `n` (from 0) after such an answer waits (ms): longer each time, and spread, so that a class's pages refused
 *  together do not all come back together. */
export const askedWait = (n, rand = Math.random) => Math.round(300 + rand() * Math.min(1000 * 2 ** n, 8000));

/** A relay's WebSocket address with the room it reaches (#4541: `?room=`, a follower's join and the owner's resume):
 *  the Cloudflare relay's Worker gives each room's sockets to that room's Durable Object; Silinx's relay reads the room
 *  from the first message, as before. Another address (a hosted room's, `silinx-host:`): as it is. */
export function roomUrl(url, room) {
  if (!/^wss?:/i.test(String(url))) return url;
  const u = new URL(url);
  u.searchParams.set('room', room);
  return u.href;
}
