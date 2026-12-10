// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A project is what its bench holds (roadmap #6906, its phase 1; Pedro: no project modes, all of Silinx always; a project
// starts as a circuit, a single device or several): its shape read from its bench (bench.circ.json), no device a
// circuit, one a single device, two or more (or an instrument: a Terminal, an MQTT broker, a System's node) a multi-device
// project. A device placed on the bench changes the project at once, by the plans Change Mode made
// (core/mode-change.js): a circuit's first board its single device's (Circuit → Board), a second device its multi-device
// (Board → System, the first device's files into its folder). A device taken off the bench moves and deletes no file (its
// sources out of the project, its folder kept, #7570: core/device-remove.js); what the project is follows its bench both
// ways (format 6, #7925, the maintainer's decision replacing 2026-12-02's: core/device-settings.js). Isomorphic module.
import { partDefOf } from './circuit-parts.js';
import { ON_BENCH } from './project-devices.js';
import { mcuBoard } from './system-doc.js';
import { modeOf } from './project-mode.js';
import { modeChange } from './mode-change.js';
import { placedFolder } from './device-remove.js';
import { PARTS, familyOf, resolveBoard } from './devices.js';
import { constraintsExtOf } from '../packages/silinx-fpga/src/parts.js';

/** The shapes, each with the mode whose plans make it (core/project-mode.js). */
const SHAPES = Object.freeze({ circuit: 'circuit', single: 'board', multi: 'system' });
/** A mode's shape. */
export const shapeOfMode = (mode) => Object.keys(SHAPES).find((s) => SHAPES[s] === mode) ?? 'single';

// a bench's model from its text (or the model itself), or null
const modelOf = (m) => { if (m && typeof m === 'object') return m; try { return JSON.parse(m); } catch { return null; } };

/** A bench's devices: [{ id, type, label, kind: 'fpga' | 'mcu' | 'chip' | 'instrument', board }] (a board's id, an FPGA's
 *  or a processor board's; a chip's none), in its parts' order. `m`: its text or its model. */
export function benchDevices(m) {
  const out = [];
  for (const p of modelOf(m)?.parts ?? []) {
    const d = partDefOf(p);
    const kind = d?.kind === 'chip' ? (mcuBoard(d.board) ? 'mcu' : 'chip') : d?.kind === 'node' ? 'instrument' : d?.kind === 'board' ? (mcuBoard(d.board) ? 'mcu' : 'fpga') : null;
    if (kind) out.push({ id: p.id, type: p.type, label: p.label ?? null, kind, board: d.board ?? null });
  }
  return out;
}

/** The project `pj` with its bench's devices (#7892, core/project-devices.js) (`benchText` the text of bench.circ.json, or its model; null when it has
 *  none or it does not read: `pj` as it is). */
export function withBenchDevices(pj, benchText) {
  if (!pj || typeof pj !== 'object' || benchText == null) return pj;
  let m = benchText;
  if (typeof m === 'string') { try { m = JSON.parse(m); } catch { return pj; } }
  if (!m || typeof m !== 'object' || !Array.isArray(m.parts)) return pj;
  return { ...pj, [ON_BENCH]: benchDevices(m).map(({ id, kind, board, type }) => ({ id, kind, board, type })) };
}

/** A bench's shape: circuit (no device), single (one), multi (two or more, or an instrument). */
export function benchShape(m) {
  const devs = benchDevices(m);
  return devs.some((d) => d.kind === 'instrument') || devs.length > 1 ? 'multi' : devs.length ? 'single' : 'circuit';
}

/** A chip's device ({ family, part, package, speed }) by its type (chip:xc3s250e-cp132), or null (a part the database
 *  has not in that package). */
export function chipDevice(type) {
  const m = /^chip:([a-z0-9][a-z0-9-]*)-([a-z]+\d+[a-z]*)$/i.exec(String(type ?? ''));
  const p = m && PARTS.find((x) => x.part === m[1].toLowerCase() && x.packages?.[m[2].toLowerCase()]);
  if (!p) return null;
  const f = familyOf(p.part);
  const speed = p.speeds?.[0] ?? Object.keys(f?.speeds ?? {})[0] ?? '';
  return { family: p.family ?? f?.id ?? '', part: p.part, package: m[2].toLowerCase(), speed };
}

/**
 * What the bench `after` (its text or model) makes of the project `pj` (its silinx.json), its bench having been `before`:
 * null (no device placed, or its shape the project's already or below it), or { from, to (shapes), added ([device]), plan
 * (core/mode-change.js modeChange's: its project after, its moves, its write, what is done; or { error }), devices (the
 * bench's after, [device]) }. A device
 * placed raises the project, its files moved by its plan; one taken off the bench moves nothing (no file nor device deleted:
 * what the project is follows its bench, format 6, #7925). `ctx`: modeChange's (files, texts, generated, ext), the bench's text in `texts` the one after.
 */
