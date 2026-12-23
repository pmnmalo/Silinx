// A shared project's activity sent as what was added to it (#10139): a running process's console goes to the followers
// every second, so on its channel (`runs`) the owner sends the lines added since the last value, and the summary when it
// changed, not the whole value again. A follower keeps the whole value (its readers see nothing of this) and adds to it.
// - The frames (core/collab-activity.js): a whole value, { ch, v, n }, or what was added to the one before, { ch, add, n };
//   n goes up by one at each, from a random number, so that another session's of the owner is never taken as the next.
// - Whole values: the first, one that is not the last with more (another run, core/collab-runs.js runsAdded), every join's
//   answer (a follower that joins or comes back), and all of them while a follower of an earlier Silinx is in: it does not
//   say `adds` in its presence, takes a whole value as before (its n unread) and takes a frame with no `v` as none.
// - A follower adds only to the value just before (its n, and the place its lines end). A frame missing: nothing more is
//   added, what it shows stays as it was, and it asks for the whole one (`behind`, the time it asks, in its presence), which the
//   owner answers as a join, paced (core/collab-joins.js). Its connection made again, or the owner's: it waits, unasked,
//   for the whole one that comes with it.
import { activityBytes, activityOf } from './collab-activity.js';
import { runsAdded, runsWith } from './collab-runs.js';

const CHANNELS = { runs: { added: runsAdded, joined: runsWith } };
const known = ch => Object.hasOwn(CHANNELS, ch);
/** Asked for again when no whole value came in this time (ms). */
export const ASK_AGAIN = 10_000;
const randomStart = () => crypto.getRandomValues(new Uint32Array(1))[0];

/** The owner's side, over its store (activityStore): publish(ch, value, whole) -> the frame's bytes for every follower
 *  (whole: never what was added), null: unchanged, or past the channels' number; throws as activityBytes does.
 *  whole(ch) -> the bytes of its value now, for one that joins. */
export function activityOut(store, { start = randomStart() } = {}) {
  const sent = new Map();   // channel -> its last value's n
  return {
    publish(ch, value, whole = false) {
      const bytes = activityBytes(ch, value, known(ch) ? { n: Number.MAX_SAFE_INTEGER } : {}), before = sent.has(ch) ? store.get(ch) : null;
      if (!store.set(ch, value)) return null;
      if (!known(ch)) return bytes;
      const n = (sent.get(ch) ?? start) + 1, add = before && !whole ? CHANNELS[ch].added(before, value) : null;
      sent.set(ch, n);
      return add ? activityBytes(ch, add, { n, added: true }) : activityBytes(ch, value, { n });
    },
    whole: ch => activityBytes(ch, store.get(ch), sent.has(ch) ? { n: sent.get(ch) } : {}),
  };
}

/** A follower's side, over its store: take(bytes) -> the channel whose value changed (null: none); reset(), its
 *  connection or the owner's lost: whole values come again; get(ch), its
 *  store's. ask(): the owner asked for the whole values. */
export function activityIn(store, { ask = () => {}, now = Date.now } = {}) {
  const have = new Map();   // channel -> the n of its value here
  const asked = new Map();  // channel -> when the whole one was asked for (what comes added meanwhile left out)
  return {
    take(bytes) {
      const a = activityOf(bytes);
      if (!a) return null;
      if ('v' in a) {
        have.delete(a.ch); asked.delete(a.ch);
        const changed = store.set(a.ch, a.v);
        if (a.n !== undefined && known(a.ch)) have.set(a.ch, a.n);
        return changed ? a.ch : null;
      }
      if (!known(a.ch)) return null;
      if (have.has(a.ch)) {
        const n = have.get(a.ch);
        if (a.n <= n) return null;   // (in the whole value already: published while the join's answer waited its turn)
        const v = a.n === n + 1 ? CHANNELS[a.ch].joined(store.get(a.ch), a.add) : null;
        if (v) { have.set(a.ch, a.n); return store.set(a.ch, v) ? a.ch : null; }
        have.delete(a.ch);
      } else if (!asked.has(a.ch) || now() - asked.get(a.ch) < ASK_AGAIN) return null;
      asked.set(a.ch, now());
      ask();
      return null;
    },
    reset() { have.clear(); asked.clear(); },
    get: store.get,
  };
}

/** The followers of the owner that need more than what is added: one of an earlier Silinx (whole values for all while it is
 *  in) and one that asks for the whole ones. seen(client, state): a follower's presence as it comes -> true when it asks
 *  (once a number); leave(client); reset() (the owner's connection made again: every follower joins again); older(). */
export function addedFollowers() {
  const old = new Set(), asks = new Map();
  return {
    seen(client, state) {
      if (!state) return false;
      if (state.adds === true) old.delete(client); else old.add(client);
      const b = state.behind;
      if (!Number.isSafeInteger(b) || asks.get(client) === b) return false;
      asks.set(client, b);
      return true;
    },
    leave(client) { old.delete(client); asks.delete(client); },
    reset() { old.clear(); asks.clear(); },
    older: () => old.size > 0,
  };
}
