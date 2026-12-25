// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Design pane's moves between the two scopes (#7430, core/library-moves.js, as the MCP's move_to_library and
// make_local_copy): Move to Library on a device's or the bench's module, Make Local Copy on a Library module's use by a
// device. Each one command (its Undo the project's: web/js/history.js records its files), the open documents saved first,
// those of its files closed and opened again where they are then (#7539: a module moved, its tabs following it, as
// Rename's), the console saying what was done; Move to Library of a module with sub-modules asks whether they go too (#8229).
// Move to ▸ (#7603, core/module-moves.js, the MCP's move_module): a module moved to another device, the bench or the Library;
// one its place still uses asked about first (a copy left there, the Library instead, or nothing done). A row dragged with
// Option / Ctrl (#8047, core/module-moves.js copyModule, the MCP's copy_module): asked, Duplicate or Make Library Module.
// Into the Library either way, a module with sub-modules asked about them too, as Move to Library (#8236). Loaded when one
// is chosen.
import { S } from './app.js';
import { appLog, commandError, logWarning } from './console.js';
import { reloadProject } from './project.js';
import { saveAll, markStale } from './processes.js';
import { pageStore, serialDrawings } from './page-store.js';
import { docsState } from './state-docs.js';
import { VIEW_KINDS } from '/core/drawing-kinds.js';

// the documents of the module's files closed (they move, or a copy is named after them), saved before: their places
// (web/js/rename.js closeTouched), to open them again
async function closeOf(mod) {
  await saveAll();
  const ext = new RegExp(`\\.(${VIEW_KINDS})\\.json$|\\.[^.]*$`), lc = (x) => String(x).toLowerCase(), name = lc(mod);
  const mine = (p) => { const b = lc(String(p).split('/').pop()).replace(ext, ''); return b === name || b === `tb_${name}`; };
  return (await import('./rename.js')).closeTouched(new Set(docsState.docs.map((d) => d.path).filter((p) => p && mine(p))), new Map());
}
// a closed document's place moved with its file (`moved`: [[from, to]])
function follow(keep, moved) {
  const to = new Map(moved), at = (p) => to.get(p) ?? p;
  keep.reopen = keep.reopen.map(at);
  for (const o of keep.order) if (o.path) o.path = at(o.path);
  if (typeof keep.active === 'string') keep.active = at(keep.active);
  return keep;
}

// `fn(answers)` run (answers: {} first, then with what `ask(error)` answered, { keep } or { submodules }, each time it refuses a
// module still used, `inUse`, or one with sub-modules, `submodules` (#8229); Move to ▸'s Move to Library asks both, #8236)
async function run(what, fn, keep, ask = null) {
  let r;
  const { reopenTouched } = await import('./rename.js');
  for (const answers = {}; ;) {
    try { r = await serialDrawings(() => fn(answers)); break; } catch (e) {
      const asked = (e.inUse || e.submodules) && ask && Object.keys(answers).length < 2;
      const choice = asked ? await ask(e) : null;
      if (!choice) { if (!asked) commandError(what, e.message); await reopenTouched(keep); return; }
      Object.assign(answers, choice);
    }
  }
  await reloadProject(false);
  markStale();
  // (its WARNINGs, #8219's: a drawing's HDL file changed outside Silinx removed on the bench, a test bench left out)
  const [said, ...warned] = r.message.split('\n');
  appLog(said, 'ok');
  for (const w of warned) logWarning(w.replace(/^WARNING: /, ''));
  await reopenTouched(follow(keep, r.moved ?? []));   // (its tabs where they were, at their files' new places, #7539)
}

/** Move to Library: the module `mod` moved into lib/, its device listing it; one with sub-modules of its place asked first
 *  (#8229): Move All to Library (they go too), Only This Module, or Cancel (nothing done). */
export async function moveToLibraryCmd(mod, at = null) {   // (`at`: its row's place, several with one of that name, #9242)
  const { moveToLibrary } = await import('/core/library-moves.js');
  const keep = await closeOf(mod);
  await run('Move to Library', (a) => moveToLibrary(pageStore(), S.project.name, mod, { submodules: a.submodules ?? null, at }), keep, submodulesQuestion('Move to Library'));
}

