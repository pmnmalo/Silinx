// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The places a module moves between (#7603, core/module-moves.js's Move to ▸): each device (its folder), the bench (the
// root's src/ and sim/) and the Library (lib/); the place of a file, a place's name, the places of a module's menu. Small,
// for the Design pane's menu (web/js/design-menus.js). Isomorphic module.
import { inLibrary, nodeLangs } from './system-layout.js';
import { benchSystem, mcuBoard } from './system-doc.js';
import { partDef } from './circuit-parts.js';
import { isSystemProject } from './project-kind.js';
import { deviceDir } from './import-source.js';

// a path's device's folder (its first part, but the root's own), or null
const folderOf = (p) => { const s = String(p ?? '').split('/'); return s.length > 1 && !/^(src|sim|constraints|lib|labs|build)$/i.test(s[0]) ? s[0] : null; };
/** The bench's and the Library's place ids (a device's: its node's id, its folder's name). */
export const BENCH = 'bench', LIBRARY = 'lib';
/** The place a file is in: the Library, a device's folder, else the bench. */
export const placeOfFile = (p) => (inLibrary(p) ? LIBRARY : folderOf(p) ?? BENCH);
/** A place's name, said: a device's id, "the bench", "the Library". */
export const placeText = (id) => (id === BENCH ? 'the bench' : id === LIBRARY ? 'the Library' : id);

/** The project's devices, their places: [{ id, kind (its node's), lang, module (its top), modules }] (a
 *  multi-device project's nodes on its bench `bench` (its model); a single device's, its folder's). */
export function devicesOf(pj, bench) {
  if (isSystemProject(pj)) return (bench ? benchSystem(bench, { defOf: partDef }).nodes : []).filter((n) => nodeLangs(n.kind).length);   // (a node that holds sources)
  const id = deviceDir(pj);
  return id ? [{ id, kind: mcuBoard(pj.board) ? 'mcu' : 'fpga', lang: pj.preferredLanguage ?? null, module: pj.top || null, modules: [] }] : [];
}

/** The places a module in `from` can move to: [{ id, label }], each other device, the bench, the Library. */
export function movePlaces(pj, bench, from) {
  return [...devicesOf(pj, bench).map((d) => ({ id: d.id, label: d.id })), { id: BENCH, label: 'Bench' }, { id: LIBRARY, label: 'Library' }].filter((p) => p.id !== from);
}
