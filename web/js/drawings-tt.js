// The truth tables (#405: out of drawings.js): a table (.bool.json, .tt.json before #2065) opened in its editor and kept in sync with its HDL
// module (the table its base, #1176), the module a table is read back from, a table loaded from a module, and the table's schematic
// view (#694).
import { everyModule } from './place-modules.js';
import { S, activateDoc, findDoc, flushDoc, openDoc, openFile, setDirty } from './app.js';
import { confirmDlg, dialog, h, popupMenu, removeItems } from './ui.js';   // (removeItems: its one Remove, #7625)
import { api } from './api.js';
import { commandError, log, logError, uiLog } from './console.js';
import { saveAll } from './processes.js';
import { removeModule, topMenuItem } from './design.js';
import { renameDialog } from './rename.js';
import {
  clashItem, drawnTop, newerOnly, setViewAsTop, syncDrawingHdl
} from './drawings.js';
import { designSources as ttDesignSources } from './design-sources.js';   // (not tbwizard.js's: the wizard loads on first use, #8698)
import { following, followNotice, editsDrawingHere } from './collab-state.js';
import { phoneOnly } from './phone-readonly.js';
import { syncState } from './state-sync.js';
import { panes } from './state-panes.js';
import { designState } from './state-design.js';
import { schMessage } from './sch-messages.js';
import { TABLE_RE } from '/core/drawing-kinds.js';

// ---- truth tables (.bool.json, .tt.json): table -> HDL module, synchronized like ASM charts
// The generated HDL module is linked by generatedFile: every change of the table rewrites it (its HDL
// file is read-only, #1176). Boolean Algebra / Karnaugh Map editor: truthtable.js; logic: core/logic.js.

export async function openTt(path) {
  const id = `tt:${path}`;
  if (findDoc(id)) return activateDoc(findDoc(id));
  let model, text;
  const pj = S.project.name;
  try { model = JSON.parse(text = await api.readFile(pj, path)); }
  catch (e) { logError(`cannot open ${path}: ${e.message}`); return; }
  const { mountTtEditor } = await import('./truthtable.js');
  if (S.project?.name !== pj) return;   // another project opened meanwhile: not its drawing (#1231)
  openDoc({
    id, path, title: path.split('/').pop(), icon: 'algebra',
    create(el, d) {
      const host = h('div', { class: 'doc-body' });
      el.append(host);
      const ed = mountTtEditor(host, {
        model,   // (its ⋮ menu: its Notation, no HDL Language, #4159: Source Properties choose it)
        onChange: (m, o) => { setDirty(d, true, o); refreshTtSchematic(path, m); },
        linkInfo: () => { const f = designState.schOwners?.[path]; return f ? { file: f, why: syncState.outOfSync?.[f] } : null; },
        onOpenFile: f => openFile(f),
        onFromModule: () => loadTtFromModule(path),
        log: (text, cls) => log(text, cls),   // (its notes: no K-map past 6 inputs, a result not proven minimal, #3939)
        ...(following() && !editsDrawingHere(path) ? { readOnly: true, banner: followNotice() } : { ...phoneOnly(), ...newerOnly(path, model) }),   // (a project followed, #3181; but an editor's link edits it live, #3183; one a newer Silinx saved, #4756)
      });
      d.ttEditor = ed; d.had = text;
      return {
        save: async (opts) => {
          if (!await (await import('./docs-written.js')).saveText(d, path, JSON.stringify(ed.getModel(), null, 2), opts)) return { refused: true };
          setDirty(d, false);
          syncDrawingHdl(path).catch(e => uiLog(`WARNING: HDL not synchronized: ${e.message}`, 'warn'));
        },
        destroy: () => ed.destroy?.(),
      };
    },
  });
}
const ttModel = async path => { const d = findDoc(`tt:${path}`); if (d?.ttEditor) { await flushDoc(d); return d.ttEditor.getModel(); } return JSON.parse(await api.readFile(S.project.name, path)); };

// the table `old` made again from its HDL module (by exhaustive simulation of it, the don't cares
// written in its comments kept); throws why it cannot be
export async function ttFromHdl(hdlPath, old) {
  const mods = everyModule().filter(m => m.file === hdlPath && m.kind !== 'package');
  const mod = mods.find(m => m.name.toLowerCase() === String(old.name || '').toLowerCase()) || mods[0];
  if (!mod) throw new Error(`${hdlPath.split('/').pop()} has no module`);
  const { truthTableFromModule, dontCaresInHdl, normalizeTable, MAX_EDIT_INPUTS } = await import('/core/logic.js');
  const t = truthTableFromModule(ttDesignSources(), mod.name, { maxInputs: MAX_EDIT_INPUTS });
  // don't cares written in the HDL comments ("don't care: f = d(3, 5)")
  const dcs = dontCaresInHdl(designState.sources.find(x => x.path === hdlPath)?.text);
  for (const o of t.outputs) for (const r of dcs[o.toLowerCase()] || []) if (r >= 0 && r < t.table[o].length) t.table[o] = t.table[o].slice(0, r) + 'X' + t.table[o].slice(r + 1);
  const exprs = {};
  for (const o of t.outputs) if (old.exprs?.[o] && old.table?.[o] === t.table[o] && JSON.stringify(old.inputs) === JSON.stringify(t.inputs)) exprs[o] = old.exprs[o];
  return normalizeTable({ ...old, base: undefined, name: t.name, inputs: t.inputs, outputs: t.outputs, table: t.table, exprs, lang: /\.v$/i.test(hdlPath) ? 'verilog' : 'vhdl', generatedFile: hdlPath });
}

