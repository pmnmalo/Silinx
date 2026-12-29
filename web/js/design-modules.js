// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Design pane's one tree's modules (#7429, the two scopes' phase D; the Modules panel of #7198 gone): each Library
// module's row says its uses (`debounce ×2`: its tip says where; an unused one ×0), from core/module-uses.js as the MCP's
// project_info says them. A module's row selected marks its instances in the tree; opened, the console says how many
// instances its change affects. A module's row dragged onto the bench's row: a virtual chip of it placed on the bench
// (core/module-drop.js); onto a device's: the Library module in its Modules (#7197, #7428). Onto another place's row (a
// device's, the bench's, the Library's): Move to ▸ there (#7603, web/js/library-moves-ui.js), asked in a menu when the
// drop has another meaning there too; with Option / Ctrl held, a copy, asked (#8047). Loaded after the tree is drawn, not at
// the page's start-up.
import { h, popupMenu, runUserAction } from './ui.js';
import { S } from './app.js';
import { designState } from './state-design.js';
import { moduleUses, usedModules, ownModule, deviceTops, useText } from '/core/module-uses.js';
import { projectBenchModel } from '/core/project-bench-model.js';
import { filesState } from './state-files.js';
import { appLog, commandError } from './console.js';
import { throughGate } from './project-gate.js';
import { chipRefusal, twinPlace } from './place-modules.js';

// the project's circuits, their models (their chips' uses)
function circuits() {
  const out = {};
  for (const [f, t] of Object.entries(designState.viewTexts || {})) { if (!/\.circ\.json$/i.test(f)) continue; try { out[f] = JSON.parse(t); } catch { /* not read */ } }
  return out;
}

/** The tree's modules' uses and their drag (after the tree is drawn, web/js/design.js renderHierarchy). */
export function renderModules() {
  const hier = document.getElementById('hier');
  if (!S.project || !hier) return;
  hierarchySide(hier);
  usesOf = new Map();
  const lib = designState.lib;
  if (!lib) return;
  // (the design's modules, as the Implementation's hierarchy: not a test bench's, Simulate's; not a circuit's ICs')
  const sim = new Set((designState.sources || []).filter((f) => f.role === 'sim').map((f) => f.path));
  // (the project's own: its files', none of Silinx's own, a palette symbol's composition, ADD8 of ADD4, #7397)
  const files = new Set([...(filesState.fileTree || []), ...(S.project.files || []).map((f) => f.path)]);
  const drawn = designState.hdlToSch || {};
  const own = (designState.modules || []).filter((m) => m.kind !== 'package' && !sim.has(m.file) && ownModule(m, { files, drawingOf: (f) => drawn[f] ?? null }) && !designState.partModules?.has(String(m.name).toLowerCase())).map((m) => m.name);
  // (its instances used: in a module under a device's top, or a chip on a circuit, #7396; not one in a module no top uses;
  // a device's top used there, #7531)
  const tops = devicesTops();
  const uses = moduleUses(lib, { modules: own, circuits: circuits(), used: usedModules(lib, [S.project.top, ...tops.map((t) => t.module)]), tops });
  for (const u of uses) usesOf.set(lc(u.name), u.uses);
  // (a Library module's row its uses, #7429: the Library's row's own rows)
  for (const row of hier.querySelectorAll('.row[data-key="library"] + ul > li > .row[data-module]')) {
    const us = usesOf.get(lc(row.dataset.module)) ?? [], n = us.length;
    const tip = n ? `Used ${n} time(s): ${us.map(useText).join(', ')}` : 'Not used: a module of the project no top instantiates';
    row.querySelector('.mod-uses')?.remove();
    const meta = row.querySelector('.meta');
    const el = h('span', { class: `mod-uses${n ? '' : ' none'}`, title: tip }, `×${n}`);
    // (among what is in brackets, after its badges, #11282)
    (meta ?? row.querySelector('.badges') ?? row.querySelector('.status') ?? row.querySelector('.lbl')).after(el);
  }
  // (a module's row dragged: onto the bench, a device)
  for (const row of hier.querySelectorAll('.row[data-module]')) row.draggable = true;
  // (its instances marked again, the tree drawn again)
  if (marked) markInstances(marked.name, marked.file);
}

