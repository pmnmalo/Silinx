// Import Project… and Export Project (.zip)… (#3703): one action each. The export's software chosen in its window, its
// first row (Software:): Silinx (the whole project: silinx.json and every file) or Xilinx ISE (its .xise and its
// sources), or LibreLane (chip) or Tiny Tapeout (chip), a module's project for a chip's flow (#11128, #11129, its fields: web/js/chip-export.js); AMD
// Vivado and Intel Quartus disabled, their reason their tip (core/project-software.js); the choice last
// made kept per viewer (Silinx by default). The import's found in what is chosen (#8837). The export itself: menus.js
// exportProjectZip.
import { api } from './api.js';
import { h, dialog } from './ui.js';
import { S, app } from './app.js';
import { appLog, commandError } from './console.js';   // (the application's lines, under every filter, #4729)
import { prefKey } from './prefs.js';
import { SOFTWARE, SUPPORTED, describesFiles, detectProject, silinxJsonOf } from '/core/project-software.js';
import { projectNameError, projectNameFrom } from '/core/project-name.js';
import { askReplaceProject, field, replaceProjectWith, zipFolderSelection } from './wizards.js';
import { noDevice } from '/core/project-devices.js';
import { chipFields, exportChip } from './chip-export.js';
import { projectChooser, zipListing } from './project-chooser.js';

// what Import Project needs (#4747: said in its dialog, else in the console)
const PICK = 'Select the project folder, a .zip, or a .xise with its sources.', PICK_SILINX = 'Select the project folder or the .zip of the Silinx project.';

const EXPORT_KEY = prefKey('silinx.export-software');
const saved = key => { try { const v = localStorage.getItem(key); return SUPPORTED.includes(v) ? v : 'silinx'; } catch { return 'silinx'; } };
const keep = (key, id) => { try { localStorage.setItem(key, id); } catch { /* this page only */ } };

/** The window's Software: row (form-grid's label and radios) of `list` (SOFTWARE's), `id` checked; onChange(id) when another is chosen.
 *  Returns { el: [label, radios], set(id) }. */
function softwareRow(list, id, onChange, group) {
  const radios = list.map(s => {
    const r = h('input', { type: 'radio', name: group, value: s.id, 'data-field': `software-${s.id}`, checked: s.id === id, disabled: !!s.reason });
    r.addEventListener('change', () => { if (r.checked) onChange(s.id); });
    return { r, el: h('label', { class: `software-${s.id}`, title: s.reason || '', style: { marginRight: '12px', whiteSpace: 'nowrap' } },
      r, h('span', {}, s.reason && !s.chip ? `${s.label} (not yet)` : s.label)) };
  });
  return {
    el: field('Software:', h('div', { class: 'software-row' }, ...radios.map(x => x.el))),
    set: v => { for (const { r } of radios) r.checked = r.value === v; onChange(v); },
  };
}

// ------------------------------------------------------------------ Export Project (.zip)…
const EXPORT_HINTS = {
  silinx: 'The whole Silinx project: silinx.json and every project file (sources, ASM charts, schematics, constraints, simulation files). It opens in Silinx.',
  xilinx: 'A Xilinx ISE 14.7 project: its .xise and its sources, the schematics as ISE schematics, the other drawings and the C sources as their HDL. It opens in Xilinx ISE.',
  tinytapeout: 'A project for Tiny Tapeout, which makes chips of many small designs: one module of the design in its wrapper, with its pins. Check for a Chip runs first; then you give the title, the author and the pins. Silinx submits nothing.',
  librelane: 'A project for LibreLane, which makes the layout of a chip: one module of the design as a flat Verilog file, its settings and its timing constraints. Check for a Chip runs first; a design with an error makes no file.',
};

export async function exportProjectDialog() {
  if (!S.project) return;
  // (a design project's: no Xilinx ISE project of its HDL, #3891; a chip's flow, for its modules, #11128)
  const design = noDevice(S.project), chip = chipFields();
  const list = SOFTWARE.filter(s => !design || s.id === 'silinx' || s.chip).map(s => (s.chip && !chip ? { ...s, reason: 'The project has no HDL module to make a chip of.' } : s));
  const kept = list.find(s => s.id === saved(EXPORT_KEY));
  let software = kept && !kept.reason ? kept.id : 'silinx';
  const hint = h('div', { class: 'hint', style: { marginTop: '10px' } });
  const isChip = id => !!SOFTWARE.find(s => s.id === id)?.chip;
  const show = id => { software = id; hint.textContent = EXPORT_HINTS[id]; if (chip) chip.el.hidden = !isChip(id); };
  const row = softwareRow(list, software, show, 'export-software');
  show(software);
  const r = await dialog({
    title: 'Export Project', width: 620,
    body: h('div', {}, h('div', { class: 'form-grid' }, ...row.el), chip?.el, hint),
    buttons: [{ label: 'Export', primary: true, value: true, validate: () => !isChip(software) || chip.ok() }, { label: 'Cancel', value: null }],
  });
  if (!r) return;
  // (a design project's Silinx, its default, keeps the choice made in another's)
  if (!design || software !== 'silinx') keep(EXPORT_KEY, software);
  if (isChip(software)) await exportChip({ ...chip.value(), kind: software });
  else await (await import('./menus.js')).exportProjectZip(software);
}