// pick a combinational module of the project
async function pickModule(title, exclude) {
  const mods = designState.modules.filter(m => m.role === 'design' && m.kind !== 'package' && m.file !== exclude);
  if (!mods.length) { commandError(title, 'The project has no design modules.'); return null; }
  const { MAX_EDIT_INPUTS } = await import('/core/logic.js');   // (the limit truthTableFromModule is given, #4117)
  const sel = h('select', { style: { width: '100%' } }, ...mods.map(m => h('option', { value: m.name, selected: m.name === panes.sel?.module }, `${m.name} (${m.file})`)));
  const ok = await dialog({ title, width: 480, body: h('div', {}, h('div', { class: 'hint' }, `Combinational module (at most ${MAX_EDIT_INPUTS} input bits): its truth table is computed by simulating every input combination.`), h('div', { style: { marginTop: '8px' } }, sel)),
    buttons: [{ label: 'OK', primary: true, value: true }, { label: 'Cancel', value: null }] });
  return ok ? sel.value : null;
}
async function moduleTable(title, mod) {
  if (!await saveAll()) return null;
  const { truthTableFromModule } = await import('/core/logic.js');
  try { return truthTableFromModule(ttDesignSources(), mod); }
  catch (e) { commandError(title, e.message); return null; }
}

// "Algebra from Module…" in the editor: replace the table's contents
async function loadTtFromModule(ttPath) {
  const T = 'Algebra from Module';
  const d = findDoc(`tt:${ttPath}`);
  const m = d?.ttEditor?.getModel();
  const mod = await pickModule(T, m?.generatedFile);
  if (!mod) return;
  const t = await moduleTable(T, mod);
  if (!t || !d?.ttEditor) return;
  if (!await confirmDlg(T, `Replace the contents of ${ttPath.split('/').pop()} by the truth table of '${mod}' (${t.inputs.length} input(s), ${t.outputs.length} output(s))?`)) return;
  const { withModuleTable, moduleTableText } = await import('/core/logic.js');   // (the MCP's set_output_logic from_module's, #8614)
  d.ttEditor.setModel(withModuleTable(d.ttEditor.getModel(), t));
  setDirty(d, true); refreshTtSchematic(ttPath, d.ttEditor.getModel());
  for (const w of t.warnings) uiLog(`WARNING: ${w}`, 'warn');
  uiLog(moduleTableText(ttPath, mod, t), 'ok');
}

// The schematic of a truth table (#694): always generated from the table, in its HDL logic form (the
// gates of its HDL's expressions: core/logic.js schematicFromTable), a read-only view of its module (a
// badge of its row in the Design pane), redrawn whenever the table changes. Not a file of the project.
// Simulate tries it out on the drawing (#946).
async function ttSchematicDoc(model) {
  const { schematicFromTable, validateTable, normalizeTable } = await import('/core/logic.js');
  const m = normalizeTable(model);
  const errs = validateTable(m).filter(x => x.severity !== 'warning');
  return errs.length ? { errors: errs.map(x => x.message) } : { doc: schematicFromTable(m) };
}
export async function openTtSchematic(ttPath) {
  const id = `ttsch:${ttPath}`;
  if (findDoc(id)) return activateDoc(findDoc(id));
  let model;
  try { model = await ttModel(ttPath); } catch (e) { logError(`cannot open ${ttPath}: ${e.message}`); return; }
  const { mountSchEditor } = await import('./sch-editor.js');
  const first = await ttSchematicDoc(model);
  openDoc({
    id, title: `${ttPath.split('/').pop().replace(TABLE_RE, '')} (Schematic)`, icon: 'schematic',
    create(el, d) {
      const host = h('div', { class: 'doc-body' });
      el.append(host);
      // (not editable, but simulated in place: its inputs clicked, its outputs those of the table, #946)
      const ed = mountSchEditor(host, { doc: first.doc, readOnly: true, simulate: true, onMessage: schMessage(ttPath.split('/').pop()) });   // (Try it's notes, #8599)
      d.viewer = ed;
      // (where it comes from at the end of its toolbar, as the generated HDL's banner, #1193)
      d.showTt = ({ doc, errors }) => {
        const link = h('a', { onclick: () => openTt(ttPath) }, ttPath.split('/').pop());
        ed.setBanner(errors ? h('span', { class: 'gen-banner read-only out-of-sync' }, 'Read-only, not in sync with ', link, ` — the truth table has errors: ${errors.join('; ')}`)
          : h('span', { class: 'gen-banner read-only' }, 'Read-only, generated from ', link));
        if (!errors) ed.setDoc(doc);
      };
      d.showTt(first);
      return { destroy: () => ed.destroy?.() };
    },
  });
}
// the table changed (edited, or read back from its HDL): its schematic, when open, follows
let ttSchT = null;
export function refreshTtSchematic(ttPath, model) {
  if (!findDoc(`ttsch:${ttPath}`)) return;
  clearTimeout(ttSchT);
  ttSchT = setTimeout(async () => { const d = findDoc(`ttsch:${ttPath}`); if (d?.showTt) d.showTt(await ttSchematicDoc(model)); }, 150);
}

export function ttContextMenu(e, file, moves = []) {
  popupMenu([
    { label: 'Open', action: () => openTt(file) },
    topMenuItem(drawnTop(file), () => setViewAsTop(file), file),
    { label: 'Rename…', action: () => renameDialog(file) },
    { label: 'Duplicate…', action: () => import('./design-duplicate.js').then(m => m.duplicateDialog(file)) },   // (#5862; a microcontroller's drawing's moves after it, #7803)
    ...moves,
    ...removeItems((how, use) => removeModule(file, how, use), e),   // (after Duplicate, #5897; its row's Library use, #7625)
    clashItem(file),
  ].filter(Boolean), e.clientX, e.clientY);
}
