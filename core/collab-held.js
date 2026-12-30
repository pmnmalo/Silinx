// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// An editor's change that builds on another editor's which the owner does not have yet (#11996): the owner's connection was lost, or
// that editor's, while the first was on its way, and both come again in any order. It is kept until what it builds on comes, never
// refused at once: refused, it stays in every participant's project but the owner's. What does not come in ASK_MS is asked for
// (every editor sends again what the owner lacks); after KEEP_MS, or past MAX of them, it is refused, as before.
//   heldEdits({ apply(edit) -> whether it was applied or refused (false: still held), ask(), refuse() }) -> { keep(edit), retry(), close() }
const HELD = Object.freeze({ ask: 1500, keep: 120_000, max: 256, bytes: 8 << 20 });

export function heldEdits({ apply, ask = () => {}, refuse = () => {}, limits = HELD, now = Date.now, timer = setTimeout, clear = clearTimeout }) {
  let held = [], size = 0, t = null;
  const drop = () => { clear(t); t = null; };
  const look = () => {
    t = null;
    const old = held.filter(e => now() - e.at >= limits.keep);
    if (old.length) { held = held.filter(e => !old.includes(e)); size -= old.reduce((n, e) => n + e.bytes.length, 0); refuse(); }
    if (held.length) { ask(); wait(); }
  };
  const wait = () => { t ??= timer(look, limits.ask * (held.length && now() - held[0].at > 4 * limits.ask ? 10 : 1)); t?.unref?.(); };
  return {
    /** An edit { bytes, editor } kept; false: no room for it. */
    keep(edit) {
      if (held.length >= limits.max || size + edit.bytes.length > limits.bytes) return false;
      held.push({ ...edit, at: now() });
      size += edit.bytes.length;
      wait();
      return true;
    },
    /** Another edit was applied: those held that may be now, in their order, until none is. Whether one was. */
    retry() {
      const n = held.length;
      for (let again = held.length > 0; again;) {
        again = false;
        for (const e of [...held]) {
          held = held.filter(x => x !== e);
          if (apply(e)) { size -= e.bytes.length; again = true; } else held.push(e);
        }
      }
      if (!held.length) drop();
      return held.length < n;
    },
    size: () => held.length,
    close() { held = []; size = 0; drop(); },
  };
}
