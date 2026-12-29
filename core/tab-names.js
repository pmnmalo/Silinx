// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The names of the open documents' tabs (#11303): a document's title alone, unless another one open has it (two devices'
// `gate.v`, two sketches'); then whose it is after it, its place's (`gate.v (aa)`: a device's id, `bench`, `lib`, as an RTL
// schematic's and a simulation's tabs say it), or, of two of one place, its folder (`gate.v (aa/src)`). For the tabs,
// web/js/documents.js. Isomorphic module.
import { placeOfFile } from './module-places.js';

/** The file a document is of: its own (`path`), or the one its id names (`fsmsch:aa/src/m.fsm.json`, a view made from it), or null. */
const fileOfDoc = (d) => d.path || /^[a-z]+:(.+\.[a-z0-9]+)$/i.exec(String(d.id ?? ''))?.[1] || null;

/** Whose each of the open documents `docs` ([{ id, title, path }]) is, in their order, as its tab says it after its title: its
 *  place, its folder, or null (its title says which it is). */
export function tabPlaces(docs) {
  const of = docs.map((d) => ({ title: String(d.title ?? ''), file: fileOfDoc(d) }));
  return of.map((d) => {
    const same = of.filter((o) => o !== d && o.file && o.title.toLowerCase() === d.title.toLowerCase());
    if (!d.file || !same.length) return null;
    const place = placeOfFile(d.file), folder = d.file.includes('/') ? d.file.slice(0, d.file.lastIndexOf('/')) : place;
    return same.some((o) => placeOfFile(o.file) === place) ? folder : place;
  });
}
/** The tabs' names, whole. */
export const tabNames = (docs) => tabPlaces(docs).map((at, i) => `${docs[i].title}${at == null ? '' : ` (${at})`}`);
