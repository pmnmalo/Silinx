// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A project's mode changed by the plan of core/mode-change.js and its messages (#5755, roadmap #5753), the MCP's; since
// #6906 no tool takes a mode (a project is what its bench holds, its start circuit, single or multi): set_design_properties
// gives a Circuit project its board through it (server/mcp-settings.js), as placing a board on its bench does. Up: Circuit → Board (its board, or its device), Board → System (its board
// the first node, its files moved into the node's folder, its bench bench.circ.json made with its board's part on
// it, #6714: a board with no bench part its System document); Circuit → System, its board given: Board then System in one
// step (#6730). Down: refused unless
// `confirm` is given, the refusal saying what would be lost; with it, done and each loss said as a WARNING line. Nothing
// is deleted. A version of the project is kept before it (#5740: server/mcp-versions.js).
import * as P from './projects.js';
import { toolError, readProject, boardDevice } from './mcp-util.js';
import { modeOf, modeStart } from '../core/project-mode.js';
import { modeChange, modeChangeText, confirmText, relinked } from '../core/mode-change.js';
import { systemFileOf } from '../core/system-doc.js';
import { VIEW_RE } from '../core/view-hdl.js';
import { generatedFiles } from './mcp-design-only.js';
import { fixMissingTops } from './mcp-sources.js';
import { isSystemProject } from '../core/project-kind.js';

/** The project `name` given the mode `to`: the plan (core/mode-change.js) made from its files and done. `opts`: board,
 *  variant (Circuit → Board), keep (System → Board or Circuit), confirm (going down). Returns { plan, text }. */
async function changeMode(name, to, { board, variant, keep, confirm = false } = {}) {
  const pj = await readProject(name);
  const files = (await P.fileTree(name)).filter(f => !/^build\//.test(f));
  const system = systemFileOf(files);
  const texts = system ? { [system]: await P.readFile(name, system).catch(() => '') } : {};
  let device = null, ext = '.ucf';
  if (board || variant) {
    if (modeOf(pj) !== 'circuit' || to === 'circuit') throw toolError('board, variant: given going up from Circuit only (to a single device, or to a multi-device project, #6730)');
    ({ board, device } = await boardDevice(board, variant));
  }
  if (modeOf(pj) === 'circuit' && to !== 'circuit') ext = (await import('../packages/silinx-fpga/src/parts.js')).constraintsExtOf(device || pj.device);
  const plan = modeChange(pj, to, { files, texts, generated: await generatedFiles(name), board: board ?? null, device, ext, keep: keep ?? null, deviceFolders: process.env.SILINX_DEVICE_FOLDERS === '1' });   // (#7316)
  if (plan.error) throw toolError(plan.error);
  if (plan.down && !confirm) throw toolError(confirmText(name, to, plan));
  const tops = await applyPlan(name, pj, plan);
  return { plan, text: [modeChangeText(name, to, plan), ...tops].join('\n') };
}

/** A mode change's plan (core/mode-change.js) done on the project `name` (`pj` its silinx.json before): its files moved,
 *  its drawings' HDL paths followed, its bench written, its silinx.json saved, its constraints written (Circuit → Board);
 *  going down its tops fixed. Returns the lines of the tops fixed. Change Mode's and the bench's (#6906, edit_circuit). */
export async function applyPlan(name, pj, plan) {
  // (Circuit → System, #6730: its Board step's constraints file from the board's pins first, then moved with its files)
  if (plan.board) await P.boardConstraints(P.projectDir(name), plan.board);
  // (the files into the node's folder, each root entry at once; its drawings' HDL paths followed; its bench written)
  for (const m of plan.moves) await P.renameFile(name, m.from, m.to);
  if (plan.relink) {
    for (const f of (await P.fileTree(name)).filter(x => VIEW_RE.test(x))) {
      const text = relinked(f, await P.readFile(name, f).catch(() => ''), plan.moves);
      if (text != null) await P.writeFile(name, f, text);
    }
  }
  if (plan.write) await P.writeFile(name, plan.write.path, plan.write.text);
  await P.updateProject(name, () => plan.project);
  // (Circuit → Board with a board: its constraints file from the board's pins, as Design Properties writes it)
  if (modeOf(pj) === 'circuit' && plan.project.board) await P.boardConstraints(P.projectDir(name), plan.project);
  // (going down, its top and simulation top may have left with the sources: the view's one root, else none, as the
  // interface does when it opens the project again, #6264)
  return plan.down ? fixMissingTops(name) : [];
}

/** set_design_properties' `mode` (`args`: its arguments; with it, board, variant, keep and confirm alone): its result. */
export async function setMode(args) {
  const other = Object.keys(args).filter(k => !['project', 'mode', 'board', 'variant', 'keep', 'confirm'].includes(k));
  if (other.length) throw toolError(`mode: give it with board, variant, keep or confirm alone, not ${other.join(', ')}`);
  const { project: name, mode, board, variant, keep, confirm } = args;
  const { plan, text } = await changeMode(name, mode, { board, variant, keep, confirm });
  // (a Circuit or a single device project's bench written, #6834: no System's)
  return { text, data: { project: name, start: modeStart(mode), mode, moved: plan.moves, system: plan.write && isSystemProject(plan.project) ? plan.write.path : null, kept: plan.kept, lost: plan.lost } };
}
