// The page's state (#4767), a slice of web/js/app.js S of its own: the documents. Its modules read and write it here; S
// keeps the same fields as getters and setters onto it (the page's other code, the UI tests and window.Silinx read them
// there). No document is open at the start.
//
//   docs    the open documents, in their tabs' order: { id, path, title, editor?, … } (app.js openDoc / closeDoc)
//   active  the document in front, or null (app.js activateDoc)

/** The slice: its fields, read and written as properties. */
export const docsState = Object.seal({ docs: [], active: null });

/** What follows a document's save, not part of it: `fn` run once the save is done (a device placed on the bench: the
 *  command that writes it, its sources back in the project), one after the other; `failed`: its error said. Leaving the
 *  project waits for them (web/js/view-state.js closeAllDocs, #9934): the page's, not the document's, which they may close
 *  and open again. */
export function afterSave(fn, failed) {
  const mine = followUps = Promise.resolve(followUps).then(() => new Promise(r => setTimeout(r))).then(fn).catch(failed)
    .finally(() => { if (followUps === mine) followUps = null; });
}
let followUps = null;
/** Once what follows the saves is done (a failure too): whether there was any; 'late' when it is not done after `limit` ms.
 *  A project is not left then, and it is said. So the wait always ends: for a server that does not answer, and for one of
 *  them that would leave the project itself, waiting for its own end (none does). */
export async function savesFollowed({ limit = 30000 } = {}) {
  if (!followUps) return false;
  let timer;
  const all = (async () => { while (followUps) await followUps; return true; })();
  try { return await Promise.race([all, new Promise(r => { timer = setTimeout(r, limit, 'late'); })]); } finally { clearTimeout(timer); }
}

/** A queue of a document's saves (#10857: a bench's, asked by its document and by the commands that follow a save): each `fn`
 *  given to it run once the one before has ended, its result returned. One that never ends (a server that does not answer)
 *  holds the next for `limit` ms, not for ever. */
export function oneByOne({ limit = 30000 } = {}) {
  let last = Promise.resolve();
  return (fn) => {
    const run = last.then(fn);
    last = last.then(() => new Promise(done => { const timer = setTimeout(done, limit); run.catch(() => {}).then(() => { clearTimeout(timer); done(); }); }));
    return run;
  };
}
