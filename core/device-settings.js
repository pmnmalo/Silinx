// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A single device's settings on its bench part (#7191, the project model #7189's phase 3): its top, its constraints file,
// its language and its VHDL standard are its board part's (`module`, `constraints`, `lang`, `vhdlStandard`), as a
// multi-device project's nodes' are (core/bench-doc.js NODE_PROPS), not silinx.json's. On the disk (the project's format 3)
// silinx.json has none of them; in memory the project is read as before, its `top`, `constraints`, `preferredLanguage` and
// `vhdlStandard` filled from the part (projectFromBench), so that what reads them (the flows, the editors, the MCP's tools)
// reads them as it did; a write puts them back on the part (benchFromProject). A project of before (format 2) has them in
// its silinx.json, read as they are and moved onto its part by its first save, a version of it kept first (the stores'
// olderProject's). Its part an FPGA board's or, a device with no board, its own chip's (#7204: a node too). A project with no
// bench, a circuit's, a multi-device one's (its nodes' settings on their parts already, its own none: a System's bench with
// one board too) or a processor board's keeps them in its silinx.json. Isomorphic: the local server (server/projects.js) and
// the browser edition's store (web/js/project-store.js) call it with their bench's text. Format 6 (#7925): what the project is
// read from its bench too, silinx.json without its top, profile, board and device (BENCH_FIELDS): no device on its bench, a
// circuit (its top the bench's own `module`); one FPGA or chip, a single device (its part's, as above); one processor board,
// its board its part's, its program its part's firmware (#7197); several, or an instrument, a multi-device project.
import { BENCH_PATH, partNodeKind, mcuBoard } from './bench-doc.js';
import { systemOnBench, ON_BENCH } from './project-devices.js';
import { describedShape } from './project-migrations.js';
import { benchDevices, benchShape, chipDevice, withBenchDevices } from './bench-shape.js';
import { resolveBoard } from './devices.js';
import { partDefOf } from './circuit-parts.js';
import { DEFAULT_DEVICE } from './project-defaults.js';
import { flattenBench } from './bench-flatten.js';

/** silinx.json's fields a single device's part holds (#7191), and the part's name of each. */
export const DEVICE_SETTINGS = Object.freeze({ top: 'module', constraints: 'constraints', preferredLanguage: 'lang', vhdlStandard: 'vhdlStandard', verilogStandard: 'verilogStandard' });

/** silinx.json's device fields a single device's part holds too (#7892, format 5): its board (its part's type's; a chip's
 *  none), its device (its board's variant's, or its chip's, its speed grade the part's `speed` when it is not the
 *  device's first), its Zynq PS's program and clocks (`ps`, `psClocks`, as a System's FPGA node's), its logic analyzer's settings
 *  (`capture`, #11281). */
export const DEVICE_FIELDS = Object.freeze(['board', 'device', 'ps', 'psClocks', 'capture']);

/** A single Zynq device's fields read from its part and never written from its project (#9683): its PS–PL register map, its
 *  program's function in the PL and its PS's EMIO lines (`psMap`, `psFn`, `psEmio`), and its program's memory (`psMem`, #4692), its bench's edits' alone (core/bench-edit.js). */
const PART_FIELDS = Object.freeze(['psMap', 'psFn', 'psEmio', 'psMem']);

/** silinx.json's fields format 6 leaves out (#7925): what the project is, its bench's (`kind` a description of version 1's). */
export const BENCH_FIELDS = Object.freeze(['top', 'profile', 'board', 'device']);

// what the bench `m` (its model) makes of a project (#7925): { shape: circuit (no device), single (one FPGA or chip), mcu
// (one processor board), multi (several, or an instrument), dev (its one device) }
function benchKind(m) {
  const shape = benchShape(m), dev = shape === 'single' ? benchDevices(m)[0] : null;
  return { shape: dev && mcuBoard(dev.board) ? 'mcu' : shape, dev };
}
// the bench `m` (its model) with its sub-circuits' devices (#7716: `circuits`, the project's, { path: text }), as what the
// project is counts them: a device in a circuit placed on the bench is on it
const withCircuits = (m, circuits) => (circuits && m.parts.some((p) => /^module:/.test(String(p?.type ?? ''))) ? flattenBench(m, circuits).model : m);

