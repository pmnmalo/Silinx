// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The MCP's new_project for a processor board (#5756, roadmap #5753: core/processor-board.js), as New Project's Board card
// with one: a single device project of that board alone, its bench holding its board's part, its node (no System document,
// #7735), and its starter firmware, a template; its language the preferences' default (#7192); its firmware built, emulated
// (simulate) and programmed as a System's node is.
import fs from 'node:fs';
import path from 'node:path';
import * as P from './projects.js';
import { toolError, readProject } from './mcp-util.js';
import { processorProject, processorProjectText, processorBoardOf, processorNodeOf, processorExampleText } from '../core/processor-board.js';
import { exampleOnBoard } from '../core/processor-example.js';
import { addShield, shieldText, shieldable } from '../core/processor-shield.js';
import { benchFileOf, readBenchModel, BENCH_PATH, FOLDER_BENCH_PATH } from '../core/bench-doc.js';
import { firstDocument, opensText } from '../core/first-document.js';
import { devicesOf, benchNames } from './mcp-devices.js';

// what a new project's answer says of its bench: its devices, as project_info's, and its document; `node` and `system`, their
// old names, for one release (#10872; no `device`, which is an FPGA project's part there)
const benchKeys = async (name, node, bench) => ({ devices: devicesOf(await P.readProject(name), await benchNames(name)), bench, node, system: bench });

/** A new single device project `name` for the processor board `board` (`runtime`: a Pico's Python firmware): its result. */
export async function newProcessorProject(name, board, { runtime, variant, language } = {}) {
  const extra = [['variant', variant], ['language', language]].filter(([, v]) => v !== undefined).map(([k]) => k);
  if (extra.length) throw toolError(`${extra.join(', ')}: a processor board's project has none (its firmware is its program)`);
  // (checked before anything is made: the board, the runtime)
  const check = processorProject({ name, files: [] }, board, { runtime });
  if (check.error) throw toolError(check.error);
  try { await P.createProject({ name, start: 'multi', madeBy: 'mcp' }); } catch (e) { throw toolError(e.message); }   // (its bench its board's alone, written below, #7735)
  // (its language the preferences' default, #7735, #7192: a C board's C or C++, a Python board's firmware unless `runtime`)
  const languages = (await (await import('./toolchain.js')).loadConfig()).languages;
  const r = processorProject(await P.readProject(name), board, { runtime, languages });
  for (const w of r.writes) await P.writeFile(name, w.path, w.text);
  await P.updateProject(name, () => r.project);
  return { text: processorProjectText(name, board, r.firmware), data: { project: name, board, ...await benchKeys(name, r.node, r.writes[0].path), firmware: r.firmware, trusted: false } };
}

/** run_process add_bench (#6590; edit_system's before, #5898, #6322, #6466: `action` the name said), as the
 *  board's row's Add Bench: the bench of the single device project `name` written (its circuit, its System `file`); its lines. */
export async function addShieldTo(name, file, action = 'add_bench') {
  const pj = await readProject(name);
  const r = addShield(pj, { path: file, text: await P.readFile(name, file) });
  if (r.error) throw toolError(`${action}: ${r.error} (nothing written)`);
  for (const w of r.writes) await P.writeFile(name, w.path, w.text);
  return shieldText(name, processorBoardOf(pj), r.circuit);
}

/** A new single device project `name` from the processor board's example `example` (#5874: core/examples.js PROCESSOR_EXAMPLES),
 *  as New Project's Start from with that board's type, on `board` (one of its type's; default the example's): its
 *  result. */
export async function newProcessorExampleProject(name, example, { board, variant } = {}) {
  if (variant !== undefined) throw toolError('variant: a processor board has none');
  const dir = path.join(P.EXAMPLES_DIR, example);
  const ex = JSON.parse(fs.readFileSync(path.join(dir, 'silinx.json'), 'utf8'));
  const exSys = benchFileOf(fs.readdirSync(dir, { recursive: true }).map(f => String(f).split(path.sep).join('/')));   // (its bench, #6477)
  // (its copy's bench at the project's root, #7426: an example's of format 3 in bench/ moved there by the copy)
  const sys = exSys === FOLDER_BENCH_PATH ? BENCH_PATH : exSys;
  // (checked before anything is made: the board, one of the example's type)
  const on = exampleOnBoard(ex, { path: sys, text: fs.readFileSync(path.join(dir, exSys), 'utf8') }, board ?? ex.board);
  if (on.error) throw toolError(`board: ${on.error}`);
  try { await P.createProject({ name, template: example, madeBy: 'mcp' }); } catch (e) { throw toolError(e.message); }
  for (const w of on.writes) await P.writeFile(name, w.path, w.text);
  if (on.writes.length) await P.updateProject(name, pj => ({ ...pj, board: on.project.board }));
  const node = processorNodeOf(readBenchModel(await P.readFile(name, sys), { path: sys, project: name }).system);
  // (the document New Project opens it on, #6786: its bench, over its program; not the Explorer 16/32's, its board alone)
  const opens = shieldable(on.project.board) ? firstDocument(await P.fileTree(name), { top: ex.top }) : null;
  return { text: processorExampleText(name, example, on.project.board, node.firmware) + opensText(opens), data: { project: name, board: on.project.board, ...await benchKeys(name, node.id, sys), firmware: node.firmware, opens, trusted: false } };
}
