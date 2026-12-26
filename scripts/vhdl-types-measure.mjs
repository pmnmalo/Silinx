#!/usr/bin/env node
// The VHDL type pass (core/vhdl-types.js, #9697) measured on every VHDL there is here: what it finds, by rule and design,
// and its time. The design checks refuse what it finds (core/lint-vhdl-types.js): the VHDL Silinx writes must give nothing.
//
//   node scripts/vhdl-types-measure.mjs [--only examples,designs,…] [--json file] [--dir folder] [--times]
//
// The groups: examples (each example's VHDL, its drawings' and its C's in every VHDL), designs (test-designs/, the
// fixtures' files, the schematic corpus's references), corpus (the design corpus's VHDL, when fetched: nothing is
// downloaded), drawings (every drawing of the repository, its HDL made in VHDL), machines (the diagram corpus's state
// machines, every encoding and style, and as ASM charts), symbols (the palette's, their equivalent HDL and their
// compositions), circuits (each part of the circuits' library in a circuit of its own), hls (the HLS corpus's designs that
// are fetched, the C sources of the examples), translated (the Verilog of the examples and the design corpus translated to
// VHDL), snippets (the VHDL written in the tests: some of it wrong on purpose). --dir: a folder of .vhd files, each a
// design (what a run of the tests compiled, for one).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { primitiveEntities } from '../core/lint-vhdl-types.js';
import { primitiveSources } from '../core/unisim.js';
import { checkVhdlTypes } from '../core/vhdl-types.js';
import '../core/c-hdl-ready.js';   // (viewHdl of a C source)
import { viewHdl, isView, isCSource } from '../core/view-hdl.js';
import { loadCircuitHdl } from '../core/circuit-hdl-lazy.js';   // (#9987)
import { CACHE, sourceDir } from './fetch-design-corpus.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = f => fs.readFileSync(f, 'utf8');
const VHDL = /\.vhdl?$/i;
const walk = (dir, out = []) => {
  for (const e of fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }) : []) {
    if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out); else out.push(p);
  }
  return out;
};
const rel = p => path.relative(ROOT, p);
await loadCircuitHdl();   // (the circuits' HDL, drawn's)
const failed = [];
const attempt = (what, f) => { try { return f(); } catch (e) { failed.push(`${what}: ${String(e.message).split('\n')[0].slice(0, 120)}`); return null; } };

/** The HDL a drawing or a C source makes in VHDL, null when it makes none. */
function drawn(file, modules = {}) {
  let text = read(file);
  if (isView(file)) { const m = JSON.parse(text); delete m.generatedFile; m.lang = 'vhdl'; text = JSON.stringify(m); }
  const r = viewHdl(rel(file), text, { modules, lang: 'vhdl' });
  if (!r) return null;
  if (r.errors.length) throw new Error(r.errors[0]);
  return { path: `${rel(file)}.vhd`, text: r.text };
}

