// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Design pane's Modules (#7198, the project model #7189's phase 10): under the Hierarchy, past a divider dragged to share
// the pane, each module of the design once (not a test bench's), its views' badges and its uses' count (`traffic [FSM] ×4`; its tip says where;
// an unused one ×0, a library), from core/module-uses.js as the MCP's project_info says them. A click selects it, a
// double-click opens its source as its Hierarchy row's does, the console saying how many instances its change affects. A
// module selected (here or in the Hierarchy) marks its instances in the Hierarchy. Dragged onto the Hierarchy's bench row:
// a chip of it placed on the bench (core/module-drop.js; onto a device: not yet, #7193: a module shared by several devices
// is the maintainer's to decide, not one moved into one device's folder). Its divider's place and its fold kept per project, in this
// browser (a convenience: none kept, the default's). Loaded after the Hierarchy is drawn, not at the page's start-up.
import { h } from './ui.js';
import { icon } from './icons.js';
import { S } from './app.js';
import { designState } from './state-design.js';
import { moduleBadges, openModuleSource, select } from './design.js';
import { moduleUses } from '/core/module-uses.js';
import { appLog, commandError } from './console.js';
import { prefKey } from './prefs.js';

const kept = (name) => { try { return JSON.parse(localStorage.getItem(prefKey(`silinx.designModules.${name}`)) || '{}') || {}; } catch { return {}; } };
const keep = (name, v) => { try { localStorage.setItem(prefKey(`silinx.designModules.${name}`), JSON.stringify({ ...kept(name), ...v })); } catch { /* not kept */ } };
const MIN = 24;

// the section under the Hierarchy, made once: its divider, its caption (its fold) and its body
function section() {
  const panel = document.getElementById('design-panel');
  let sec = panel.querySelector('.mods-section');
  if (sec) return sec;
  const divider = h('div', { class: 'design-divider', role: 'separator', 'aria-orientation': 'horizontal', title: 'Drag to share the Design pane between the Hierarchy and the Modules' });
  const tw = h('span', { class: 'twisty', 'aria-hidden': 'true' }, '▾');
  const cap = h('div', { class: 'caption mods-caption', role: 'button', tabindex: '0', 'aria-expanded': 'true' }, tw, h('span', {}, 'Modules'));
  const body = h('div', { class: 'body', id: 'mods' });
  sec = h('div', { class: 'mods-section' }, cap, body);
  panel.append(divider, sec);
  const fold = (on) => { sec.classList.toggle('folded', on); tw.textContent = on ? '▸' : '▾'; cap.setAttribute('aria-expanded', String(!on)); };
  sec.fold = fold;
  const toggle = () => { const on = !sec.classList.contains('folded'); fold(on); if (S.project) keep(S.project.name, { folded: on }); };
  cap.addEventListener('click', toggle);
  cap.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
  // (the divider dragged: the Modules' height, the Hierarchy the rest)
  divider.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    divider.setPointerCapture?.(e.pointerId);
    const bottom = panel.getBoundingClientRect().bottom, most = panel.getBoundingClientRect().height - MIN * 3;
    const move = (ev) => { sec.style.height = `${Math.round(Math.min(most, Math.max(MIN, bottom - ev.clientY)))}px`; };
    const up = () => { divider.removeEventListener('pointermove', move); divider.removeEventListener('pointerup', up); if (S.project) keep(S.project.name, { height: sec.style.height }); };
    divider.addEventListener('pointermove', move);
    divider.addEventListener('pointerup', up);
  });
  return sec;
}

// the project's circuits, their models (their chips' uses)
function circuits() {
  const out = {};
  for (const [f, t] of Object.entries(designState.viewTexts || {})) { if (!/\.circ\.json$/i.test(f)) continue; try { out[f] = JSON.parse(t); } catch { /* not read */ } }
  return out;
}

/** The Modules drawn again (after the Hierarchy, web/js/design.js renderHierarchy). */
export function renderModules() {
  if (!S.project) return;
  const sec = section(), body = sec.querySelector('#mods'), k = kept(S.project.name);
  sec.fold(!!k.folded);
  sec.style.height = k.height || '';
  const lib = designState.lib;
  if (!lib) { body.replaceChildren(); return; }
  // (the design's modules, as the Implementation's hierarchy: not a test bench's, Simulate's; not a circuit's ICs')
  const sim = new Set((designState.sources || []).filter((f) => f.role === 'sim').map((f) => f.path));
  const own = (designState.modules || []).filter((m) => m.kind !== 'package' && !sim.has(m.file) && !designState.partModules?.has(String(m.name).toLowerCase())).map((m) => m.name);
  const mine = new Set(own.map((n) => n.toLowerCase()));
  hierarchySide(document.getElementById('hier'));
  usesOf = new Map();
  const rows = moduleUses(lib, { modules: own, circuits: circuits() }).map((u) => {
    const uses = u.uses.filter((x) => mine.has(x.in.toLowerCase()) || /\.circ\.json$/i.test(x.in)), n = uses.length;
    u = { ...u, uses };
    usesOf.set(lc(u.name), n);
    const tip = n ? `Used ${n} time(s): ${u.uses.map((x) => `${x.instance} in ${x.in}`).join(', ')}` : 'Not used: a module of the project no top instantiates';
    const row = h('div', { class: 'row mod-row', 'data-module': u.name, tabindex: '-1', draggable: 'true' }, icon('module'), h('span', { class: 'lbl', 'data-no-i18n': 'true' }, u.name),
      h('span', { class: 'badges' }, moduleBadges(u.name).map((b) => h('span', { class: `badge${b.base ? ' base' : ''}` }, b.text))),
      h('span', { class: `mod-uses${n ? '' : ' none'}`, title: tip }, `×${n}`));
    row.addEventListener('click', () => { body.querySelectorAll('.row.sel').forEach((r) => r.classList.remove('sel')); row.classList.add('sel'); select({ type: 'module', module: u.name, file: u.file }); markInstances(u.name); });
    row.addEventListener('dblclick', () => { openModuleSource(u.name); affects(u.name); });
    row.addEventListener('dragstart', (e) => { e.dataTransfer.setData(DRAG, u.name); e.dataTransfer.effectAllowed = 'copyMove'; });
    return h('li', { role: 'treeitem' }, row);
  });
  body.replaceChildren(h('ul', { class: 'tree mods-list', role: 'tree', 'aria-label': 'Modules' }, rows));
}

