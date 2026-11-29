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
