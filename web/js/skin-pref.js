// View ▸ Skin (#6347): the choice of the window's skin, kept in this browser's preferences ('auto', by the date, the
// default; 'none'; or a skin's id). Small on purpose: the menus import it at start-up, the skins themselves
// (web/js/skins.js, core/skins.js and its checks) are loaded after it, and list Silinx's skins here once they are.
// A view setting only, as the theme is: no MCP tool (#2674's exception for the view).

import { prefKey } from './prefs.js';

const SKIN_KEY = prefKey('silinx.skin');
let skins = [], users = [];   // [{ id, name }]: Silinx's skins and the user's, once web/js/skins.js has loaded

/** The stored choice: 'auto' when there is none. */
export function getSkinChoice() {
  try { return globalThis.localStorage?.getItem(SKIN_KEY) || 'auto'; } catch { return 'auto'; }
}
/** Stores a choice and shows it. */
export async function setSkinChoice(choice) {
  try { globalThis.localStorage?.setItem(SKIN_KEY, choice); } catch { /* storage unavailable: this page only */ }
  return (await import('./skins.js')).applySkin();
}
/** web/js/skins.js: the skins View ▸ Skin lists, Silinx's and the user's. */
export function listSkins(builtIn, mine = []) {
  skins = builtIn.map(({ id, name }) => ({ id, name }));
  users = mine.map(({ id, name }) => ({ id, name }));
}

// (the user's skins' dialogs, loaded when one is used)
const userSkins = name => async () => (await import('./skins-user.js'))[name]();

/** View ▸ Skin (and the header's Settings): Automatic, No Skin, Silinx's skins, the user's (their names as they are,
 *  not translated), then making (a skin's JSON), editing, importing, exporting and removing the user's. */
export const skinMenu = () => {
  const c = getSkinChoice(), item = (label, id, raw) => ({ label, checked: c === id, action: () => setSkinChoice(id), ...(raw && { raw }) });
  const none = !users.length && 'You have no skins of your own: New Skin… or Import Skin… adds one';
  return { label: 'Skin', submenu: [item('Automatic (by Date)', 'auto'), item('No Skin', 'none'),
    ...(skins.length ? ['-', ...skins.map(s => item(s.name, s.id))] : []),
    ...(users.length ? ['-', ...users.map(s => item(s.name, s.id, true))] : []),
    '-',
    { label: 'New Skin…', action: userSkins('newSkinDialog') },
    { label: 'Edit Skin…', disabled: !users.length, ...(none && { title: none }), action: userSkins('editSkinDialog') },
    { label: 'Import Skin…', action: userSkins('importSkinDialog') },
    { label: 'Export Skin…', disabled: !users.length, ...(none && { title: none }), action: userSkins('exportSkinDialog') },
    { label: 'Remove Skin…', disabled: !users.length, ...(none && { title: none }), action: userSkins('removeSkinDialog') }] };
};
