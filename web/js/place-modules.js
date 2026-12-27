// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The modules of each place of a bench of several devices (#11301): a library keeps one module a name, the last one's, but
// two devices, the bench and the Library may each have one of a name (#9242). Where some name is in two places, each place's
// modules are those of the sources it is run from (core/device-sources.js placeSources), compiled once a design; else every
// place's are the project's own (designState.modules), nothing compiled. A row, its menu and its commands know their
// module by its name and its file, and by them the place it is in.
import { compileForList } from '/core/uvm-outline.js';
import { implRoots } from '/core/compile.js';
import { inLibrary, nodeOfPath } from '/core/bench-layout.js';
import { BENCH, LIBRARY, placeText } from '/core/module-places.js';
import { inDevice } from '/core/import-source.js';
import { placeSources } from '/core/device-sources.js';
import { designState } from './state-design.js';
import { filesState } from './state-files.js';
import { moduleInfo, moduleRows, S } from './app.js';
import { benchDevices } from './top-sources.js';

const lc = (s) => String(s ?? '').toLowerCase();
const isHdl = (s) => s.lang === 'vhdl' || s.lang === 'verilog';

// what the open design's places have: { ids: the devices, names: the names two places have (lower case), at: a place's
// library and modules, made when asked }; read again when the design or the bench changes
let read = null;
function places() {
  const of = [designState.lib, designState.viewTexts, S.project, filesState.fileTree];
  if (read?.of.every((x, i) => x === of[i])) return read;
  const ids = designState.lib ? benchDevices() : [], names = new Set(), where = new Map();
  if (ids.length) {   // (an FPGA alone too: its folder's, the bench's and the Library's)
    for (const p of designState.lib.parsed) for (const u of p.units) {
      if (u.kind !== 'module') continue;
      const name = lc(u.name), at = placeIn(ids, p.file);
      if (where.has(name) && where.get(name) !== at) names.add(name);
      where.set(name, at);
    }
    for (const n of names) if (designState.partModules?.has(n)) names.delete(n);   // (a circuit's ICs, no module of the project's)
  }
  return (read = { of, ids, names, at: new Map() });
}
const placeIn = (ids, file) => nodeOfPath(file, ids) ?? (inLibrary(file) ? LIBRARY : BENCH);

/** Whether two places of the open project have a module of one name (its devices', the bench's, the Library's). */
export const hasTwins = () => places().names.size > 0;
/** The place the module `name` of the file `file` is in (a device's id, 'bench', 'lib') when another place has one of its
 *  name too; null: its name says which it is, as with one device alone. */
export const twinPlace = (name, file) => { const p = places(); return file && p.names.has(lc(name)) ? placeIn(p.ids, file) : null; };

// the library and the modules of the place `place`
function placeDesign(place) {
  const p = places();
  if (!p.at.has(place)) {
    const lib = compileForList(placeSources(designState.sources.filter(isHdl), place, p.ids));
    p.at.set(place, { lib, modules: moduleRows(lib) });
  }
  return p.at.get(place);
}
/** The library (core/compile.js) of the place `place`: its own modules and the Library's. */
export const placeLib = (place) => placeDesign(place).lib;
/** The module `name` as the place `place` uses it (its own, else the Library's): moduleInfo's, null `place` too. */
export function moduleAt(name, place) {
  if (place == null || !places().names.has(lc(name))) return moduleInfo(name);
  return placeDesign(place).modules.find((m) => lc(m.name) === lc(name)) ?? moduleInfo(name);
}
/** The module `name` as the file `file`'s place uses it (a row's file, the selection's, a schematic's): moduleInfo's else. */
export const moduleOf = (name, file) => moduleAt(name, twinPlace(name, file));
/** Every module of the project, each place's own: designState.modules, and those of the names two places have. */
export function everyModule() {
  const p = places();
  if (!p.names.size) return designState.modules;
  const twins = [...p.ids, BENCH, LIBRARY].flatMap((at) => placeDesign(at).modules.filter((m) => p.names.has(lc(m.name)) && placeIn(p.ids, m.file) === at));
  return [...designState.modules.filter((m) => !p.names.has(lc(m.name))), ...twins];
}
/** Why a chip on the bench cannot be the module `name` of the file `file`, or null (#11301): a chip has its module's name alone, so
 *  it is the bench's own or the Library's, not one of a device's another place has too. */
