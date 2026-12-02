// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A project is what its bench holds (roadmap #6906, its phase 1; Pedro: no project modes, all of Silinx always; a project
// starts as a circuit, a single device or several): its shape read from its bench (bench/bench.circ.json), no device a
// circuit, one a single device, two or more (or an instrument: a Terminal, an MQTT broker, a System's node) a multi-device
// project. A device placed on the bench or taken off it changes the project at once, by the plans Change Mode made
// (core/mode-change.js): a circuit's first board its single device's (Circuit → Board), a second device its multi-device
// (Board → System, the first device's files into its folder), a device taken off its project down a shape. Isomorphic module.
import { partDef } from './circuit-parts.js';
import { mcuBoard } from './system-doc.js';
import { modeOf } from './project-mode.js';
import { modeChange } from './mode-change.js';
import { ownSources } from './project-kind.js';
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
    const d = partDef(p.type);
    const kind = d?.kind === 'chip' ? 'chip' : d?.kind === 'node' ? 'instrument' : d?.kind === 'board' ? (mcuBoard(d.board) ? 'mcu' : 'fpga') : null;
    if (kind) out.push({ id: p.id, type: p.type, label: p.label ?? null, kind, board: d.board ?? null });
  }
  return out;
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
 * null (its shape the project's already, no device taken off), or { from, to (shapes), added, removed ([device]), remove
 * (the paths of the sources a device taken off takes with it: its node's folder's, a single device's own HDL, C and
 * constraints), plan (core/mode-change.js modeChange's: its project after, its moves, its write, what is done and lost;
 * { error }; null: its shape the same, only sources to remove) }. `ctx`: modeChange's
 * (files, texts, generated, ext), the bench's text in `texts` the one after.
 */
export function benchChange(pj, before, after, ctx = {}) {
  const from = shapeOfMode(modeOf(pj)), to = benchShape(after);
  const was = benchDevices(before), now = benchDevices(after);
  const added = now.filter((d) => !was.some((w) => w.id === d.id)), removed = was.filter((w) => !now.some((d) => d.id === w.id));
  // (a device taken off: its sources deleted, Pedro's: asked first; its node's folder, or a single device's own sources)
  const files = ctx.files ?? [], remove = from === 'single' && to === 'circuit'
    ? [...ownSources(pj, ctx.generated ?? []), ...(pj.constraints && files.includes(pj.constraints) ? [pj.constraints] : [])]
    : removed.flatMap((d) => files.filter((f) => f.startsWith(`${d.label ?? d.id}/`)));
  if (from === to) return removed.length && remove.length ? { from, to, added, removed, remove, plan: null } : null;
  // (a device placed only raises the project, one taken off only lowers it: a multi-device project started empty stays
  // one while its devices are placed, one by one)
  const RANK = { circuit: 0, single: 1, multi: 2 };
  if (RANK[to] < RANK[from] && !removed.length) return null;
  if (RANK[to] > RANK[from] && !added.length) return null;
  const texts = { ...(ctx.texts ?? {}), 'bench/bench.circ.json': typeof after === 'string' ? after : JSON.stringify(after) };
  let opts = { ...ctx, texts };
  // (a circuit's first device: its board, or its chip's device)
  if (from === 'circuit' && to === 'single') {
    const d = now[0];
    if (d.kind === 'mcu') return { from, to, added, removed, remove, plan: { error: `${partDef(d.type)?.title ?? d.type} is a processor board: a circuit's drawings go to an FPGA (a processor board's project: New Project ▸ Single device)` } };
    opts = { ...opts, board: d.kind === 'fpga' ? d.board : null, device: d.kind === 'chip' ? chipDevice(d.type) : null };
    // (its constraints file's format the device's: a 7-series' XDC, an iCE40's PCF…)
    const dev = opts.device ?? (opts.board ? resolveBoard(opts.board)?.device : null);
    if (dev && !ctx.ext) opts.ext = constraintsExtOf(dev);
    if (d.kind === 'chip' && !opts.device) return { from, to, added, removed, remove, plan: { error: `${d.type}: no device of the database in that package` } };
  }
  // (a multi-device project down to one: the device left on the bench kept)
  if (from === 'multi' && to === 'single') opts = { ...opts, keep: now[0]?.label ?? now[0]?.id ?? null };
  return { from, to, added, removed, remove, plan: modeChange(pj, SHAPES[to], opts) };
}

const SHAPE_TEXT = { circuit: 'a circuit (no device on its bench)', single: 'a single device', multi: 'a multi-device project' };
/** What a bench's change did, said (the console's and the MCP's lines): its first line, then what is done, then each thing
 *  lost as a WARNING; the sources a device took with it deleted, not said to stay on the disk; its bench the project's
 *  still (#6906). */
export function benchChangeText(name, r) {
  const gone = new Set(r.remove ?? []);
  // (its bench its own still; the device's board, constraints and sources said as deleted, not lost)
  const lost = (r.plan?.lost ?? []).filter((l) => !/^its bench \S+ \(it stays in the folder, out of the flow\)$/.test(l)
    && !(gone.size && /^its (board|constraints file|HDL and C sources)\b/.test(l)));
  const head = r.from === r.to ? null : `${name}: ${SHAPE_TEXT[r.to]} now${gone.size ? `, ${r.removed.map((d) => d.label ?? d.id).join(', ')} taken off its bench with ${gone.size > 1 ? 'its sources' : 'its source'}` : ''}.`;
  return [head, ...(r.plan?.done ?? []).map((d) => `  ${d}`), ...lost.map((l) => `WARNING: lost: ${l}`)].filter(Boolean).join('\n');
}
