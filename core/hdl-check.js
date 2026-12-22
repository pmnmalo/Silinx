// The check of an HDL file (#4773): its project's sources compiled with the file's text as the editor has it, each
// of its modules elaborated, their design checks (core/lint.js) and the modules named with a reserved word: the
// diagnostics Check Syntax lists. Run in a Web Worker as one types (web/js/hdl-check-worker.js, its parses kept
// there from one check to the next: core/compile.js), and in the page (web/js/processes.js hdlDiagnostics).
import { compile, elaborate } from './compile.js';
import { reservedModuleDiags } from './reserved.js';
import { designChecks } from './lint.js';

/** An elaborated design's size, as its lines say it (#5222: one of each singular): "4 signals, 1 process". */
export const designSize = (design) => {
  const n = (k, w) => `${k} ${w}${k === 1 ? '' : (w === 'process' ? 'es' : 's')}`;
  return `${n(design.signals.length, 'signal')}, ${n(design.procs.length, 'process')}`;
};

/** A Verilog file's (.v) SystemVerilog constructs (#8034): a warning at the first of each, its file to be renamed .sv
 *  (the parser reads them, Yosys's read_verilog -sv too, but ISE, Vivado and other tools read a .v as Verilog-2001). */
function svInVerilog(path, parsed) {
  if (!/\.v$/i.test(path) || !parsed?.sv) return [];
  return parsed.sv.map(({ what, line }) => ({ severity: 'warning', file: path, line, col: 1, tool: 'Silinx',
    message: `SystemVerilog construct '${what}' in a Verilog file: rename it .sv` }));
}

/** The Verilog files' SystemVerilog of a compiled library (#8034): Check Syntax's of a project (its sources'). */
export const svInVerilogFiles = (lib) => (lib?.parsed || []).flatMap(p => svInVerilog(p.file, p));

/** path: the file checked; sources: the project's [{ path, text, lang, role }] in view (the primitives' models with
 *  them, the file's text as checked); lint: the design checks' warnings too; clean: its modules elaborated only when
 *  it reads without an error (a check as one types: no elaboration of a half-typed file); keep: the parses kept from
 *  one check to the next (the worker's: core/compile.js).
 *  -> { diags: the diagnostics (as found, duplicates too), info: the elaboration's lines (Check Syntax's log) } */
export function hdlCheck({ path, sources, lint = true, clean = false, keep = false }) {
  const lib = compile(sources, { keep });
  const parsed = lib.parsed.find(p => p.file === path);
  const units = (parsed?.units || []).filter(u => u.kind === 'module');
  // (+ its modules named with a reserved word, #679; + a Verilog file's SystemVerilog, #8034)
  const diags = [...lib.errors, ...reservedModuleDiags(units.map(u => ({ name: u.name, file: path, line: u.loc?.line }))), ...svInVerilog(path, parsed)];
  const info = [];
  if (clean && lib.errors.some(d => d.file === path && d.severity === 'error')) return { diags, info };
  for (const u of units) {
    let design;
    try { design = elaborate(lib, u.name); } catch (e) { diags.push({ file: path, line: u.loc?.line || 1, col: 1, severity: 'error', message: e.message }); continue; }
    let checks = [];
    try { checks = designChecks(lib, design, { lint, sources }); } catch { /* none */ }
    diags.push(...design.diags, ...checks);
    if (design.top) info.push(`Elaborating module <${u.name}>: ${designSize(design)}.`);
  }
  return { diags, info };
}
