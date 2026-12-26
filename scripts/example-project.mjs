// An example's project, as the tests and the tools build it (#6371: scripts/measure-power.mjs, which the user's guide
// documents, runs from a release zip, which leaves test/ out): its sources, its constraints on a board, its project
// folder on another board. test/examples-lib.mjs re-exports them.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile, elaborate } from '../core/compile.js';
import { boardAutoAssign, boardConstraintsText, constraintsExtOf } from '../packages/silinx-fpga/src/parts.js';
import { resolveBoard } from '../server/devices.js';
import '../core/c-hdl-ready.js';   // (viewHdl of a C source)
import { isCSource, viewHdl } from '../core/view-hdl.js';
import { topGenerics } from '../core/board-constraints.js';
import { topForBoard } from '../core/board-generics.js';
import { gatesChange } from '../core/example-levels.js';
import { clockForBoard } from '../core/example-clock.js';
import { synthesisSources } from '../core/translate-off.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// the boards (and variants) of the devices of the Silinx toolchain: the examples run on all of them; the Spartan-3E's
// also through ISE (test/ise/examples.test.js, the power estimates), the Spartan-6's (#732, no variants; the Atlys's
// seven-segment display and VGA on its VHDCI connector) checked against ISE in packages/silinx-fpga/research/s6 so far
export const S3E_TARGETS = [
  { board: 'basys2', variant: '100' }, { board: 'basys2', variant: '250' },
  { board: 'nexys2', variant: '500' }, { board: 'nexys2', variant: '1200' },
];
/** A target's name: 'basys2-250', 'nexys3'. */
export const targetName = t => t.variant ? `${t.board}-${t.variant}` : t.board;

export function example(name) {
  const dir = path.join(ROOT, 'examples', name);
  const project = JSON.parse(fs.readFileSync(path.join(dir, 'silinx.json'), 'utf8'));
  const sources = project.files.map(f => ({ ...f, text: fs.readFileSync(path.join(dir, f.path), 'utf8') }));
  // a C function's module (isqrt): its HDL made from the C, as the application makes it (core/view-hdl.js), no file of its own
  // (a System example has no src/: its nodes' folders, #5488; a microcontroller's C is its firmware, not HLS)
  const src = path.join(dir, 'src');
  for (const f of (fs.existsSync(src) ? fs.readdirSync(src) : []).filter(isCSource)) {
    const r = viewHdl(`src/${f}`, fs.readFileSync(path.join(src, f), 'utf8'), { lang: project.preferredLanguage });
    if (r.errors.length) throw new Error(r.errors.join('; '));
    sources.unshift({ path: `src/${f}.${r.lang === 'vhdl' ? 'vhd' : 'v'}`, lang: r.lang, role: 'design', text: r.text });
  }
  // (design: the sources as synthesis reads them, no translate_off region, as the flow's front end compiles them: a
  // digital circuit's digital model, its simulation's model behind the fence, #3901; sources: as the simulation reads them)
  return { dir, project, sources, design: synthesisSources(sources.filter(s => s.role === 'design')), sim: sources.filter(s => s.role === 'sim') };
}

// the files gates-fpga's change for a board reads (core/example-levels.js), { path: text }
const gatesTexts = (dir, project) => Object.fromEntries([...project.files.map(f => f.path), 'src/gates.sch.json'].filter(f => fs.existsSync(path.join(dir, f))).map(f => [f, fs.readFileSync(path.join(dir, f), 'utf8')]));

const ucfPort = p => {
  const t = p.sig.t, bus = t.w > 1 || (t.kind === 'logic' && !t.scalar);
  return { name: p.name, dir: p.dir, width: t.w, msb: bus ? t.left : null, lsb: bus ? t.right : null };
};

/** An example's design's HDL on a board: gates-fpga's with the inverters its drawing gets there (they say which LEDs are its,
 *  #9792), vga-fpga's with the PLL of its pixels' clock (#10609; `ownClock`: without it, the board's own clock its pixels', #11068), any other's as it is (its levels are generics). */
