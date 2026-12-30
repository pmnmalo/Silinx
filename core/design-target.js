// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Design Properties' steps on a project of the store `P` (readProject, fileTree, readFile, writeFile, renameFile,
// deleteFile, updateProject), moved here for #11713 from server/mcp-settings.js, server/example-levels.js,
// server/bench-folders.js, web/js/board-top.js and web/js/device-change-ui.js, which had each its own: what the project's
// description says of a new board or device, its device's folder renamed with it (#7410), its top made for a new board
// (vga-fpga's pixels' clock, #10609; gates-fpga's inverters, #9753; the defaults of its generics, #3710). Each step gives what
// it did: its lines are said by its caller, in its own order. Isomorphic module.
import { BENCH_PATH } from './bench-doc.js';
import { topForBoard, topForBoardText } from './board-generics.js';
import { constraintsFor } from './device-change.js';
import { folderForTarget, folderMovedLine, renamedBenchDevice, renamedBenchPaths } from './device-folder.js';
import { VIEW_RE, drawingText } from './drawing-kinds.js';
import { resolveBoard } from './devices.js';
import { drawingsInLanguage } from './drawing-sync.js';
import { toolchainsFor } from './family-profile.js';
import { languageName, setLanguage } from './preferred-language.js';
import { deviceLabel } from '../packages/silinx-fpga/src/parts.js';

/** The fields of the project `pj` for the target `target` ({ board, device }, core/device-change.js resolveTarget's): its
 *  board, its device, its toolchain (its own where the device offers it), its constraints file in the device's format.
 *  `standalone`: the browser edition's toolchains. */
export function targetFields(pj, target, { standalone = false } = {}) {
  const tc = toolchainsFor(target.device, { standalone });
  return { board: target.board?.id ?? null, device: target.device, synthTool: tc.only ?? (tc.ids.includes(pj.synthTool) ? pj.synthTool : tc.ids[0]),
    ...(pj.constraints ? { constraints: constraintsFor(pj.constraints, target.device) } : {}) };
}

/** The drawings linked to an HDL file of the renamed folder `a` (now `b`) follow it (as rename_file's, server/mcp-sources.js;
 *  a device's folder renamed with its board's, #7410). */
export async function followLinks(name, a, b, P) {
  for (const f of (await P.fileTree(name)).filter(x => VIEW_RE.test(x))) {
    let d;
    try { d = JSON.parse(await P.readFile(name, f)); } catch { continue; }
    if (!d?.generatedFile?.startsWith(`${a}/`)) continue;
    d.generatedFile = b + d.generatedFile.slice(a.length);
    await P.writeFile(name, f, drawingText(f, d));
  }
}

/** The device's folder renamed with its board (#7410: basys2/ to nexys2/), its drawings' links and its bench's device's
 *  name with it; one the user renamed kept. `before`: the project before its target `after` ({ board, device }).
 *  -> folderForTarget's { from, to }, or null: it keeps its name. */
export async function folderWithTarget(P, name, before, after) {
  const move = folderForTarget(before, after, await P.fileTree(name));
  if (!move) return null;
  if (!move.empty) { await P.renameFile(name, move.from, move.to); await followLinks(name, move.from, move.to, P); }
  else await (await import('./project-entries.js')).renameSettingsIn(P, name, [move]);   // (its Try it's model, #9826: with the folder else)
  const rename = move.empty ? renamedBenchPaths : renamedBenchDevice;
  const bench = (await P.fileTree(name)).includes(BENCH_PATH) ? rename(await P.readFile(name, BENCH_PATH), move.from, move.to) : null;
  if (bench) await P.writeFile(name, BENCH_PATH, bench);
  return move;
}

// the project's files `paths` that can be read, { path: text } (a missing one: skipped)
async function textsOf(P, name, paths) {
  const texts = {};
  for (const f of paths) { try { texts[f] = await P.readFile(name, f); } catch { /* missing: skipped */ } }
  return texts;
}

/** gates-fpga's drawing, a schematic with no generic, for the board `board` (resolveBoard's result): the inverters of its
 *  switches and its LEDs drawn or taken away, its test bench and its stimuli with them (#9753): gatesForBoard's result, or
 *  null. `drawings`: the schematics it is looked for in, by their paths. */
export async function gatesOfProject(P, name, board, { drawings: named = /\.sch\.json$/i } = {}) {
  const drawings = (await P.fileTree(name)).filter((f) => named.test(f));
  if (!board || !drawings.length) return null;
  const pj = await P.readProject(name);
  const texts = await textsOf(P, name, [...drawings, ...(pj.files || []).filter((f) => f.role === 'sim' && f.lang === 'vhdl').map((f) => f.path)]);
  const g = await (await import('./example-levels.js')).gatesForBoard(pj, texts, board);
  if (!g) return null;
  for (const [f, text] of Object.entries(g.files)) await P.writeFile(name, f, text);
  if (g.stimuli) await P.updateProject(name, (p) => ({ ...p, stimuli: g.stimuli }));
  return g;
}

/** The clock and the inputs', LEDs' and digits' levels of the board `board` (resolveBoard's result) written as the defaults of
 *  the generics of the project's top that has them (#3710): topForBoard's result, or null (nothing changed). */
export async function genericsOfProject(P, name, board) {
  const pj = await P.readProject(name);
  if (!board || !pj.top) return null;
  const files = (pj.files || []).filter((f) => f.role !== 'sim' && /^(vhdl|verilog)$/.test(f.lang)), texts = await textsOf(P, name, files.map((f) => f.path));
  const top = topForBoard(files.filter((f) => f.path in texts).map((f) => ({ path: f.path, lang: f.lang, text: texts[f.path] })), pj.top, board);
  if (top) await P.writeFile(name, top.path, top.text);
  return top || null;
}

/** A lone device's target and language as Design Properties sets them (`r` core/device-change.js changedBenchPart's), in the
 *  project `name`: its board or device, toolchain and language, its drawings' HDL, its folder with its board, its top for the
 *  board: the lines that say it. `standalone`: targetFields'. */
export async function setTarget(P, name, r, { standalone = false } = {}) {
  const before = await P.readProject(name), t = r.target, lines = [];
  await P.updateProject(name, (pj) => { const next = r.same ? { ...pj } : { ...pj, ...targetFields(pj, t, { standalone }) }; if (r.lang) setLanguage(next, r.lang); return next; });
  if (r.lang) {
    const { changed, messages } = await drawingsInLanguage(P, name, r.lang);
    lines.push(`Preferred Language: ${languageName(r.lang)}${changed.length ? ` (${changed.length} drawing(s) now in it, their HDL made again in it)` : ''}.`, ...messages);
  }
  if (r.same) return lines;
  const move = await folderWithTarget(P, name, before, { board: t.board?.id ?? null, device: t.device });
  if (move) lines.push(folderMovedLine(move, !!t.board));
  lines.push(`Device set to ${deviceLabel(t.device)}${t.board ? ` (board ${t.board.id})` : ''}.`);
  if (!t.board) return lines;
  const board = resolveBoard(t.board.id, { part: t.device.part });
  lines.push(...await (await import('./example-clock.js')).clockOfProject(P, name, board));
  const gates = await gatesOfProject(P, name, board), top = await genericsOfProject(P, name, board);
  if (gates) lines.push(...(await import('./example-levels.js')).gatesForBoardLines(gates, t.board.name));
  if (top) lines.push(topForBoardText(top, t.board.name));
  return lines;
}
