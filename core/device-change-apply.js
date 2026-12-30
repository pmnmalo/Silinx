// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Change… a device applied over a project store `P` (#7731, moved from web/js/device-change-ui.js and
// server/mcp-device-change.js, which wrote it twice; #7604's rules core/device-change.js's and core/device-change-mcu.js's):
// the order of its steps, once. A multi-device project's FPGA: its name its old board's default following the new board,
// the bench written, its folder renamed with it, its constraints remapped where its new board's format puts them, its
// drawings' HDL in its new language. A single device's: its bench, then its target and language as Design Properties sets
// them, then its constraints. A processor board: the bench, its folder, a single device project's board. What each side
// does its own way comes in `H`: `say(...lines)` (the console's lines, the MCP's text), `ports(top)` (its module's ports:
// { ports } or { line }, `label` its device's name), `moveFolder(from, to)`, `setSingle(r)` (Design Properties' or set_design_properties'),
// `afterLanguage(model, id)` (its drawings' HDL), each returning the lines it did not say itself; `chipLine` (a single
// device made its own chip: its pins' line said here, not by setSingle). The interface's
// (web/js/device-change-ui.js, web/js/device-change-mcu-ui.js, through the page's store) and the MCP's change_device
// alike. Isomorphic module.
import * as C from './device-change.js';
import { BENCH_PATH, nodeMcuBoard } from './bench-doc.js';
import { partDef } from './circuit-parts.js';
import { nodeConstraintsPath } from './bench-constraints.js';
import { renameNode } from './bench-node.js';
import { renameSettingsIn } from './project-entries.js';
import { deviceDir, deviceSub } from './import-source.js';
import { asOneChange } from './whole-change.js';
import { allOrNothing } from './take-back.js';
import { drawingsInLanguage } from './drawing-sync.js';
import { VIEW_RE } from './drawing-kinds.js';
import { relinked } from './file-moves.js';
import { relInNode } from './bench-layout.js';
import { deviceLanguage } from './preferred-language.js';
import { handWrittenLines, topForBoard, topForBoardText } from './board-generics.js';
import { benchFromProject } from './device-settings.js';
import { constraintsExtOf } from '../packages/silinx-fpga/src/parts.js';

const named = (p) => String(p.label || p.id);

/** The steps a change makes the same way in every store `P`: the device's folder moved, its drawings' links with it, and an FPGA's
 *  drawings' HDL made again in its new language (the page's, noted; the MCP's say their own lines). */
export const storeHooks = (P, name) => ({
  async moveFolder(from, to) {
    if (!(await P.fileTree(name)).some((f) => f.startsWith(`${from}/`))) return [];
    await P.renameFile(name, from, to);
    for (const f of (await P.fileTree(name)).filter((x) => VIEW_RE.test(x))) {
      const t = relinked(f, await P.readFile(name, f).catch(() => ''), [{ from, to }]);
      if (t !== null) await P.writeFile(name, f, t);
    }
    return [];
  },
  async afterLanguage(model, id) {
    const p = model.parts.find((x) => x.id === id), node = named(p);
    return (await drawingsInLanguage(P, name, deviceLanguage(p, await P.readProject(name)), { only: (f) => relInNode(f, node) != null })).messages;
  },
});

/** The change `op` (changeNode, changeSingle, changeProcessor) of the part `p` of the bench `m` as `r`, one noted change (core/whole-change.js, #11713), in a store
 *  with `commitChange`: worked out whole, then written at once; in another step by step, all or nothing; its lines said (`hooks(store).say`) only once it is. `hooks(store)`: the side's
 *  hooks, their writes on that store alone. -> { device, … } of `op`. */
export async function changeNoted(op, P, name, m, p, r, hooks) {
  const lines = [], run = (W) => op(W, name, m, p, r, { ...hooks(W), say: (...l) => lines.push(...l) });
  const out = P.commitChange ? await asOneChange(P, name, (x) => ({ op: 'change', from: named(p), to: x.device }), run) : await allOrNothing(P, name, run);
  hooks(P).say(...lines);
  return out;
}
// the board a part is on now, resolved (null: a device's own chip)
const boardOf = (p) => (C.partBoard(p) ? C.resolveTarget({ board: C.partBoard(p), variant: p.variant ?? null }).board : null);

