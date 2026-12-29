// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A drawing's signal renamed over a project store `P` (#7644, the maintainer's), as its editor's Properties rename it
// and the MCP's rename_signal: in the drawing everywhere (core/signal-rename.js renameSignal), and, a port (an input, an
// output, the clock or the reset; not an ASM chart's register), outside it as the module's port: the instances of the
// module in the HDL sources (their named associations, core/port-rename-hdl.js) and in the schematics (their pin, in
// its place: its wires kept), its symbol file's pin (<module>.sym.json), the constraints of the devices whose top it is,
// its drawn stimuli; the drawing's HDL and the changed schematics' made again (core/drawing-sync.js). A schematic's
// instance that has no such pin (out of date) is said, not changed. The interface runs it as one command (one Undo).
// Of several places with a module of its name, only what uses this one changes: its device's, a Library module's the places
// with none of their own (core/module-names.js usesOf, #11530).
// Isomorphic module (browser + Node).
import { normalizeFsm } from './fsm.js';
import { normalizeModel } from './asm.js';
import { normalizePetri } from './petri.js';
import { renameSignal, drawingSignals } from './signal-rename.js';
import { renamePortInSource } from './port-rename-hdl.js';
import { isSymbolFile, symbolText } from './symbol-layout.js';
import { syncDrawing } from './drawing-sync.js';
import { projectDeviceInfo } from './project-device-info.js';
import { systemOnBench } from './project-devices.js';
import { benchFileOf } from './bench-doc.js';
import { stimuliOf, stimuliWith } from './stimuli-place.js';
import { stimuliRenamed } from './stimuli.js';
import { placeOfFile } from './module-places.js';
import { projectModules } from './rename-module.js';
import { escRegExp } from './escape.js';
import { VIEW_RE } from './drawing-kinds.js';
import { usesOf } from './module-names.js';

const KIND = [[/\.fsm\.json$/i, normalizeFsm], [/\.asm\.json$/i, normalizeModel], [/\.pn\.json$/i, normalizePetri]];
const CONSTRAINTS = /\.(ucf|xdc|pcf|lpf|cst|ccf|qsf|pdc|sdc)$/i;
/** The files a rename changes that are not drawings: the HDL sources and the constraints (a version kept before them). */
export const HAND_WRITTEN = /\.(vhdl?|v|sv|vh|ucf|xdc|pcf|lpf|cst|ccf|qsf|pdc|sdc)$/i;
const eq = (a, b) => String(a ?? '').toLowerCase() === String(b ?? '').toLowerCase();

// a port's name in a constraints line: the name, a bus's bit after it ([0], <0>, (0)); `pre` the format's words before it
const net = (pre, from, post = '') => new RegExp(`(${pre})${escRegExp(from)}(?=(?:<\\d+>|\\[\\d+\\]|\\(\\d+\\))?${post})`, 'gi');
// each format's lines that name a port (#7644): UCF's NET "x" (or NET x), XDC's and SDC's get_ports (a list in braces
// too), PCF's set_io (after its options), LPF's LOCATE COMP "x" and IOBUF PORT "x", CST's IO_LOC "x" and IO_PORT "x",
// CCF's NET / Pin_in / Pin_out / Pin_inout "x", QSF's -to x (or "x")
const FORMATS = {
  ucf: (from) => [net('\\bNET\\s+"?', from, '(?:["\\s;]|$)')],
  pcf: (from) => [net('^\\s*set_io\\s+(?:-\\S+\\s+)*', from, '\\s')],
  lpf: (from) => [net('\\b(?:LOCATE\\s+COMP|IOBUF\\s+PORT)\\s+"', from, '"')],
  cst: (from) => [net('\\b(?:IO_LOC|IO_PORT)\\s+"', from, '"')],
  ccf: (from) => [net('\\b(?:NET|Pin_in|Pin_out|Pin_inout)\\s+"', from, '"')],
  qsf: (from) => [net('\\s-to\\s+"?', from, '(?:["\\s;]|$)')],
};
// XDC's, SDC's, the Nexus's PDC's: the names of a get_ports' argument (a name, or a list in braces)
function getPorts(line, from, to, hit) {
  return line.replace(/(\bget_ports\s+)(\{[^}]*\}|[^\s\]}]+)/g, (m, pre, arg) => pre + arg.replace(new RegExp(`(?<![\\w$])${escRegExp(from)}(?=(?:\\[\\d+\\])?(?:[\\s}]|$))`, 'g'), () => { hit(); return to; }));
}

/** A constraints file's text, of the format `ext` (ucf, xdc, sdc, pdc, pcf, lpf, cst, ccf, qsf), with the port `from` renamed `to` where
 *  its format names a port (a bus's bits too), its comment lines left alone: { text, count }. */
