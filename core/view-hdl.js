// The HDL of a source drawn as a schematic (.sch.json), an ASM chart (.asm.json), a state diagram
// (.fsm.json), a Boolean algebra (.bool.json, .tt.json before #2065), a Petri net (.pn.json) or a circuit (.circ.json, #3897) that has no HDL file of its own (#177): made in memory when
// the project is compiled, simulated or implemented, so that such a source is a module of the
// project like an HDL one (it can be the top, be instanced, be synthesized) without a file.
// A source kept in sync with an HDL file (its generatedFile) is that file: nothing here, unless that
// file is gone (deleted, or removed from the project, #231): then it is a source without one again.
// Every drawn source normally has that file (#207: the app writes it from the HDL made here, drawnHdlPath); this
// is for one that cannot have it yet (errors, a file of that name in the way) and for implementing.
import { generateHdl } from './schdoc.js';
import { generate as generateAsm, validate as validateAsm } from './asm.js';
import { generateFsm, fsmErrors, normalizeFsm } from './fsm.js';
import { generateTableHdl, validateTable, normalizeTable } from './logic.js';
import { generatePetri, petriErrors, normalizePetri } from './petri.js';
import { cHdlCompiler, cHdlError } from './c-hdl-lazy.js';   // (loaded on first use: viewHdl's callers await loadCHdl())
import { roleOfPath } from './file-kinds.js';
import { VIEW_RE } from './bench-layout.js';
import { generateCircuit } from './circuit-hdl-lazy.js';   // (loaded on first use, #9987: viewHdl's callers await loadCircuitHdl())
import { normalizeCircuit } from './circuit.js';
import { circuitErrors } from './circuit-check.js';
import { definesUnit } from './hdl-defines.js';
import { normalizeRegmap, checkRegmap } from './regmap.js';
import { generateRegmap } from './regmap-hdl.js';
import { hdlOf, isSvModel } from './preferred-language.js';
import { verilogToSystemVerilog } from './sv-writer.js';

export { VIEW_RE };   // (moved: core/bench-layout.js, #9572)
export const isView = path => VIEW_RE.test(String(path || ''));
// a C source (Silinx HLS, #1531): its HDL made here from its top function (core/c-hdl.js), as a drawn source's
// (C++ too, #1590: .cpp, .cc, .cxx)
export const isCSource = path => /\.(c|cpp|cc|cxx)$/i.test(String(path || ''));
/** A source whose HDL is made here: a drawing or a C source. */
export const isGeneratedSource = path => isView(path) || isCSource(path);
const DPI_C = /^[ \t]*#[ \t]*include[ \t]*[<"]svdpi\.h[>"]/m;
/** Whether a C source is the simulation's, no HLS source (#8865): a test bench's (its role in the project 'sim': the C
 *  its SystemVerilog calls through the DPI), or one including the DPI's svdpi.h (#8852). */
export const isSimC = (path, text, role) => isCSource(path) && (role === 'sim' || DPI_C.test(String(text ?? '')));
/** A source's role in the project: project.files', else its path's (a C source is listed in none: sim/'s, tb/'s, test/'s,
 *  tb_…'s the simulation's, core/file-kinds.js roleOfPath). */
export const roleIn = (project, path) => (project?.files || []).find(f => f.path === path)?.role || roleOfPath(path);

/**
 * One source's HDL: { path, lang, text, module, errors: [message] } (path: the source's own, so that the
 * messages point at it), or null when it is kept in sync with an HDL file, or not a drawn source.
 * modules: the project's modules (the schematics' module symbols). linked(file): whether its HDL file
 * (generatedFile) is there, in the project (default: always); when it is not (#231), the HDL is made
 * here as for a source without one, and `lost` names that file. role: the source's role in the project (roleIn).
 */
