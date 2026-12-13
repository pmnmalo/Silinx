// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A constraints file per device and top module (#8302, the maintainer's design of 2026-12-13): an FPGA device's pins are
// in `<its folder>/constraints/<its top><its family's extension>` (`fpga/constraints/top.ucf`, `fpga/constraints/counter.ucf`),
// the device's even when its top is a Library module, so two boards sharing a Library top each keep their own pins. Set as
// Top Module switches the device's constraints file (its bench part's `constraints`) to its new top's, the other files
// kept as they are for when their module is the top again (topConstraints: the interface's and the MCP's, a lone device's
// and a device's on a bench of several); a project of before has each device's file renamed after its top as it opens
// (constraintsMigration, core/project-open.js). Isomorphic module (browser + Node).
import { constraintsExtOf } from '../packages/silinx-fpga/src/parts.js';
import { readBenchModel } from './bench-doc.js';
import { nodeDevice } from './bench-fpga-project.js';
import { oneFpga } from './project-devices.js';
import { deviceDir } from './import-source.js';
import { CONSTRAINTS_FILE } from './flow-files.js';
import { isFpga } from './bench-constraints.js';

const same = (a, b) => String(a ?? '').toLowerCase() === String(b ?? '').toLowerCase();
const baseOf = (f) => String(f).split('/').pop().replace(/\.[^.]*$/, '');

/** The constraints file of the top module `top` of the device whose folder is `folder` (its `device`: its family's format;
 *  none, a UCF): `<folder>/constraints/<top><ext>`. */
export const topConstraintsPath = (folder, top, device) => `${folder}/constraints/${top}${device ? constraintsExtOf(device) : '.ucf'}`;

/** The existing constraints file of the top `top` of the device whose folder is `folder`, among the project's paths
 *  `files` (#8302): `<folder>/constraints/<top>.<ext>` first, else `<folder>/<top>.<ext>` (a bench's device of before,
 *  `fpga/uart.ucf`), any family's format, in any case; or null. */
export function topFileIn(folder, top, files = []) {
  const ok = (f, sub) => { const m = /^([^/]+)\/(?:(constraints)\/)?([^/]+)$/.exec(String(f)); return !!m && same(m[1], folder) && !!m[2] === sub && same(baseOf(f), top) && CONSTRAINTS_FILE.test(f); };
  return files.find((f) => ok(f, true)) ?? files.find((f) => ok(f, false)) ?? null;
}

/**
 * The constraints of a device whose top becomes `top` (#8302): its folder `folder`, its `device`, its constraints file now
 * `current`, the project's paths `files` and its modules' names `modules`. { constraints: its top's file, rename: { from,
 * to } or null }: the top's file as it is when it exists; else the device's file, when it is named after no module of the
 * project (New Project's `top.ucf` before any module `top`), renamed to the top's, its pins kept; else none yet (its I/O Pin
 * Planning makes it).
 */
export function topConstraints({ folder, top, device = null, current = null, files = [], modules = [] }) {
  const to = topConstraintsPath(folder, top, device);
  const there = topFileIn(folder, top, files);
  if (there) return { constraints: there, rename: null };
  const has = current && files.find((f) => same(f, current));
  if (has && !modules.some((m) => same(m, baseOf(has)))) return { constraints: to, rename: { from: has, to } };
  return { constraints: to, rename: null };
}

/** The line that says a device's constraints file `from` renamed `to` after its top `top` (`id`: the device). */
export const renamedLine = (id, from, to, top) => `${id}: its constraints file ${from} renamed ${to}, its top ${top}'s (a constraints file per top module, #8302)`;

/**
 * A project's bench (its text `benchText`, the project's paths `files`) with each FPGA device's constraints file its top's
 * (#8302's migration): a device with a top whose file is named otherwise has it renamed `<folder>/constraints/<top><ext>`
 * (one named after its top in its folder, a bench's of before, `fpga/uart.ucf`, kept: topFileIn)
 * (its top's file there already: kept as it is, said in a WARNING); one naming none whose top's file is in its folder records
 * it (#8301). { text: the bench written, renames: [{ from, to }], lines }, or null (nothing to do).
 */