export function exampleDesign(name, { board, variant, ownClock }) {
  const ex = example(name), r = resolveBoard(board, { variant });
  const c = ownClock ? null : clockForBoard(ex.project, Object.fromEntries(ex.design.map(f => [f.path, f.text])), r);
  if (c) return c.list.filter(f => f.role !== 'sim').map(f => ({ ...f, text: c.files[f.path] ?? ex.design.find(x => x.path === f.path).text }));
  const g = board === ex.project.board ? null : gatesChange(ex.project, gatesTexts(ex.dir, ex.project), r);
  return g ? ex.design.map(f => (g.files[f.path] ? { ...f, text: g.files[f.path] } : f)) : ex.design;
}

/** The constraints of an example's top on a board (a UCF, a PCF on the iCE40, an LPF on the ECP5, a CST on the Gowin): { text, board: resolved, unmatched }. */
export function exampleUcf(name, { board, variant, ownClock }) {
  const ex = example(name);
  const r = resolveBoard(board, { variant });
  const b = { name: `${r.board.name}${r.variant ? ` ${r.variant.name || r.variant.id}` : ''}`, device: r.device, resources: r.resources, spare: r.board.spare };
  const design = elaborate(compile(exampleDesign(name, { board, variant, ownClock })), ex.project.top);
  const ports = design.top.ports.map(ucfPort);
  const { assignments, clocks, unmatched } = boardAutoAssign(ports, b, { generics: topGenerics(design.top) });
  const text = boardConstraintsText({ device: r.device, board: { ...r.board, resources: r.resources }, ports, assignments, clocks, header: `UCF for top '${ex.project.top}' on ${r.board.name} (${r.device.part}${r.device.speed}-${r.device.package}), generated by Silinx` });
  return { text, device: r.device, unmatched };
}

export function exampleProject(name, target, into) {
  const ex = example(name);
  const dir = path.join(into, `${name}-${targetName(target)}`);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.cpSync(ex.dir, dir, { recursive: true, filter: f => !/[\\/]build$/.test(f) });
  const { text, device } = exampleUcf(name, target);
  const project = { ...ex.project, device, board: target.board, boardVariant: target.variant };
  // (another board than the example's: its clock and its inputs' levels as the top's generics, as New Project does, #3710)
  if (target.board !== ex.project.board) {
    // (vga's pixels' clock by a PLL, #10609: a source more)
    const c = target.ownClock ? null : clockForBoard(project, Object.fromEntries(ex.design.map(f => [f.path, f.text])), resolveBoard(target.board, { variant: target.variant }));
    for (const [f, text] of Object.entries(c?.files ?? {})) fs.writeFileSync(path.join(dir, f), text);
    if (c) project.files = c.list;
    const top = topForBoard(exampleDesign(name, target), ex.project.top, resolveBoard(target.board, { variant: target.variant }));
    if (top) fs.writeFileSync(path.join(dir, top.path), top.text);
    // (gates, a schematic with no generic: an inverter after switches that read '0' when on, before LEDs that light at '0', #9753)
    const g = gatesChange(project, gatesTexts(dir, project), resolveBoard(target.board, { variant: target.variant }));
    for (const [f, text] of Object.entries(g?.files ?? {})) fs.writeFileSync(path.join(dir, f), text);
    if (g?.stimuli) project.stimuli = g.stimuli;
  }
  // (the iCE40's constraints are a PCF, #2517; the ECP5's an LPF, #2302; the 7-series' an XDC, #3142: the example's UCF not kept)
  const ext = constraintsExtOf(device);
  if (!project.constraints.endsWith(ext)) {
    fs.rmSync(path.join(dir, project.constraints), { force: true });
    project.constraints = project.constraints.replace(/\.ucf$/, ext);
  }
  fs.writeFileSync(path.join(dir, project.constraints), text);
  fs.writeFileSync(path.join(dir, 'silinx.json'), `${JSON.stringify(project, null, 2)}\n`);
  return { dir, project };
}