// its constraints after the change (`r` changedBenchPart's), at `path`, said: remapped onto its new board; its language
// alone changed, none; `ownPins`: an example's, on the pins New Project gave it, given the new board's the same way (#10324); a device on its own chip of another package whose pins Silinx knows, its pins chosen by Silinx as
// New Project chooses them (#8078, core/chip-bench.js chosenPins); else kept, its pins to check (a board's names mean
// nothing there)
async function constraints(P, name, r, { text, fromDevice, wasDevice = fromDevice, from, top, path, oldPath, label, ownPins = false, inverted }, H) {
  if (r.same) return;
  if (!r.target.board) { if (text != null) H.say(...await chipConstraints(P, name, r.target.device, { text, fromDevice: wasDevice, top, path, oldPath, label }, H)); return; }
  const q = await H.ports(top, label);
  if (!q.ports) { H.say(q.line); return; }
  // (gates-fpga's LEDs' inverter drawn or taken away by this change: its LED_LOW, whatever was compiled before, core/board-constraints.js topGenerics, #9792)
  const generics = inverted === undefined ? q.generics : [...(q.generics ?? []).filter((g) => g !== 'LED_LOW'), ...(inverted ? ['LED_LOW'] : [])];
  const c = C.remapConstraints({ text: ownPins ? null : text, fromDevice, from, to: r.target.board, connectors: r.interfaces.connectors, top, ports: q.ports, generics });
  await P.writeFile(name, path, c.text);
  H.say(...C.constraintsLines(label, path, c, r.target.board.name), ...(text != null && oldPath !== path ? [`${label}: ${oldPath} kept, no longer its constraints file`] : []));
}

// a device made its own chip's constraints (#8078): on a package other than its device's of before, its pins chosen by
// Silinx among the package's free I/O pins (as New Project's on a bare chip, #8049), written at `path`, said; on the same
// package, or one whose pins Silinx knows not, or a top whose ports cannot be read, kept, its pins to check: its lines
async function chipConstraints(P, name, device, { text, fromDevice, top, path, oldPath, label }, H) {
  const kept = C.chipConstraintsLine(label, oldPath, path, device);
  if (!fromDevice || String(fromDevice.package).toLowerCase() === String(device.package).toLowerCase() || !top) return [kept];
  const q = await H.ports(top, label);
  if (!q.ports) return [kept];
  const c = await (await import('./chip-bench.js')).chosenPins({ device, top }, fromDevice, q.ports, text);
  if (!c) return [kept];
  await P.writeFile(name, path, c.text);
  return C.chipPinsLines(label, path, c, device, oldPath);
}

// a device's folder's HDL and schematics, by path; its HDL as sources
async function deviceTexts(P, name, folder) {
  const texts = {};
  for (const f of (await P.fileTree(name)).filter((x) => x.startsWith(`${folder}/`) && /\.(vhdl?|s?v|sch\.json)$/i.test(x))) texts[f] = await P.readFile(name, f);
  return texts;
}
const hdlOf = (texts) => Object.entries(texts).filter(([f]) => !/\.json$/i.test(f)).map(([path, text]) => ({ path, lang: /\.s?v$/i.test(path) ? 'verilog' : 'vhdl', text }));

// a multi-device project's device's top for its new board (#9804), as a single device's (Design Properties', #3710): the
// board's clock and its parts' levels the defaults of its generics; gates-fpga's drawing, which has none, the inverters of
// its switches and its LEDs (#9753); vga-fpga's pixels' clock (#10609); its folder's files, said; { sw?, led? } the inverters drawn (true) or taken away
async function nodeLevels(P, name, folder, top, from, board, H) {
  H.say(...await (await import('./example-clock.js')).clockOfProject(P, name, board, folder));
  const texts = await deviceTexts(P, name, folder), sources = hdlOf(texts), g = topForBoard(sources, top, board);
  H.say(...handWrittenLines(sources, top, from, board));
  if (g) { await P.writeFile(name, g.path, g.text); H.say(topForBoardText(g, board.name)); }
  if (!Object.keys(texts).some((f) => /(^|\/)gates\.sch\.json$/i.test(f))) return {};
  const { gatesForBoard, gatesForBoardLines } = await import('./example-levels.js');
  const s = await gatesForBoard(await P.readProject(name), texts, board);
  if (!s) return {};
  for (const [f, text] of Object.entries(s.files)) await P.writeFile(name, f, text);
  if (s.stimuli) await P.updateProject(name, (x) => ({ ...x, stimuli: s.stimuli }));
  H.say(...gatesForBoardLines(s, board.name));
  return s.changed;
}