// the project `pj` with what its silinx.json has not (format 6) read from its bench `m`: but a single device's (its part's:
// settingsFromBench) its board, device and top
function fromBench(pj, m) {
  const { shape, dev } = benchKind(m), out = { ...pj };
  if (shape === 'single') return out;
  if (!('board' in pj)) out.board = shape === 'mcu' ? dev.board ?? null : null;
  if (!('device' in pj)) out.device = { ...DEFAULT_DEVICE };
  if (!('top' in pj)) out.top = shape === 'circuit' && typeof m.module === 'string' ? m.module : '';
  return out;
}

// the board and the device a settings part is: { board, device ({ family, part, package, speed }), speed (the device's
// first, its default) }, or null (a board or a chip the database has not)
function partDevice(p) {
  const d = partDefOf(p), board = d?.kind === 'board' ? d.board ?? null : null;
  let dev = null;
  if (board) { try { dev = resolveBoard(board, { variant: p.variant })?.device ?? null; } catch { dev = null; } }
  else dev = chipDevice(p.type);
  if (!dev?.part) return null;
  return { board, device: { family: dev.family, part: dev.part, package: dev.package, speed: p.speed ?? dev.speed }, speed: dev.speed };
}
// whether a description's device is the part's (its part and package: its speed grade the part's to hold)
const samePart = (a, b) => !!a && !!b && String(a.part).toLowerCase() === b.part && String(a.package).toLowerCase() === b.package;

const read = (text) => { try { const m = JSON.parse(String(text ?? '')); return m && typeof m === 'object' && Array.isArray(m.parts) ? m : null; } catch { return null; } };

/** The bench `m`'s (its model) single device's part that holds the settings: an FPGA board's or a device's own chip's,
 *  the bench's only device; else null (no device, several, a processor board, an instrument). */
export function settingsPart(m) {
  const devs = m ? benchDevices(m) : [];
  if (devs.length !== 1 || !['fpga', 'chip'].includes(devs[0].kind)) return null;
  const p = m.parts.find((x) => x?.id === devs[0].id);   // (a part of a damaged bench may be null, #11410)
  return p && partNodeKind(p, partDefOf(p)) === 'fpga' ? p : null;
}

/** Why the bench (its text `benchText`) is not deleted (#7923): its single device's part holds the project's board, device
 *  and settings, which would go with it (its bench made again with none); else null. */
export function benchDeleteRefusal(benchText) {
  return settingsPart(read(benchText)) ? `${BENCH_PATH} holds the project's device (its board, device and settings): not deleted; take the device off the bench first` : null;
}

// whether the project `pj`'s settings may be its single device's part's: a project of one device (not a multi-device
// System's nor a processor board's; a circuit's that is given an FPGA too, #7892: the part, settingsPart, says it); a project
// read without its bench's devices (one of before, its settings moved by its migration), as its description says (#7925)
const ownsDevice = (pj) => (Array.isArray(pj[ON_BENCH]) ? !systemOnBench(pj) : !['mcu', 'multi'].includes(describedShape(pj))) && !mcuBoard(pj.board);

/**
 * The project `pj` (its silinx.json, read) as the project is in memory: the settings its silinx.json has not (format 3) read
 * from its bench's single device part (`benchText` the text of bench.circ.json, or null); `pj` itself when there is
 * nothing to fill (a project of before, no bench, no such part); its bench's devices with it (`onBench`, #7892:
 * core/project-devices.js). `circuits` (the project's, { path: text }; read when its bench places one): its sub-circuits'
 * devices counted with the bench's (#7716).
 */
