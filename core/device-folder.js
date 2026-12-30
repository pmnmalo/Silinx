// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Each device's files in its own folder, a single device's too (roadmap #6906, its phase 3, #7013; Pedro, 2026-12-03): the
// folder named by the device's name on the bench (its part's label, unique in the project), by default its board's id
// (basys2; a second Basys2 basys2_2), a device with no board its chip's part (xc3s250e); its sub-folders those of before
// (src/, constraints/, sim/: basys2/src/top.vhd). A single device's project of before, its files at its root, moved into
// it (singleDeviceLayout: the moves Change Mode's Board → System made, core/file-moves.js nodeMoves, the project staying
// a single device). A circuit (no device) keeps its files at its root. Isomorphic module (browser + Node).
import { benchDevices, chipDevice, withBenchDevices } from './bench-shape.js';
import { folderBase, deviceDir } from './import-source.js';
import { nodeMoves, ownedOf, moved, relinked } from './file-moves.js';
import { renameEntries } from './project-entries.js';
import { relInNode, RESERVED_NAMES, reservedNameError } from './bench-layout.js';
import { isName } from './ident.js';
import { BENCH_PATH, isSystemFile } from './bench-doc.js';
import { oneDevice, systemOnBench } from './project-devices.js';

export { folderBase } from './import-source.js';

// a device's own sub-folders at a project's root (its sources, test benches, constraints, a Zynq's PS program, #7013)
const DEVICE_SUBS = /^(src|sim|constraints|ps)\//;

const lc = (s) => String(s ?? '').toLowerCase();

/** The default name (and folder) of the bench's device `dev` (core/bench-shape.js benchDevices's: { type, board }), none of
 *  `taken` (names in any case: the bench's other devices', the project's root entries): its board's id, else its chip's
 *  part, else device; its second copy _2, its third _3… */
export function deviceFolderName(dev, taken = []) {
  const base = folderBase(dev?.board ?? chipDevice(dev?.type)?.part ?? 'device');
  // (none of the root's own folders, #7426)
  const used = new Set([...taken, ...RESERVED_NAMES].map(lc));
  if (!used.has(lc(base))) return base;
  let i = 2;
  while (used.has(lc(`${base}_${i}`))) i++;
  return `${base}_${i}`;
}

/** The model `m` with its part `id`, the first device placed on a bench that held none, labelled by the folder its
 *  plan gives it (deviceFolderName: its board's, basys2; #7925: one way to place a device, whatever the project began
 *  as), `taken` the root's folders; `m` as it is when the part is no FPGA nor chip (a processor board's node named by its
 *  board, its folder its label: uno, pic), is labelled already, or the bench held a device. */
export function firstDeviceLabelled(m, id, taken = []) {
  const p = (m?.parts ?? []).find((x) => x.id === id), dev = p && !p.label ? benchDevices({ ...m, parts: [p] })[0] : null;
  if (!dev || !['fpga', 'chip'].includes(dev.kind) || benchDevices({ ...m, parts: m.parts.filter((x) => x !== p) }).length) return m;
  return { ...m, parts: m.parts.map((x) => (x === p ? { ...x, label: deviceFolderName(dev, taken) } : x)) };
}

/** An exercise's file (Grade, core/grade-format.js): its reference, its test benches, its vectors, named relative to it. */
export const EXERCISE_RE = /\.exercise\.json$/i;

// the project's paths an exercise (`path`, its text `text`) names: its reference's, its tests' files and vectors (relative to
// its folder), which stay with it, never moved apart into a device's folder (#7349)
function exerciseFiles(path, text) {
  const e = read(text), dir = String(path).includes('/') ? String(path).replace(/\/[^/]*$/, '/') : '';
  const named = [...(e?.reference?.files ?? []), ...(e?.tests ?? []).flatMap((t) => [...(t?.files ?? []), ...(t?.file ? [{ path: t.file }] : [])])];
  // (a file beside it its `file`, its `path` the name the simulation gives it, #7455: a test bench's file under another name)
  return named.map((f) => (typeof f?.file === 'string' ? f.file : f?.path)).filter((p) => typeof p === 'string' && p).map((p) => `${dir}${p}`);
}