const translator = async () => (await import('../core/translate.js')).translateSource;
const manifestOf = f => JSON.parse(read(path.join(ROOT, 'test', f, 'manifest.json')));
const groups = {
  async examples() {
    const out = [];
    for (const name of fs.readdirSync(path.join(ROOT, 'examples')).sort()) {
      const files = walk(path.join(ROOT, 'examples', name));
      const own = files.filter(f => VHDL.test(f)).map(f => ({ path: rel(f), text: read(f) }));
      const made = files.filter(f => isView(f) && !/bench\.circ\.json$/.test(f)).map(f => attempt(rel(f), () => drawn(f))).filter(Boolean);
      const c = files.filter(f => isCSource(f) && /-(fpga|sim)$/.test(name)).map(f => attempt(rel(f), () => drawn(f))).filter(Boolean);
      const pj = JSON.parse(read(path.join(ROOT, 'examples', name, 'silinx.json')));
      if (own.length || made.length || c.length) out.push({ name, sources: [...own, ...c], standard: pj.vhdlStandard === '2008' ? '2008' : '93' });
      if (made.length) out.push({ name: `${name} (drawings)`, sources: [...made, ...own.filter(o => !made.some(m => unitsOf(m.text).some(u => unitsOf(o.text).includes(u))))] });
    }
    // (what the examples are in the other standard: an example made in the language its user chose)
    return out.flatMap(d => [d, { ...d, name: `${d.name} [${d.standard === '2008' ? '93' : '2008'}]`, standard: d.standard === '2008' ? '93' : '2008' }]);
  },
  async designs() {
    const by = new Map();
    for (const f of [...walk(path.join(ROOT, 'test-designs')), ...walk(path.join(ROOT, 'test')), ...walk(path.join(ROOT, 'exercises')), ...walk(path.join(ROOT, 'docs')), ...walk(path.join(ROOT, 'research')), ...walk(path.join(ROOT, 'packages'))].filter(f => VHDL.test(f))) {
      const dir = rel(f).replace(/\/(src|sim|tb)\/[^/]*$|\/[^/]*$/, '');
      if (!by.has(dir)) by.set(dir, []);
      by.get(dir).push({ path: rel(f), text: read(f) });
    }
    return [...by].map(([name, sources]) => ({ name, sources }));
  },
  async corpus() {
    const m = manifestOf('designs-corpus'), out = [];
    for (const d of m.designs) {
      const dir = sourceDir(m.sources[d.source]);
      const files = [...new Set([...d.files, ...(d.testbench?.files || [])])].filter(f => VHDL.test(f));
      const paths = files.map(f => (f.startsWith('local:') ? path.join(ROOT, 'test/designs-corpus', f.slice(6)) : path.join(dir, f)));
      if (!files.length || !paths.every(p => fs.existsSync(p))) continue;
      out.push({ name: d.name, sources: paths.map((p, k) => ({ path: files[k], text: read(p) })) });
    }
    return out;
  },
  async drawings() {
    return walk(ROOT).filter(f => isView(f) && !/bench\.circ\.json$/.test(f)).map(f => attempt(rel(f), () => drawn(f))).filter(Boolean).map(s => ({ name: s.path, sources: [s] }));
  },
  async machines() {
    const { fromKiss2 } = await import('../core/kiss2.js');
    const { generateFsm, fsmToAsm, FSM_ENCODINGS, FSM_STYLES } = await import('../core/fsm.js');
    const { generate } = await import('../core/asm.js');
    const dir = path.join(ROOT, 'test/diagram-corpus/fsm'), out = [];
    for (const f of fs.readdirSync(dir).filter(x => x.endsWith('.kiss2'))) {
      const r = fromKiss2(read(path.join(dir, f)), f.replace('.kiss2', '')), m = r.model || r.fsm || r;
      for (const encoding of FSM_ENCODINGS.map(x => x.id || x)) for (const style of FSM_STYLES.map(x => x.id || x)) {
        const g = attempt(`${f} ${encoding} ${style}`, () => generateFsm({ ...m, encoding, style, lang: 'vhdl' }, 'vhdl', {}));
        if (g) out.push({ name: `${f} ${encoding} ${style}`, sources: [{ path: `${f}.vhd`, text: g.code }] });
      }
      const a = attempt(`${f} as a chart`, () => { const x = fsmToAsm(m); return generate(x.model || x.asm || x, 'vhdl'); });
      if (a) out.push({ name: `${f} as an ASM chart`, sources: [{ path: `${f}.asm.vhd`, text: a.code }] });
    }
    return out;
  },
  async symbols() {
    const { docKeys, symbolHdl } = await import('../core/symdocs.js');
    const { composition, compositionHdl, hasComposition } = await import('../core/symlib.js');
    const out = [];
    for (const k of docKeys()) {
      const { type, params } = k, name = `${type} ${JSON.stringify(params || {})}`;
      out.push({ name, sources: [{ path: `${type}.vhd`, text: symbolHdl(type, params).vhdl }] });
      const c = hasComposition(type) && attempt(name, () => composition(type, params));
      if (c) out.push({ name: `${name}, its composition`, sources: [{ path: `${type}.vhd`, text: compositionHdl(c, 'vhdl').code }] });
    }
    return out;
  },
  async circuits() {
    const { PARTS } = await import('../core/circuit-parts.js');
    const { generateCircuit } = await import('../core/circuit-hdl.js');
    const { msiBench } = await import('../test/circuit-helpers.mjs');
    const out = [];
    for (const type of Object.keys(PARTS).filter(t => PARTS[t].kind === 'ic')) {
      const g = attempt(`part ${type}`, () => generateCircuit(msiBench(type), 'vhdl'));
      if (g) out.push({ name: `part ${type}`, sources: [{ path: `${type}.vhd`, text: g.code }] });
    }
    return out;
  },
  async hls() {
    const { cToHdl } = await import('../core/c-hdl.js');
    const { optionsOf } = await import('../test/hls-corpus/lib.mjs');
    const m = manifestOf('hls-corpus'), out = [];
    for (const d of m.designs) {
      const dir = sourceDir(m.sources[d.source]);
      const files = [...d.files, ...d.tb, ...d.headers, ...(d.blackbox ? [...d.blackbox.descriptions, ...d.blackbox.files] : [])];
      if (!files.every(f => fs.existsSync(path.join(dir, f)))) continue;
      const { unit, opts } = optionsOf(d, Object.fromEntries(files.map(f => [f, read(path.join(dir, f))])));
      const r = attempt(d.name, () => cToHdl(unit, { ...opts, lang: 'vhdl' }));
      if (r?.ok) out.push({ name: d.name, sources: [{ path: `${d.name}.vhd`, text: r.hdl }] });
    }
    return out;
  },
  async translated() {
    const translateSource = await translator(), out = [];
    const add = (name, files) => {
      const sources = files.map(f => ({ path: rel(f), text: read(f), lang: 'verilog' }));
      for (const s of sources) {
        const r = attempt(`${name} ${s.path}`, () => translateSource(s.text, { path: s.path, to: 'vhdl', sources }));
        const text = r && (r.text || r.code);
        if (text && !r.errors?.length) out.push({ name: `${name}: ${path.basename(s.path)}`, sources: [{ path: `${s.path}.vhd`, text }] });
      }
    };
    for (const name of fs.readdirSync(path.join(ROOT, 'examples'))) { const v = walk(path.join(ROOT, 'examples', name)).filter(f => /\.v$/i.test(f)); if (v.length) add(name, v); }
    add('test-designs', walk(path.join(ROOT, 'test-designs')).filter(f => /\.v$/i.test(f)));
    const m = manifestOf('designs-corpus');
    for (const d of m.designs) {
      const files = d.files.filter(f => /\.v$/i.test(f) && !f.startsWith('local:')).map(f => path.join(sourceDir(m.sources[d.source]), f));
      if (files.length && files.every(f => fs.existsSync(f)) && files.reduce((n, f) => n + fs.statSync(f).size, 0) < 400000) add(d.name, files);
    }
    return out;
  },
  async snippets() {
    // (a template literal that holds a whole design unit; one with ${…} in it is not one yet)
    const out = [];
    for (const f of [...walk(path.join(ROOT, 'test')), ...walk(path.join(ROOT, 'core'))].filter(x => /\.m?js$/.test(x))) {
      for (const [k, m] of [...read(f).matchAll(/`((?:[^`\\]|\\.)*)`/g)].entries()) {
        if (!/\b(entity|package)\s+\w+\s+is\b[\s\S]*\bend\b/i.test(m[1]) || m[1].includes('${')) continue;
        out.push({ name: `${rel(f)} #${k}`, sources: [{ path: rel(f), text: m[1].replace(/\\([\\`$])/g, '$1') }] });
      }
    }
    return out;
  },
};
const unitsOf = text => [...text.matchAll(/^\s*entity\s+(\w+)\s+is/gim)].map(m => m[1].toLowerCase());

