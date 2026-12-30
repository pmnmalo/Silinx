// Import Source / Add Copy of Source / Import Test Bench (#1385, #1501; out of web/js/wizards.js addSourceDialog for the
// MCP's import_source, #3546): where a file copied into a project goes, its passage through the import gate (#2830)
// and the check of a drawing's name (#679), and the project's description after the copies (their association, the
// constraints file). The files each device takes: core/source-types.js (#5873). No DOM and no disk: the dialog's and the
// MCP tool's.
import { gateFile, GateError } from './import-gate.js';
import { reservedError } from './reserved.js';
import { withBoardPs } from './zynq-ps.js';
import { CONSTRAINTS_FORMATS } from '../packages/silinx-fpga/src/parts.js';
import { isName } from './ident.js';
import { inLibrary, relInNode, RESERVED_NAMES } from './bench-layout.js';
import { nameTaken, takenMessage } from './module-names.js';
import { deviceName, devicesOnBench, noDevice, systemOnBench } from './project-devices.js';
import { VIEW_RE as VIEW } from './drawing-kinds.js';

/** The associations of a copy: All, Implementation only, Simulation only (Import Test Bench's). */
export const IMPORT_SOURCE_ROLES = [['design', 'All (Implementation + Simulation)'], ['impl', 'Implementation only'], ['sim', 'Simulation only']];
const CONSTRAINTS = CONSTRAINTS_FORMATS.map(f => f.id);   // (the formats' registry's, #6071)

const extOf = name => String(name).split('.').pop().toLowerCase();
/** A constraints file (it goes to constraints/, and may become the project's constraints). */
export const isConstraintsFile = name => CONSTRAINTS.includes(extOf(name));

/** The path in the project of the copy of a file named `name`: constraints/, sim/ (association sim), else src/; in a
 *  System's node `node`, its folder (#5873: its sources in `src`, core/bench-layout.js sourcePlace's location, #11291, constraints/ and
 *  sim/ inside it); `ps`: a Zynq's PS program's file, in ps/ (a single device project's, the node's, #6100); `device`: a single
 *  device's folder (core/import-source.js deviceDir, #7013), its sub-folders in it. */
export function importSourcePath(name, role, node = null, { ps = false, device = null, src = node } = {}) {
  // (a single device's folder, #7013: its sub-folders, as at the root before)
  if (!node && device) return `${device}/${ps ? 'ps' : isConstraintsFile(name) ? 'constraints' : role === 'sim' ? 'sim' : 'src'}/${name}`;
  if (ps) return `${node ? `${node}/` : ''}ps/${name}`;
  const dir = isConstraintsFile(name) ? 'constraints' : role === 'sim' ? 'sim' : 'src';
  if (node) return dir === 'src' ? `${src}/${name}` : `${node}/${dir}/${name}`;
  return `${dir}/${name}`;
}

/** The Library's modules among the project's sources `sources` ([{ path, text }]; a drawing's text not needed): [{ name, file }],
 *  an HDL file's entities and modules, a drawing's by its file's name; `all`: every place's, #9242 (#7732: an import's names checked against them). */
export function libraryModules(sources = [], { all = false } = {}) {
  const out = [];
  for (const s of sources.filter((x) => all || inLibrary(x.path))) {
    if (VIEW.test(s.path)) { out.push({ name: s.path.split('/').pop().replace(VIEW, ''), file: s.path }); continue; }
    if (!/\.(vhdl?|v|sv)$/i.test(s.path)) continue;
    for (const m of String(s.text ?? '').replace(/--[^\n]*|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, '').matchAll(/\b(?:entity|module)\s+([A-Za-z_][\w$]*)/gi)) out.push({ name: m[1], file: s.path });
  }
  return out;
}

// the module of `library` (any place's, #9242) that takes a name an imported file (`name`, its `text`) declares, or null (#7732, #7428: a device's or the bench's module
// cannot take a Library module's name): an HDL file's entities and modules, a drawing's name
function libraryClash(name, text, library, path, devices) {
  if (!library.length) return null;
  if (VIEW.test(name)) {
    let n = null;
    try { n = JSON.parse(text)?.name; } catch { /* not a drawing */ }
    const own = n || name.replace(VIEW, '');
    return nameTaken(library, own, path, [], devices);
  }
  if (!/\.(vhdl?|v|sv)$/i.test(name)) return null;
  const mine = libraryModules([{ path: `lib/${name}`, text }]).map((m) => m.name);
  return mine.map((x) => nameTaken(library, x, path, [], devices)).find(Boolean) ?? null;
}

/** One file's copy (`name` its name, `data` its bytes; `node` a System's node, its folder's; `ps`: into its PS's ps/,
 *  #6100): { path, text, warning } to
 *  write (`warning`: the gate's, or null), or { path, refused: 'gate' | 'reserved' | 'taken', message } (the console's
 *  warning, or the alert's text). `library`: the project's modules (libraryModules'; the Library's
 *  alone when no more are given): a copy declaring a name its place or the Library has refused (#7732, #9242); `devices`: the project's devices' ids. */