// a bench's model from its text, or null
const read = (text) => { try { return JSON.parse(text); } catch { return null; } };

/**
 * A single device's project of before moved into its device's folder: `pj` its silinx.json, `files` its paths, `texts`
 * their texts (its bench's, its drawings'). Returns null (no bench, no device or more than one: a circuit's, a multi-device
 * project's; its files in its device's folder already, or none on the disk yet), or { folder, moves ([{ from, to }], its root's entries), project
 * (its silinx.json after), writes ([{ path, text }]: its bench, its device's part named by its folder; its drawings relinked
 * to their HDL file's new path, by their paths after the moves), done (what is done, said) }. The device's name is its
 * part's label when its folder holds the project's files already, else its default (deviceFolderName).
 */
export function singleDeviceLayout(pj, files = [], texts = {}) {
  // (a System's, a multi-device project's or one with a System document of before, never a single device's however many
  // devices its bench holds: its nodes' folders as they are, #7348)
  // (what it is its bench's: the project read with its bench's devices, #7925)
  const bench = read(texts[BENCH_PATH] ?? '');
  if (systemOnBench(Array.isArray(pj?.onBench) ? pj : withBenchDevices(pj, bench)) || files.some(isSystemFile)) return null;
  const devs = bench ? benchDevices(bench) : [];
  if (devs.length !== 1 || devs[0].kind === 'instrument') return null;
  const dev = devs[0], part = bench.parts.find((p) => p.id === dev.id);
  // (its own: its list's, its constraints, its drawings, and whatever its device's sub-folders hold, a source it does not
  // list among them, #7331: src/gcd.c of a test design whose list is empty)
  // (an exercise's own files with it, #7349: its reference, test benches and vectors where it names them)
  const theirs = new Set(files.filter((f) => EXERCISE_RE.test(f)).flatMap((f) => exerciseFiles(f, texts[f] ?? '')));
  const owned = [...new Set([...ownedOf(pj, files), ...files.filter((f) => DEVICE_SUBS.test(String(f)))])].filter((f) => f !== BENCH_PATH && !relInNode(f, 'bench') && !theirs.has(f));   // (its bench's, at the root or in bench/ of format 3, #7426)
  const label = String(part.label ?? '');
  if (isName(label) && owned.every((f) => relInNode(f, label) != null)) return null;
  const roots = [...new Set(files.map((f) => String(f).split('/')[0]))];
  const folder = deviceFolderName(dev, roots.filter((r) => !owned.some((f) => f.split('/')[0] === r)));
  // (a root folder whose place in the device's folder is there already, a stray src/mine.vhd beside basys2/src/, #7386: its
  // files moved one by one into it; one whose own place is taken left where it is, never written over)
  const there = (p) => files.some((f) => f === p || f.startsWith(`${p}/`));
  const moves = nodeMoves(files, folder, owned).flatMap((m) => (there(m.to)
    ? files.filter((f) => f.startsWith(`${m.from}/`) && !there(`${folder}/${f}`)).map((f) => ({ from: f, to: `${folder}/${f}` }))
    : [m]));
  if (!moves.length) return null;   // (no file of the project's on the disk yet: nothing to move, its part named as it is)
  let project = structuredClone(pj);
  for (const m of moves) project = renameEntries(project, m.from, m.to);
  if (project.ps) project.ps = moved(String(project.ps), moves);
  // (its constraints file not written yet, a board's of another format the example's file replaced by, #7303: in its
  // folder too, where its board's is written)
  if (/^constraints\/[^/]+$/.test(project.constraints ?? '') && !files.includes(project.constraints)) project.constraints = `${folder}/${project.constraints}`;
  const model = { ...bench, parts: bench.parts.map((p) => (p.id === dev.id ? { ...p, label: folder } : p)) };
  const writes = [{ path: BENCH_PATH, text: `${JSON.stringify(model, null, 2)}\n` }];
  for (const f of files) {
    const t = texts[f] == null ? null : relinked(f, texts[f], moves);
    if (t != null) writes.push({ path: moved(f, moves), text: t });
  }
  const done = [`its device ${dev.id} named ${folder}${label && label !== folder ? ` (was ${label})` : ''}`,
    ...(moves.length ? [`its files moved into its folder, ${folder}/ (${moves.map((m) => m.from).join(', ')})`] : [])];
  return { folder, moves, project, writes, done };
}


