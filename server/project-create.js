// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A project made (New Project, an example's copy, the MCP's new_project): its folder, its description, its bench, its
// files in its device's folder, its constraints file named after its top, and the board's values and pins written into
// them (boardGenerics, boardConstraints). server/projects.js's (#9476), which exports them again: the two import each
// other's names, each read inside functions only.
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { compile, elaborate } from '../core/compile.js';
import { primitiveSources } from '../core/unisim.js';
import { constraintsExtOf } from '../packages/silinx-fpga/src/parts.js';
import { boardConstraintsFile, ucfPort } from '../core/board-constraints.js';
import { resolveBoard } from './devices.js';
import { topForBoard } from '../core/board-generics.js';
import { normalizePath } from '../core/import-gate.js';
import { projectNameError, sameProject } from '../core/project-name.js';
import { boardRefusal, circuitExample, createRefusal, multiStart, noDeviceStart } from '../core/project-start.js';
import { exampleName } from '../core/examples.js';
import { newSystemFiles, BENCH_PATH, FOLDER_BENCH_PATH } from '../core/bench-doc.js';
import { withBenchDevices } from '../core/bench-shape.js';
import { DEFAULT_DEVICE, boardsDevice, newProjectJson, newProjectDirs } from '../core/project-defaults.js';
import { sameEncoding, textOfBytes } from '../core/file-bytes.js';
import { takenBack } from '../core/take-back.js';
import * as trustStore from './trust-store.js';
import { parseDescription } from '../core/project-json.js';
import { newDeviceFolder } from '../core/import-source.js';
import { workspaceDir, projectDir, safeJoin, HttpError, PROJECT_FILE, isProjectFile, EXAMPLES_DIR, TEST_DESIGNS_DIR,
  exists, walk, recordedTrust, writeProject, writeAtomic, lockProject } from './projects.js';

async function copyDir(src, dst, { skipRoot = null } = {}) {
  await fs.mkdir(dst, { recursive: true });
  for (const ent of await fs.readdir(src, { withFileTypes: true })) {
    if (ent.name.startsWith('.') || ent.name === skipRoot) continue;   // hidden files (a Mac's .DS_Store): not part of a project
    const s = path.join(src, ent.name), d = path.join(dst, ent.name);
    if (ent.isDirectory()) await copyDir(s, d); else await fs.copyFile(s, d);
  }
}

// fromOutside: an import's project, trusted: false from its first write, so an import that fails halfway leaves no
// trusted project (#2956, core/trust.js); the user's own (neither an import's nor the MCP's) recorded as trusted (#4735)
// madeBy 'mcp': a project the MCP server makes, untrusted too, its messages saying so (#2981)
// start: what it starts with (core/project-start.js, #7892): circuit, no device (#3780: an empty one or a Circuit example's,
// no board, no constraints); multi, several devices (its bench empty, or a System example's); single or none, one
// (under the name's lock: two at once were both made, one over the other, #9797)
export async function createProject(o) {
  return projectNameError(o.name) ? create(o) : lockProject(o.name, () => create(o));   // (no project's name: refused, no lock)
}

async function create({ name, template: given = 'empty', device, board, start = null, fromOutside = false, madeBy = null }) {
  const template = exampleName(given);   // (an example's old name, #5894)
  // (a circuit starts empty or from a Circuit or simulation-only example, multi-device empty or from a System example: core/project-start.js, #4702)
  const refused = createRefusal(start, template);
  if (refused) throw new HttpError(400, refused);
  const dir = projectDir(name);
  // (one in another case too: the same folder on a case-insensitive file system, #3538)
  const other = sameProject(await fs.readdir(workspaceDir()).catch(() => []), name);
  if (other || await exists(dir)) throw new HttpError(409, `project '${other ?? name}' already exists`);
  // (one that is not made whole: its folder and its trust record taken back, as the browser edition's, #9761)
  return takenBack(undo => make(dir, { name, template, device, board, start, fromOutside, madeBy }, () => undo(name, async () => {
    const key = trustStore.folderKey(dir);
    await fs.rm(dir, { recursive: true, force: true });
    await trustStore.forget(key);
  })));
}