const DRAG = 'application/x-silinx-module';
let usesOf = new Map();
const lc = (x) => String(x ?? '').toLowerCase();

// a module's instances marked in the Hierarchy (and its row here), the others' marks cleared
function markInstances(name) {
  for (const r of document.querySelectorAll('#hier .row[data-module], #mods .mod-row')) r.classList.toggle('same-mod', !!name && lc(r.dataset.module) === lc(name));
}
// a module used more than once opened: how many instances its change affects, said
function affects(name) {
  const n = usesOf.get(lc(name)) ?? 0;
  if (n > 1) appLog(`${name}: this change affects ${n} instances`, 'info');
}

// the Hierarchy's side: its module rows' selection marks their instances, their opening says what it affects; a module of
// the Modules dropped on the bench's row
function hierarchySide(hier) {
  if (hier.dataset.modsSide) return;
  hier.dataset.modsSide = '1';
  const target = (e) => e.target.closest?.('.row[data-key="project"], .row[data-key="device"], .row[data-key^="node:"]');
  hier.addEventListener('click', (e) => { const r = e.target.closest?.('.row[data-module]'); if (r) markInstances(r.dataset.module); });
  hier.addEventListener('dblclick', (e) => { const r = e.target.closest?.('.row[data-module]'); if (r) affects(r.dataset.module); });
  hier.addEventListener('dragover', (e) => {
    const t = e.dataTransfer?.types?.includes(DRAG) && target(e);
    hier.querySelectorAll('.row.drop-target').forEach((r) => r !== t && r.classList.remove('drop-target'));
    if (!t) return;
    e.preventDefault();
    t.classList.add('drop-target');
  });
  hier.addEventListener('dragleave', (e) => { if (!hier.contains(e.relatedTarget)) hier.querySelectorAll('.row.drop-target').forEach((r) => r.classList.remove('drop-target')); });
  hier.addEventListener('drop', (e) => {
    const t = target(e), name = e.dataTransfer?.getData(DRAG);
    hier.querySelectorAll('.row.drop-target').forEach((r) => r.classList.remove('drop-target'));
    if (!t || !name) return;
    e.preventDefault();
    dropModule(name, t.dataset.key);
  });
}

/** The module `name` dropped on the Hierarchy's row `key`: the bench's ('project'), a chip of it placed on the bench; a
 *  multi-device project's FPGA's ('node:<file>:<id>'), the module in its Modules, its source where it is (#7197: a module
 *  several devices use, each listing it); a single device's ('device'), its own already. */
async function dropModule(name, key) {
  const what = 'Drop Module';
  const pj = S.project;
  if (key === 'device') { appLog(`${name} is the device's already: instantiate it in its top`, 'info'); return; }
  if (key !== 'project') return listInDevice(what, name, key.split(':').pop());
  const { BENCH_PATH } = await import('/core/system-doc.js');
  const { systemDocOf, reopenSystemDoc } = await import('./system-doc-open.js');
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
  appLog(`${name}: its chip ${r.id} placed on the bench`, 'info');
}

// the module `name` placed in the bench's device `id`: its Modules (an FPGA's), the bench written and opened again on it
async function listInDevice(what, name, id) {
  const { BENCH_PATH } = await import('/core/system-doc.js');
  const { systemDocOf, reopenSystemDoc } = await import('./system-doc-open.js');
  if (systemDocOf(BENCH_PATH)?.dirty) return commandError(what, `${BENCH_PATH} has unsaved changes: save it first`);
  const { api } = await import('./api.js');
  const { normalizeCircuit } = await import('/core/circuit.js');
  const { listModule } = await import('/core/module-drop.js');
  let r;
  try { r = listModule(normalizeCircuit(JSON.parse(await api.readFile(S.project.name, BENCH_PATH))), id, name); } catch (e) { return commandError(what, e.message); }
  if (r.error) return commandError(what, r.error);
  if (r.model) {
    try { await api.writeFile(S.project.name, BENCH_PATH, JSON.stringify(r.model, null, 2)); } catch (e) { return commandError(what, e.message); }
    designState.viewTexts = { ...designState.viewTexts, [BENCH_PATH]: JSON.stringify(r.model, null, 2) };
    await reopenSystemDoc(BENCH_PATH);
  }
  appLog(r.line, 'info');
}