// ------------------------------------------------------------------ Import Project…
// One Project: row (#3965, #8837): the project's folder or its file (one Choose… button, its menu the folder's picker
// or the file's, the row a drop target for either, project-chooser.js), then the project's name. No Software: row: the
// format is found in what is chosen (core/project-software.js detectProject, the MCP's import_project's too): a
// silinx.json first, else a .xise; a .xpr or a .qpf / .qsf, or none, refused (said, in the console too, Import
// disabled).
// Silinx: the project's folder (the folder with its silinx.json: its files but the hidden ones and build/, as its
// export, core/project-folder.js), or a .zip made with Export Project (.zip)… to Silinx (silinx.json + every project
// file); in the browser edition also a project bundle (.silinx.json) of its File ▸ Download Project Bundle before
// #3548, read as such a zip.
// Xilinx ISE: the project's folder (the folder with its .xise), a .zip of that folder, or a .xise with its sources.
const FILE_ACCEPT = '.zip,.xise,.v,.vhd,.vhdl,.ucf,.pcf,.lpf,.cst';
const IMPORT_HINT = ['Import a Silinx project (the folder with its silinx.json, or a .zip of it, e.g. one exported with File ▸ Export Project (.zip)…) or a Xilinx ISE project (the folder with its .xise, a .zip of it, or the .xise with its sources): choose it, or drop it on the Project row. Its format is found in its files. ',
  'Build folders, ISE output files and hidden files are not imported.'];
const folderName = files => (files[0]?.webkitRelativePath || '').split('/')[0];

/** The project of the files picked (core/project-software.js detectProject: a zip's entries, the .xise picked; a
 *  project bundle of the browser edition, a Silinx project's). */
async function pickedProject(files) {
  const xise = files.filter(f => /\.xise$/i.test(f.name));
  if (xise.length) return detectProject(xise.map(f => f.name));
  const zf = files.find(f => /\.zip$/i.test(f.name));
  if (!zf) {
    const bundle = api.standalone && files.find(f => /\.json$/i.test(f.name));
    return bundle ? { software: 'silinx', path: bundle.name, found: `Silinx project: ${bundle.name}` } : detectProject(files.map(f => f.name));
  }
  let z;
  try { z = await zipListing(zf); } catch (e) { return { error: `${zf.name}: not a zip Silinx reads (${e.message})` }; }
  return detectProject(z.names, null, { silinxProject: z.silinxJson == null || describesFiles(z.silinxJson) });
}
/** A folder's project (#8849: its silinx.json read, a Silinx project's description or Silinx's settings beside a .xise). */
async function folderProject(folder) {
  const paths = folder.map(f => f.webkitRelativePath || f.name), pj = silinxJsonOf(paths);
  const text = pj ? await folder[paths.indexOf(pj)].text().catch(() => '') : null;
  return detectProject(paths, null, { silinxProject: text == null || describesFiles(text) });
}

export async function importProjectDialog() {
  // what was chosen: a folder's files (each its webkitRelativePath) or the files picked; the project found in it
  let chosen = { folder: [], files: [] }, found = null, turn = 0, logged = null;
  const name = h('input', { type: 'text', placeholder: 'new project name' });
  const info = h('div', { class: 'hint', style: { minHeight: '16px' } });
  const hint = h('div', { class: 'hint', style: { marginTop: '10px' } }, ...IMPORT_HINT);
  const importBtn = { label: 'Import', primary: true, value: true, disabled: true };
  const suggest = n => { if (!name.value && n) name.value = projectNameFrom(n); };
  // what was found: said in the dialog (beside the fields, #4747), a refusal in the console too, Import enabled for a
  // project Silinx reads
  const said = r => {
    found = r;
    info.textContent = r.error || r.found;
    if (importBtn.el) importBtn.el.disabled = !!r.error;
    // (once: the same choice given again, Chrome's folder picker's second change, not said twice)
    if (r.error && r.error !== logged) commandError('Import Project', r.error);
    logged = r.error || null;
  };
  const chooser = projectChooser(async ({ folder, files }) => {
    const mine = ++turn;
    chosen = { folder: folder || [], files: files || [] };
    // (Import disabled while what was chosen is read: a zip's entries)
    found = null;
    if (importBtn.el) importBtn.el.disabled = true;
    if (folder) {
      const r = await folderProject(folder);
      if (mine !== turn) return;
      suggest(r.software === 'xilinx' && !r.error ? r.path.split('/').pop() : folderName(folder));
      return said(r);
    }
    const f = files.find(x => /\.(zip|xise|json)$/i.test(x.name)) || files[0];
    if (f) suggest(f.name);
    const r = await pickedProject(files);
    if (mine === turn) said(r);
  });
  chooser.setFiles({ label: '.zip / .xise file(s)…', multiple: true, accept: api.standalone ? `${FILE_ACCEPT},.json` : FILE_ACCEPT });
  const importProblem = () => {
    if (!found) return PICK;
    if (found.error) return found.error;
    const typed = name.value.trim();
    return typed ? projectNameError(typed) : null;
  };
  importBtn.validate = () => { const m = importProblem(); if (m) info.textContent = m; return !m; };
  const r = await dialog({
    title: 'Import Project', width: 600,
    body: h('div', {},
      hint,
      h('div', { class: 'form-grid', style: { marginTop: '10px' } },
        ...field('Project:', chooser.el),
        ...field('Project name:', name)),
      info),
    buttons: [importBtn, { label: 'Cancel', value: null }],
  });
  if (!r) return;
  return found.software === 'xilinx' ? importIse(chosen.files, chosen.folder, name.value.trim()) : importSilinx(chosen.files[0], chosen.folder, name.value.trim());
}

