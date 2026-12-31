// Silinx design checks - the types of VHDL's expressions (#9697): core/vhdl-types.js run on the files of the elaborated
// design, one of designChecks' rules (core/lint.js), so in Check Syntax, the live check, the flows, the grader, the labs and
// the MCP server.
import { checkVhdlTypes } from './vhdl-types.js';
import { portLengthFindings } from './lint-port-lengths.js';
import { suppressed } from './lint.js';   // (used inside a function only: the two modules import each other)

/** The entity of one of Silinx's primitives, as VHDL, for the types of its ports (#10048): the library is long, so only those a
 *  design names are read. `parsed`: a compiled library's files; gives name => text, or null of what is none. */
export function primitiveEntities(parsed) {
  const texts = parsed.filter(p => p.lang === 'vhdl' && String(p.file).startsWith('<silinx>/')).map(p => p.text);
  return (name) => {
    if (/\W/.test(name)) return null;   // (an extended identifier)
    for (const t of texts) {
      const found = new RegExp(`^entity\\s+${name}\\s+is\\b[\\s\\S]*?^\\s*end\\b[^;]*;`, 'im').exec(t);
      if (found) return `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;\n${found[0]}`;
    }
    return null;
  };
}

const checked = new WeakMap();   // lib -> { key: its files' standards, findings, passes }

/** The findings on every VHDL file of a compiled library, and the passes that read them, made once: Check Syntax of a file elaborates
 *  each of its modules. `sources`: those compiled, the VHDL-2008 ones marked vhdl2008 (core/preferred-language.js withStandards). */
function checkedOf(lib, sources) {
  const std = new Map(sources.map(s => [s.path, s.vhdl2008 ? '2008' : '93']));
  // (not Silinx's own libraries, nor the VHDL Silinx HLS makes under its C file's name: nothing is said of either)
  const files = (lib.parsed || []).filter(p => p.lang === 'vhdl' && !String(p.file).startsWith('<') && !/\.(c|cpp|cc|cxx)$/i.test(p.file));
  const key = files.map(p => `${p.file} ${std.get(p.file)}`).join('\n'), had = checked.get(lib);
  if (had?.key === key) return had;
  const { findings, passes } = checkVhdlTypes(files.map(p => ({ path: p.file, text: p.text, standard: std.get(p.file) || '93' })), { primitive: primitiveEntities(lib.parsed || []) });
  // (a file whose standard is not said: only what is wrong in both)
  const made = { key, findings: findings.filter(f => !f.in2008 || std.has(f.file)), passes };
  checked.set(lib, made);
  return made;
}

/** The VHDL files of a design: its instances', their architectures' and the packages' these name, and those they name. */
function filesOf(lib, insts) {
  const files = new Set(), pkgs = new Map();   // a package's name -> the files of its declaration and its body
  const byFile = new Map((lib.parsed || []).map(p => [p.file, p]));
  for (const p of lib.parsed || []) if (p.lang === 'vhdl') for (const u of p.units || []) if (/^package/.test(u.kind)) pkgs.set(u.name.toLowerCase(), [...(pkgs.get(u.name.toLowerCase()) || []), p.file]);
  const visit = (start) => {
    const left = [start];
    while (left.length) {
      const f = left.pop();
      if (!f || files.has(f) || byFile.get(f)?.lang !== 'vhdl') continue;
      files.add(f);
      if (pkgs.size) for (const [, name] of byFile.get(f).text.matchAll(/([a-z]\w*)\s*\./gi)) left.push(...(pkgs.get(name.toLowerCase()) || []));
    }
  };
  for (const i of insts) { visit(i.mod?.file); visit(i.file); for (const p of i.procs || []) visit(p.file); }
  return files;
}

// (an attribute of an object that is no value of it: its length, its bounds)
const BOUNDS = new Set(['length', 'range', 'reverse_range', 'left', 'right', 'low', 'high', 'ascending']);
/** The output ports an expression reads, each its name as written, where it is. */
function outReads(e, scope, out = []) {
  if (!e || typeof e !== 'object') return out;
  if (Array.isArray(e)) { for (const x of e) outReads(x, scope, out); return out; }
  if (e.k === 'id') { const d = scope.lookup(e.n)[0]; if (d?.d === 'obj' && d.dir === 'out') out.push(e); return out; }
  if (e.k === 'attr' && BOUNDS.has(e.a)) return out;
  // (r.f is of r, f(p => q) of q: neither the field nor the parameter is a name of here)
  for (const [k, v] of Object.entries(e)) if (k !== 'f') outReads(v, scope, out);
  return out;
}
/** An output port connected to an instance's input, which reads it (#11584): refused in VHDL-93 as a reading by a statement
 *  is, legal in VHDL-2008. From the port maps as written: the elaborated design makes one signal of what a net joins (#4048). */
