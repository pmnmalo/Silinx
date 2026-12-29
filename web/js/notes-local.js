// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The note of a command's change under way in the browser edition (#11544, core/whole-change.js; the local server's:
// server/change-note.js): in the browser's localStorage, one key per project of each storage (the browser's, a workspace
// folder's), the edition's own, out of the project: never a file of it, nor in its exports. Not written (the storage full or
// refused): the change is made all the same. No browser global is touched at import time: storage() is the caller's.
import { DEV_SITE } from './prefs.js';

const PREFIX = DEV_SITE ? 'silinx.dev.change:' : 'silinx.change:';

/** The notes in `storage()` (a localStorage) of the projects of the store `where()` (its kind and label): { read(name):
 *  the change, null: none; write(name, change): whether it was; clear(name) }. */
export function localNotes(storage, where) {
  const key = name => `${PREFIX}${where()}:${String(name).toLowerCase()}`;
  const clear = name => { try { storage()?.removeItem(key(name)); } catch { /* refused: none was written */ } };
  return {
    read: name => {
      let text = null;
      try { text = storage()?.getItem(key(name)) ?? null; } catch { return null; }
      if (text === null) return null;
      try { const n = JSON.parse(text); if (n?.version === 1) return n.change; } catch { /* damaged: none */ }
      clear(name);
      return null;
    },
    write: (name, change) => { try { const s = storage(); if (!s) return false; s.setItem(key(name), JSON.stringify({ version: 1, change })); return true; } catch { return false; } },
    clear,
  };
}
