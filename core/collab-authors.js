// Who an editor's edit writes as (a shared project's live editing, #3182): a Yjs update names its items' author by a
// client id, which the editor's page chooses, so an editor could write under the owner's id (the versions' list, the
// answer to a request, which the followers take as the owner's) or under another editor's (their next items collide).
// The owner and every follower refuse an edit whose new items are the owner's client id's, or a client id another
// editor's edits used first (by the key that signed them: an editor link's own key, or the editors' one key of an older
// owner's page, which then tells no editor from another). Deleting what others wrote is an edit as any: it names no
// author.
import * as Y from 'yjs';

/** The writers a room keeps apart: client ids at most (a page's id is random each time it opens). */
export const WRITERS_MAX = 4096;

/** A room's record of which editor key wrote under which client id: authorOutside(bytes, editor) is why the edit is
 *  refused (null: it is not, and its client ids are bound to `editor`, the key id that signed it, '' when unknown).
 *  owner(): the owner's client id (null: not known yet). */
export function editAuthors(owner) {
  const bound = new Map();
  return (bytes, editor = '') => {
    let structs;
    try { structs = Y.decodeUpdate(bytes).structs; } catch { return 'it is not an update of the document'; }
    const clients = new Set(structs.map(s => s.id.client));
    const o = owner();
    if (o != null && clients.has(o)) return 'it writes as the owner';
    for (const c of clients) if (bound.has(c) && bound.get(c) !== editor) return 'it writes as another editor';
    if (bound.size + [...clients].filter(c => !bound.has(c)).length > WRITERS_MAX) return 'too many writers in this shared project';
    for (const c of clients) bound.set(c, editor);
    return null;
  };
}