/** A multi-device project's FPGA device's part `p` (on the bench `m`) changed as `r` (changedBenchPart's): { device (its
 *  name now), constraints (its file's path) }; an Error when its new name is refused. */
export async function changeNode(P, name, m, p, r, H) {
  const label = named(p);
  // (its name its old board's default: the new board's, its folder with it, decision 3)
  const ids = (m.parts ?? []).filter((x) => x !== p).map(named), roots = (await P.fileTree(name)).map((f) => f.split('/')[0]);
  const to = C.followName(label, C.nameBase(p), r.target.board?.id ?? r.target.device.part, [...ids, ...roots]);
  let model = r.model;
  if (to !== label) {
    const rn = renameNode(model, p.id, to);
    if (rn.error) throw new Error(rn.error);
    model = rn.model;
  }
  // (its constraints: read where they were, written where its new board's format puts them)
  const tree = await P.fileTree(name), oldPath = nodeConstraintsPath({ id: label, kind: 'fpga', board: C.partBoard(p), variant: p.variant, module: p.module, constraints: p.constraints }, tree);
  const text = tree.includes(oldPath) ? await P.readFile(name, oldPath) : null;
  await P.writeFile(name, BENCH_PATH, JSON.stringify(model, null, 2));
  H.say(...r.lines);   // (once the bench is written, #11687: a write refused, a followed project's, says its refusal alone)
  // (what the project keeps by its name first, #9826: the folder's move reads the project again)
  if (to !== label) { await renameSettingsIn(P, name, [{ from: label, to }], model); H.say(...await H.moveFolder(label, to)); }
  const now = model.parts.find((x) => x.id === p.id), at = (f) => (to !== label && f.startsWith(`${label}/`) ? to + f.slice(label.length) : f);
  const path = at(C.constraintsFor(now.constraints ?? oldPath, r.target.device)), from = boardOf(p);
  // (its device of before: its board's, or its own chip's, #8078)
  // (its levels first, said after its constraints)
  const levels = [], { led: inverted } = !r.same && r.target.board ? await nodeLevels(P, name, to, now.module, from, r.target.board, { say: (...l) => levels.push(...l) }) : {};
  await constraints(P, name, r, { text, fromDevice: from?.device ?? null, wasDevice: from?.device ?? C.ownTarget(p).device ?? null, from, top: now.module, path, oldPath: at(oldPath), label: to, inverted }, H);
  H.say(...levels);
  // (its drawings' HDL in its new language, as its Properties' language does, #7192)
  if (r.lang) H.say(...await H.afterLanguage(model, p.id));
  return { device: to, constraints: path };
}

// a lone device's settings on its part, as the project's own store writes them with its description (core/device-settings.js):
// in the copy that a noted change is worked out on, whose bench is a file as any other; elsewhere they are there already
async function settingsOnBench(P, name) {
  const { bench } = benchFromProject(await P.readProject(name), await P.readFile(name, BENCH_PATH)) ?? {};
  if (bench) await P.writeFile(name, BENCH_PATH, bench);
}

// whether gates-fpga's drawing has its LEDs' inverter now (its LED_LOW, #9792), whatever was compiled before; undefined: another design
async function ledsInverted(P, name) {
  const f = (await P.fileTree(name)).find((x) => /(^|\/)gates\.sch\.json$/i.test(x));
  return f && (await import('./example-levels.js')).ledsInverted(await P.readFile(name, f));
}

/** A single device's part `p` (on the bench `m`) changed as `r` (changedBenchPart's, its language the project's `wasLang`):
 *  its bench, its target and language (`H.setSingle(r)`: Design Properties', set_design_properties'), its constraints:
 *  { device (its folder's name), constraints (the project's file now, or null) }. */