export function chipRefusal(name, file) {
  const at = twinPlace(name, file);
  if (at == null || at === BENCH || at === LIBRARY) return null;
  const p = places(), its = [...new Set(designState.lib.parsed.filter((x) => x.units.some((u) => u.kind === 'module' && lc(u.name) === lc(name))).map((x) => placeText(placeIn(p.ids, x.file))))];
  return `'${name}' is a module of ${its.join(' and of ')}: a chip on the bench could not say whose it is. Rename this one, or move it to the bench (its row's Move to ▸)`;
}
/** The place of the file `file` when two places have a module of one name (hasTwins), else null: the modules a source or a
 *  document of it uses are its place's. */
export const placeOf = (file) => { const p = places(); return file && p.names.size ? placeIn(p.ids, file) : null; };
/** The library the modules of the place `place` are run from: its own when some name is in two places (hasTwins, whatever the
 *  name), else the project's (designState.lib, every place's modules in it; null `place` too), nothing compiled. */
export const placeLib = (place) => (place != null && hasTwins() ? placeDesign(place).lib : designState.lib);
/** The path `p` (`sim/verify_gate.v`) of a file made for a module of the place `place` (twinPlace's): in its device's folder, a
 *  null place's, the bench's and the Library's the project's (core/import-source.js inDevice). */
export const placePath = (p, place) => (place == null || place === BENCH || place === LIBRARY ? inDevice(S.project, p) : `${place}/${p}`);
/** A module as a document's id names it, its place before it when another has one of its name (`rtl:aa/gate`), and back:
 *  { name, device }. */
export const moduleKey = (name, place) => (place == null ? name : `${place}/${name}`);
export function keyModule(key) {
  const s = String(key), i = s.indexOf('/'), at = s.slice(0, Math.max(i, 0)), { ids } = places();   // (no place before it: an escaped name's own `/`)
  return i > 0 && ids.length && [...ids, BENCH, LIBRARY].includes(at) ? { name: s.slice(i + 1), device: at } : { name: s, device: null };
}
/** The place of a simulation's module by its document (web/js/viewers.js: its `reopen`, `isim:<place>/<module>`), or null. */
export const simPlace = (d) => keyModule(String(d?.reopen ?? '').replace(/^isim:|@\w*$/g, '')).device;
/** The root modules of the place `place`'s own (those of its files no module of its files or the Library's instantiates), as viewRoots'
 *  (web/js/app.js); `visible` a module of the view. */
export function placeRoots(place, visible) {
  const { lib, modules } = placeDesign(place), byName = new Map(modules.map((m) => [m.name, m])), { ids } = places();
  const at = (n) => placeIn(ids, byName.get(n).file);   // (another device's module that uses its own of the name uses none of these)
  return implRoots(lib, { visible: (n) => !byName.has(n) || ([place, LIBRARY].includes(at(n)) && visible(byName.get(n))) }).filter((n) => byName.has(n) && at(n) === place);
}
/** The FPGA alone on the bench whose folder, the bench and the Library have a module of one name, or null. */
export const lonePlace = () => { const p = places(); return p.names.size && p.ids.length === 1 ? p.ids[0] : null; };
/** The root modules under that FPGA `id`: its own, with those of `roots` (the project's) of no other place's name and not in its
 *  folder; the Library's `top` its top module. */
export function loneRoots(id, roots, visible, top) {
  const rest = roots.filter((r) => { const f = moduleInfo(r)?.file; return twinPlace(r, f) == null && nodeOfPath(f, [id]) == null; });
  const own = placeRoots(id, visible), t = top && moduleAt(top, id);
  return [...new Set([...own, ...rest, ...(t && inLibrary(t.file) ? [t.name] : [])])];
}
