// The designs that Silinx's simulator and the others are compared on (#11114): { id, lang: 'verilog' | 'vhdl' | 'mixed', std, sources: [{ path,
// text, lang, header? }] } with a bench ({ top, until (ps), generics }) or what to drive ({ top, clock, reset, resetActive, generics, fixed }),
// drawn from the repository: the examples' benches, the HDL of their drawings and C sources, the design corpus, and the language tests' designs.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import '../core/c-hdl-ready.js';
import { viewHdl } from '../core/view-hdl.js';
import { elaborate, compile } from '../core/compile.js';
import { sourceDir } from './fetch-design-corpus.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), at = (...p) => path.join(ROOT, ...p);
const langOf = f => (/\.vhdl?$/i.test(f) ? 'vhdl' : 'verilog'), isHdl = f => /\.(v|sv|vh|svh|vhdl?)$/i.test(f);
const read = (file, as) => ({ path: as, text: fs.readFileSync(file, 'utf8'), lang: langOf(as) });
const langs = sources => { const l = new Set(sources.filter(s => !s.header).map(s => s.lang)); return l.size > 1 ? 'mixed' : [...l][0]; };
const ps = s => { const [, n, u] = /^([\d.]+)\s*(ns|us|ms)$/.exec(s); return Math.round(+n * { ns: 1e3, us: 1e6, ms: 1e9 }[u]); };

/** A drawing's text with its own language set to lang; a C source's as it is. */
const inLanguage = (f, text, lang) => (/\.json$/.test(f) ? JSON.stringify({ ...JSON.parse(text), lang }) : text);
const whole = d => { try { return !elaborate(compile(d.sources), d.drive.top).diags.some(e => e.severity === 'error'); } catch { return false; } };
/** The examples' benches, and the HDL made of each drawing and C source of theirs in the two languages, driven alone. */
export function exampleDesigns() {
  const out = [];
  for (const name of fs.readdirSync(at('examples')).sort()) {
    const file = at('examples', name, 'silinx.json');
    if (!fs.existsSync(file)) continue;
    const p = JSON.parse(fs.readFileSync(file, 'utf8')), files = (p.files ?? []).map(f => f.path), hdl = files.filter(f => isHdl(f)).map(f => read(at('examples', name, f), f)).filter(s => !/uvm_macros/.test(s.text));   // (UVM's library is not in the check)
    const src = at('examples', name, 'src'), drawn = (fs.existsSync(src) ? fs.readdirSync(src) : []).filter(f => /\.(json|c|cpp)$/.test(f)).map(f => `src/${f}`), made = {};
    for (const f of drawn) for (const lang of p.preferredLanguage === 'verilog' ? ['verilog', 'vhdl'] : ['vhdl', 'verilog']) {
      const v = (() => { try { return viewHdl(f, inLanguage(f, fs.readFileSync(at('examples', name, f), 'utf8'), lang), { lang, linked: () => false }); } catch { return null; } })();
      if (!v?.text || v.errors?.length) continue;
      const source = { path: `${f}.${lang === 'vhdl' ? 'vhd' : 'v'}`, text: v.text, lang };
      made[f] ??= source;
      const ports = (() => { try { return elaborate(compile([source]), v.module).top?.ports.map(x => x.name) ?? []; } catch { return []; } })();
      const named = re => ports.find(x => re.test(x));
      if (ports.length) out.push({ id: `made:${name}/${f} ${lang}`, lang, std: p.vhdlStandard === '2008' ? '08' : '93', sources: [source], drive: { top: v.module, clock: named(/^(ap_)?clk$/i), reset: named(/^(ap_)?(rst|reset)$/i) } });
    }
    // (a C source's module, which the project holds as no file; a drawing's file is among the project's)
    // (a schematic's blocks: the project's other modules)
    for (const d of out) if (d.id.startsWith(`made:${name}/`) && /\.sch\.json /.test(d.id)) d.sources = [...out.filter(x => x !== d && x.id.startsWith(`made:${name}/`) && x.lang === d.lang).map(x => x.sources.at(-1)), ...d.sources];
    // (not one whose blocks are a circuit's or of the other language)
    for (let k = out.length - 1; k >= 0 && out[k].id.startsWith(`made:${name}/`); k--) if (!whole(out[k])) out.splice(k, 1);
    const sources = [...Object.entries(made).filter(([f]) => /\.(c|cpp)$/.test(f) && !hdl.some(h => h.path.startsWith(f.replace(/\.\w+$/, '.')))).map(([, s]) => s), ...hdl];
    if (p.simTop && hdl.length) out.push({ id: `example:${name}`, lang: langs(sources), std: p.vhdlStandard === '2008' ? '08' : '93', sources, bench: { top: p.simTop, until: 5e9 } });
  }
  return out;
}