export function projectFromBench(pj, benchText, circuits = null) {
  const m0 = pj && typeof pj === 'object' ? read(benchText) : null, m = m0 && withCircuits(m0, circuits);
  if (!m) return withBenchDevices(settingsFromBench(pj, benchText), benchText);
  const out = settingsFromBench(fromBench(pj, m), m);   // (its flattened bench's: a sub-circuit's device counts, #7716)
  // (a single device whose part says not its board, device or top: none, the default, as a project of before read with none)
  return withBenchDevices({ ...out, ...('board' in out ? {} : { board: null }), ...('device' in out ? {} : { device: { ...DEFAULT_DEVICE } }), ...('top' in out ? {} : { top: '' }) }, m);   // (its devices the flattened bench's: a
  // circuit's placed device counts, #7716)
}

/** The project `pj` read with its bench (its text, or null), as every place reads one (#9761): with none, the devices of
 *  `older`, its bench of format 3 in bench/ (a project not migrated yet, #7426), its settings silinx.json's. */
export const projectWithBench = (pj, bench, older = null, circuits = null) => (bench != null ? projectFromBench(pj, bench, circuits)
  : withBenchDevices(projectFromBench(pj, null), older));

// (its part's alone, PART_FIELDS: whatever a description says of them left out)
function settingsFromBench(pj, benchText) {
  if (!pj || typeof pj !== 'object') return pj;
  const said = PART_FIELDS.some((k) => k in pj) ? Object.fromEntries(Object.entries(pj).filter(([k]) => !PART_FIELDS.includes(k))) : pj;
  const part = ownsDevice(said) ? settingsPart(benchText && typeof benchText === 'object' ? benchText : read(benchText)) : null;
  const own = part ? PART_FIELDS.filter((k) => part[k] != null) : [], out = partSettings(said, part);
  return own.length ? { ...out, ...Object.fromEntries(own.map((k) => [k, structuredClone(part[k])])) } : out;
}

function partSettings(pj, part) {
  // (a setting silinx.json holds empty, a circuit's none or one its device taken off left, #7925 A3: its part's when one is
  // placed)
  const missing = Object.keys(DEVICE_SETTINGS).filter((k) => !(k in pj) || pj[k] == null || pj[k] === ''), fields = DEVICE_FIELDS.filter((k) => !(k in pj));
  if (!part || (!missing.length && !fields.length)) return pj;
  const out = { ...pj };
  // (its board and device, its PS's: format 5's, #7892, read from its part)
  const pd = fields.length ? partDevice(part) : null;
  for (const k of fields) {
    if (k === 'board' || k === 'device') { if (pd) out[k] = pd[k]; }
    else if (part[k] != null) out[k] = structuredClone(part[k]);
  }
  for (const k of missing) {
    const v = part[DEVICE_SETTINGS[k]];
    if (k === 'top') out.top = v ?? '';
    else if (k === 'constraints') out.constraints = v ?? null;
    else if (k === 'preferredLanguage') { if (v === 'verilog' || v === 'vhdl') out.preferredLanguage = v; }
    else if (k === 'vhdlStandard') { if (v === '2008') out.vhdlStandard = '2008'; }
    else if (v === 'sv') out.verilogStandard = 'sv';   // (SystemVerilog, #8034)
  }
  return out;
}

/**
 * The project `pj` to write (format 3): { json (its silinx.json, without the settings its bench's part holds), bench (the
 * bench's new text, or null when it is as it was) }; or null when it is written as it is (no bench that reads). A
 * description with no `top` (written as it is: a pull, an import of a project of format 3) carries no settings: its part's
 * are left as they are. Format 6 (#7925): what the project is, its profile, board, device and top, its bench's, out of
 * silinx.json whatever its bench holds: a circuit's top on its bench's own `module`.
 */
