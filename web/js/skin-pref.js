// View ▸ Skin (#6347): the choice of the window's skin, kept in this browser's preferences ('auto', by the date, the
// default; 'none'; or a skin's id). Small on purpose: the menus import it at start-up, the skins themselves
// (web/js/skins.js, core/skins.js and its checks) are loaded after it, and list Silinx's skins here once they are.
// A view setting only, as the theme is: no MCP tool (#2674's exception for the view).

import { prefKey } from './prefs.js';

const SKIN_KEY = prefKey('silinx.skin');
let skins = [];   // [{ id, name }]: Silinx's skins, once web/js/skins.js has loaded

/** The stored choice: 'auto' when there is none. */
export function getSkinChoice() {
  try { return globalThis.localStorage?.getItem(SKIN_KEY) || 'auto'; } catch { return 'auto'; }
}
/** Stores a choice and shows it. */
async function setSkinChoice(choice) {
  try { globalThis.localStorage?.setItem(SKIN_KEY, choice); } catch { /* storage unavailable: this page only */ }
  return (await import('./skins.js')).applySkin();
}
/** web/js/skins.js: the skins View ▸ Skin lists. */
export function listSkins(list) { skins = list.map(({ id, name }) => ({ id, name })); }

/** View ▸ Skin (and the header's Settings). */
export const skinMenu = () => {
  const c = getSkinChoice(), item = (label, id) => ({ label, checked: c === id, action: () => setSkinChoice(id) });
  return { label: 'Skin', submenu: [item('Automatic (by Date)', 'auto'), item('No Skin', 'none'), ...(skins.length ? ['-', ...skins.map(s => item(s.name, s.id))] : [])] };
};
