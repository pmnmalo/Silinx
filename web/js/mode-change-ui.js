// Silinx - Project ▸ Change Mode… (#5755, roadmap #5753) and Project Properties' Project Mode (#6182): the project's mode changed by the plan the MCP's set_design_properties mode makes
// (core/mode-change.js). The three modes as New Project's cards (web/js/project-kind-step.js), the project's checked; below
// them what the change does, as it is chosen: going up, what is done (nothing lost; Circuit → Board's board to choose);
// going down, a warning with each thing lost (System down: the node kept, to choose); a refusal disables Change Mode.
// Done: the files moved into the node's folder, the drawings' HDL paths followed, its bench written (#6714), the
// project saved and opened again, each line in the console (a loss a WARNING). A version is kept first (#5740: its label).
import { MODES, modeById, modeOf, modeOn } from '/core/project-mode.js';
import { modeChange, modeChangeText, relinked } from '/core/mode-change.js';
import { systemFileOf, readSystem } from '/core/system-doc.js';
import { VIEW_RE } from '/core/view-hdl.js';
import { SYSTEMS_OFF } from '/core/build-channel.js';
import { art } from './project-kind-step.js';
import { boardOptions } from './device-picker.js';
import { filesState } from './state-files.js';
import { designState } from './state-design.js';
import { api } from './api.js';
import { S, app } from './app.js';
import { dialog, h } from './ui.js';
import { appLog } from './console.js';