// the project's devices and their tops (#7396, #7531): a single device's, a System's FPGA nodes'
function devicesTops() {
  try { return deviceTops(projectBenchModel(S.project, { files: filesState.fileTree || [], texts: designState.viewTexts || {} }).model?.nodes ?? [], S.project.top || null); } catch { return []; }
}

const DRAG = 'application/x-silinx-module';
let dragRow = null;   // (the row dragged)
let usesOf = new Map();   // (each module's uses, by its name in lower case)
/** The module `name`'s uses (moduleUses's, #7625: its Remove's warning), none before the tree is drawn. */
export const usesOfModule = (name) => usesOf.get(lc(name)) ?? [];
const lc = (x) => String(x ?? '').toLowerCase();

// a module's instances marked in the tree, the others' marks cleared (kept across the tree's redrawing)
let marked = null;
// (of several places' of one name, the row's own file's, #11301)
function markInstances(name, file = null) {
  marked = name ? { name, file } : null;
  const its = name && twinPlace(name, file) != null ? file : null;
  for (const r of document.querySelectorAll('#hier .row[data-module]')) r.classList.toggle('same-mod', !!name && lc(r.dataset.module) === lc(name) && (its == null || r.source?.file === its));
}
// a module used more than once opened: how many instances its change affects, said
function affects(name, row) {
  // (several places with one of its name, #11301: its own rows, each an instance or a top)
  const file = row.source?.file, twin = twinPlace(name, file) != null;
  const n = twin ? [...document.querySelectorAll('#hier .row[data-module]')].filter((r) => r.source?.file === file && !r.matches('.row[data-key="library"] + ul > li > .row')).length : usesOf.get(lc(name))?.length ?? 0;
  if (n > 1) appLog(`${name}: this change affects ${n} instances`, 'info');
}

// the tree's side: its module rows' selection marks their instances, their opening says what it affects; a module's row
// dragged onto the bench's row or a device's
function hierarchySide(hier) {
  if (hier.dataset.modsSide) return;
  hier.dataset.modsSide = '1';
  const target = (e) => e.target.closest?.('.row[data-key="project"], .row[data-key="device"], .row[data-key^="node:"], .row[data-key="library"]');
  // (the row selected, by a click on its name, a badge, a tag or its menu, whose clicks stop there, #11331)
  hier.addEventListener('rowselect', (e) => { const r = e.target.closest?.('.row[data-module]'); if (r) markInstances(r.dataset.module, r.source?.file ?? null); });
  hier.addEventListener('dblclick', (e) => { const r = e.target.closest?.('.row[data-module]'); if (r) affects(r.dataset.module, r); });
  hier.addEventListener('dragstart', (e) => { const r = e.target.closest?.('.row[data-module]'); if (!r) return; dragRow = r; e.dataTransfer.setData(DRAG, r.dataset.module); e.dataTransfer.effectAllowed = 'copyMove'; });
  hier.addEventListener('dragover', (e) => {
    const t = e.dataTransfer?.types?.includes(DRAG) && target(e);
    hier.querySelectorAll('.row.drop-target').forEach((r) => r !== t && r.classList.remove('drop-target'));
    if (!t) return;
    e.preventDefault();
    // (Option / Ctrl held over a device's or the bench's row: a copy, its cursor's +, #8047)
    e.dataTransfer.dropEffect = copyKey(e) && t.dataset.key !== 'library' ? 'copy' : 'move';
    t.classList.add('drop-target');
  });
  hier.addEventListener('dragleave', (e) => { if (!hier.contains(e.relatedTarget)) hier.querySelectorAll('.row.drop-target').forEach((r) => r.classList.remove('drop-target')); });
  hier.addEventListener('drop', (e) => {
    const t = target(e), name = e.dataTransfer?.getData(DRAG);
    hier.querySelectorAll('.row.drop-target').forEach((r) => r.classList.remove('drop-target'));
    if (!t || !name) return;
    e.preventDefault();
    const key = t.dataset.key, copy = copyKey(e) && key !== 'library';
    throughGate('Drop Module', () => (copy ? copied : dropped)(name, key, e));   // (while a project opens, #9934)
  });
}