export function benchChange(pj, before, after, ctx = {}) {
  const r = shapeChange(pj, before, after, ctx);
  // (its devices as the bench is written: the plan's bench, its part named by its folder, else the bench saved)
  const w = r?.plan?.write?.path === 'bench.circ.json' ? JSON.parse(r.plan.write.text) : null;
  return r && { ...r, devices: benchDevices(w ?? after) };
}

function shapeChange(pj, before, after, ctx) {
  const from = shapeOfMode(modeOf(pj)), to = benchShape(after);
  const was = benchDevices(before), now = benchDevices(after);
  const added = now.filter((d) => !was.some((w) => w.id === d.id));
  const RANK = { circuit: 0, single: 1, multi: 2 };
  if (!added.length || RANK[to] <= RANK[from]) return null;
  const texts = { ...(ctx.texts ?? {}), 'bench.circ.json': typeof after === 'string' ? after : JSON.stringify(after) };
  let opts = { ...ctx, texts };
  // (a circuit that holds no file, a new project's empty bench whatever its start: nothing to move, its devices as placed,
  // a processor board or several at once too; what it is read from its bench, format 6, #7925)
  // (or a device placed again whose folder holds its sources, out of the project since it was taken off: they come back, #7570)
  // (the Library's modules, lib/, shared by the devices, and the files already in a device's folder, basys2/src/…: never
  // moved, nothing to move, #7925)
  const none = !(pj.files ?? []).some((f) => !SETTLED.test(String(f.path ?? f)));
  const again = from === 'circuit' && to === 'single' && none && placedFolder(pj, ctx.files ?? [], now[0]);
  // (its sources back from a folder of another name than its label, its board's: that folder its own, its label its name,
  // the bench written with it, #7925: each device's folder its label)
  const write = again && again !== now[0].label ? relabelled(texts['bench.circ.json'], now[0].id, again) : null;
  if (from === 'circuit' && none && (to === 'multi' || mcuBoard(now[0].board) || again)) return { from, to, added, plan: { project: pj, moves: [], write, relink: false, down: false, lost: [], done: [], kept: null } };
  // (a circuit's first device: its board, or its chip's device)
  if (from === 'circuit' && to === 'single') {
    const d = now[0];
    if (d.kind === 'mcu') return { from, to, added, plan: { error: `${partDefOf(d)?.title ?? d.type} is a processor board: a circuit's drawings go to an FPGA (a processor board's project: New Project ▸ Single device)` } };
    opts = { ...opts, board: d.kind === 'fpga' ? d.board : null, device: d.kind === 'chip' ? chipDevice(d.type) : null };
    // (its constraints file's format the device's: a 7-series' XDC, an iCE40's PCF…)
    const dev = opts.device ?? (opts.board ? resolveBoard(opts.board)?.device : null);
    if (dev && !ctx.ext) opts.ext = constraintsExtOf(dev);
    if (d.kind === 'chip' && !opts.device) return { from, to, added, plan: { error: `${d.type}: no device of the database in that package` } };
  }
  return { from, to, added, plan: modeChange(pj, SHAPES[to], opts) };
}

// a file that stays where it is when a device is placed: the Library's (lib/), or in a device's folder (its src/, sim/,
// constraints/, a Zynq's ps/: basys2/src/top.vhd; the bench's own src/ and sim/ no device's)
const SETTLED = /^(lib\/|(?!(src|sim|lib)\/)[A-Za-z][\w]*\/(src|sim|constraints|ps)\/)/;

// the bench `text` with its part `id` labelled `label`: { path, text } (plan.write's)
function relabelled(text, id, label) {
  const m = JSON.parse(text);
  return { path: 'bench.circ.json', text: `${JSON.stringify({ ...m, parts: m.parts.map((p) => (p.id === id ? { ...p, label } : p)) }, null, 2)}\n` };
}

// a device of the bench, said: its part's title and its label (its id when it has none)
const deviceText = (d) => `${partDefOf(d)?.title ?? d.type} (${d.label ?? d.id})`;
/** What a bench's change did, said (the console's and the MCP's lines): its first line, what its bench holds now (the
 *  project is what its bench holds, no kind of its own: the maintainer's decision, #7925), then what is done. */
export function benchChangeText(name, r) {
  return [`${name}: on its bench now: ${(r.devices ?? []).map(deviceText).join(', ') || 'no device'}.`, ...(r.plan?.done ?? []).map((d) => `  ${d}`)].join('\n');
}
