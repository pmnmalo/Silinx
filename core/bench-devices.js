// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What a project's bench holds (#7925, the maintainer's decision: no System, the project is what its bench holds): its
// devices (FPGA boards and chips, processor boards, the Terminal, the MQTT broker), each with its settings (its part's,
// core/bench-node.js), its folder; and the place a file of the project is in: a device's folder, the bench's own src/ and
// sim/ at the root (#7427), the Library's lib/ (#7428). Read from bench.circ.json (its sub-circuits' devices too, #7716),
// never from what the project was said to be. Isomorphic module (browser + Node).
import { readBenchModel, BENCH_PATH, isSystemFile } from './bench-doc.js';
import { relInNode, inLibrary, baseLang } from './bench-layout.js';
import { deviceKind, deviceOf, sourceTypeRefusal } from './source-types.js';
import { isPsPath } from './zynq-ps.js';
import { versionField } from './doc-envelope.js';
import { constraintsExtOf } from '../packages/silinx-fpga/src/parts.js';
import { projectBenchModel } from './project-bench-model.js';
import { nodeDevice, nodeProject } from './bench-fpga-project.js';
import { isFpga } from './bench-constraints.js';

// the circuits among a project's texts (a bench's sub-circuits' devices, #7716), or null when there is none
const circuitTexts = (texts) => { const c = Object.entries(texts).filter(([f]) => /\.circ\.json$/i.test(f)); return c.length ? Object.fromEntries(c) : null; };

/**
 * The devices on the bench of the project `pj` (its silinx.json, read: core/device-settings.js projectFromBench): [{ id
 * (its part's label), kind, board, its settings (module, constraints, lang, firmware, ps…), folder (its id when the
 * project's files are in its folder, else null: a project of before, its device's files at the root) }], or null when
 * the bench is not among `texts` or does not read, or the project has a System document of before (a .sys.json, written
 * after it opened: its devices its document's till the document is gone, #7925). A lone FPGA's settings are the project's as read (silinx.json's, a
 * change not yet on its part, read first: format 5, #7892). `files` the project's paths.
 */
export function benchDevicesOf(pj, { files = [], texts = {} } = {}) {
  const nodes = benchNodes(pj, files, texts);
  if (nodes == null) return null;
  // (a circuit's node, the bench's own or a sub-circuit's, no device)
  const devs = nodes.filter((n) => n.circuit == null);
  const folder = (id) => (files.some((f) => String(f).toLowerCase().startsWith(`${String(id).toLowerCase()}/`)) ? id : null);
  const own = devs.length === 1 && deviceKind(devs[0]) === 'fpga' ? lonePending(pj) : {};
  return devs.map((n) => ({ ...n, ...(n === devs[0] ? own : {}), folder: folder(n.id) }));
}

// the bench's parts that are nodes (its devices, its circuits), or null (benchDevicesOf)
function benchNodes(pj, files, texts) {
  const text = texts?.[BENCH_PATH];
  if (text == null || files.some(isSystemFile)) return null;
  const r = readBenchModel(text, { path: BENCH_PATH, project: pj?.name ?? null, circuits: circuitTexts(texts) });
  return r.error ? null : r.system.nodes;
}

/** The circuits of the bench of the project `pj` (bench.circ.json, the sub-circuits holding a device), each a drawing of
 *  no device's, or null as benchDevicesOf. */
export function benchCircuitsOf(pj, { files = [], texts = {} } = {}) {
  const nodes = benchNodes(pj, files, texts);
  return nodes && [BENCH_PATH, ...nodes.filter((n) => n.circuit != null && n.circuit !== BENCH_PATH).map((n) => n.circuit)];
}

// a lone FPGA's settings as the project is read (silinx.json's first, format 5, #7892): those it has
function lonePending(pj) {
  if (!pj) return {};
  const out = {};
  if (pj.top) out.module = pj.top;
  if (pj.device?.part) out.device = pj.device;
  if (pj.constraints !== undefined) out.constraints = pj.constraints ?? null;
  return out;
}

/**
 * The place the path `path` of the project `pj` is in, as a source's, by its bench (#7925): { id (a device's, 'bench',
 * 'lib'), kind (its kind of device: core/source-types.js deviceKind's), device (an FPGA's), ps (in a Zynq's ps/), lang
 * (its device's base language) }, or null (a file in no device's folder nor the bench's, or in a device's that takes no
 * source: a terminal's); undefined when the bench is not among `texts` (the caller's to place it otherwise).
 */