// the project's folder `dir` made, its name free; begins(): called once nothing refuses it, before its folder is there
async function make(dir, { name, template, device, board, start, fromOutside, madeBy }, begins) {
  if (template && template !== 'empty') {
    // an example, else a test design (#1746)
    const ok = /^[a-z0-9_-]+$/i.test(template);
    const src = [EXAMPLES_DIR, TEST_DESIGNS_DIR].map(d => path.join(d, template)).find(d => ok && fsSync.existsSync(path.join(d, PROJECT_FILE)));
    if (!src) throw new HttpError(400, `unknown template '${template}'`);
    // (its files without its silinx.json, written once below, already marked when the project is untrusted: never on
    // disk as a trusted project's in between, #3413)
    const pj = { ...parseDescription(await fs.readFile(path.join(src, PROJECT_FILE), 'utf8')), name };
    // (what it is its bench's, #7925: the example read with its bench's devices)
    const noBoard = boardRefusal(withBenchDevices(pj, await fs.readFile(path.join(src, FOLDER_BENCH_PATH), 'utf8').catch(() => null)), { board, device });   // (a System example, #4702)
    if (noBoard) throw new HttpError(400, noBoard);
    pj.files ||= [];
    begins();
    await copyDir(src, dir, { skipRoot: PROJECT_FILE });
    // (its bench at the project's root, format 4's, #7426: an example's of format 3 in bench/ moved)
    await fs.rename(safeJoin(dir, FOLDER_BENCH_PATH), safeJoin(dir, BENCH_PATH)).then(() => fs.rmdir(safeJoin(dir, 'bench')).catch(() => {}), () => {});
    // (a Circuit example, #5757: a design project, no board, its constraints file left out of the copy)
    if (noDeviceStart(start)) {
      const c = circuitExample(pj);
      // (and its folder, left empty: the browser edition's has none, #5757)
      for (const f of c.drop) { await fs.rm(safeJoin(dir, f), { force: true }); if (path.dirname(f) !== '.') await fs.rmdir(safeJoin(dir, path.dirname(f))).catch(() => {}); }
      if (fromOutside) c.project.trusted = false;
      if (madeBy === 'mcp') Object.assign(c.project, { trusted: false, madeBy });
      await recordMade(dir, { fromOutside, madeBy });
      if (!fromOutside) await writeModuleBench(dir, c.project);
      await writeBench(dir, c.project, fromOutside);
      return writeProject(name, c.project);
    }
    const was = `${pj.board}|${pj.device?.part}|${pj.device?.package}`, fromBoard = pj.board, fromDevice = pj.device;
    if (device) pj.device = device;
    // (a board given alone, another than the example's: its own device, as the MCP's new_project_from_example gives it, #8241)
    else if (board && board !== fromBoard) pj.device = boardsDevice(board) ?? pj.device;
    if (board !== undefined) pj.board = board;
    // another board than the example's: its clock and its buttons' and switches' levels as the top's generics (#3710)
    if (pj.board && pj.board !== fromBoard) {
      await boardGenerics(dir, pj);
      // (gates, a schematic with no generic: an inverter after switches that read '0' when on, before LEDs that light at '0', #9753)
      const g = await (await import('./example-levels.js')).boardGates(dir, pj);
      if (g?.stimuli) pj.stimuli = g.stimuli;
    }
    // a device whose constraints are of another format (the 7-series' XDC, #3142): the example's file replaced by the board's
    const ext = constraintsExtOf(pj.device);
    if (pj.constraints && !pj.constraints.toLowerCase().endsWith(ext)) {
      await fs.rm(safeJoin(dir, pj.constraints), { force: true });
      // (its folder left empty taken away: the board's file is written where the project says, its device's folder's, #7303)
      await fs.rmdir(path.dirname(safeJoin(dir, pj.constraints))).catch(() => {});
      pj.constraints = pj.constraints.replace(/\.[^./]*$/, '') + ext;
    }
    if (fromOutside) pj.trusted = false;
    if (madeBy === 'mcp') Object.assign(pj, { trusted: false, madeBy });
    await recordMade(dir, { fromOutside, madeBy });
    // (no board: its bench the chip and the circuit the example needs around it, the top's levels its parts', #6898)
    if (!pj.board && !fromOutside) await writeChipBench(dir, pj, fromDevice);
    // (a board without all the example uses: the parts it lacks on its bench, on its header pins, #10324)
    if (pj.board && !fromOutside) await writeBoardBench(dir, pj);
    // (in its device's folder, #7063, as a project of before is moved when it opens; no version kept: it is new)
    if (!fromOutside) await intoDeviceFolder(dir, pj);
    // (its constraints file named after its top, #8302: core/top-constraints.js)
    if (!fromOutside) await topNamed(dir, pj);
    await writeBench(dir, pj, fromOutside);
    const out = await writeProject(name, pj);
    // another board or device than the example's: its pins are the chosen board's (#36)
    if (pj.board && `${pj.board}|${pj.device?.part}|${pj.device?.package}` !== was) await boardConstraints(dir, pj);
    return out;
  }
  // (a board given alone: its own device, not the default chip, #8241)
  if (board && !device && !noDeviceStart(start) && !multiStart(start)) device = boardsDevice(board) ?? undefined;
  // (its folders, as the browser edition's: none but its own for a multi-device project, #6111)
  begins();
  await fs.mkdir(dir, { recursive: true });
  // (an FPGA project's files in its device's folder, #7013, always: one layout, #7925)
  const folder = newDeviceFolder(board, device || DEFAULT_DEVICE);   // (an FPGA project's: core/project-defaults.js; no device: its default chip's, xc3s250e, #7297)
  for (const d of newProjectDirs(start, folder)) await fs.mkdir(path.join(dir, d), { recursive: true });
  // (core/project-defaults.js, as the browser edition's, #4766; Optimization Fast, #4828)
  const json = { ...newProjectJson(name, { device, board, start, folder }), ...(fromOutside ? { trusted: false } : {}), ...(madeBy === 'mcp' ? { trusted: false, madeBy } : {}) };
  await recordMade(dir, { fromOutside, madeBy });
  // (a multi-device project: its System document, its top, #4702; inside its folder as every project path, #5344; its bench,
  // its one node, #6328)
  if (multiStart(start)) for (const f of newSystemFiles(name, json.preferredLanguage)) { await fs.mkdir(path.dirname(safeJoin(dir, f.path)), { recursive: true }); await fs.writeFile(safeJoin(dir, f.path), f.text); }
  await writeBench(dir, json, fromOutside);
  return writeProject(name, json);
}

