// Silinx - Project Properties (#6808): the project's own properties, out of Design Properties (the device's): its Name
// (renamed as Rename Project… does: web/js/project-rename.js, the same checks and messages) and its Project Mode (Circuit,
// Board, System, changed as Change Mode… does: web/js/mode-change-ui.js modeField, the same plan, refusals and losses;
// Circuit → Board takes the board chosen here). The project's right-click menu in the Design pane and the Project menu;
// the MCP's set_project_properties does the same.
import { api } from './api.js';
import { h, dialog } from './ui.js';
import { S } from './app.js';
import { logInfo } from './console.js';
import { boardOptions } from './device-picker.js';
import { select } from './wizards.js';
import { currentProject } from './project.js';
import { SYSTEM_NOTE } from './project-kind-ui.js';
import { isSystemProject } from '/core/project-kind.js';
import { renameProblem } from '/core/project-rename.js';

const field = (label, el) => [h('label', {}, label), el];

export async function projectPropertiesDialog() {
  const pj0 = S.project;
  if (!pj0) return;
  const db = S.devices || (S.devices = await api.devices().catch(() => null));
  const name = h('input', { type: 'text', value: pj0.name, spellcheck: 'false', 'data-no-i18n': '', class: 'project-name' });
  const err = h('div', { class: 'hint rename-project-error', style: { gridColumn: '1 / -1', color: 'var(--error-fg)', minHeight: '16px' } });
  const names = (await api.projects().catch(() => [])).map(p => p.name);
  // (a clash said as Rename Project… says it, #3538)
  const nameProblem = () => {
    const to = name.value.trim();
    if (to === pj0.name) return null;
    const p = renameProblem(pj0.name, to, names);
    return p && (p.status === 409 ? `A${p.message.slice(1)}.` : p.message);
  };
  // (Circuit → Board: the board it takes, shown only then)
  const boardSel = select(boardOptions(db || { boards: [] }), pj0.board || '');
  const buttons = [{ label: 'OK', value: true, primary: true, validate: () => { const m = nameProblem(); err.textContent = m || ''; return !m; } }, { label: 'Cancel', value: null }];
  const mode = await (await import('./mode-change-ui.js')).modeField(pj0, boardSel, () => { if (buttons[0].el) buttons[0].el.disabled = mode.refused(); });
  const from = mode.mode();
  const boardRow = field('Evaluation Development Board:', boardSel);
  const sync = () => {
    for (const x of boardRow) x.style.display = from === 'circuit' && mode.mode() === 'board' ? '' : 'none';
    return mode.update();
  };
  mode.select.addEventListener('change', sync);
  boardSel.addEventListener('change', () => { if (mode.changed()) mode.update(); });
  const r = await dialog({
    title: 'Project Properties', width: 520, buttons,
    body: h('div', { class: 'form-grid' },
      ...field('Name:', name), err,
      ...mode.rows, ...boardRow,
      isSystemProject(pj0) && !pj0.top ? h('div', { class: 'hint', style: { gridColumn: '1 / -1' } }, SYSTEM_NOTE) : null),
    onOpen: () => sync(),
  });
  if (!r) return;
  // (the choices applied to the project as it is now: a reload while the dialog was open replaced it, #2281)
  const pj = await currentProject();
  if (pj?.name !== pj0.name) return;
  const to = name.value.trim();
  const R = to !== pj0.name ? await import('./project-rename.js') : null;
  // (a rename refused now, a process running or the project shared live: said, the mode not changed either)
  const no = R?.renameRefusal(pj0.name);
  if (no) { logInfo(`Rename Project: ${no}.`); return; }
  if (mode.changed()) await mode.apply();
  if (R && S.project?.name === pj0.name) await R.renameOpenProject(pj0.name, to);
}
