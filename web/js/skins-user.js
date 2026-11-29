// The user's own skins (#6347): View ▸ Skin ▸ Import Skin…, Export Skin…, Remove Skin…. A skin's file comes in only
// from the file the user picks here, as data: core/skin-store.js checks it (core/skin-check.js, its drawings rebuilt
// by core/skin-svg.js) and keeps what passed in this browser's preferences (web/js/skins.js). Nothing of the file is
// run, put in the page as markup or sent anywhere; its name and the skin's are shown as text. The console's lines
// that quote a file's or a skin's text take no button from it (action: []: no Trust Project or WinUSB help inferred
// from a text from outside). A view setting of this browser, as the theme: no MCP tool (core/mcp-parity.js).

import { h, dialog, downloadText } from './ui.js';
import { appLog, logError } from './console.js';
import { field } from './wizards.js';
import { addSkin, removeSkin, skinFile } from '/core/skin-store.js';
import { SkinError, SKIN_LIMITS } from '/core/skin-check.js';
import { getUserSkins, keepUserSkins } from './skins.js';
import { getSkinChoice, setSkinChoice } from './skin-pref.js';

// a file's name as the console says it: its last part, at most 60 characters
const fileName = f => { const n = String(f.name || '').split(/[\\/]/).pop(); return n.length > 60 ? `${n.slice(0, 57)}…` : n; };
const refuse = (f, why) => { appLog(`ERROR: The skin file '${fileName(f)}' was not imported: ${why}.`, 'err', { action: [] }); return null; };

/** Imports a skin's file (a File): kept and chosen; null when it is refused (said in the console). */
async function importSkinFile(f) {
  if (!f) return null;
  // (a file too big is not read at all)
  if (f.size > SKIN_LIMITS.bytes) return refuse(f, `the skin's file is over ${SKIN_LIMITS.bytes / 1024} KB`);
  let r;
  try { r = addSkin(getUserSkins(), await f.text()); } catch (e) { if (e instanceof SkinError) return refuse(f, e.message); throw e; }
  try { keepUserSkins(r.skins); } catch (e) { return refuse(f, `this browser did not keep it (${e.message})`); }
  await setSkinChoice(r.skin.id);
  appLog(`Skin "${r.skin.name}" ${r.replaced ? 'replaced' : 'imported'} from '${fileName(f)}' and shown (View ▸ Skin).`, 'ok', { action: [] });
  return r.skin;
}

/** View ▸ Skin ▸ Import Skin…: a skin's file picked, then imported. */
export async function importSkinDialog() {
  const inp = h('input', { type: 'file', accept: '.json,application/json', 'data-field': 'skin-file' });
  const info = h('div', { class: 'hint', style: { minHeight: '16px' } });
  const ok = await dialog({
    title: 'Import Skin', width: 520,
    body: h('div', {},
      h('div', { class: 'hint' }, 'A skin\'s file (.json): colours and small drawings for the window\'s frame, checked before it is kept in this browser.'),
      h('div', { class: 'form-grid', style: { marginTop: '10px' } }, ...field('Skin file:', inp)),
      info),
    buttons: [{ label: 'Import', primary: true, value: true, validate: () => { if (!inp.files.length) info.textContent = 'Choose a skin\'s file.'; return inp.files.length > 0; } },
      { label: 'Cancel', value: null }],
  });
  if (!ok) return null;
  return importSkinFile(inp.files[0]);
}

// a dialog that picks one of the user's skins (their names as they are), for Export and Remove
async function pickSkin(title, label) {
  const skins = getUserSkins();
  if (!skins.length) return null;
  const sel = h('select', { 'data-field': 'skin' }, ...skins.map(s => h('option', { value: s.id, 'data-no-i18n': '' }, s.name)));
  const cur = skins.find(s => s.id === getSkinChoice());
  if (cur) sel.value = cur.id;
  const ok = await dialog({ title, body: h('div', { class: 'form-grid' }, ...field('Skin:', sel)), buttons: [{ label, primary: true, value: true }, { label: 'Cancel', value: null }] });
  return ok ? skins.find(s => s.id === sel.value) ?? null : null;
}

/** View ▸ Skin ▸ Export Skin…: one of the user's skins saved as its file (the manifest that passed the check). */
export async function exportSkinDialog() {
  const s = await pickSkin('Export Skin', 'Export');
  if (!s) return null;
  const { name, text } = skinFile(s);
  downloadText(name, text, 'application/json');
  appLog(`Skin "${s.name}" exported as ${name}.`, 'ok', { action: [] });
  return name;
}

/** View ▸ Skin ▸ Remove Skin…: one of the user's skins removed from this browser (the choice back to Automatic when it
 *  was the one chosen). */
export async function removeSkinDialog() {
  const s = await pickSkin('Remove Skin', 'Remove');
  if (!s) return null;
  try { keepUserSkins(removeSkin(getUserSkins(), s.id)); } catch (e) { logError(`The skin was not removed: this browser did not keep the change (${e.message}).`); return null; }
  if (getSkinChoice() === s.id) await setSkinChoice('auto');
  appLog(`Skin "${s.name}" removed from this browser.`, 'ok', { action: [] });
  return s.id;
}
