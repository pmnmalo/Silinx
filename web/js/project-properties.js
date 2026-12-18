// Silinx - Project Properties (#6808): the project's own properties, out of Design Properties (the device's): its Name
// (renamed as Rename Project… does: web/js/project-rename.js, the same checks and messages). No Project Mode since #6906:
// what the project is comes from its bench (a device placed or taken off, web/js/bench-shape-ui.js). The project's
// right-click menu in the Design pane and the Project menu; the MCP's set_project_properties does the same.
import { api } from './api.js';
import { h, dialog } from './ui.js';
import { S } from './app.js';
import { logInfo } from './console.js';
import { currentProject } from './project.js';
import { DEVICES_NOTE } from './project-start-ui.js';
import { systemOnBench } from '/core/project-devices.js';
import { renameProblem } from '/core/project-rename.js';

const field = (label, el) => [h('label', {}, label), el];

export async function projectPropertiesDialog() {
  const pj0 = S.project;
  if (!pj0) return;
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
  const buttons = [{ label: 'OK', value: true, primary: true, validate: () => { const m = nameProblem(); err.textContent = m || ''; return !m; } }, { label: 'Cancel', value: null }];
  const r = await dialog({
    title: 'Project Properties', width: 520, buttons,
    body: h('div', { class: 'form-grid' },
      ...field('Name:', name), err,
      systemOnBench(pj0) && !pj0.top ? h('div', { class: 'hint', style: { gridColumn: '1 / -1' } }, DEVICES_NOTE) : null),
  });
  if (!r) return;
  // (the choices applied to the project as it is now: a reload while the dialog was open replaced it, #2281)
  const pj = await currentProject();
  if (pj?.name !== pj0.name) return;
  const to = name.value.trim();
  const R = to !== pj0.name ? await import('./project-rename.js') : null;
  // (a rename refused now, a process running or the project shared live: said)
  const no = R?.renameRefusal(pj0.name);
  if (no) { logInfo(`Rename Project: ${no}.`); return; }
  if (R && S.project?.name === pj0.name) await R.renameOpenProject(pj0.name, to);
}
