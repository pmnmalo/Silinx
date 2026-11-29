// The window's skin (#6347): loaded after start-up (app.js), it shows the skin View ▸ Skin chose, or the one of the
// day (core/skin-calendar.js) for Automatic, and looks again at midnight. A skin's values reach the page only as
// custom properties on <html> built from its checked manifest (core/skins.js skinProperties: colours, sizes, the
// drawings rebuilt as data: images), through style.setProperty; web/css/skins.css puts them in their places.
// ?skin=off in the address: no skin on this page, whatever the choice (screenshots, a projector).
// The user's own skins (web/js/skins-user.js imports them) are kept in this browser's preferences (silinx.skins) as
// core/skin-store.js writes them, and checked again each time they are read: one that no longer passes is left out,
// said in the console.

import { BUILT_IN_SKINS, chooseSkin, skinProperties, SKIN_PROPERTIES } from '/core/skins.js';
import { readStore, storeText } from '/core/skin-store.js';
import { getSkinChoice, listSkins } from './skin-pref.js';
import { prefKey } from './prefs.js';
import { appLog } from './console.js';

const USER_KEY = prefKey('silinx.skins');
let midnight = null, userSkins = [];

/** The user's own skins, checked. */
export const getUserSkins = () => userSkins;

/** The user's skins read back from this browser's preferences; each one left out said in the console. */
function loadUserSkins() {
  let text = null;
  try { text = globalThis.localStorage?.getItem(USER_KEY) ?? null; } catch { /* storage unavailable */ }
  const { skins, dropped } = readStore(text);
  userSkins = skins;
  listSkins(BUILT_IN_SKINS, userSkins);
  // (no button from the line's text: it may quote a skin's own text, action: [])
  for (const why of dropped) appLog(`WARNING: A skin kept in this browser was left out: ${why}.`, 'warn', { action: [] });
}

/** Keeps the user's skins (checked) in this browser's preferences, lists them, shows the skin; throws when the
 *  browser cannot keep them (its storage full or refused). */
export function keepUserSkins(skins) {
  globalThis.localStorage?.setItem(USER_KEY, storeText(skins));
  userSkins = skins;
  listSkins(BUILT_IN_SKINS, userSkins);
  return applySkin();
}

/** The skin shown now (null: none). */
function currentSkin(date = new Date()) {
  let off = false;
  try { off = new URLSearchParams(globalThis.location?.search).get('skin') === 'off'; } catch { /* no address */ }
  return off ? null : chooseSkin(getSkinChoice(), [...BUILT_IN_SKINS, ...userSkins], date);
}

/** Shows the skin of the choice and the date on <html>; returns it (null: none). */
export function applySkin(root = document.documentElement, date = new Date()) {
  const skin = currentSkin(date);
  for (const p of SKIN_PROPERTIES) root.style.removeProperty(p);
  if (!skin) {
    for (const a of ['skin', 'skinLogo', 'skinMotion']) delete root.dataset[a];
  } else {
    for (const [p, v] of skinProperties(skin)) root.style.setProperty(p, v);
    root.dataset.skin = skin.id;
    if (skin.logo) root.dataset.skinLogo = ''; else delete root.dataset.skinLogo;
    if (skin.motion.length) root.dataset.skinMotion = skin.motion.join(' '); else delete root.dataset.skinMotion;
  }
  // the day changes at midnight (Automatic): look again then
  clearTimeout(midnight);
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1, 0, 0, 5);
  midnight = setTimeout(() => applySkin(root), Math.min(next - date, 2 ** 31 - 1));
  return skin;
}

/** Start-up (app.js): View ▸ Skin's list (the user's skins read back), then the skin. */
export function startSkins() {
  loadUserSkins();
  return applySkin();
}