export function renameNetInConstraints(text, ext, from, to) {
  let count = 0;
  const hit = () => { count++; };
  const f = String(ext ?? '').replace(/^\./, '').toLowerCase();
  const out = String(text ?? '').split('\n').map((l) => {
    if (/^\s*(#|\/\/)/.test(l)) return l;
    if (f === 'xdc' || f === 'sdc' || f === 'pdc') return getPorts(l, from, to, hit);
    return (FORMATS[f]?.(from) ?? []).reduce((s, re) => s.replace(re, (m, pre) => { hit(); return pre + to; }), l);
  }).join('\n');
  return { text: out, count };
}

/**
 * Rename the signal `from` of the drawing `file` (a .fsm.json, .asm.json or .pn.json) of the project `name` to `to`.
 * `before({ changed })`: called once the checks passed, before a file is written (the interface saves and closes their
 * editors). Errors: Error with `rename: true` (renameSignal's refusals). Returns { message, uses, changed: [paths
 * written], warnings: [lines], hdl: [the HDL made again's messages] }.
 */
export async function renameSignalInProject(P, name, file, from, to, { before = null } = {}) {
  const fail = (message) => Object.assign(new Error(message), { rename: true });
  const norm = KIND.find(([re]) => re.test(file))?.[1];
  if (!norm) throw fail(`${file}: not a state diagram, an ASM chart or a Petri net (.fsm.json, .asm.json, .pn.json)`);
  let m;
  try { m = norm(JSON.parse(await P.readFile(name, file))); } catch (e) { throw fail(`${file}: ${e.message}`); }
  from = String(from ?? '').trim(); to = String(to ?? '').trim();
  const sig = drawingSignals(m).find((s) => s.name === from);
  const r = renameSignal(m, from, to);
  if (r.error) throw fail(r.error);
  if (from === to) return { message: r.message, uses: 0, changed: [], warnings: [], hdl: [] };
  const changed = new Map([[file, JSON.stringify(m, null, 2)]]);   // path -> new text
  const warnings = [];
  const module = m.name, schematics = [];
  let stimuli = null;
  if (sig.role !== 'register') {
    const tree = await P.fileTree(name), mods = await projectModules(P, name, { all: true }), ofIt = usesOf(mods, module, file), its = (f) => !ofIt || ofIt({ kind: 'instance', in: f });
    // the module's instances in the HDL sources (not a drawing's HDL: its drawing's, made again)
    const made = new Set([m.generatedFile]);
    for (const f of tree.filter((p) => VIEW_RE.test(p))) {
      try { const g = JSON.parse(await P.readFile(name, f))?.generatedFile; if (g) made.add(g); } catch { /* not a drawing */ }
    }
    for (const src of (await P.readSources(name)).filter((s) => !s.missing && (s.lang === 'vhdl' || s.lang === 'verilog') && !made.has(s.path) && made.add(s.path) && its(s.path))) {   // (each once)
      const x = renamePortInSource(src.text, src.lang, module, from, to);
      if (x.count) changed.set(src.path, x.text);
      if (x.wildcards) warnings.push(`${src.path}: ${x.wildcards} instance(s) of ${module} connected by .*: its port ${from} is now ${to}, connect it by name`);
    }
    // its instances in the schematics: their pin renamed where it is (its wires kept)
    for (const f of tree.filter((p) => /\.sch\.json$/i.test(p) && its(p))) {
      let d;
      try { d = JSON.parse(await P.readFile(name, f)); } catch { continue; }
      let ch = false;
      for (const s of d.symbols || []) {
        if (s.type !== 'module' || !eq(s.params?.module, module) || !Array.isArray(s.params?.ports)) continue;
        const p = s.params.ports.find((q) => q.name === from);
        if (p) { p.name = to; ch = true; } else warnings.push(`${f}: ${s.name} (${module}) has no pin ${from}: its symbol is out of date (Update Symbol)`);
      }
      if (ch) { changed.set(f, JSON.stringify(d, null, 1)); schematics.push(f); }
    }
    // its symbol file's pin
    for (const f of tree.filter((p) => isSymbolFile(p) && its(p))) {
      let o;
      try { o = JSON.parse(await P.readFile(name, f)); } catch { continue; }
      const of = typeof o?.module === 'string' && o.module.trim() ? o.module.trim() : f.replace(/^.*\//, '').replace(/\.sym\.json$/i, '');
      if (!eq(of, module) || !Array.isArray(o.pins) || !o.pins.some((q) => q?.name === from)) continue;
      changed.set(f, symbolText({ ...o, pins: o.pins.map((q) => (q?.name === from ? { ...q, name: to } : q)) }));
    }
    // the constraints of the devices whose top it is
    const pj = await P.readProject(name);
    const files = tree.filter((f) => !/^build\//.test(f));
    const system = systemOnBench(pj) ? benchFileOf(files) : null;
    const texts = system ? { [system]: await P.readFile(name, system).catch(() => '') } : {};
    const tops = projectDeviceInfo(pj, { files, texts }).nodes.filter((n) => eq(n.module, module) && (!ofIt || ofIt({ kind: 'top', place: n.id })));
    const ucfs = new Set([...tops.flatMap((n) => n.files), ...(eq(pj.top, module) && !tops.length ? (pj.files || []).map((x) => x.path) : [])].filter((f) => CONSTRAINTS.test(f) && tree.includes(f)));
    for (const f of ucfs) {
      const x = renameNetInConstraints(await P.readFile(name, f).catch(() => ''), f.replace(/^.*\./, ''), from, to);
      if (x.count) changed.set(f, x.text);
    }
    // the stimuli drawn on it in SSim: its input's, its output's expected values, its clock (#11528)
    const st = stimuliOf(pj, module, file);
    if (st) {
      const at = placeOfFile(file), shared = mods.some((x) => eq(x.name, module) && placeOfFile(x.file) !== at);
      const now = stimuliRenamed(st, from, to);
      if (now !== st) stimuli = stimuliWith(pj, module, file, now, { shared });
    }
  }
  if (before) await before({ changed: [...changed.keys()] });
  for (const [p, text] of changed) await P.writeFile(name, p, text);
  if (stimuli) await P.updateProject(name, (cur) => ({ ...cur, stimuli }));
  // the drawing's HDL and the changed schematics' made again
  const hdl = [];
  for (const f of [file, ...schematics]) {
    const s = await syncDrawing(P, name, f, null, { own: true });
    if (s?.messages.length) hdl.push(...s.messages);
  }
  const others = [...changed.keys()].filter((p) => p !== file);
  return { message: `${r.message}${others.length ? `; ${others.length} other file(s) updated: ${others.join(', ')}` : ''}`, uses: r.uses, changed: [...changed.keys()], warnings, hdl };
}