export function viewHdl(path, text, { modules = {}, linked = null, lang = 'vhdl', clock, family, hls = null, mults, luts, room, role } = {}) {
  // (the simulation's C, a test bench's or one of SystemVerilog's DPI, IEEE 1800's #include "svdpi.h": no HLS source, #8852,
  // #8865)
  if (isCSource(path)) return isSimC(path, text, role) ? null : cHdl(path, text, lang, clock, family, hls, mults, luts, room);
  if (!isView(path)) return null;
  let m;
  try { m = JSON.parse(text); } catch (e) { return { path, lang: 'vhdl', text: '', module: null, errors: [`${path}: ${e.message}`] }; }
  if (m.generatedFile && (!linked || linked(m.generatedFile))) return null;
  // (its language that file's when the drawing does not say)
  const r = drawnHdl(path, m.generatedFile && !m.lang ? { ...m, lang: /\.s?v$/i.test(m.generatedFile) ? 'verilog' : 'vhdl', ...(/\.sv$/i.test(m.generatedFile) ? { verilogStandard: 'sv' } : {}) } : m, modules);
  if (m.generatedFile) r.lost = m.generatedFile;
  return r;
}

// a C source's HDL: its top function's module, in the project's language, scheduled for the clock (ns, #1924) with the
// device family's delays (#2080) and its multiplier blocks (#2125); its errors as a drawing's
// (hls: the project's RTL blackboxes, core/c-blackbox.js, #1903; diagnostics: its errors, each in its own file, a
// blackbox's description's its own, #2995)
function cHdl(path, text, lang, clock, family, hls, mults, luts, room) {
  const cToHdl = cHdlCompiler();
  if (!cToHdl) {
    const message = cHdlError();
    return { path, lang: lang === 'verilog' ? 'verilog' : 'vhdl', text: '', module: null, errors: [`${path}: ${message}`], diagnostics: [{ file: path, line: 1, col: 1, severity: 'error', message }], sequential: false, notLoaded: true };
  }
  const r = cToHdl(String(text ?? ''), { file: path, lang: lang === 'verilog' ? 'verilog' : 'vhdl', clock, family, mults, luts, room, ...(hls || {}) });
  const diagnostics = r.diagnostics.filter((d) => d.severity === 'error').map((d) => ({ ...d, file: d.file || path }));
  const errors = diagnostics.map((d) => `${path}: line ${d.line}: ${d.message}`);
  return { path, lang: lang === 'verilog' ? 'verilog' : 'vhdl', text: r.ok ? r.hdl : '', module: r.top, errors, diagnostics, sequential: !!r.sequential };
}

// a drawing's HDL: its generator's; a SystemVerilog drawing's (its model's verilogStandard: 'sv', #8034's phase 4) that
// Verilog in SystemVerilog (core/sv-writer.js). language: its file's language, 'vhdl', 'verilog' or 'systemverilog'
// (drawnHdlPath's)
function drawnHdl(path, m, modules) {
  const r = generatedHdl(path, m, modules);
  const sv = r.lang === 'verilog' && isSvModel(m);
  if (sv && r.text) r.text = verilogToSystemVerilog(r.text);
  r.language = sv ? 'systemverilog' : r.lang;
  return r;
}