function outPortsRead(passes) {
  const found = new Map();
  for (const pass of passes) {
    if (pass.std !== '93') continue;
    for (const { s, scope, io, file } of pass.instances) s.ports.forEach((a, k) => {
      let f = a.f;
      while (f?.p) f = f.p;
      const port = f ? io?.ports.find(x => x.name === f.n) : io?.ports[k];
      if (port?.k !== 'obj' || !['in', 'inout'].includes(port.dir)) return;
      for (const e of outReads(a.e, scope)) {
        const key = `${file}:${e.line}:${e.n}`;
        if (!found.has(key)) found.set(key, { file, line: e.line, col: e.col, rule: 'mode-out', severity: 'error', message: `Object <${e.s}> of mode OUT can not be read.` });
      }
    });
  }
  return [...found.values()];
}

const CHECK = { 'mode-out': 'mode-out', 'mixed-logic': 'operator-brackets', 'declared-operator': 'declared-operator', 'other-overload': 'other-overload', 'choice-static': 'static-choice', 'choice-missing': 'case-choices', 'choice-range': 'aggregate-range', 'choice-select': 'literal-choice', 'choice-deferred': 'literal-choice', 'port-length': 'port-length', 'component-length': 'port-length' };
const checkOf = rule => CHECK[rule] || 'expression-type';
/** The rule's errors and warnings added (`add`: designChecks'), but on a line where another rule has said an error already:
 *  one mistake, one message. `insts`: the design's instances; `lint`: its warnings too; `taken(file, line)`. */
export function vhdlTypeRules(lib, insts, { add, lint, sources, taken }) {
  const { findings: all, passes } = checkedOf(lib, sources), lengths = [...portLengthFindings(insts, passes), ...outPortsRead(passes)];
  if (!all.length && !lengths.length) return;
  const files = filesOf(lib, insts);
  for (const f of [...all, ...lengths]) {
    if (!files.has(f.file) || (f.severity !== 'error' && !lint) || taken(f.file, f.line)) continue;
    add(checkOf(f.rule), f.severity, f.file, f.line, f.message, 'HDLCompiler', f.col);
  }
}

const NOT_THE_ONE = new Set(['declared-operator', 'other-overload']);
/** An elaborated design's error on a line that calls what Silinx does not, the design's own operator or another function of the name: said as
 *  that, not as what the one taken in its place makes of the line ("'x' is not declared", of a record's aggregate, #12077). In design.diags itself,
 *  which every caller shows. */
export function explainErrors(lib, design, sources) {
  const { diags } = design;
  if (lib?.errors?.some(d => d.severity === 'error') || !diags?.some(d => d.severity === 'error' && lib?.parsed?.some(p => p.file === d.file && p.lang === 'vhdl'))) return;
  const why = checkedOf(lib, sources).findings.filter(f => NOT_THE_ONE.has(f.rule) && !suppressed(textOf(lib, f.file), f.line, checkOf(f.rule)));
  const said = new Set();
  design.diags = diags.flatMap((d) => {
    const f = d.severity === 'error' && why.find(x => x.file === d.file && x.line === d.line);
    if (!f) return [d];
    if (said.has(f)) return [];
    said.add(f);
    return [{ ...d, col: f.col, message: f.message, check: checkOf(f.rule) }];
  });
}

const textOf = (lib, file) => lib.parsed.find(p => p.file === file)?.text;
const diagnostics = (lib, { sources, lint = false }, wanted, more = []) => [...checkedOf(lib, sources).findings, ...more].filter(f => wanted(f.file) && (f.severity === 'error' || lint) && !suppressed(textOf(lib, f.file), f.line, checkOf(f.rule)))
  .map(f => ({ file: f.file, line: f.line, col: f.col, severity: f.severity, message: f.message, tool: 'HDLCompiler', check: checkOf(f.rule), source: 'lint' }));

/** The findings on one file by itself, as diagnostics: a file of packages alone, no module of it elaborated. */
export const vhdlTypeDiags = (lib, path, { lint, sources }) => diagnostics(lib, { lint, sources }, f => f === path);

/** The errors on an elaborated design's files, as diagnostics, with none of the other design checks: a flow's front end
 *  (core/synth-front.js flowFrontEnd), whose sources do not say their standards: only what is wrong in both. */
export function vhdlTypeErrors(lib, design) {
  if (!design?.top || [...lib.errors, ...(design.diags || [])].some(d => d.severity === 'error')) return [];
  const insts = [], left = [design.top];
  while (left.length) { const i = left.pop(); insts.push(i); left.push(...(i.children || [])); }
  const files = filesOf(lib, insts);
  const found = diagnostics(lib, { sources: [] }, f => files.has(f), portLengthFindings(insts, checkedOf(lib, []).passes));
  return found.filter((d, k) => d.check !== 'port-length' || !found.some((x, j) => j < k && x.check !== 'port-length' && x.file === d.file && x.line === d.line));
}
