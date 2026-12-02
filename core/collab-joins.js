// The owner's answers to joins (#6933): each one is the whole document (core/collab-client.js shareRoom), so they are
// paced by what they send: a token bucket of bytes (`burst` at once, then `rate` a second; an answer goes when the
// bucket is not empty, its bytes taken after, so that a document larger than the burst is sent too), and one client
// answered `each` times in `again` ms at most (a reconnect or two at once). A join that has to wait is kept (one per
// client: a second join of the same client before its answer is the same answer, on the connection it came on last)
// and answered when it may, dropped when the client leaves (and the oldest past `waiting` of them). A class joining at
// once, the owner's room resumed (every follower a join again), a follower's reconnect: all answered, the ones past the
// burst later, a large project's at the rate.
// Isomorphic.
//   joinPacer(answer, { limits, now }) -> { join(client, c) -> promise, leave(client), stop(), waiting() }
//     answer(c, client) -> bytes sent: the whole document sent to `client` on the connection `c`

export const JOIN_LIMITS = Object.freeze({ burst: 32 << 20, rate: 256 << 10, each: 3, again: 10_000, waiting: 256 });

/** An owner's joins answered at most as fast as `limits` lets (answer(c, client), one at a time, in their order). */
export function joinPacer(answer, { limits = JOIN_LIMITS, now = Date.now } = {}) {
  limits = { ...JOIN_LIMITS, ...limits };
  const waiting = new Map();   // client -> the connection its join came on
  const last = new Map();      // client -> when it was answered, in the last `again` ms
  let tokens = limits.burst, filled = now(), timer = null, running = null, stopped = false;
  const fill = t => { tokens = Math.min(limits.burst, tokens + Math.max(0, t - filled) * limits.rate / 1000); filled = t; };
  const full = k => (last.get(k)?.length ?? 0) >= limits.each;
  // (when the next one may be answered: bytes in the bucket, and a client whose oldest answer is out of `again`)
  const wake = t => {
    const soonest = Math.min(...[...waiting.keys()].map(k => (full(k) ? last.get(k)[0] + limits.again : -Infinity)));
    const ms = Math.max(soonest - t, tokens > 0 ? 0 : (1 - tokens) * 1000 / limits.rate, 10);
    clearTimeout(timer);
    timer = setTimeout(() => { timer = null; pump(); }, ms);
    timer.unref?.();
  };
  const pump = () => {
    if (running) return running;
    running = (async () => {
      while (waiting.size && !stopped) {
        const t = now();
        fill(t);
        for (const [k, l] of last) { while (l.length && t - l[0] >= limits.again) l.shift(); if (!l.length) last.delete(k); }
        const next = [...waiting].find(([k]) => !full(k));
        if (!next || tokens <= 0) { wake(t); break; }
        const [client, c] = next;
        waiting.delete(client);
        last.set(client, [...(last.get(client) || []), t]);
        const sent = await Promise.resolve().then(() => answer(c, client)).catch(() => 0);
        fill(now());
        tokens -= Number.isFinite(sent) && sent > 0 ? sent : 0;
      }
    })().finally(() => { running = null; if (waiting.size && !stopped && timer === null) wake(now()); });
    return running;
  };
  return {
    /** A join (its client, the connection it came on): answered at once when it may (the promise: its answer sent),
     *  else kept for later. */
    join(client, c) {
      if (stopped) return Promise.resolve();
      waiting.delete(client);
      if (waiting.size >= limits.waiting) waiting.delete(waiting.keys().next().value);
      waiting.set(client, c);
      return pump();
    },
    /** A client gone: its join no longer answered. */
    leave: client => { waiting.delete(client); },
    stop() { stopped = true; waiting.clear(); clearTimeout(timer); timer = null; },
    /** The clients whose joins wait. */
    waiting: () => [...waiting.keys()],
  };
}