// the module `name` dropped on the row `key` (at the event `e`'s place): on the bench's, a chip of it placed on the bench,
// always (#7801, the maintainer's: no menu; Move to ▸ the bench is its row's menu's); on another, moved there (#7603) when
// it is another place, the row's own drop (a Library module listed by a device) otherwise, or both offered in a menu; a
// microcontroller's drawing, no chip possible, moved to the bench (#7803)
async function dropped(name, key, e) {
  const [{ placeOfFile, placeText, BENCH, LIBRARY }, { deviceDir }, { VIEW_RE }] = await Promise.all([import('/core/module-places.js'), import('/core/import-source.js'), import('/core/view-hdl.js')]);
  const m = await dragged(name);
  // (a microcontroller's drawing, a module with no HDL, #7803: its drawing's place, moved as Move to ▸ moves it; no chip of
  // it, so dropped on the bench it moves there)
  const drawn = m ? null : (filesState.fileTree || []).find((f) => VIEW_RE.test(f) && lc(f.split('/').pop().replace(VIEW_RE, '')) === lc(name));
  const refused = key === 'project' && m ? chipRefusal(m.name, m.file) : null;   // (#11301)
  if (refused) return commandError('Drop Module', refused);
  if (key === 'project' && !drawn) return dropModule(name, key);
  const from = m ? placeOfFile(designState.hdlToSch?.[m.file] || m.file) : drawn ? placeOfFile(drawn) : null;
  const to = key === 'library' ? LIBRARY : key === 'project' ? BENCH : key === 'device' ? deviceDir(S.project) : key.split(':').pop();
  const move = from && to && from !== to ? { label: `Move to ${placeText(to)}`, action: () => moveTo(name, to, from) } : null;
  if (key === 'library' || key === 'project') return move ? runUserAction(move.label, move.action) : null;
  // (the row's own drop: a Library module listed by a device; a single device's own, said)
  const own = from === LIBRARY || key === 'device' ? { label: 'List in Its Modules', action: () => dropModule(name, key) } : null;
  if (!move) return dropModule(name, key);
  if (!own || key === 'device') return runUserAction(move.label, move.action);
  popupMenu([move, own], e.clientX, e.clientY);
}
// Option (macOS) or Ctrl (Windows, Linux) held: a copy's drop
const copyKey = (e) => !!(e.altKey || e.ctrlKey);

// the module `name` dropped with Option / Ctrl on the row `key` (a device's, the bench's; #8047, the maintainer's): asked,
// Duplicate or Make Library Module (web/js/library-moves-ui.js copyDropCmd); a Library module's only referenced; on its
// own place's row a plain drop's
async function copied(name, key, e) {
  const [{ placeOfFile, LIBRARY }, { deviceDir }, { VIEW_RE }] = await Promise.all([import('/core/module-places.js'), import('/core/import-source.js'), import('/core/view-hdl.js')]);
  const m = await dragged(name);
  const drawn = m ? null : (filesState.fileTree || []).find((f) => VIEW_RE.test(f) && lc(f.split('/').pop().replace(VIEW_RE, '')) === lc(name));
  const from = m ? placeOfFile(designState.hdlToSch?.[m.file] || m.file) : drawn ? placeOfFile(drawn) : null;
  const to = key === 'project' ? 'bench' : key === 'device' ? deviceDir(S.project) : key.split(':').pop();
  if (!from || !to || (from === to && from !== LIBRARY)) return dropped(name, key, e);
  (await import('./library-moves-ui.js')).copyDropCmd(m?.name ?? name, from, to);
}
const moveTo = (name, to, from) => import('./library-moves-ui.js').then((m) => (to === 'lib' ? m.moveToLibraryCmd(name, from) : m.moveModuleCmd(name, to, from)));
// the module `name` dragged, several places with one of that name (#9242): the one its row's place uses
async function dragged(name) {
  const m = (designState.modules || []).find((x) => lc(x.name) === lc(name)), row = dragRow;
  dragRow = null;
  if (!m || row?.dataset.module !== name) return m;
  const [{ declaredModules }, { moduleOwner, placeOfFile, BENCH }, { deviceOfRow }] = await Promise.all([import('./wizards.js'), import('/core/module-places.js'), import('./design-menus.js')]);
  const twins = declaredModules().filter((x) => lc(x.name) === lc(name)), at = moduleOwner(twins.map((x) => x.file), m.file)(deviceOfRow(row) ?? BENCH);
  return { ...m, file: twins.find((x) => placeOfFile(x.file).toLowerCase() === at)?.file ?? m.file };
}

