// The window's skin (#6347): loaded after start-up (app.js), it shows the skin View ▸ Skin chose, or the one of the
// day (core/skin-calendar.js) for Automatic, and looks again at midnight. A skin's values reach the page only as
// custom properties on <html> built from its checked manifest (core/skins.js skinProperties: colours, sizes, the
// drawings rebuilt as data: images), through style.setProperty; web/css/skins.css puts them in their places.
// ?skin=off in the address: no skin on this page, whatever the choice (screenshots, a projector).

import { BUILT_IN_SKINS, chooseSkin, skinProperties, SKIN_PROPERTIES } from '/core/skins.js';
import { getSkinChoice, listSkins } from './skin-pref.js';

let midnight = null;

/** The skin shown now (null: none). */
function currentSkin(date = new Date()) {
  let off = false;
  try { off = new URLSearchParams(globalThis.location?.search).get('skin') === 'off'; } catch { /* no address */ }
  return off ? null : chooseSkin(getSkinChoice(), BUILT_IN_SKINS, date);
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

/** Start-up (app.js): View ▸ Skin's list, then the skin. */
export function startSkins() {
  listSkins(BUILT_IN_SKINS);
  return applySkin();
}