/** The design corpus (test/designs-corpus/manifest.json, its sources fetched first): each one's bench, and each design driven alone. */
export function corpusDesigns() {
  const man = JSON.parse(fs.readFileSync(at('test/designs-corpus/manifest.json'), 'utf8')), out = [];
  const one = (d, f) => (f.startsWith('local:') ? read(at('test/designs-corpus', f.slice(6)), path.basename(f)) : read(path.join(sourceDir(man.sources[d.source]), f), f));
  for (const d of man.designs) {
    const sources = d.files.map(f => one(d, f)), tb = d.testbench, std = d.name === 'neorv32' ? '08' : '93';
    if (tb) { const all = [...sources, ...tb.files.map(f => one(d, f))]; out.push({ id: `corpus-bench:${d.name}`, lang: langs(all), std, sources: all, bench: { top: tb.top, until: ps(tb.until ?? '1 ms'), generics: tb.generics } }); }
    const low = d.resetActive === 'low' || (!d.resetActive && /_n$|_l$|^n?resetn$/i.test(d.reset ?? ''));
    // (few cycles of the largest: Silinx's event-driven simulator takes 2 s a cycle of epfl-log2)
    const cycles = /^epfl-(log2|multiplier|voter|sin)$/.test(d.name) ? 10 : /^epfl/.test(d.name) ? 100 : 500;
    out.push({ id: `corpus:${d.name}`, lang: langs(sources), std, sources, cycles, drive: { top: d.top, clock: d.clock, reset: d.reset, resetActive: low ? 'low' : 'high', generics: d.generics, bits: langs(sources) === 'vhdl' && sources.some(s => /\bin\s+bit\b/i.test(s.text)) } });
  }
  return out;
}

/** What the tests of `files` simulate (sim-check-capture.mjs), each design once: named by its test and its text, `lang:vhdl-arrays#1a2b3c4d`. */
export function testDesigns(files) {
  const out = new Map(), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sim-check-'));
  try {
    for (const f of files) {
      const to = path.join(dir, `${f}.jsonl`);
      fs.writeFileSync(to, '');
      spawnSync(process.execPath, ['--import', './scripts/sim-check-capture.mjs', at('test', f)], { cwd: ROOT, stdio: 'ignore', timeout: 900_000, env: { ...process.env, SIM_CHECK_CAPTURE: to } });
      for (const l of fs.readFileSync(to, 'utf8').split('\n').filter(Boolean)) addDesign(out, f, JSON.parse(l));
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  return [...out.values()];
}
/** A captured design added to out: not one that Silinx refuses (its test says so), with plusargs or of UVM (its library is not kept). */
export function addDesign(out, file, c) {
  if (c.errors || c.plusargs || !c.top || c.sources.some(s => s.incdir)) return;
  const sources = c.sources.map(s => ({ path: s.path, text: s.text, lang: s.lang ?? langOf(s.path), ...(!isHdl(s.path) && { header: true }) }));
  const id = `lang:${file.replace(/^lang-|\.test\.js$/g, '')}#${createHash('sha1').update(JSON.stringify([sources.map(s => s.text), c.top, c.generics])).digest('hex').slice(0, 8)}`;
  const until = c.until ?? 1e9, was = out.get(id);
  if (was) { was.bench.until = Math.max(was.bench.until, until); return; }
  out.set(id, { id, lang: langs(sources), std: '08', sources, bench: { top: c.top, until, generics: c.generics } });
}
export const testFiles = () => fs.readdirSync(at('test')).filter(f => /^lang-.*\.test\.js$/.test(f) && !/uvm/.test(f)).sort();