export function benchFromProject(given, benchText) {
  if (!given || typeof given !== 'object') return null;
  // (a setting left out, leftSettings' undefined: its part's, never written empty over it, #9757)
  const pj = Object.fromEntries(Object.entries(given).filter(([, v]) => v !== undefined)), m = read(benchText);
  if (!m) return null;
  const json = { ...pj }, { shape } = benchKind(m), part = shape === 'single' ? settingsPart(m) : null;
  // (its bench's devices, when the project read carries them, its circuits' among them (#7716): what it is asked of them,
  // never written)
  delete json.profile; delete json.kind; delete json[ON_BENCH];
  for (const k of PART_FIELDS) delete json[k];
  if (part && ownsDevice(pj)) return deviceOnPart(pj, json, m, part);
  // (no device, a processor board, several: its board, device and top none of its own, a circuit's top its bench's; a
  // project read as a multi-device one whose bench holds one device itself, the others in its circuits (#7716), as several)
  delete json.board; delete json.device; delete json.top;
  if (!('top' in pj) || shape !== 'circuit' || (m.module ?? '') === (pj.top || '')) return { json, bench: null };
  const model = { ...m };
  if (pj.top) model.module = String(pj.top); else delete model.module;
  return { json, bench: `${JSON.stringify(model, null, 2)}\n` };
}

// a single device's project `pj` written (format 3, #7191; `json` its description so far): its settings on its part `part` of
// the bench `m`
function deviceOnPart(pj, json, m, part) {
  for (const k of Object.keys(DEVICE_SETTINGS)) delete json[k];
  // (its board and device, format 5, #7892: out of silinx.json only when its part is them already: a board or a device
  // changed is its part's change first, core/project-bench.js benchForTarget; till then silinx.json's, read first)
  const pd = partDevice(part), set = {};
  if (pd && 'board' in pj && (pj.board ?? null) === pd.board) delete json.board;
  if (pd && 'device' in pj && samePart(pj.device, pd.device)) { delete json.device; set.speed = pj.device.speed && pj.device.speed !== pd.speed ? String(pj.device.speed) : null; }
  for (const k of ['ps', 'psClocks', 'capture']) if (k in pj) { delete json[k]; set[k] = pj[k] ?? null; }
  if (!('top' in pj)) {
    if (!Object.keys(set).length) return { json, bench: null };
  } else Object.assign(set, { module: pj.top || '', constraints: pj.constraints || null, lang: pj.preferredLanguage === 'verilog' ? 'verilog' : 'vhdl', vhdlStandard: String(pj.vhdlStandard ?? '') === '2008' ? '2008' : null, verilogStandard: pj.verilogStandard === 'sv' ? 'sv' : null });
  const next = { ...part };
  for (const [k, v] of Object.entries(set)) { if (v == null) delete next[k]; else next[k] = v; }
  if (JSON.stringify(next) === JSON.stringify(part)) return { json, bench: null };
  const model = { ...m, parts: m.parts.map((x) => (x === part ? next : x)) };
  return { json, bench: `${JSON.stringify(model, null, 2)}\n` };
}

/** The settings the bench (its text) holds for its single device, as a text (its part's `module`, `constraints`, `lang`,
 *  `vhdlStandard`), '' when none: part of the project's revision (its description's etag, server/projects.js), as a
 *  change of the top is one of its description's; a circuit's, its top (format 6, #7925: its bench's `module`). */
export function benchSettingsKey(benchText) {
  const m = read(benchText), part = settingsPart(m);
  if (part) return JSON.stringify([...Object.values(DEVICE_SETTINGS), 'type', 'variant', 'speed', 'ps', 'psClocks', 'capture', ...PART_FIELDS].map((k) => part[k] ?? null));
  return m && typeof m.module === 'string' && m.module ? JSON.stringify({ module: m.module }) : '';
}

/** The project `pj` without the settings the description `given` leaves to its bench's part (format 3: not in it), so
 *  that a description written over it (an import's, a pull's: `{ ...pj, ...given }`) keeps its part's, never a default of
 *  `pj`'s (a new project's empty top). */
export function withoutDeviceSettings(pj, given) {
  const out = { ...pj };
  for (const k of [...Object.keys(DEVICE_SETTINGS), ...DEVICE_FIELDS]) if (given && typeof given === 'object' && !(k in given)) delete out[k];
  return out;
}

/** What the project `pj` (read as it was, its bench `oldBench`) changes in its silinx.json once its bench is written as
 *  `newBench` (#7925, format 6: what it is, its profile, board, device and top, its bench's): its device's part gone (taken
 *  off the bench, a second device placed), its language and standard its own again, its top and constraints none; its bench
 *  holding several devices before and one now (one taken off), its settings its part's, none of its silinx.json's (keys whose
 *  value is undefined: left out); else null. */