// the project's files (the disk's, read now: the file tree of a project just changed may not show its System document
// yet, #6446), its System document's text, the paths its drawings generate
async function context() {
  const tree = (await api.project(S.project.name).catch(() => null))?.fileTree ?? filesState.fileTree;
  const files = (tree || []).filter(f => !/^build\//.test(f));
  const sys = systemFileOf(files);
  const texts = sys ? { [sys]: await api.readFile(S.project.name, sys).catch(() => '') } : {};
  return { files, texts, generated: Object.keys(designState.hdlToSch || {}), system: modeOf(S.project) === 'system' };
}

/** The plan done on the project (`name`): its files moved, its drawings' HDL paths followed, its bench written, its
 *  silinx.json saved; the project opened again. */
export async function apply(name, plan) {
  for (const m of plan.moves) await api.renameFile(name, m.from, m.to);
  if (plan.relink) {
    for (const f of ((await api.project(name)).fileTree || []).filter(x => VIEW_RE.test(x))) {
      const text = relinked(f, await api.readFile(name, f).catch(() => ''), plan.moves);
      if (text != null) await api.writeFile(name, f, text);
    }
  }
  if (plan.write) await api.writeFile(name, plan.write.path, plan.write.text);
  await api.saveProject(name, plan.project);
  await app.openProject(name);
}

// a System's nodes one may keep going down (the FPGA, design and microcontroller nodes; a microcontroller: a processor
// board's project, #5756)
// (its System file's text, read at its path: a bench's or a shield's too, #6477)
// (a System project's nodes: a Circuit or a Board project's bench is no System's, #6834)
const nodesOf = ctx => { const [path, sys] = Object.entries(ctx.texts)[0] ?? []; return sys && ctx.system ? (readSystem(sys, { path }).system?.nodes ?? []).filter(n => ['fpga', 'design', 'mcu'].includes(n.kind)) : []; };

/** A mode change's plan (core/mode-change.js) from the choices: the project `pj`, the mode `to`, its context, the board
 *  chosen (Circuit → Board or System, #6730) and the node kept (System down). */
async function planOf(pj, to, ctx, db, boardId, keep) {
  const { constraintsExtOf } = await import('/packages/silinx-fpga/src/parts.js');
  const b = boardId ? db?.boards.find(x => x.id === boardId) : null;
  return modeChange(pj, to, { ...ctx, board: b?.id ?? null, device: b ? { ...b.device } : null, ext: constraintsExtOf(b ? b.device : pj.device), keep: keep || null });
}

// what a plan does, said under the choice: its refusal, or what is lost going down, or what is done going up
function showPlan(note, r) {
  note.replaceChildren();
  note.classList.toggle('kind-refused', !!r?.error);
  note.classList.toggle('mode-down', !!r?.down);
  if (r?.error) note.append(r.error);
  else if (r?.down) note.append(h('div', {}, 'Going down loses (nothing is deleted from the disk):'), h('ul', {}, ...r.lost.map(l => h('li', {}, l))));
  else if (r) note.append(h('div', {}, 'Nothing is lost:'), h('ul', {}, ...r.done.map(l => h('li', {}, l))));
  note.style.display = r ? '' : 'none';
}

/** The plan `r` from `from` to `to` done on the project `pj`, then its lines in the console (a loss a WARNING). */
async function done(pj, from, to, r) {
  // (Circuit → System, #6730: its Board step first, its constraints written from the board's pins, then its System's)
  if (r.board) {
    await apply(pj.name, { moves: [], relink: false, write: null, project: r.board });
    const b = app.projectBoard();
    if (b && r.board.top) await app.regenerateUcf(b);
  }
  await apply(pj.name, r);
  // (Circuit → Board with a board: its constraints from the board's pins, as Design Properties writes them)
  const board = from === 'circuit' && r.project.board ? app.projectBoard() : null;
  if (board && r.project.top) await app.regenerateUcf(board);
  for (const line of modeChangeText(pj.name, to, r).split('\n')) appLog(line.trim(), line.startsWith('WARNING') ? 'warn' : 'info');
}

/** Project ▸ Change Mode…: the dialog, then the change. */
export async function changeModeDialog() {
  const pj = S.project;
  if (!pj) return;
  const from = modeOf(pj), ctx = await context();
  const db = S.devices || (S.devices = await api.devices().catch(() => null));
  let to = from, r = null;
  const nodes = nodesOf(ctx);
  const boardSel = h('select', {}, ...(db ? boardOptions(db) : [['', 'None Specified']]).map(([v, l]) => h('option', { value: v }, l)));
  const keepSel = h('select', {}, ...nodes.map(n => h('option', { value: n.id }, `${n.id} (${n.kind}${n.board ? `, ${n.board}` : ''})`)));
  const boardRow = h('div', { class: 'form-grid mode-board' }, h('label', {}, 'Evaluation Development Board:'), boardSel);
  const keepRow = h('div', { class: 'form-grid mode-keep' }, h('label', {}, 'Node Kept:'), keepSel);
  const note = h('div', { class: 'hint mode-note' });
  const buttons = [{ label: 'Change Mode', value: true, primary: true, disabled: true }, { label: 'Cancel', value: null }];
  // (the plan read as it is chosen, as Design Properties': busy meanwhile, a plan of a choice made since dropped, #6225)
  let asked = 0;
  const show = async () => {
    const n = ++asked;
    note.dataset.busy = '1';
    boardRow.style.display = from === 'circuit' && to !== 'circuit' ? '' : 'none';   // (to System too, #6730)
    keepRow.style.display = from === 'system' && to !== 'system' && nodes.length > 1 ? '' : 'none';
    const plan = to === from ? null : await planOf(pj, to, ctx, db, boardSel.value, nodes.length ? keepSel.value : null);
    if (n !== asked) return;
    r = plan;
    showPlan(note, r);
    if (buttons[0].el) buttons[0].el.disabled = !r || !!r.error;
    delete note.dataset.busy;
  };
  const card = m => {
    const off = !modeOn(m.id);
    const input = h('input', { type: 'radio', name: 'project-mode', value: m.id, disabled: off, checked: m.id === from });
    input.addEventListener('change', () => { if (input.checked) { to = m.id; show(); } });
    return h('label', { class: `kind-card${off ? ' off' : ''}`, 'data-mode': m.id }, input, art(m.id),
      h('div', { class: 'kind-text' }, h('div', { class: 'kind-name' }, m.label), h('div', { class: 'kind-about' }, m.about),
        off ? h('div', { class: 'kind-not-yet' }, SYSTEMS_OFF) : null));
  };
  boardSel.addEventListener('change', show);
  keepSel.addEventListener('change', show);
  const body = h('div', {}, h('div', { class: 'hint' }, 'Choose the project\'s mode.'),
    h('div', { class: 'kind-cards', role: 'radiogroup' }, ...MODES.map(card)), boardRow, keepRow, note);
  await show();
  const ok = await dialog({ title: 'Change Mode', body, width: 600, buttons, onOpen: show });
  if (!ok) return;
  await show();
  if (!r || r.error) return;
  await done(pj, from, to, r);
}

/**
 * Project Properties' Project Mode (#6182): New Project's three modes (core/project-mode.js MODES, their labels and words),
 * the project's chosen; another one changed as Change Mode… does (core/mode-change.js: the same plan, refusals, losses and
 * console lines). `boardSel`: Design Properties' board, the one Circuit → Board takes; `updated()`: called after each
 * choice's note (OK's state). Returns { rows: the grid's rows,
 * mode(): the mode chosen, changed(): whether it is another, refused(): OK disabled, update(): after a choice, apply():
 * the change done }.
 */
export async function modeField(pj, boardSel, updated = () => {}) {
  const from = modeOf(pj), ctx = await context();
  const db = S.devices || (S.devices = await api.devices().catch(() => null));
  const nodes = nodesOf(ctx);
  // (System: not in a release, #5202; offered only to a System project, its own mode)
  const sel = h('select', { class: 'project-mode' }, ...MODES.filter(m => modeOn(m.id) || m.id === from).map(m => h('option', { value: m.id }, m.label)));
  sel.value = from;
  const about = h('div', { class: 'hint mode-about', style: { gridColumn: '1 / -1', marginTop: '-4px' } });
  const keepSel = h('select', { class: 'mode-keep' }, ...nodes.map(n => h('option', { value: n.id }, `${n.id} (${n.kind}${n.board ? `, ${n.board}` : ''})`)));
  const keepLabel = h('label', {}, 'Node Kept:');
  const note = h('div', { class: 'hint mode-note', style: { gridColumn: '1 / -1' } });
  let r = null;
  // (the plan read as it is chosen: busy meanwhile, OK's state set after)
  const update = async () => {
    const to = sel.value;
    note.dataset.busy = '1';
    about.textContent = modeById(to).about;
    for (const x of [keepLabel, keepSel]) x.style.display = from === 'system' && to !== 'system' && nodes.length > 1 ? '' : 'none';
    r = to === from ? null : await planOf(pj, to, ctx, db, from === 'circuit' && to !== 'circuit' ? boardSel.value : null, nodes.length ? keepSel.value : null);
    showPlan(note, r);
    updated();
    delete note.dataset.busy;
  };
  keepSel.addEventListener('change', update);
  return {
    rows: [h('label', {}, 'Project Mode:'), sel, about, keepLabel, keepSel, note], select: sel, update,
    mode: () => sel.value, changed: () => sel.value !== from, refused: () => !!r?.error,
    apply: async () => { await update(); if (r && !r.error) await done(pj, from, sel.value, r); },
  };
}