export async function changeSingle(P, name, m, p, r, H) {
  const pj = await P.readProject(name), t = r.target;
  // (an example's bench as New Project made it, #10324: made again for the new board, below, its wires not said)
  const E = t.board && !r.same ? await import('./board-example-bench.js') : null, example = await E?.exampleBenchOf(P, name);
  const text = pj.constraints && (await P.fileTree(name)).includes(pj.constraints) ? await P.readFile(name, pj.constraints) : null;
  const from = boardOf(p);
  // (its part's language the project's, #7191: set by setSingle, with its drawings' HDL)
  await P.writeFile(name, BENCH_PATH, JSON.stringify(C.withOldLanguage(r), null, 2));
  H.say(...r.lines.filter((l) => !/: its language .+ now$/.test(l) && !(example && r.wireLines.includes(l))));   // (#11687, as changeNode)
  // (its board and device of before held in silinx.json, the part's no longer: format 5, #7892, read the part's once it
  // changed; Design Properties then sees them change, its folder renamed with them)
  await P.updateProject(name, (x) => ({ ...x, board: pj.board ?? null, device: pj.device }));
  // (what the change does to the values the user wrote in its top's generics, #9804: read before it, its new board's written by setSingle)
  const byHand = t.board && !r.same && pj.top ? handWrittenLines(hdlOf(await deviceTexts(P, name, deviceDir(pj) ?? named(p))), pj.top, from, t.board) : [];
  H.say(...await H.setSingle(r));
  await settingsOnBench(P, name);
  const after = await P.readProject(name), label = deviceDir(after) ?? named(p), folder = deviceDir(pj);
  // (its folder renamed with its board: its file named where it is now)
  H.say(...byHand.map((l) => (folder && folder !== label ? l.replace(`WARNING: ${folder}/`, () => `WARNING: ${label}/`) : l)));
  // (a device on its own chip: setSingle's to say its pins, unless `H.chipLine`, the interface's: said here)
  if (!t.board && !H.chipLine) return { device: label, constraints: after.constraints || null };
  const path = after.constraints || `${deviceSub(after, 'constraints')}/top${constraintsExtOf(after.device)}`;
  const was = pj.constraints ? C.movedPath(pj.constraints, deviceDir(pj), label) : path;
  await constraints(P, name, r, { text, fromDevice: pj.device, from, top: after.top, path, oldPath: was, label, ownPins: !!example?.ownPins, inverted: await ledsInverted(P, name) }, H);
  if (t.board && !r.same && !after.constraints && after.top) await P.updateProject(name, (x) => ({ ...x, constraints: path }));
  const again = example && await E.remakeExampleBench(P, name, example);
  if (again) H.say(again);
  await settingsOnBench(P, name);
  return { device: label, constraints: (await P.readProject(name)).constraints || null };
}

/** A processor board's part `p` (on the bench `m`) changed as `r` (core/device-change-mcu.js changedProcessorPart's): the
 *  bench, its folder with its new name, a single device project's board: { device, board }; an Error when its new name is
 *  refused. */
export async function changeProcessor(P, name, m, p, r, H) {
  const label = named(p);
  let model = r.model;
  if (r.name !== label) {
    const rn = renameNode(model, p.id, r.name);
    if (rn.error) throw new Error(rn.error);
    model = rn.model;
  }
  await P.writeFile(name, BENCH_PATH, JSON.stringify(model, null, 2));
  H.say(...r.lines);   // (#11687, as changeNode)
  if (r.name !== label) { await renameSettingsIn(P, name, [{ from: label, to: r.name }], model); H.say(...await H.moveFolder(label, r.name)); }   // (#9826, as changeNode)
  // (a single device project's board, its silinx.json's, core/processor-board.js processorBoardOf)
  const pj = await P.readProject(name);
  if (pj.board && pj.board === r.was.type) await P.updateProject(name, (x) => ({ ...x, board: r.board.id }));
  const fw = model.parts.find((x) => x.id === p.id)?.firmware;
  // (a firmware built for another chip, #10121: an Uno's on a Mega would run another program; its next build makes its own)
  const was = nodeMcuBoard({ board: partDef(r.was.type)?.board, mcu: r.was.mcu })?.mcu, other = /\.(hex|elf)$/i.test(fw ?? '') && was !== r.board.mcu;
  if (other && /(^|\/)build\/[^/]+$/.test(fw)) {
    if ((await P.fileTree(name)).includes(fw)) await P.deleteFile(name, fw, { trash: true });
    H.say(`${r.name}: its firmware ${fw} was the ${was}'s: its next Build, or its next run, makes the ${r.board.mcu}'s`);
  } else if (other) H.say(`WARNING: ${r.name}: its program ${fw} was built for the ${was}: build it again for the ${r.board.mcu}`);
  else if (fw) H.say(`${r.name}: its program ${fw} kept`);
  return { device: r.name, board: r.board.id };
}