function generatedHdl(path, m, modules) {
  const kind = VIEW_RE.exec(path)[1].toLowerCase();
  const lang = m.lang === 'verilog' ? 'verilog' : 'vhdl';
  const out = (code, errors = []) => {
    const module = /^\s*(?:entity|module)\s+([A-Za-z_][\w$]*)/m.exec(String(code).replace(/^(?:--|\/\/) silinx-symbol[\s\S]*?\n(?=\s*(?:--|\/\/) Generated)/, ''))?.[1] || m.name || null;
    return { path, lang, text: code, module, errors };
  };
  try {
    if (kind === 'sch') {
      const g = generateHdl(m, { lang, modules });
      const top = g.filename.replace(/\.(vhd|v)$/, '');
      return { path, lang, text: g.code, module: top, errors: g.diagnostics.filter(d => d.severity === 'error').map(d => `${path}: ${d.message}`) };
    }
    if (kind === 'asm') {
      const errs = (validateAsm(m) || []).filter(x => x.severity === 'error').map(x => `${path}: ${x.message}`);
      if (errs.length) return { path, lang, text: '', module: m.name || null, errors: errs };
      return out(generateAsm(m, lang).code);
    }
    if (kind === 'fsm') {
      const f = normalizeFsm(m);
      const errs = fsmErrors(f).map(x => `${path}: ${x.message}`);
      if (errs.length) return { path, lang, text: '', module: f.name || null, errors: errs };
      return out(generateFsm({ ...f, lang }, lang, { source: path.split('/').pop() }).code);
    }
    if (kind === 'pn') {
      const n = normalizePetri(m);
      const errs = petriErrors(n).map(x => `${path}: ${x.message}`);
      if (errs.length) return { path, lang, text: '', module: n.name || null, errors: errs };
      return out(generatePetri(n, lang, { source: path.split('/').pop() }).code);
    }
    if (kind === 'circ') {
      const n = normalizeCircuit(m);
      const errs = circuitErrors(n).map(x => `${path}: ${x.message}`);
      if (errs.length) return { path, lang, text: '', module: n.name || null, errors: errs };
      // (its module the circuit's, written after its ICs' entities)
      const g = generateCircuit(n, lang, { source: path.split('/').pop() });
      return { path, lang, text: g.code, module: g.module, errors: [] };
    }
    if (kind === 'regs') {
      // (a register map's slave, #5288)
      const r = normalizeRegmap(m);
      const errs = checkRegmap(r).filter(x => x.severity === 'error').map(x => `${path}: ${x.message}`);
      if (errs.length) return { path, lang, text: '', module: r.name || null, errors: errs };
      return { path, lang, text: generateRegmap(r, { lang }).code, module: r.name, errors: [] };
    }
    const t = normalizeTable(m);
    const errs = (validateTable(t) || []).filter(x => x.severity !== 'warning').map(x => `${path}: ${x.message}`);
    if (errs.length) return { path, lang, text: '', module: t.name || null, errors: errs };
    return out(generateTableHdl({ ...t, lang }, lang, { source: path.split('/').pop() }).code);
  } catch (e) {
    return { path, lang, text: '', module: m.name || null, errors: [`${path}: ${e.message}`], ...(e.notLoaded ? { notLoaded: true } : {}) };
  }
}

/** Why a drawing's HDL is not made, of viewHdl's or drawingInLanguage's result: its errors; or, `notLoaded`, what could not
 *  be loaded, no fault of the drawing's (#10009). */
export const whyNotMade = (r, path) => `${r.notLoaded ? 'its HDL cannot be made' : 'it has errors'}: ${r.errors.map(e => e.replace(`${path}: `, '')).join('; ')}`;

/**
 * The module a drawn source is synchronized with, among the modules of its HDL file
 * ([{ name, instances: [module name] }]): the one named as the drawing (its `name`), else the one no
 * other module of the file instances. The other modules of the file (a schematic's blocks: its MUX,
 * decoders, registers…, entities of their own, #175) are plain HDL modules, not the drawing (#207).
 */
export function drawnModule(mods, name) {
  const lc = s => String(s ?? '').toLowerCase();
  const named = mods.find(m => lc(m.name) === lc(name));
  if (named) return named.name;
  const used = new Set(mods.flatMap(m => (m.instances || []).map(lc)));
  const roots = mods.filter(m => !used.has(lc(m.name)));
  return roots.length === 1 ? roots[0].name : null;
}

/** The HDL file a drawn source gets (#207): next to it, named after its module; lang its HDL ('vhdl', 'verilog') or its
 *  language ('systemverilog': .sv, #8034). */
export function drawnHdlPath(path, module, lang) {
  const dir = String(path).includes('/') ? String(path).replace(/\/[^/]*$/, '') : 'src';
  return `${dir}/${module}.${lang === 'systemverilog' ? 'sv' : lang === 'verilog' ? 'v' : 'vhd'}`;
}

/** Whether the HDL `text` (of the file `file`: VHDL unless .v / .sv) defines the module `module` (core/hdl-defines.js). */
export function definesModule(text, module, file) {
  return definesUnit(text, module, /\.s?v$/i.test(String(file)) ? 'verilog' : 'vhdl');
}

/**
 * The free file name for a drawing's HDL when the one it gets (drawnHdlPath) holds something else
 * (#230): next to it, <module>_<kind>.vhd / .v (kind: sch, asm, fsm, tt or pn, as the drawing's
 * extension), then <module>_<kind>_2, _3… while that name is taken too. exists(path): on the disk.
 */
