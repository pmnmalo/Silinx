// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A circuit's items cut, and a cut device's cables put back with it (#11685): a deleted part's cables and MQTT links go with it
// (core/circuit-edit.js deleteItem); a cut one's are kept beside its copy, and the paste that is that device again has them
// again, when both their ends are there and free. Isomorphic module.
import { deleteItem, linksIn, cablesGoneText } from './circuit-edit.js';
import { isName } from './ident.js';

const lc = (s) => String(s ?? '').toLowerCase();
const nameOf = (p) => lc(p.label || p.id), deviceOf = (e) => lc(String(e ?? '').split('.')[0]);
const mqttOf = (m) => m.parts.flatMap((p) => p.links ?? []);

/** The copy `clip` ({ parts, wires }) of the circuit `m` cut from it, in one edit: { model, clip (the copy, a broker's MQTT links out
 *  of its part, with `cables` and `links`: those that went with its parts), text (cablesGoneText's, or null) }. */
export function cutItems(m, clip) {
  let model = m;
  for (const x of [...clip.wires, ...clip.parts]) { const r = deleteItem(model, x.id); if (!r.error) model = r.model; }
  const left = new Set(linksIn(model).map((l) => l.id)), gone = (list) => list.filter((l) => !left.has(l.id));
  const parts = clip.parts.map(({ links: _, ...p }) => p), cables = gone(m.cables ?? []), links = gone(mqttOf(m));
  return { model, clip: { ...clip, parts, ...(cables.length ? { cables } : {}), ...(links.length ? { links } : {}) }, text: cablesGoneText(m, model, parts.map((p) => p.id)) };
}

/** The circuit `m` with the cables and the MQTT links of `clip` (cutItems') put back with its parts `ids`, just pasted: those of a
 *  device that has its name again, the other end's there, each end on no other (a broker's, `b`, takes several); an id taken
 *  since: a new one. { model, back, left } (the ids put back; those that could not be). */
export function cablesBack(m, clip, ids) {
  const again = new Set(m.parts.filter((p) => ids.includes(p.id)).map(nameOf)), back = [], left = [];
  let model = m;
  const put = (list, mqtt) => {
    for (const c of Array.isArray(list) ? list : []) {
      if (!isName(c?.id) || ![c.a, c.b].some((e) => again.has(deviceOf(e)))) continue;
      const now = linksIn(model), part = (e) => model.parts.find((p) => nameOf(p) === deviceOf(e));
      const free = (e) => part(e) && !now.some((l) => [l.a, l.b].some((x) => lc(x) === lc(e)));
      if (!free(c.a) || !(mqtt ? part(c.b) : free(c.b))) { left.push(c.id); continue; }
      const taken = new Set([...model.parts, ...model.wires, ...now].map((x) => lc(x.id))), to = part(c.b);
      let id = c.id;
      for (let k = 1; taken.has(lc(id)); k++) id = `c${k}`;
      model = mqtt ? { ...model, parts: model.parts.map((p) => (p === to ? { ...p, links: [...(p.links ?? []), { ...c, id }] } : p)) } : { ...model, cables: [...(model.cables ?? []), { ...c, id }] };
      back.push(id);
    }
  };
  put(clip.cables, false);
  put(clip.links, true);
  return { model, back, left };
}

/** What a paste says of them (cablesBack's): [{ text, warn }], none when it had none. */
export const cablesBackLines = ({ back, left }) => [...(back.length ? [{ text: `Paste: its cables put back with it: ${back.join(', ')}`, warn: false }] : []),
  ...(left.length ? [{ text: `Paste: its cables not put back, an end gone or on another cable: ${left.join(', ')}`, warn: true }] : [])];