// an example's copy (`pj` its silinx.json, changed) moved into its device's folder (#7013, core/device-folder.js
// singleDeviceLayout: its bench made for it when it has none yet, its part named by the folder; its drawings relinked)
async function intoDeviceFolder(dir, pj) {
  const [{ singleDeviceLayout, EXERCISE_RE }, { missingBench }, { VIEW_RE }] = await Promise.all([import('../core/device-folder.js'), import('../core/project-bench.js'), import('../core/view-hdl.js')]);
  const files = await walk(dir).catch(() => []), texts = {};
  for (const f of files.filter((x) => x === BENCH_PATH || VIEW_RE.test(x) || EXERCISE_RE.test(x))) texts[f] = await fs.readFile(safeJoin(dir, f), 'utf8').catch(() => '');
  const bench = missingBench(pj, files);
  if (bench) texts[bench.path] = bench.text;
  const plan = singleDeviceLayout(pj, bench ? [...files, bench.path] : files, texts);
  if (!plan) return;
  for (const m of plan.moves) { await fs.mkdir(path.dirname(safeJoin(dir, m.to)), { recursive: true }); await fs.rename(safeJoin(dir, m.from), safeJoin(dir, m.to)); }
  for (const w of plan.writes) { await fs.mkdir(path.dirname(safeJoin(dir, w.path)), { recursive: true }); await fs.writeFile(safeJoin(dir, w.path), w.text); }
  Object.assign(pj, plan.project);
}