export function constraintsMigration(benchText, files = []) {
  let m, sys;
  try { m = JSON.parse(benchText); sys = readBenchModel(benchText, { path: 'bench.circ.json' }).system; } catch { return null; }
  if (!m || !Array.isArray(m.parts) || !sys?.nodes) return null;
  const renames = [], lines = [], set = new Map();
  for (const n of sys.nodes.filter((x) => isFpga(x) && x.module)) {
    const to = topConstraintsPath(n.id, n.module, nodeDevice(n));
    const there = topFileIn(n.id, n.module, files), has = n.constraints && files.find((f) => same(f, n.constraints));
    if (has && same(has, there)) continue;   // (named after its top: in constraints/, or in its folder as before, fpga/uart.ucf)
    if (has && there) { lines.push(`WARNING: ${n.id}: its constraints file ${has} is not named after its top, ${n.module}, whose file ${there} is there too: ${has} kept as its constraints file (Set as Top Module on ${n.module} takes ${there})`); continue; }
    if (has) { renames.push({ from: has, to }); set.set(n.id, to); lines.push(renamedLine(n.id, has, to, n.module)); continue; }
    if (there && !n.constraints) { set.set(n.id, there); lines.push(`${n.id}: its constraints file ${there}, its top ${n.module}'s, recorded (#8302)`); }
  }
  if (!set.size) return null;   // (a WARNING alone: said once there is something to do, not at every opening)
  const parts = m.parts.map((p) => (set.has(String(p.label || p.id)) ? { ...p, constraints: set.get(String(p.label || p.id)) } : p));
  return { text: `${JSON.stringify({ ...m, parts }, null, 2)}\n`, renames, lines };
}

/**
 * A new project's description `pj` (an example's copy, its files `files` in its device's folder) with its device's
 * constraints file named after its top (#8302): { project, rename: { from, to } or null }, or null (no top, no constraints
 * file, or named so already). The server's and the browser edition's store's copy of an example, before it is written.
 */
export function topNamedProject(pj, files = []) {
  const at = String(pj?.constraints ?? ''), folder = at.includes('/') ? at.split('/')[0] : null;
  if (!pj?.top || !folder) return null;
  const to = topConstraintsPath(folder, pj.top, pj.device);
  if (same(at, to) || same(baseOf(at), pj.top)) return null;
  const has = files.find((f) => same(f, at));
  return { project: { ...pj, constraints: to }, rename: has && !files.some((f) => same(f, to)) ? { from: has, to } : null };
}

/** An example's project `pj` and its files `files` ({ path: text }) as its copy is made (#8302): its constraints file named
 *  after its top (topNamedProject). { project, files }: new objects when renamed, else the same. */
export function topNamedFiles(pj, files) {
  const named = topNamedProject(pj, Object.keys(files));
  if (!named) return { project: pj, files };
  const out = { ...files };
  if (named.rename) { out[named.rename.to] = out[named.rename.from]; delete out[named.rename.from]; }
  return { project: named.project, files: out };
}

/**
 * The constraints of a lone FPGA device's project `pj` (its silinx.json as read, its bench's device's settings in it)
 * whose top becomes `top` (#8302: Set as Top Module, the interface's and the MCP's `set_top`): topConstraints's { constraints,
 * rename }, or null (no FPGA alone on its bench, or its files in no device's folder).
 */
export function projectTopConstraints(pj, top, { files = [], modules = [] } = {}) {
  if (!top || !pj?.device || !oneFpga(pj)) return null;
  const folder = deviceDir(pj);
  return folder ? topConstraints({ folder, top, device: pj.device, current: pj.constraints || null, files, modules }) : null;
}

/** The constraints files of the modules `modules` (their names) among the project's paths `files` (#8302, the maintainer's
 *  decision of 2026-12-13): each device's `<folder>/constraints/<module><ext>`, any family's format; deleted with them by
 *  Remove's Remove and Delete Files (the Design pane's, the MCP's `remove_from_project` with files delete). */
export function moduleConstraintsFiles(modules = [], files = []) {
  const names = new Set(modules.filter(Boolean).map((m) => String(m).toLowerCase()));
  return files.filter((f) => { const m = /^([^/]+)\/constraints\/([^/]+)\.([^./]+)$/.exec(String(f)); return !!m && !/^build$/i.test(m[1]) && CONSTRAINTS_FILE.test(f) && names.has(m[2].toLowerCase()); });
}

/** What Remove and Delete Files said of a module's constraints files `files` it deleted (`trash`: into the workspace's
 *  .trash). */
export const constraintsDeletedMessage = (files, trash = true) => `Deleted ${files.length === 1 ? 'its constraints file' : 'their constraints files'} ${files.join(', ')}${trash ? ' (moved to the workspace\'s .trash folder)' : ''}.`;