/**
 * A single device whose folder has another name than it has on the bench (#11712: its rename stopped before its bench was
 * written, or its folder renamed outside Silinx): the device takes its folder's, nothing moved. Told by its constraints
 * file (its part's, else the project's), there in `<folder>/constraints/`, with no file left in the folder of its name.
 * `part`: its part on the bench (core/device-settings.js settingsPart). Returns singleDeviceLayout's plan, no move in it, with
 * `named` { from, to }, or null.
 */
export function folderRenamed(pj, part, files = [], texts = {}) {
  const from = String(part?.label ?? ''), at = String(part?.constraints ?? pj?.constraints ?? ''), inOld = (f) => lc(f).startsWith(`${lc(from)}/`);
  if (!isName(from) || files.some(inOld)) return null;
  const rest = inOld(at) ? at.slice(from.length + 1) : null;
  const to = (rest ? files.filter((f) => f.endsWith(`/${rest}`)).map((f) => f.slice(0, -rest.length - 1)) : files.includes(at) ? [at.split('/')[0]] : []);
  if (to.length !== 1 || !isName(to[0]) || reservedNameError(to[0]) || !files.some((f) => f === (rest ? `${to[0]}/${rest}` : at) && f.startsWith(`${to[0]}/constraints/`))) return null;
  const moves = [{ from, to: to[0] }], bench = read(texts[BENCH_PATH] ?? '');
  const model = { ...bench, parts: bench.parts.map((p) => (p.id === part.id ? renamedDevicePart(p, from, to[0]) : p)) };
  const writes = [{ path: BENCH_PATH, text: `${JSON.stringify(model, null, 2)}\n` }];
  for (const f of files) { const t = texts[f] == null ? null : relinked(f, texts[f], moves); if (t != null) writes.push({ path: f, text: t }); }
  return { folder: to[0], moves: [], named: moves[0], project: renameEntries(structuredClone(pj), from, to[0]), writes, done: [`its device ${part.id} named ${to[0]} (was ${from})`] };
}

/** What a project's move into its device's folder (singleDeviceLayout's plan) did, said: the console's line when the
 *  project `name` opens. */
export const deviceFolderLine = (name, plan) => (plan.named ? `Project "${name}": its device ${plan.named.from} named ${plan.named.to}, as the folder that has its files, its version before kept.` : `Project "${name}": its files moved into its device's folder, ${plan.folder}/ (${plan.moves.map((m) => m.from).join(', ')}), its version before kept.`);

/** A new project's files (`files`: its texts by path, its bench among them) moved into its device's folder as
 *  singleDeviceLayout plans it: { json, files }, else as they are. An example's copy (the browser edition's store, #7013)
 *  and the files an example's link is compared with (server/mcp-link.js, #7300) the same. */
export function inDeviceFolder(json, files) {
  const plan = singleDeviceLayout(json, Object.keys(files), files);
  if (!plan) return { json, files };
  const at = (f) => { for (const m of plan.moves) if (f === m.from || f.startsWith(`${m.from}/`)) return m.to + f.slice(m.from.length); return f; };
  const out = Object.fromEntries(Object.entries(files).map(([f, t]) => [at(f), t]));
  for (const w of plan.writes) out[w.path] = w.text;
  return { json: plan.project, files: out };
}

// a project's target's default folder name: its board's id, else its device's part (deviceFolderName's base)
const targetBase = (pj) => folderBase(pj?.board || pj?.device?.part || 'device');

