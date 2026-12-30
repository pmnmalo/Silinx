// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A project is what its bench holds (roadmap #6906, its phase 1; Pedro: no project modes, all of Silinx always; a project
// starts as a circuit, a single device or several): its shape read from its bench (bench.circ.json), no device a
// circuit, one a single device, two or more (or an instrument: a Terminal, an MQTT broker, a System's node) a multi-device
// project. A device placed on the bench moves no file (#7925 A3, the maintainer's decision: Change Mode's plans gone): a
// first FPGA or chip placed on a bench that held none gets its folder (the name given to it, #11289, else its board's, basys2), its constraints file
// named there and no top module, the bench's own modules staying where they are (a module's Move to, the MCP's
// move_module, moves one into it); one placed
// again whose folder holds its sources takes that folder's name, its sources back (#7570). A device taken off the bench
// moves and deletes no file (its sources out of the project, its folder kept: core/device-remove.js); what the project is
// follows its bench both ways (format 6, #7925: core/device-settings.js). Isomorphic module.
import { partDefOf } from './circuit-parts.js';
import { ON_BENCH } from './project-devices.js';
import { mcuBoard } from './bench-doc.js';
import { isFpga } from './bench-constraints.js';
import { namedDevice, placedFolder } from './device-remove.js';
import { deviceFolderName } from './device-folder.js';
import { PARTS, familyOf, resolveBoard } from './devices.js';
import { constraintsExtOf } from '../packages/silinx-fpga/src/parts.js';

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
  // (of several, each one's name, its folder's, when it is not its part's id, #11755)
  const devs = benchDevices(m), named = devs.length > 1;
  return { ...pj, [ON_BENCH]: devs.map(({ id, label, kind, board, type }) => ({ id, ...(named && label && label !== id ? { name: label } : {}), kind, board, type })) };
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
 * null (no device placed, or its shape the bench's before or below it), or { from, to (shapes), added ([device]), plan
 * ({ project (its silinx.json, as it is), moves (none), write (the bench with its first FPGA's or chip's folder named: its
 * label, its constraints file; or null), done (what is done, each said); or { error }), devices (the bench's after,
 * [device]) }. No file is moved (#7925 A3). `ctx`: { files (the project's paths), named (the ids of the
 * parts placed with a label of the user's own, whatever it is, #11289) }.
 */
export function benchChange(pj, before, after, ctx = {}) {
  const r = shapeChange(pj, before, after, ctx);
  // (its devices as the bench is written: the plan's bench, its part named by its folder, else the bench saved)
  const w = r?.plan?.write?.path === 'bench.circ.json' ? JSON.parse(r.plan.write.text) : null;
  return r && { ...r, devices: benchDevices(w ?? after) };
}

function shapeChange(pj, before, after, ctx) {
  const from = benchShape(before), to = benchShape(after);
  const was = benchDevices(before), now = benchDevices(after);
  const added = now.filter((d) => !was.some((w) => w.id === d.id));
  const RANK = { circuit: 0, single: 1, multi: 2 };
  if (!added.length || RANK[to] <= RANK[from]) return null;
  const plan = { project: pj, moves: [], write: null, done: [] };
  const d = now[0];
  // (a processor board, or several devices: placed as they are, their nodes' folders a multi-device bench's, #6477)
  if (from !== 'circuit' || to !== 'single' || !['fpga', 'chip'].includes(d.kind)) return { from, to, added, plan };
  const dev = d.kind === 'chip' ? chipDevice(d.type) : resolveBoard(d.board)?.device ?? null;
  if (d.kind === 'chip' && !dev) return { from, to, added, plan: { error: `${d.type}: no device of the database in that package` } };
  const text = typeof after === 'string' ? after : JSON.stringify(after), files = ctx.files ?? [];
  // (placed again whose folder holds its sources, out of the project since it was taken off: they come back, #7570; its
  // folder another name than its label, its board's: that folder its own, its label its name)
  // (a name given to it its own, #11289, never its board's folder's)
  const given = !!d.label && (!!ctx.named?.includes(d.id) || (isFpga(d) && namedDevice(d.label, d.board)));
  const again = placedFolder(pj, files, { ...d, given }), ext = constraintsExtOf(dev);
  if (again) {
    // (its constraints file named again when its folder holds it)
    const kept = files.find((f) => f.toLowerCase() === `${again}/constraints/top${ext}`.toLowerCase());
    const set = { ...(again !== d.label ? { label: again } : {}), ...(kept ? { constraints: kept } : {}) };
    return { from, to, added, plan: { ...plan, write: Object.keys(set).length ? relabelled(text, d.id, set) : null } };
  }
  // (its folder, the bench's own modules where they are: the name given to it, else its board's, a free one at the root, its constraints file
  // named there, no top module, #7925 A3)
  const roots = [...new Set(files.map((f) => String(f).split('/')[0]))];
  const folder = given ? d.label : deviceFolderName(d, roots);
  const constraints = `${folder}/constraints/top${ext}`;
  return { from, to, added, plan: { ...plan, write: relabelled(text, d.id, { label: folder, constraints }),
    done: [`its folder ${folder}/, its constraints file ${constraints}; no top module yet: the bench's own modules stay where they are (a module's Move to moves one into it)`] } };
}

// the bench `text` with its part `id` given `set` (its label, its constraints file): { path, text } (plan.write's)
function relabelled(text, id, set) {
  const m = JSON.parse(text);
  return { path: 'bench.circ.json', text: `${JSON.stringify({ ...m, parts: m.parts.map((p) => (p.id === id ? { ...p, ...set } : p)) }, null, 2)}\n` };
}

// a device of the bench, said: its part's title and its label (its id when it has none)
const deviceText = (d) => `${partDefOf(d)?.title ?? d.type} (${d.label ?? d.id})`;
/** What a bench's change did, said (the console's and the MCP's lines): its first line, what its bench holds now (the
 *  project is what its bench holds, no kind of its own: the maintainer's decision, #7925), then what is done. */
export function benchChangeText(name, r) {
  return [`${name}: on its bench now: ${(r.devices ?? []).map(deviceText).join(', ') || 'no device'}.`, ...(r.plan?.done ?? []).map((d) => `  ${d}`)].join('\n');
}