async function importIse(files, dirFiles, typed) {
  const zf = files.find(f => /\.zip$/i.test(f.name));
  const xf = files.find(f => /\.xise$/i.test(f.name));
  if (!dirFiles.length && !zf && !xf) return commandError('Import Project', PICK);
  const folder = (dirFiles[0]?.webkitRelativePath || '').split('/')[0];
  const pname = typed || projectNameFrom((zf || xf)?.name || folder) || 'imported';
  if (projectNameError(pname)) return commandError('Import Project', projectNameError(pname));
  if (!await askReplaceProject(pname)) return;
  try {
    const res = await replaceProjectWith(pname, async () => {
      if (dirFiles.length) {
        const z = await zipFolderSelection(dirFiles);
        appLog(`Importing folder '${z.rootName}': ${z.count} file(s)${z.skipped ? `, ${z.skipped} ISE output/hidden file(s) skipped` : ''}.`, 'info');
        return api.importZip(pname, z.blob);
      }
      if (zf) return api.importZip(pname, zf);
      const others = {};
      for (const f of files.filter(f => f !== xf)) others[f.name] = await f.text();
      return api.importXise({ name: pname, xise: await xf.text(), files: others });
    });
    await app.openProject(pname);
    app.showOpenedPage();
    const n = res?.project?.files?.length ?? 0;
    appLog(`Imported Xilinx ISE project '${pname}' (${n} source file(s)${res?.extra?.length ? `, ${res.extra.length} other file(s)` : ''}).`, 'ok');
    if (res?.missing?.length) appLog(`WARNING: files referenced by the .xise but not found: ${res.missing.join(', ')}`, 'warn');
    for (const w of res?.warnings || []) appLog(`WARNING: ${w}`, 'warn');
  } catch (e) { commandError('Import Project', e.message); }
}

async function importSilinx(zf, dirFiles, typed) {
  if (!dirFiles.length && !zf) return commandError('Import Project', PICK_SILINX);
  const pname = typed || projectNameFrom(zf?.name || folderName(dirFiles)) || 'imported';
  if (projectNameError(pname)) return commandError('Import Project', projectNameError(pname));
  if (!await askReplaceProject(pname)) return;
  try {
    const res = await replaceProjectWith(pname, async () => {
      if (!dirFiles.length) return api.importZip(pname, zf);
      // the folder as its export's zip (#3965): through the same import, its checks and its messages
      const z = await zipFolderSelection(dirFiles, 'silinx');
      appLog(`Importing folder '${z.rootName}': ${z.count} file(s)${z.skipped ? `, ${z.skipped} build/hidden file(s) skipped` : ''}.`, 'info');
      return api.importZip(pname, z.blob);
    });
    await app.openProject(pname);
    app.showOpenedPage();
    appLog(`Imported Silinx project '${pname}' (${res?.project?.files?.length ?? 0} source file(s)${res?.extra?.length ? `, ${res.extra.length} other file(s)` : ''}).`, 'ok');
    if (res?.missing?.length) appLog(`WARNING: files listed in silinx.json but not in the ${dirFiles.length ? 'folder' : 'zip'}: ${res.missing.join(', ')}`, 'warn');
    // (what the import dropped: an entry that would leave the project, a broken silinx.json field, #483)
    for (const w of res?.warnings || []) appLog(`WARNING: ${w}`, 'warn');
  } catch (e) { commandError('Import Project', e.message); }
}