// an example's copy (`pj` its silinx.json, changed) with its constraints file named after its top (#8302, core/top-constraints.js
// topNamedProject: a file per device and top module)
async function topNamed(dir, pj) {
  const r = (await import('../core/top-constraints.js')).topNamedProject(pj, await walk(dir).catch(() => []));
  if (!r) return;
  if (r.rename) await fs.rename(safeJoin(dir, r.rename.from), safeJoin(dir, r.rename.to));
  Object.assign(pj, r.project);
}

// (a Circuit project's or an FPGA single device project's bench, made with it, #6834: an example's copy's too, not an import's,
// whose files are its own; a project of before gets it when it opens, server/bench-migrate.js)
async function writeBench(dir, pj, fromOutside = false) {
  if (fromOutside) return;
  const { missingBench } = await import('../core/project-bench.js');
  const files = await walk(dir).catch(() => []);
  const b = missingBench(pj, files);
  if (!b) return;
  await fs.mkdir(path.dirname(safeJoin(dir, b.path)), { recursive: true });
  await fs.writeFile(safeJoin(dir, b.path), b.text);
}

// (an FPGA example's copy with no board, #6898: core/chip-bench.js, its HDL and its constraints read from its folder)
async function writeChipBench(dir, pj, from) {
  const files = {};
  for (const f of [...(pj.files || []).map((x) => x.path), pj.constraints].filter(Boolean)) { try { files[f] = await fs.readFile(safeJoin(dir, f), 'utf8'); } catch { /* missing */ } }
  const r = await (await import('../core/chip-bench.js')).exampleChipBench(pj, files, { from });
  if (!r) return;
  await fs.mkdir(path.dirname(safeJoin(dir, BENCH_PATH)), { recursive: true });
  await fs.writeFile(safeJoin(dir, BENCH_PATH), r.text);
  if (r.top) await fs.writeFile(safeJoin(dir, r.top.path), r.top.text);
  // (its pins chosen by Silinx on another package it knows, #8049: its constraints written with them)
  if (r.constraints) {
    // (another family's: its constraints file, which the example has not, made, #8049)
    await fs.mkdir(path.dirname(safeJoin(dir, r.constraints.path)), { recursive: true });
    await fs.writeFile(safeJoin(dir, r.constraints.path), r.constraints.text);
  }
}

// (an FPGA example's copy on a board: its bench with the parts the board lacks, #10324: core/board-example-bench.js; none
// lacking, the board alone, writeBench's)
async function writeBoardBench(dir, pj) {
  const files = {};
  for (const f of (pj.files || []).map((x) => x.path)) { try { files[f] = await fs.readFile(safeJoin(dir, f), 'utf8'); } catch { /* missing */ } }
  const text = await (await import('../core/board-example-bench.js')).exampleBoardBench(pj, files);
  if (!text) return;
  await fs.mkdir(path.dirname(safeJoin(dir, BENCH_PATH)), { recursive: true });
  await fs.writeFile(safeJoin(dir, BENCH_PATH), text);
}

// (a Circuit example's copy, #7044: its bench its top module as a chip on a breadboard, its ports on switches, buttons,
// LEDs and displays: core/circuit-module-bench.js, its HDL read from its folder)
async function writeModuleBench(dir, pj) {
  const files = {};
  // (its HDL files and its drawings, whose HDL is made in memory, #8219: the bench's drawings have no HDL file)
  const { VIEW_RE } = await import('../core/view-hdl.js');
  const drawings = (await walk(dir).catch(() => [])).filter((f) => VIEW_RE.test(f));
  for (const f of [...(pj.files || []).map((x) => x.path), ...drawings]) { try { files[f] = await fs.readFile(safeJoin(dir, f), 'utf8'); } catch { /* missing */ } }
  const r = await (await import('../core/circuit-module-bench.js')).exampleModuleBench(pj, files);
  if (!r) return;
  await fs.mkdir(path.dirname(safeJoin(dir, BENCH_PATH)), { recursive: true });
  await fs.writeFile(safeJoin(dir, BENCH_PATH), r.text);
}