/** The module `name` dropped on the Hierarchy's row `key`: the bench's ('project'), a chip of it placed on the bench; a
 *  multi-device project's FPGA's ('node:<file>:<id>'), the module in its Modules, its source where it is (#7197: a module
 *  several devices use, each listing it); a single device's ('device'), its own already. */
async function dropModule(name, key) {
  const what = 'Drop Module';
  const pj = S.project;
  if (key === 'device') { appLog(`${name} is the device's already: instantiate it in its top`, 'info'); return; }
  if (key !== 'project') return listInDevice(what, name, key.split(':').pop());
  const { BENCH_PATH } = await import('/core/bench-doc.js');
  const { systemDocOf, reopenSystemDoc } = await import('./bench-doc-open.js');
  if (systemDocOf(BENCH_PATH)?.dirty) return commandError(what, `${BENCH_PATH} has unsaved changes: save it first`);
  const { normalizeCircuit } = await import('/core/circuit.js');
  const { placeModule } = await import('/core/module-drop.js');
  const { api } = await import('./api.js');
  let r;
  try { r = placeModule(normalizeCircuit(JSON.parse(await api.readFile(pj.name, BENCH_PATH))), name); } catch (e) { return commandError(what, e.message); }
  if (r.error) return commandError(what, r.error);
  try { await api.writeFile(pj.name, BENCH_PATH, JSON.stringify(r.model, null, 2)); } catch (e) { return commandError(what, e.message); }
  designState.viewTexts = { ...designState.viewTexts, [BENCH_PATH]: JSON.stringify(r.model, null, 2) };
  await reopenSystemDoc(BENCH_PATH);
  appLog(`${name}: its virtual chip ${r.id} placed on the bench`, 'info');
  redraw();
}
// (the tree drawn again at once, the bench's new chip or a device's new listing in it, #7516)
const redraw = () => import('./design.js').then((m) => m.renderHierarchy());

// the module `name` placed in the bench's device `id`: its Modules (an FPGA's), the bench written and opened again on it
async function listInDevice(what, name, id) {
  const { BENCH_PATH } = await import('/core/bench-doc.js');
  const { systemDocOf, reopenSystemDoc } = await import('./bench-doc-open.js');
  if (systemDocOf(BENCH_PATH)?.dirty) return commandError(what, `${BENCH_PATH} has unsaved changes: save it first`);
  const { api } = await import('./api.js');
  const { normalizeCircuit } = await import('/core/circuit.js');
  const { listModule } = await import('/core/module-drop.js');
  let r;
  // (a drawn module's: a microcontroller lists those only, #7413; its drawing by its module's name, core/listed-code.js's)
  const { VIEW_RE } = await import('/core/view-hdl.js');
  const drawing = (filesState.fileTree || []).find((f) => VIEW_RE.test(f) && f.split('/').pop().replace(VIEW_RE, '').toLowerCase() === String(name).toLowerCase()) ?? null, drawn = !!drawing;
  // (a Library module's alone, #7428: its drawing or its HDL file in lib/)
  const { inLibrary } = await import('/core/bench-layout.js');
  const same = (n) => String(n).toLowerCase() === String(name).toLowerCase();
  const library = (filesState.fileTree || []).some((f) => inLibrary(f) && VIEW_RE.test(f) && same(f.split('/').pop().replace(VIEW_RE, '')))
    || (designState.modules || []).some((m) => same(m.name) && inLibrary(m.file));
  try { r = listModule(normalizeCircuit(JSON.parse(await api.readFile(S.project.name, BENCH_PATH))), id, name, { drawn, library, drawing }); } catch (e) { return commandError(what, e.message); }
  if (r.error) return commandError(what, r.error);
  if (r.model) {
    try { await api.writeFile(S.project.name, BENCH_PATH, JSON.stringify(r.model, null, 2)); } catch (e) { return commandError(what, e.message); }
    designState.viewTexts = { ...designState.viewTexts, [BENCH_PATH]: JSON.stringify(r.model, null, 2) };
    await reopenSystemDoc(BENCH_PATH);
  }
  appLog(r.line, 'info');
  redraw();
}