export function freeHdlPath(path, module, lang, exists) {
  const kind = (VIEW_RE.exec(String(path))?.[1] || 'sch').toLowerCase();
  for (let i = 1; ; i++) {
    const p = drawnHdlPath(path, `${module}_${kind}${i > 1 ? `_${i}` : ''}`, lang);
    if (!exists(p)) return p;
  }
}

/**
 * Why a drawn source (no errors, its module `module`) has no HDL file of its own (#230), or null when
 * it can have it (drawnHdlPath free and no HDL file of the project defines its module):
 * - { kind: 'same', path, module, target, file }: `file` defines its module already (the file of its
 *   name, or `definedIn`, another HDL file of the project): it may be replaced by the HDL generated
 *   from the drawing and linked, once the user says so (its contents are lost);
 * - { kind: 'other', path, module, target, file, free }: the file of its name holds something else:
 *   the drawing's HDL goes to the free name `free` (freeHdlPath).
 * exists(path): on the disk; read(path): the text of a file (null if unknown).
 */
export function drawnHdlClash({ path, module, lang, exists, read, definedIn = null }) {
  if (!module) return null;
  const target = drawnHdlPath(path, module, lang);
  if (definedIn) return { kind: 'same', path, module, target, file: definedIn };
  if (!exists(target)) return null;
  if (definesModule(read(target), module, target)) return { kind: 'same', path, module, target, file: target };
  return { kind: 'other', path, module, target, file: target, free: freeHdlPath(path, module, lang, exists) };
}

/** A drawing's language ('vhdl' | 'verilog'; model: its parsed document): its own, else that of its linked HDL file. */
export function modelLanguage(m) {
  return m.lang ? (m.lang === 'verilog' ? 'verilog' : 'vhdl') : m.generatedFile && /\.s?v$/i.test(m.generatedFile) ? 'verilog' : 'vhdl';
}

/**
 * A drawing (`path`, its JSON `text`) in the language `lang` (#220: its editor's HDL language; #1477: the
 * project's Preferred Language; an id, vhdl-93, vhdl-2008 or verilog, its VHDL standard too): { model, text: the drawing in that language, its link (generatedFile) renamed
 * .vhd <-> .v when it makes its HDL with no errors; from: its HDL file until now (null when it has none); target:
 * its HDL file in that language (null when it has none); hdl, module, errors: the HDL it makes in it }, or null
 * when it is in that language already (the drawing and its HDL file). modules: the project's modules (the
 * schematics' module symbols).
 */
export function drawingInLanguage(path, text, lang, { modules = {} } = {}) {
  const m = JSON.parse(text);
  const L = hdlOf(lang);
  // (a language id, #6801: VHDL-2008 kept in the model, its HDL VHDL-2008's, process(all); VHDL-93 not; 'vhdl' as it is;
  // SystemVerilog's too, #8034: its model's verilogStandard, its file .sv)
  const std = lang === 'vhdl-2008' ? '2008' : lang === 'vhdl-93' || L === 'verilog' ? null : m.vhdlStandard === '2008' ? '2008' : null;
  const sv = lang === 'systemverilog';
  const ext = L === 'verilog' ? (sv ? '.sv' : '.v') : '.vhd';
  const from = m.generatedFile || null;
  const was = modelLanguage(m);
  if (was === L && (m.vhdlStandard === '2008') === !!std && (L !== 'verilog' || isSvModel(m) === sv)
    && (!from || from.toLowerCase().endsWith(ext) || (L === 'vhdl' && /\.vhdl?$/i.test(from)))) return null;
  const model = { ...m, lang: L };
  if (std) model.vhdlStandard = std; else delete model.vhdlStandard;
  if (sv) model.verilogStandard = 'sv'; else delete model.verilogStandard;
  const r = drawnHdl(path, { ...model, generatedFile: undefined }, modules);
  const target = from && from.replace(/\.[^./]+$/, ext);
  if (from && !r.errors.length) model.generatedFile = target;
  return { model, text: JSON.stringify(model, null, /\.sch\.json$/i.test(path) ? 1 : 2), from, target, hdl: r.text, module: r.module, errors: r.errors, ...(r.notLoaded ? { notLoaded: true } : {}) };
}
