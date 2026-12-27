// The simulator's wave configurations as files of the project (#1019): Save Wave Configuration writes the wave
// window's (web/js/isim-wcfg.js) to a .wcfg file, next to the simulated module's source unless another name is given;
// Load Wave Configuration offers the project's .wcfg files, the module's own first. Every change of the waves is
// saved at once to the module's own (#9136: <its folder>/<module>.wcfg, ownWcfgPath), as a drawing's edits are, and the
// simulation opens with it. wcfgFiles(mod) is SSim's opts.wcfg (web/js/viewers.js runSimulation), openWcfgFiles(mod) the
// same with the waves saved last; the paths (wcfgPath, wcfgList, ownWcfgPath) are core/wcfg.js's.
import { ownWcfgPath, wcfgList, wcfgPath } from '/core/wcfg.js';
import { api } from './api.js';
import { h, confirmDlg, dialog, promptDlg } from './ui.js';
import { commandError, commandInfo } from './console.js';
import { S } from './app.js';
import { moduleOf } from './place-modules.js';
import { reloadProject } from './project.js';
import { filesState } from './state-files.js';

const SAVE = 'Save Wave Configuration', LOAD = 'Load Wave Configuration';

const projectFiles = () => filesState.diskTree || filesState.fileTree || [];

/** SSim's opts.wcfg for a simulation of `mod` (`of` its file, several places with one of its name, #11301): { save(text), load() }. */
export function wcfgFiles(mod, of = null) {
  let last = null;   // the file saved or loaded last: offered first
  const dir = () => { const f = moduleOf(mod, of)?.file || ''; return f.includes('/') ? f.replace(/\/[^/]*$/, '/') : ''; };
  return {
    async save(text) {
      const v = await promptDlg(SAVE, 'File name in the project:', last || `${dir()}${mod}.wcfg`);
      if (v == null) return null;
      const path = wcfgPath(v);
      if (!path) { await commandError(SAVE, `'${v}' is not a valid file name (letters, digits, _ . - and folders; .wcfg).`); return null; }
      // (the module's own, its waves saved there at each change, #9136: replaced without asking)
      if (path !== ownWcfgPath(moduleOf(mod, of)?.file, mod) && projectFiles().includes(path) && !await confirmDlg(SAVE, `${path} already exists. Overwrite it?`)) return null;
      await api.writeFile(S.project.name, path, text);
      last = path;
      await reloadProject();
      return path;
    },
    async load() {
      const files = wcfgList(projectFiles(), mod);
      if (!files.length) { await commandInfo(LOAD, 'The project has no wave configuration (.wcfg) yet: save one first.'); return null; }
      const sel = h('select', { style: { width: '100%' }, 'data-no-i18n': true }, ...files.map(f => h('option', { value: f }, f)));
      if (last && files.includes(last)) sel.value = last;
      const path = await dialog({ title: LOAD, width: 420, body: h('div', {}, h('label', {}, 'Wave configuration:'), sel),
        buttons: [{ label: 'Load', primary: true, value: () => sel.value }, { label: 'Cancel', value: null }] });
      if (!path) return null;
      const text = await api.readFile(S.project.name, path);
      last = path;
      return { name: path, text };
    },
  };
}

/**
 * wcfgFiles(mod) of the behavioural simulation (#9136): its waves saved at each change (autosave(text), the module's own
 * file written, the project read again when it is a new file) and opened with the ones saved last (`initial`).
 */
export async function openWcfgFiles(mod, of = null) {
  const files = wcfgFiles(mod, of), path = ownWcfgPath(moduleOf(mod, of)?.file, mod);
  const project = S.project?.name;   // (a write after the project closed: still its)
  files.autosave = async (text) => {
    if (!project || !path) return null;
    const isNew = !projectFiles().includes(path);
    await api.writeFile(project, path, text);
    if (isNew && S.project?.name === project) await reloadProject();
    return path;
  };
  if (path && projectFiles().includes(path)) {
    try { files.initial = { name: path, text: await api.readFile(S.project.name, path) }; } catch { /* (unread: the default waves) */ }
  }
  return files;
}