// the question of a module with sub-modules going into the Library (`e` the refusal, its message: core/library-moves.js
// submodulesQuestion; #8229, #8236): { submodules } (true: Move All to Library, false: Only This Module), or null (Cancel)
const submodulesQuestion = (what) => async (e) => {
  const { dialog, h } = await import('./ui.js');
  const v = await dialog({ title: what, width: 480, body: h('div', { class: 'msg msg-question' }, h('div', { class: 'msg-icon' }, '?'), h('div', { class: 'msg-text' }, e.message)), buttons: [{ label: 'Move All to Library', value: 'all', primary: true }, { label: 'Only This Module', value: 'alone' }, { label: 'Cancel', value: null }] });
  return v ? { submodules: v === 'all' } : null;
};

/** Make Local Copy: the Library module `mod`'s use by the device `node` made a copy of its own. */
export async function makeLocalCopyCmd(mod, node) {
  const { makeLocalCopy } = await import('/core/library-moves.js');
  const keep = await closeOf(mod);
  await run('Make Local Copy', () => makeLocalCopy(pageStore(), S.project.name, mod, node), keep);
}

/** Move to ▸: the module `mod` moved to the place `to` (a device's id, 'bench', 'lib'); one its place still uses asked
 *  about first: a copy left there, or the Library instead (core/module-moves.js keep), or nothing done; into the Library,
 *  one with sub-modules asked about them too (#8236). */
export async function moveModuleCmd(mod, to, at = null) {
  const { moveModule } = await import('/core/module-moves.js');
  const { placeText } = await import('/core/module-places.js');
  const what = `Move to ${placeText(to)}`;
  const used = inUseQuestion(what), subs = submodulesQuestion(what);
  const ask = async (e) => (e.submodules ? subs(e) : used(e).then((k) => (k ? { keep: k } : null)));
  const keep = await closeOf(mod);
  await run(what, (a) => moveModule(pageStore(), S.project.name, mod, to, { keep: a.keep ?? null, submodules: a.submodules ?? null, at }), keep, ask);
}

/** Move to ▸'s question of a module its place still uses (`e` the refusal, its message; #7724: Implement in…'s too): 'copy',
 *  'library', or null (Cancel). */
export const inUseQuestion = (what) => async (e) => {
  const { dialog, h } = await import('./ui.js');
  return dialog({ title: what, width: 460, body: h('div', { class: 'msg msg-question' }, h('div', { class: 'msg-icon' }, '?'), h('div', { class: 'msg-text' }, e.message)), buttons: [{ label: 'Leave a Copy', value: 'copy', primary: true }, { label: 'Move to Library', value: 'library' }, { label: 'Cancel', value: null }] });
};

/** A module's row dropped with Option / Ctrl on another place's row (#8047, the maintainer's): the module `mod`, in the
 *  place `from`, given to the place `to` (a device's id, 'bench'), asked first: Duplicate (a copy of its own there) or Make
 *  Library Module (into lib/, both places using it), Cancel nothing done; a Library module's only referenced, not asked
 *  (a device listing it, the bench a chip of it). One command, one Undo. */
export async function copyDropCmd(mod, from, to) {
  const { copyModule } = await import('/core/module-moves.js');
  const { placeText, LIBRARY } = await import('/core/module-places.js');
  const { runAction } = await import('./ui.js');
  const as = from === LIBRARY ? null : await copyQuestion(mod, placeText(from), placeText(to));
  if (from !== LIBRARY && !as) return;
  const what = as === 'duplicate' ? `Duplicate in ${placeText(to)}` : as === 'library' ? 'Make Library Module' : `Add to ${placeText(to)}`;
  await runAction(what, async () => {
    const keep = await closeOf(mod);
    // (Make Library Module of a module with sub-modules: asked whether they go too, #8236)
    await run(what, (a) => copyModule(pageStore(), S.project.name, mod, to, { as, submodules: a.submodules ?? null, at: from }), keep, submodulesQuestion(what));
    // (the bench written, its chip or its device's listing: its open document read again)
    const [{ BENCH_PATH }, { reopenSystemDoc }] = await Promise.all([import('/core/bench-doc.js'), import('./bench-doc-open.js')]);
    await reopenSystemDoc(BENCH_PATH);
  });
}

// the copy drop's question: 'duplicate', 'library', or null (Cancel)
async function copyQuestion(mod, from, to) {
  const { dialog, h } = await import('./ui.js');
  const text = `Duplicate ${mod} in ${to}, or make it a Library module that ${from} and ${to} both use?`;
  return dialog({ title: `Copy ${mod} to ${to}`, width: 460, body: h('div', { class: 'msg msg-question' }, h('div', { class: 'msg-icon' }, '?'), h('div', { class: 'msg-text' }, text)), buttons: [{ label: 'Duplicate', value: 'duplicate', primary: true }, { label: 'Make Library Module', value: 'library' }, { label: 'Cancel', value: null }] });
}
