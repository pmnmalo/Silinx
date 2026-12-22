// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Change… a processor board in the interface (#7604's second part, core/device-change-mcu.js): a dialog of New Project's
// fields for a processor board (Device Type, Evaluation Development Board, a Pico's Python Firmware: its type's boards, and,
// its program in MicroPython, the other types' that run it) and what the change does; then one command, its Undo the
// project's, a version kept first: the bench written with the new board where the old one was (its name its old board's
// default: the new board's, its folder with it), a single device project's board its silinx.json's too. The MCP's
// change_device the same (server/mcp-device-change.js). Loaded when used, by web/js/device-change-ui.js.
import { S } from './app.js';
import { pageStore } from './page-store.js';
import { h, dialog } from './ui.js';
import { commandError } from './console.js';
import { t } from './i18n.js';
import { field } from './wizards.js';
import { filesState } from './state-files.js';
import { benchNow } from './bench-now.js';
import { mcuBoard, mcuType } from '/core/bench-doc.js';
import { BOARD_TYPES } from '/core/processor-board.js';
import { RUNTIME_NAMES } from '/core/rp2040-firmware.js';
import { partDef, partDefOf } from '/core/circuit-parts.js';
import { loadMcuChips } from '/core/mcu-chip-index.js';
import * as M from '/core/device-change-mcu.js';

const tree = () => filesState.fileTree || [];
const named = (p) => String(p.label || p.id);
// the names a new name may not take: the bench's other devices', the project's root folders
const taken = (m, p) => [...m.parts.filter((x) => x !== p).map(named), ...tree().map((f) => f.split('/')[0])];

// the dialog: { board, runtime }, or null
async function choose(m, p) {
  // (its own first: its board, or its bare chip, #7675)
  const d0 = partDefOf(p), now = mcuBoard(d0.board), targets = [{ id: p.type, name: d0.kind === 'chip' ? d0.title : now.name, type: BOARD_TYPES.find((x) => x.id === mcuType(now))?.label }, ...M.processorTargets(p, M.processorLanguage(p))];
  const types = [...new Set(targets.map((x) => x.type))];
  const typeSel = h('select', { class: 'chg-type' }, ...types.map((x) => h('option', { value: x, 'data-no-i18n': 'true' }, x)));
  const boardSel = h('select', { class: 'chg-board' }), runtimeSel = h('select', { class: 'chg-runtime' });
  const runtimeRow = field('Python Firmware:', runtimeSel);
  const said = h('ul', { class: 'chg-lines' });
  const fill = () => {
    boardSel.replaceChildren(...targets.filter((x) => x.type === typeSel.value).map((x) => h('option', { value: x.id, selected: x.id === p.type, 'data-no-i18n': 'true' }, x.name)));
    runtimes();
  };
  const runtimes = () => {
    const rs = (M.processorLanguage(p) === 'c' ? null : mcuBoard(partDef(boardSel.value)?.board)?.runtimes) ?? [], own = p.runtime ?? now.runtimes?.[0];
    runtimeSel.replaceChildren(...rs.map((r) => h('option', { value: r, selected: r === (rs.includes(own) ? own : rs[0]), 'data-no-i18n': 'true' }, RUNTIME_NAMES[r] ?? r)));
    for (const x of runtimeRow) x.style.display = rs.length ? '' : 'none';
    preview();
  };
  const chosen = () => ({ board: boardSel.value, runtime: runtimeSel.options.length ? runtimeSel.value : null });
  const preview = () => {
    const c = chosen(), r = M.changedProcessorPart(m, p.id, c.board, { runtime: c.runtime, taken: taken(m, p) });
    const lines = r.error ? [r.error] : [...r.lines.filter((l) => !/ now, where it was$/.test(l)), ...(r.name !== named(p) ? [`${named(p)}: named ${r.name}, its folder with it`] : [])];
    said.replaceChildren(...lines.map((l) => h('li', {}, t(l.replace(/^WARNING: /, '')))));   // (in the page's language as they change)
  };
  typeSel.addEventListener('change', fill);
  boardSel.addEventListener('change', runtimes);
  runtimeSel.addEventListener('change', preview);
  fill();
  const ok = await dialog({
    title: 'Change Device', width: 560, className: 'device-change-board',
    body: h('div', {}, h('p', {}, `${named(p)}, its ${partDefOf(p)?.title ?? p.type}, becomes:`),
      h('div', { class: 'form-grid' }, ...field('Device Type:', typeSel), ...field('Evaluation Development Board:', boardSel), ...runtimeRow),
      h('p', {}, 'What changes:'), said, h('p', {}, 'A version of the project is kept first; one Undo brings it back.')),
    buttons: [{ label: 'Change', value: true, primary: true }, { label: 'Cancel', value: null }],
  });
  return ok ? chosen() : null;
}

/** The bench `ed`'s processor board's part `p` changed for another (#7604): the dialog, then one command. */
export async function changeProcessorPart(ed, p) {
  await loadMcuChips();   // (its bare chips' pins, #7675: a target, or itself)
  const c = await choose(ed.getModel(), p);
  if (!c) return;
  const { changeWhole, uiHooks } = await import('./device-change-ui.js');
  await changeWhole(named(p), async () => {
    const m = (await benchNow([p])).model, own = m.parts.find((x) => x.id === p.id);
    const r = M.changedProcessorPart(m, p.id, c.board, { runtime: c.runtime, taken: taken(m, own) });
    if (r.error) { commandError('Change Device', r.error); return; }
    // (its steps core/device-change-apply.js's, the MCP's change_device's too, #7731)
    const A = await import('/core/device-change-apply.js');
    await A.changeProcessor(pageStore(), S.project.name, m, own, r, uiHooks());
    await (await import('./project.js')).reloadProject();
  });
}