/** Its device's folder renamed with its board (#7410, the maintainer's decision, 2026-12-05): a single device's project
 *  `before` given another board or device (`after`; `files` its paths): { from, to }, its folder's old and new names
 *  (basys2 → nexys2; a name taken at the project's root: nexys2_2), else null. Only a folder that has its target's default
 *  name follows it: one the user renamed keeps its name; a project of before (its files at its root) has none. `empty`:
 *  a folder only named, no file in it (its part's paths renamed, nothing moved: renamedBenchPaths). */
export function folderForTarget(before, after, files = []) {
  const from = deviceDir(before);
  if (!from || lc(from) !== lc(targetBase(before)) || lc(targetBase(after)) === lc(targetBase(before))) return null;
  const roots = new Set(files.map((f) => String(f).split('/')[0]).filter((r) => lc(r) !== lc(from)));
  const to = deviceFolderName({ board: targetBase(after) }, roots);
  if (lc(to) === lc(from)) return null;
  // (a folder only named, nothing in it yet: a board placed on a circuit, #7925 A3: its part's paths renamed, nothing moved)
  return files.some((f) => lc(String(f).split('/')[0]) === lc(from) && String(f).includes('/')) ? { from, to } : { from, to, empty: true };
}

/** A single device's renamed (#7529, the maintainer's decision: its name its folder's, as a multi-device project's node's,
 *  #6683): the project `pj` (`files` its paths) its device's folder renamed `to`: { from, to }, null when it has no folder
 *  or keeps its name, or { error } (no device's name, a reserved one, one taken at the project's root). `label`: its part's
 *  on the bench: a processor board's folder, which its silinx.json does not say (no constraints, its program no HDL
 *  source of its list, #9254). */
export function deviceRename(pj, to, files = [], label = null) {
  const from = (oneDevice(pj) && systemOnBench(pj) && label) || deviceDir(pj), name = String(to ?? '').trim();
  if (!from || name === from) return null;
  if (!isName(name)) return { error: `'${name}' is no device's name: a letter, then letters, digits and _` };
  const reserved = reservedNameError(name);
  if (reserved) return { error: reserved };
  if (lc(name) !== lc(from) && files.some((f) => lc(String(f).split('/')[0]) === lc(name))) return { error: `${name}/ exists already in the project: name the device otherwise` };
  return { from, to: name };
}

/** The part `p` of a single device renamed `from` → `to` (#7529): its label and its settings' paths on it (#7191: its
 *  constraints, its PS program…) with its folder; a copy. */
export const renamedDevicePart = (p, from, to) => ({ ...Object.fromEntries(Object.entries(p).map(([k, v]) => [k, typeof v === 'string' && v.startsWith(`${from}/`) ? to + v.slice(from.length) : v])), label: to });

/** The bench `text` with its device's part named `from` (its label, its folder's name) named `to`; null when none is. */
export function renamedBenchDevice(text, from, to) {
  const m = read(text);
  if (!m?.parts?.some((p) => p.label === from)) return null;
  return `${JSON.stringify({ ...m, parts: m.parts.map((p) => (p.label === from ? { ...p, label: to } : p)) }, null, 2)}\n`;
}

/** The bench `text` with its device's part named `from` named `to`, its paths with it (renamedDevicePart: a folder only
 *  named, folderForTarget's `empty`, which no move follows); null when none is. */
export function renamedBenchPaths(text, from, to) {
  const m = read(text);
  if (!m?.parts?.some((p) => p.label === from)) return null;
  return `${JSON.stringify({ ...m, parts: m.parts.map((p) => (p.label === from ? renamedDevicePart(p, from, to) : p)) }, null, 2)}\n`;
}

/** What folderForTarget's `move` did, said (the console's line, the MCP's set_design_properties'): with its board, or its
 *  device (a project with no board: its part's). */
export const folderMovedLine = (move, board = true) => `Its device's folder ${move.from}/ renamed ${move.to}/ with its ${board ? 'board' : 'device'}.`;