// (#4735: a project the user makes, recorded as trusted before its silinx.json is written; an import's and the MCP
// server's never)
async function recordMade(dir, { fromOutside, madeBy }) {
  if (fromOutside || madeBy === 'mcp') return;
  if (!trustStore.hasRecords()) await recordedTrust(dir, null);   // (the migration first: this project is not yet one)
  await trustStore.record(dir, null);
}

/** Writes the board's values (its clock, CLK_HZ; its buttons', switches' and LEDs' levels, BTN_LOW, SW_LOW, LED_LOW;
 *  its digit enables' level, AN_LOW, #3884) as the defaults of the generics of a project's top that has them (core/board-generics.js,
 *  #3710): topForBoard's result and the board's name, or null (nothing changed). */
export async function boardGenerics(dir, pj) {
  const r = resolveBoard(pj.board, { part: pj.device?.part });
  if (!r || !pj.top) return;
  const sources = [];
  for (const f of pj.files || []) {
    if (f.role === 'sim' || !/^(vhdl|verilog)$/.test(f.lang)) continue;
    try { sources.push({ path: f.path, lang: f.lang, text: textOfBytes(await fs.readFile(safeJoin(dir, f.path))) }); } catch { /* missing (or outside the project): skipped */ }
  }
  const top = topForBoard(sources, pj.top, r);
  if (top) await writeAtomic(safeJoin(dir, top.path), sameEncoding(top.text, await fs.readFile(safeJoin(dir, top.path))).data);   // (#9326)
  return top ? { ...top, board: r.board.name } : null;
}

/** Writes a project's UCF from its board's pin table (ports matched by name: clk, led, sw, btn,
 *  seg, an…), as Update Constraints does in the interface. */
export async function boardConstraints(dir, pj) {
  const r = resolveBoard(pj.board, { part: pj.device?.part });
  if (!r || !pj.top) return;
  // (a constraints path that names the project's description or a hidden file, from a hand-made silinx.json: not
  // written, #3411)
  if (pj.constraints) {
    const n = normalizePath(pj.constraints);
    const reason = n.reason || (isProjectFile(n.path) ? `${PROJECT_FILE}, the project's description` : null);
    if (reason) throw new HttpError(400, `the constraints file '${pj.constraints}' is not written: ${reason}`);
  }
  const sources = [];
  for (const f of pj.files || []) {
    if (f.role === 'sim' || !/^(vhdl|verilog)$/.test(f.lang)) continue;
    try { sources.push({ path: f.path, lang: f.lang, text: await fs.readFile(safeJoin(dir, f.path), 'utf8') }); } catch { /* missing (or outside the project): skipped */ }
  }
  // the HDL of its drawings and C sources too (a test design's top is one, #1746)
  try {
    const { viewSources } = await import('./ise.js');
    for (const v of await viewSources(pj, dir, sources)) if (v.text) sources.push({ path: v.path, lang: v.lang, text: v.text });
  } catch { /* none */ }
  let design;
  try { design = elaborate(compile([...primitiveSources(sources), ...sources]), pj.top); } catch { return; }
  if (!design?.top) return;
  // (core/board-constraints.js: the interface's Update Constraints, the ports no board name matches by direction, #4732)
  const { text } = boardConstraintsFile(pj.top, design.top.ports.map(ucfPort), { ...r.board, device: r.device, resources: r.resources }, design.top.params.map(g => g.name));
  // (the project's own paths, as every other: inside its folder, #479; its folder made, as a test design has none, #1746)
  const file = safeJoin(dir, pj.constraints || `constraints/top${constraintsExtOf(r.device)}`);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await writeAtomic(file, text);
}
