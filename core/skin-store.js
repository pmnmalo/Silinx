// The user's own skins (#6347), as this browser keeps them (web/js/skins.js: a preference, never in a project, a share
// or an address). A skin comes in only by the user's own act (View ▸ Skin ▸ Import Skin…), as a file of data: it goes
// through core/skin-check.js (its drawings rebuilt by core/skin-svg.js), and what is kept is the manifest written back
// from what passed, never the file's text. What is kept is checked again each time it is read (a stored value changed
// outside Silinx, by another page of the same site or by hand, is left out with its reason). At most MAX_USER_SKINS,
// none taking the id of one of Silinx's. No Node or DOM API.

import { checkSkin, checkSkinText, SkinError, SKIN_FORMAT, SKIN_VERSION } from './skin-check.js';
import { BUILT_IN_IDS } from './skins.js';

export const MAX_USER_SKINS = 20;

/** A checked skin written back as its manifest (only what passed: the drawings rebuilt, the colours in lower case). */
export function manifestOf(skin) {
  const m = { format: SKIN_FORMAT, version: SKIN_VERSION, id: skin.id, name: skin.name, accent: { ...skin.accent } };
  if (skin.bar) m.bar = { ...skin.bar };
  if (skin.logo) m.logo = { ...skin.logo };
  for (const place of ['band', 'badge', 'cap']) if (skin[place]) m[place] = skin[place].svg;
  if (skin.strip) m.strip = { svg: skin.strip.svg, height: skin.strip.height, ...(skin.strip.stretch && { stretch: true }) };
  if (skin.motion.length) m.motion = [...skin.motion];
  if (skin.dates.length) m.dates = skin.dates.map(w => (w.easter ? { easter: [...w.easter] } : { from: w.from, to: w.to }));
  return m;
}

/** The kept skins read back (the stored text, or null for none): { skins, dropped }, each skin checked again, each
 *  one left out with its reason (not JSON, not a list, a skin refused, an id twice, past the limit). */
export function readStore(text) {
  const skins = [], dropped = [];
  if (text == null || text === '') return { skins, dropped };
  let list;
  try { list = JSON.parse(text); } catch { return { skins, dropped: ['the kept skins are not JSON'] }; }
  if (!Array.isArray(list)) return { skins, dropped: ['the kept skins are not a list'] };
  for (const m of list) {
    if (skins.length >= MAX_USER_SKINS) { dropped.push(`more than ${MAX_USER_SKINS} skins`); break; }
    try {
      const s = checkSkin(m, { reserved: BUILT_IN_IDS });
      if (skins.some(x => x.id === s.id)) dropped.push(`the id "${s.id}" twice`);
      else skins.push(s);
    } catch (e) {
      if (!(e instanceof SkinError)) throw e;
      dropped.push(e.message);
    }
  }
  return { skins, dropped };
}

/** The text to keep for these skins. */
export const storeText = skins => JSON.stringify(skins.map(manifestOf));

/** A skin's file (its text) added to the kept skins: { skins, skin, replaced } (a skin of the same id replaced, in
 *  its place); throws SkinError when the file is refused or the list is full. */
export function addSkin(skins, text) {
  const skin = checkSkinText(text, { reserved: BUILT_IN_IDS });
  const at = skins.findIndex(s => s.id === skin.id);
  if (at >= 0) return { skins: skins.map((s, i) => (i === at ? skin : s)), skin, replaced: true };
  if (skins.length >= MAX_USER_SKINS) throw new SkinError(`this browser keeps at most ${MAX_USER_SKINS} skins (View ▸ Skin ▸ Remove Skin… removes one)`);
  return { skins: [...skins, skin], skin, replaced: false };
}

/** The kept skins without the one of this id. */
export const removeSkin = (skins, id) => skins.filter(s => s.id !== id);

/** A skin's file to export: its manifest as JSON, and its file name. */
export const skinFile = skin => ({ name: `${skin.id}.silinx-skin.json`, text: `${JSON.stringify(manifestOf(skin), null, 2)}\n` });

/** View ▸ Skin ▸ New Skin…'s starting text: a small skin's manifest (an accent, a dark bar, a sun in the bar's empty
 *  space, a summer's dates), its id not one of `taken`. */
export function skinTemplate(taken = []) {
  let id = 'my-skin', n = 2;
  while (taken.includes(id) || BUILT_IN_IDS.includes(id)) id = `my-skin-${n++}`;
  return `${JSON.stringify({
    format: SKIN_FORMAT, version: SKIN_VERSION, id, name: 'My Skin',
    accent: { light: '#0a6f80', dark: '#52cfe0' },
    bar: { dark: '#0b1a22' },
    band: '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="48" viewBox="0 0 120 48"><circle cx="24" cy="22" r="6" fill="#f6b93b"/></svg>',
    dates: [{ from: '06-21', to: '09-22' }],
  }, null, 2)}\n`;
}

/** A skin's JSON written in New Skin… or Edit Skin… (`editing`: the id of the skin edited) kept with the user's
 *  skins: { skins, skin }; throws SkinError when it is refused, or when its id is another of the user's skins'. */
export function saveSkin(skins, text, { editing = null } = {}) {
  const skin = checkSkinText(text, { reserved: BUILT_IN_IDS });
  if (skin.id !== editing && skins.some(s => s.id === skin.id)) throw new SkinError(`one of your skins has the id "${skin.id}" already`);
  if (!skins.some(s => s.id === editing)) return { skins: addSkin(skins, text).skins, skin };   // (a new one, or the one edited gone meanwhile)
  return { skins: skins.map(s => (s.id === editing ? skin : s)), skin };
}
