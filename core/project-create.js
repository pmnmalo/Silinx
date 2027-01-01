// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What a new project is made of (New Project, an example's copy, the MCP's new_project), the same for the local server
// (server/project-create.js, a folder of the workspace) and the browser edition (web/js/project-store.js, its storage or a
// folder the user picks), #9761: its description, its files and its folders, all in memory. The place keeps what is its
// own: the example read, the trust record, the write (its silinx.json last) and the board's pins, which the local server
// writes as it makes the project and the browser edition when it opens. Loaded by the browser edition when a project is
// made. Isomorphic module (browser + Node).
import { constraintsExtOf } from '../packages/silinx-fpga/src/parts.js';
import { topForBoard } from './board-generics.js';
import { resolveBoard } from './devices.js';
import { sameProject } from './project-name.js';
import { boardRefusal, circuitExample, multiStart, noDeviceStart } from './project-start.js';
import { newSystemFiles, BENCH_PATH, FOLDER_BENCH_PATH } from './bench-doc.js';
import { withBenchDevices } from './bench-shape.js';
import { DEFAULT_DEVICE, boardsDevice, newProjectJson, newProjectDirs } from './project-defaults.js';
import { newDeviceFolder } from './import-source.js';
import { clone } from './util.js';

/** Why the name `name` is not free among `names` (names, or a list's projects), one in another case too, the same folder
 *  on a case-insensitive file system (#3538), or `there` already though no project is; null: free. */
export function takenName(name, names, there = false) {
  const other = sameProject(names, name);
  return other || there ? `project '${other?.name ?? other ?? name}' already exists` : null;
}

/** An example's name a place does not have. */
export const unknownTemplate = (template) => `unknown template '${template}'`;

const hdlOf = (json) => json.files.filter((f) => f.role !== 'sim' && /^(vhdl|verilog)$/.test(f.lang));

// an example's files with its bench at the root (#7426, format 4's; an example's of format 3 in bench/)
function rootedBench(files) {
  if (files[FOLDER_BENCH_PATH] === undefined || files[BENCH_PATH] !== undefined) return files;
  const { [FOLDER_BENCH_PATH]: bench, ...rest } = files;
  return { ...rest, [BENCH_PATH]: bench };
}

// a project's files with its bench, made when it has none (a Circuit project's, an FPGA single device project's, #6834)
async function withBench(json, files) {
  const b = (await import('./project-bench.js')).missingBench(json, Object.keys(files));
  return b ? { ...files, [b.path]: b.text } : files;
}

// a Circuit example's copy (#5757): a design project, no board, its constraints file left out; its bench its top module as
// a chip on a breadboard, its ports on switches, buttons, LEDs and displays (#7044)
async function circuitCopy(json, given, { marks, asGiven }) {
  const c = circuitExample(json), project = Object.assign(c.project, marks);
  let files = { ...given };
  for (const f of c.drop) delete files[f];
  if (!asGiven) {
    const b = await (await import('./circuit-module-bench.js')).exampleModuleBench(project, files);
    if (b) files[BENCH_PATH] = b.text;
    files = await withBench(project, files);
  }
  return { json: project, files, dirs: [], pins: false };
}

// an example's top with the board's values as its generics' defaults (its clock, its buttons' and switches' levels,
// core/board-generics.js, #3710), and gates-fpga, a schematic with no generic, with an inverter where the levels ask for
// one (core/example-levels.js, #9753), and vga-fpga with a PLL for its pixels' clock where the board's is slower than it
// (core/example-clock.js, #10609): `json` and `files` changed
async function forBoard(json, files) {
  const board = resolveBoard(json.board, { part: json.device?.part });
  const c = (await import('./example-clock.js')).clockForBoard(json, files, board);
  if (c) { Object.assign(files, c.files); json.files = c.list; }
  const top = topForBoard(hdlOf(json).filter((f) => typeof files[f.path] === 'string').map((f) => ({ path: f.path, lang: f.lang, text: files[f.path] })), json.top, board);
  if (top) files[top.path] = top.text;
  const g = await (await import('./example-levels.js')).gatesForBoard(json, files, board);
  if (!g) return;
  Object.assign(files, g.files);
  if (g.stimuli) json.stimuli = g.stimuli;
}