export function importSourceFile(name, data, role, node = null, { ps = false, device = null, src = node, library = [], devices = null } = {}) {
  const path = importSourcePath(name, role, node, { ps, device, src });
  let text, warning = null;
  try {
    const g = gateFile(path, data);
    warning = g.warning || null;
    text = g.text ?? new TextDecoder().decode(g.data);
  } catch (e) {
    if (!(e instanceof GateError)) throw e;
    return { path: e.path, refused: 'gate', message: `${e.path}: not imported: ${e.reason}` };
  }
  // a drawing named with a reserved word of VHDL or Verilog (its HDL is generated): refused (#679); an HDL file's
  // module, written in its own language, is said once the project is read again
  if (/\.json$/i.test(name)) {
    let bad = null;
    try { bad = reservedError(JSON.parse(text)?.name); } catch { /* not a drawing */ }
    if (bad) return { path, refused: 'reserved', message: `${name}: ${bad}: rename the module in the file first.` };
  }
  // (a Library module's name, outside the Library: refused, #7732, #7428)
  const clash = libraryClash(name, text, library.filter((m) => m.drawing !== path), path, devices);   // (`drawing`: the one its HDL is made from, replaced)
  if (clash) return { path, refused: 'taken', message: `${name}: not imported: ${takenMessage(clash.name, clash, path)}` };
  return { path, text, warning };
}

/** The project's description (`pj`, changed) after the copies (`written`: their paths, in order; `tree`: the project's
 *  files before them): their association, and a constraints file copied the project's constraints when the project's
 *  own is not among its files (not a System node's: `node`, its own, #5873); `ps` (a PS's files, #6100): a Board
 *  project's first .c its PS program when it has none. */
export function assignImported(pj, written, role, tree, node = null, { ps = false } = {}) {
  for (const path of written) {
    if (!node && !ps && isConstraintsFile(path) && !tree.includes(pj.constraints)) pj.constraints = path;
    const e = (pj.files || []).find(x => x.path === path);
    if (e) e.role = role;
  }
  // (a single device project's PS: its first .c its program when it has none, as New Source's PS Program, #6100)
  const c = ps && !node ? written.find(p => /\.c$/i.test(p)) : null;
  return c ? Object.assign(pj, withBoardPs(pj, c)) : pj;
}

// A single device's folder read from its project (#7013, roadmap #6906's phase 3: each device's files in its own folder,
// core/device-folder.js): where its new sources, test benches, constraints and imported files go.
// a device folder's sub-folders (its sources, test benches, constraints, a Zynq's PS program)
const SUBS = /^(src|sim|constraints|ps)$/;

/** The folder of the device of the project `pj` (its silinx.json: a single device's, #7013): its constraints' when they
 *  are in one of its sub-folders (basys2/constraints/top.ucf; a file of the user's elsewhere, lib/x.vhd, does not change
 *  it), else, with no constraints, the first folder every file of its list is in, each in one of its sub-folders
 *  (basys2/src/top.vhd), the Library's and the bench's own (lib/, the root's src/ and sim/) left out (#7733); else null (a project of before, its files at its root; one with no file nor constraints;
 *  one whose bench holds several devices, though one alone has files yet). */
