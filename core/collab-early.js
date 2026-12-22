// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The editors' edits that reach a follower of a shared project before the whole document does (#9154). The room sends a
// newcomer the edits made from its join on; the whole document, the owner's answer to the join, comes later, and was made
// before them. A follower checks an edit with the owner's list of the editors, which the document holds: with no list yet
// the edit was dropped, and as no one sends it again the newcomer never had it, nor what that editor wrote after it. Such
// an edit is kept instead, and checked again once the document is here. Isomorphic, no imports.
//   earlyEdits({ checked, take, max }) -> { edit(c, frame), whole(c) }
//     checked(frame) -> what the signature's check gives (null: signed by no editor known)
//     take(c, frame, checked) -> the edit applied, when the check it is given says so
//     max: the bytes kept for a connection at most (the edits past it dropped)

export function earlyEdits({ checked, take, max }) {
  const kept = new WeakMap();   // connection -> { frames, bytes }; null once its whole document came
  /** An editor's edit that came on the connection `c`: applied, or kept until the whole document is here. */
  async function edit(c, frame) {
    let known = true;
    await take(c, frame, async f => { const r = await checked(f); known = !!r; return r; });
    if (known || kept.get(c) === null) return;
    const k = kept.get(c) ?? { frames: [], bytes: 0 };
    if (k.bytes + frame.length > max) return;
    k.frames.push(frame); k.bytes += frame.length;
    kept.set(c, k);
  }
  /** The whole document came on the connection `c`: the edits kept, in their order. */
  async function whole(c) {
    const k = kept.get(c);
    kept.set(c, null);
    for (const f of k?.frames ?? []) await edit(c, f);
  }
  return { edit, whole };
}