// its bench, for what the board does not have: with no board, the chip and the circuit the example needs around it, the
// top's levels its parts' (core/chip-bench.js, #6898), its pins chosen by Silinx on another package it knows (#8049); on a
// board, the parts it lacks on its header pins (core/board-example-bench.js, #10324): `files` changed
async function benchFor(json, files, from) {
  if (json.board) {
    const text = await (await import('./board-example-bench.js')).exampleBoardBench(json, files);
    if (text) files[BENCH_PATH] = text;
    return;
  }
  const c = await (await import('./chip-bench.js')).exampleChipBench(json, files, { from });
  if (!c) return;
  files[BENCH_PATH] = c.text;
  if (c.top) files[c.top.path] = c.top.text;
  if (c.constraints) files[c.constraints.path] = c.constraints.text;
}

/** An example's copy named `name`: `example` its description and its files by path (texts; the bytes of one that is none),
 *  not changed; on `board` and `device` when given, else its own (board null: none, its chip alone). `marks`: what an
 *  untrusted project's description says (trusted, madeBy); asGiven: an import's, whose files are its own (no bench made,
 *  its files where they are). Gives { json, files, dirs, pins } or { error }; pins: its constraints file is to be written
 *  with its board's pins, another board or device than the example's (#36). */
export async function exampleProject({ name, example, device, board, start = null, marks = {}, asGiven = false }) {
  const json = { ...clone(example.json), name }, own = clone(json);
  // (what it is its bench's, #7925: the example read with its bench's devices; a System example's, #4702)
  const error = boardRefusal(withBenchDevices(json, example.files[FOLDER_BENCH_PATH] ?? example.files[BENCH_PATH] ?? null), { board, device });
  if (error) return { error };
  json.files ||= [];
  const files = { ...rootedBench(example.files) };
  if (noDeviceStart(start)) return circuitCopy(json, files, { marks, asGiven });
  if (device) json.device = device;
  // (a board given alone, another than the example's: its own device, #8241, #10276)
  else if (board && board !== own.board) json.device = boardsDevice(board) ?? json.device;
  if (board !== undefined) json.board = board;
  if (json.board && json.board !== own.board) await forBoard(json, files);
  // (a device whose constraints are of another format, the 7-series' XDC, #3142: the example's file left out, the board's
  // written where the project says)
  const ext = constraintsExtOf(json.device);
  if (json.constraints && !json.constraints.toLowerCase().endsWith(ext)) {
    delete files[json.constraints];
    json.constraints = json.constraints.replace(/\.[^./]*$/, '') + ext;
  }
  Object.assign(json, marks);
  const id = (p) => `${p.board}|${p.device?.part}|${p.device?.package}`, pins = !!json.board && id(json) !== id(own);
  if (asGiven) return { json, files, dirs: [], pins };
  await benchFor(json, files, own.device);
  // (in its device's folder, #7063: its files moved, its bench's part named by the folder; its constraints file named after
  // its top, #8302)
  const { inDeviceFolder } = await import('./device-folder.js');
  const { topNamedFiles } = await import('./top-constraints.js');
  const placed = inDeviceFolder(json, await withBench(json, files)), named = topNamedFiles(placed.json, placed.files);
  return { json: named.project, files: named.files, dirs: [], pins };
}

/** An empty project named `name`: its board's device when a board is given alone, not the default chip (#8241, #10276); its
 *  files in its device's folder (#7013), a multi-device project's its System document and its bench (#4702, #6328); a
 *  circuit's of circuitType analog, its instruments on its bench (#12125: core/analog-bench.js). marks,
 *  asGiven and the result as exampleProject's; dirs: its folders, empty. */
export async function emptyProject({ name, device, board, start = null, circuitType = null, marks = {}, asGiven = false }) {
  if (board && !device && !noDeviceStart(start) && !multiStart(start)) device = boardsDevice(board) ?? undefined;
  const folder = newDeviceFolder(board, device || DEFAULT_DEVICE);   // (no device: its default chip's, xc3s250e, #7297)
  const json = { ...newProjectJson(name, { device, board, start, folder }), ...marks };
  const files = multiStart(start) ? Object.fromEntries(newSystemFiles(name, json.preferredLanguage).map((f) => [f.path, f.text])) : {};
  const made = asGiven ? files : await withBench(json, files);
  if (noDeviceStart(start) && circuitType === 'analog' && made[BENCH_PATH]) made[BENCH_PATH] = (await import('./analog-bench.js')).analogBench(made[BENCH_PATH]);
  return { json, files: made, dirs: newProjectDirs(start, folder), pins: false };
}

/** A new project, empty or `example`'s copy (exampleProject, emptyProject). */
export const newProject = (o) => (o.example ? exampleProject(o) : emptyProject(o));