const a = process.argv.slice(2);
const option = n => (a.includes(n) ? a[a.indexOf(n) + 1] : null);
const only = option('--only')?.split(',') || (option('--dir') ? [] : Object.keys(groups));
if (option('--dir')) {
  const dir = path.resolve(option('--dir'));
  groups.folder = async () => walk(dir).filter(f => VHDL.test(f)).map(f => ({ name: path.relative(dir, f), sources: [{ path: path.relative(dir, f), text: read(f) }] }));
  only.push('folder');
}

const findings = [], times = [];
for (const g of only) {
  if (!groups[g]) { console.error(`no group '${g}': ${Object.keys(groups).join(', ')}`); process.exit(2); }
  const designs = await groups[g]();
  const n = { designs: designs.length, lines: 0, values: 0, unknown: 0, unread: 0, found: 0, ms: 0 };
  for (const d of designs) {
    const t0 = performance.now();
    const r = checkVhdlTypes(d.sources, { standard: d.standard || '93', primitive: primitiveEntities(primitiveSources(d.sources.map(s => ({ ...s, lang: 'vhdl' }))).map(s => ({ ...s, file: s.path }))) });
    const ms = performance.now() - t0, lines = d.sources.reduce((k, s) => k + s.text.split('\n').length, 0);
    n.ms += ms; n.lines += lines; n.values += r.count.values; n.unknown += r.count.unknown; n.unread += r.unread.length; n.found += r.findings.length;
    times.push({ name: `${g}: ${d.name}`, ms, lines });
    for (const u of r.unread) failed.push(`${g} ${d.name}: ${u.file} not read: ${u.why}`);
    for (const x of r.findings) findings.push({ group: g, design: d.name, ...x, source: d.sources.find(s => s.path === x.file)?.text.split('\n')[x.line - 1]?.trim() });
  }
  console.log(`${g.padEnd(11)} ${n.designs} designs, ${n.lines} lines, ${n.values} expressions (${n.unknown} of a type not known), ${n.unread} files not read, ${n.found} findings, ${Math.round(n.ms)} ms`);
}
const byRule = Map.groupBy(findings, x => x.rule + (x.in2008 ? ' (VHDL-93 only)' : ''));
for (const [rule, xs] of [...byRule].sort((x, y) => y[1].length - x[1].length)) console.log(`  ${rule}, ${xs[0].severity}: ${xs.length} in ${new Set(xs.map(x => x.design)).size} designs`);
if (a.includes('--times')) for (const t of times.sort((x, y) => y.ms - x.ms).slice(0, 12)) console.log(`  ${Math.round(t.ms)} ms, ${t.lines} lines: ${t.name}`);
if (option('--json')) fs.writeFileSync(option('--json'), `${JSON.stringify({ findings, failed }, null, 1)}\n`);
else for (const x of findings) console.log(`${x.design}:${x.line}:${x.col} [${x.rule}] ${x.message}\n    ${x.source}`);
if (failed.length) console.log(`${failed.length} not measured (--json lists them): ${failed.slice(0, 5).join('; ')}`);
if (!fs.existsSync(CACHE)) console.log('The design corpus is not fetched here: its groups are empty.');