export function leftSettings(oldBench, newBench, pj) {
  if (!pj || typeof pj !== 'object') return null;
  const before = read(oldBench), after = read(newBench), was = settingsPart(before), now = settingsPart(after);
  if (was && !now && ownsDevice(pj)) return { top: '', constraints: null, ...Object.fromEntries(['preferredLanguage', 'vhdlStandard', 'verilogStandard'].filter((k) => pj[k] !== undefined).map((k) => [k, pj[k]])) };
  if (!was && now && before && benchKind(before).shape === 'multi') return Object.fromEntries([...Object.keys(DEVICE_SETTINGS), ...DEVICE_FIELDS].map((k) => [k, undefined]));
  return null;
}

// what the bench's shape is, said (format 6's line)
const SHAPE_TEXT = { circuit: () => 'no device', single: (d, pd) => `one FPGA, ${pd?.board ?? String(pd?.device?.part ?? d?.type ?? '').toUpperCase()}`, mcu: (d) => `one processor board, ${d.board}`, multi: () => 'several devices' };

/**
 * A project of before format 6 (`pj` as it is read, its bench's text `benchText`) written in format 6 (#7925): { json (its
 * silinx.json), bench (the bench's new text, or null), dropped ([what its description said that its bench does not hold, as
 * said]), holds (what its bench holds, said) }; or null (no bench that reads). Where they differ the bench is kept: its
 * profile, its board and device (a single device's speed grade the description's when its part and package are the part's);
 * a description of another kind's top and constraints, none (a single device's its part's).
 */
export function formatSix(pj, benchText, circuits = null) {
  const m0 = pj && typeof pj === 'object' ? read(benchText) : null, m = m0 && withCircuits(m0, circuits);
  if (!m) return null;
  const strip = { ...pj };
  for (const k of [...BENCH_FIELDS, 'kind']) delete strip[k];
  const { shape, dev } = benchKind(m), part = shape === 'single' ? settingsPart(m) : null, pd = part ? partDevice(part) : null;
  const bench = projectFromBench(strip, benchText, circuits), next = { ...pj }, dropped = [];
  delete next.kind; delete next.profile;
  // (what its description said it is, its profile or its kind, against its bench: a processor board's and several devices'
  // the same, a System's machinery)
  const was = describedShape(pj), system = (s) => s === 'mcu' || s === 'multi', same = was === shape || (system(was) && system(shape));
  if (!same) dropped.push(`profile ${pj.profile ?? ({ design: 'logic', system: 'system' }[pj.kind] ?? 'fpga')}`);
  // (a single device whose part the database has not: its board and device the description's)
  if (shape !== 'single' || pd) {
    if ((pj.board ?? null) !== (bench.board ?? null)) dropped.push(`board ${pj.board ?? 'none'}`);
    if (pj.device && !samePart(pj.device, bench.device)) dropped.push(`device ${String(pj.device.part ?? '').toUpperCase()}-${String(pj.device.package ?? '').toUpperCase()}`);
    next.board = bench.board;
    next.device = pj.device && samePart(pj.device, bench.device) && shape === 'single' ? { ...bench.device, speed: pj.device.speed ?? bench.device.speed } : bench.device;
  }
  // (a description of another kind: its top and constraints not the bench's, a single device's its part's)
  if (!same && was === 'single') {
    if (pj.top) dropped.push(`top ${pj.top}`);
    if (pj.constraints) dropped.push(`constraints ${pj.constraints}`);
    Object.assign(next, { top: '', constraints: null });
  } else if (!same && part) for (const k of Object.keys(DEVICE_SETTINGS)) delete next[k];
  const split = benchFromProject(next, benchText) ?? { json: next, bench: null };
  // (its bench's devices kept for its writer, which leaves them out: what it is, its circuits read)
  return { json: { ...split.json, [ON_BENCH]: bench[ON_BENCH] }, bench: split.bench, dropped, holds: SHAPE_TEXT[shape](dev, pd) };
}