export function benchPlaceOf(pj, path, { files = [], texts = {} } = {}) {
  const p = String(path ?? '');
  if (inLibrary(p)) return { id: 'lib', kind: 'library', device: null, ps: false };
  const devs = benchDevicesOf(pj, { files, texts });
  if (devs == null) return undefined;
  const place = (d, rel) => {
    const kind = deviceKind(d);
    return kind ? { id: d.id, kind, device: deviceOf(d), ps: isPsPath(rel), lang: baseLang(d, pj?.preferredLanguage) } : null;
  };
  // (a device's folder its id, the part's label: made with its first file)
  for (const d of devs) {
    const rel = relInNode(p, d.id);
    if (rel != null) return place(d, rel);
  }
  // (a project of before: its lone FPGA's files at the root, its own; a project of format 4 or later whose FPGA's folder
  // is still empty keeps a circuit of its root's the bench's, #7426, #8391, its other files its FPGA's, #8769)
  const root = devs.length === 1 && !devs[0].folder && deviceKind(devs[0]) === 'fpga' && (!/\.circ\.json$/i.test(p) || ofBefore(pj, devs[0], files)) ? devs[0] : null;
  if (root) return place(root, p);
  // (the bench's own modules, at the root's src/ and sim/, #7427; a project with no device, its files at the root and in
  // its constraints/ too; a folder of no device's, a device's to be placed, not judged)
  if (/^(src|sim)\//i.test(p) || (!devs.length && (!p.includes('/') || /^constraints\//i.test(p)))) return { id: 'bench', kind: 'bench', device: null, ps: false };
  return null;
}

// whether the project `pj`'s lone FPGA `d`, its folder empty, is a project of before's, a circuit at its root its own: a description
// before format 4 (the root's src/ the bench's since, #7426), or its constraints file at the root, among the project's
// `files` (a single device's laid out at its root, of any format, moved into its folder as it opens, #7925)
function ofBefore(pj, d, files) {
  if ((versionField(pj) ?? 1) < 4) return true;
  const at = String(d.constraints ?? pj?.constraints ?? '');
  return !!at && files.includes(at);
}

/** The constraints file a drawing made on the bench gives the project `pj`'s lone FPGA (#8939, the maintainer's decision:
 *  its folder made, nothing moved): its own (its `constraints`, else `<id>/constraints/top<ext>`, its family's format),
 *  when that folder is still empty in a project of format 4 or later, the root's src/ its FPGA's until then (benchPlaceOf,
 *  #8769); else null (a folder that holds a file, a project of before, a bench of other devices). */
export function loneFolderFile(pj, { files = [], texts = {} } = {}) {
  const devs = benchDevicesOf(pj, { files, texts });
  if (!devs || devs.length !== 1 || devs[0].folder || deviceKind(devs[0]) !== 'fpga' || ofBefore(pj, devs[0], files)) return null;
  const d = devs[0], own = String(d.constraints || pj?.constraints || ''), dev = deviceOf(d) ?? pj?.device;
  return own.toLowerCase().startsWith(`${String(d.id).toLowerCase()}/`) ? own : `${d.id}/constraints/top${dev ? constraintsExtOf(dev) : '.ucf'}`;
}

/** The kind of device of the file `path` of the project `pj` (#6157, core/source-types.js deviceKind), by what its bench
 *  holds: null for a circuit of the bench's (a drawing alone, no device's, #7426), 'library' for a Library module, its
 *  device's kind in a device's folder, 'design' for the bench's own modules (#7427), 'fpga' for a file in no device's
 *  folder of a bench holding devices; undefined as benchPlaceOf. */
export function benchKindOf(pj, path, { files = [], texts = {} } = {}) {
  const circuits = benchCircuitsOf(pj, { files, texts });
  if (circuits == null) return undefined;
  if (circuits.includes(path)) return null;
  const at = benchPlaceOf(pj, path, { files, texts });
  return at == null ? 'fpga' : at.kind === 'bench' ? 'design' : at.kind;
}

/** The bench's parts that are nodes of the project `pj` (its devices and its circuits, the bench's own among them), or
 *  null as benchDevicesOf. */
export const benchNodesOf = (pj, { files = [], texts = {} } = {}) => benchNodes(pj, files, texts);

/** The lone device of the project `pj`'s bench whose files are laid out apart from the devices' folders (#7013: its sources in its
 *  folder's src/, or at the root for a project of before; A2 of #7925 lays them out as any device's): a design's, `{ id:
 *  'design', kind: 'design', module, lang }`, when its bench holds no device; its FPGA when it holds one alone and the project holds its
 *  constraints file (a bench's devices otherwise hold theirs on their parts); else null (its devices each in its
 *  folder), or undefined as benchDevicesOf. */
export function benchLoneOf(pj, { files = [], texts = {} } = {}) {
  const devs = benchDevicesOf(pj, { files, texts });
  if (devs == null) return undefined;
  // (the bench's own modules' node, its top the project's, its language its preferred HDL)
  if (!devs.length) return { id: 'design', kind: 'design', module: pj?.top || null, board: null, device: null, lang: baseLang({ kind: 'design' }, pj?.preferredLanguage) };
  return devs.length === 1 && deviceKind(devs[0]) === 'fpga' && pj?.constraints ? devs[0] : null;
}

/** The devices of the project `pj`'s bench that Program programs (its boards and chips, no instrument: a Terminal, an
 *  MQTT broker), their ids in the bench's order, or null as benchDevicesOf. Program with no device chosen programs the
 *  one alone, asks which when there are several (the maintainer's decision on #7925), never one of them on its own. */
export function benchProgrammable(pj, { files = [], texts = {} } = {}) {
  const devs = benchDevicesOf(pj, { files, texts });
  return devs && devs.filter((d) => deviceKind(d)).map((d) => d.id);
}

/** The bench's devices of the project `pj` when they are several (or a processor board alone): its nodes; null: one FPGA alone,
 *  or none, whose device is the project's own (#11286). */
export function severalNodes(pj, { files = [], texts = {} } = {}) {
  const { model, implicit } = projectBenchModel(pj, { files, texts });
  return implicit ? null : model?.nodes ?? [];
}

/**
 * The project `pj` as the device the file `path` is for has it (#11286): { project, node (its device's id), kind (its place's:
 * core/source-types.js deviceKind's, 'bench', 'library'), refusal }. With one FPGA alone, or no device, `pj` itself. With
 * several, silinx.json has no device of its own (`pj.device` the default's): in an FPGA's folder, that FPGA's (its board,
 * device and language: nodeProject); in the Library, the FPGAs' that list the module (all of them when none does) while they
 * are one board and one device, else `refusal`, why it is not known; the bench's own, a processor's: no board, no device
 * (null, never the default's).
 */
export function pathProject(pj, path, at = {}) {
  const nodes = severalNodes(pj, at);
  if (!nodes) return { project: pj, node: null, kind: 'fpga', refusal: null };
  const none = { ...pj, board: null, device: null }, of = (n) => nodeProject(pj, n, n.constraints ?? null);
  const own = nodes.find((n) => relInNode(path, n.id) != null);
  if (own) return { project: isFpga(own) ? of(own) : none, node: own.id, kind: deviceKind(own), refusal: null };
  if (!inLibrary(path)) return { project: none, node: null, kind: 'bench', refusal: null };
  const fpgas = nodes.filter(isFpga), name = String(path).split('/').pop().replace(/\..*$/, '').toLowerCase();
  const listing = fpgas.filter((n) => (n.modules ?? []).some((m) => String(m).toLowerCase() === name)), users = listing.length ? listing : fpgas;
  const targets = new Set(users.map((n) => JSON.stringify([n.board ?? null, nodeDevice(n)])));
  return { project: targets.size === 1 ? of(users[0]) : none, node: null, kind: 'library', refusal: targets.size === 1 ? null
    : users.length ? `${path}: a Library module of devices that differ (${users.map((n) => n.id).join(', ')}): the one it is for is not known; move it into that device's folder`
      : `${path}: a Library module, and the bench has no FPGA it is for` };
}

/** Why the wizard of a device's primitives of New Source's type `type` (its name `label`) makes no module where `d`
 *  (pathProject's) is, or null; `edit`: a module it made, written again (one moved to the Library: for the FPGAs that use it). */
export const ipRefusal = (d, { edit = null, type, label }) => (edit && d.kind === 'library' ? d.refusal : sourceTypeRefusal(d.kind, type, label));