export function deviceDir(pj) {
  if ((devicesOnBench(pj) ?? []).filter((d) => d.kind !== 'instrument').length > 1) return null;
  const of = (p) => { const s = String(p).split('/'); return s.length > 2 && isName(s[0]) && SUBS.test(s[1]) ? s[0] : null; };
  if (pj?.constraints) return of(pj.constraints);
  // (the Library's files and the bench's own, lib/ and the root's src/ and sim/, in no device's folder: not counted, #7733)
  const ds = (pj?.files ?? []).filter((f) => !/^(lib|src|sim)\//i.test(String(f.path))).map((f) => of(f.path));
  return ds.length && ds.every((d) => d && d === ds[0]) ? ds[0] : null;
}

/** The device of a project `pj` whose bench holds one FPGA alone (#10562): its folder, or null (several devices, a processor
 *  board, none, or a project of before, its files at its root). */
export function loneDevice(pj) {
  if (!pj || pj.otherDevices || systemOnBench(pj) || noDevice(pj)) return null;
  const has = (id) => id != null && (pj.files ?? []).some((f) => relInNode(f.path, id) != null);
  return [devicesOnBench(pj)?.[0]?.id, deviceDir(pj)].find(has) ?? null;
}

/** Where a new file of the sub-folder `dir` (src, sim, constraints, ps) goes in the project `pj`: its device's folder's
 *  (basys2/src), else at its root (src: a project of before; in format 4 the root's src/ is the bench's own, #7427). Another folder, the project's own (a guided lab's labs/, #7299),
 *  stays at its root. */
export const deviceSub = (pj, dir) => { const d = SUBS.test(String(dir)) ? deviceDir(pj) : null; return d ? `${d}/${dir}` : dir; };

// the folder of a file, the root's own (src/, sim/, lib/…) not one, or null
const folderOf = (file) => { const s = String(file ?? '').split('/'); return s.length > 1 && !RESERVED_NAMES.includes(s[0].toLowerCase()) ? s[0] : null; };
/** Where a test bench of the module in `file` goes (#7427): a Library module's lib/sim/ (#7428); a bench's own module's (src/
 *  at the project's root, a project in its device's folder) the root's sim/, the bench's; another's, its device's (deviceSub's;
 *  of several devices, the one whose folder has it, so that it is run with its modules, #11287). */
export const simOf = (pj, file) => (/^lib\//i.test(String(file ?? '')) ? 'lib/sim' : systemOnBench(pj) && folderOf(file) ? `${folderOf(file)}/sim` : deviceDir(pj) && /^src\//.test(String(file ?? '')) ? 'sim' : deviceSub(pj, 'sim'));

/** A new file's path `path`, written for a project of before (sim/tb.vhd), in the project `pj`'s device's folder
 *  (basys2/sim/tb.vhd), else as it is. */
export const inDevice = (pj, path) => { const d = deviceDir(pj), s = String(path); return d && SUBS.test(s.split('/')[0]) && s.includes('/') ? `${d}/${s}` : s; };

/** A name of a device's folder from `base` (a board's id, a chip's part): an identifier (core/ident.js isName: a letter,
 *  then letters, digits and _), each other character _ (arduino-uno: arduino_uno). */
export function folderBase(base) {
  const s = String(base ?? '').replace(/[^A-Za-z0-9_]/g, '_').replace(/^_+/, '');
  return isName(s) ? s : `device${s ? `_${s}` : ''}`;
}

/** A new single device's folder (#7013): its board's id (basys2), else its chip's part (xc3s250e). */
export const newDeviceFolder = (board, device) => folderBase(board || device?.part || 'device');

/** An imported ISE project's constraints file when its .xise lists none (#7317): constraints/top.ucf in the device's
 *  folder its sources (`files`: [{ path }]) share (basys2/constraints/top.ucf, #7013), else at its root. */
export const defaultUcf = (files) => { const d = deviceDir({ files }); return `${d ? `${d}/` : ''}constraints/top.ucf`; };

/** A New Source's Location (`loc`, as typed) in the project `pj` (#7341): one outside its single device's folder (fsm,
 *  rtl/alu) resolved in that folder (basys2/fsm), as the open-time move would take its file there (core/device-folder.js);
 *  its folder's own, a guided lab's labs/ (the project's, #7299), and build/ or one that leaves the project (refused by its check) as
 *  typed. A project with no device's folder (one of before, a System's) as typed. */
export function inDeviceLocation(pj, loc) { return inFolder(deviceDir(pj), loc); }
// `loc` in the folder `d` (null: as typed), as inDeviceLocation says
function inFolder(d, loc) {
  const s = String(loc ?? '').trim().replace(/\/+$/, ''), first = s.split('/')[0].toLowerCase();
  if (!d || first === d.toLowerCase() || ['labs', 'build', '..'].includes(first) || s.startsWith('/')) return s;
  return s ? `${d}/${s}` : d;
}

// a multi-device project's device folders, its files' (#7733): their first folder, neither the Library's nor the bench's; and
// those of its bench's devices with no file yet (#11755)
const nodeDirs = (pj) => [...new Set((pj?.files ?? []).map((f) => String(f.path).split('/')).filter((s) => s.length > 1 && isName(s[0]) && !/^(lib|src|sim|constraints|labs|build)$/i.test(s[0])).map((s) => s[0])),
  ...(devicesOnBench(pj) ?? []).filter((d) => d.kind !== 'instrument').map(deviceName).filter(isName)];

/** A file's or a folder's new path, `to` as typed, when `from` is renamed in the project `pj` (#7409, the maintainer's
 *  decision, 2026-12-06): one in its single device's folder (a multi-device project's: its device's, its path's first
 *  folder, #7733; one typed into another device's folder as typed) renamed to a path outside it goes in that folder
 *  (rtl/core/a.vhd: basys2/rtl/core/a.vhd), as inDeviceLocation's; one typed in lib/, the project's shared scope (#7428), as
 *  typed; another (its folder's own path, a file outside the device's folder) as typed. */
export function renamedPath(pj, from, to) {
  const s = String(to ?? '').trim().replace(/^(\.\/)+/, '');
  // (a multi-device project's file, #7733: its device's folder its path's first, unless typed into another device's)
  const dirs = systemOnBench(pj) ? nodeDirs(pj) : [];
  const d = deviceDir(pj) ?? dirs.find((x) => String(from ?? '').toLowerCase().startsWith(`${x.toLowerCase()}/`)) ?? null;
  if (!d || !String(from ?? '').toLowerCase().startsWith(`${d.toLowerCase()}/`) || /^lib(\/|$)/i.test(s)) return s;
  if (dirs.some((x) => x.toLowerCase() === s.split('/')[0].toLowerCase())) return s;
  return inFolder(d, s);
}
