// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Convert to Schematic's tests' helpers (#225, test/hdl-to-sch.test.js): the layout, a conversion's files applied, the
// waveforms and messages of the sources, and every module of the examples converted (#7158: in two files).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { compile, elaborate, simulate } from '../core/compile.js';
import { primitiveSources } from '../core/unisim.js';
import * as V from '../core/values.js';
import { convertModuleToSchematic } from '../core/hdl-to-sch.js';
import { normalizeDoc, netlist, modulesFromLibrary } from '../core/schdoc.js';
import { example, runTestbench } from './examples-lib.mjs';

const ELK = (await import('elkjs/lib/elk.bundled.js')).default;
export const elk = new ELK();
export const layout = g => elk.layout(g);

export const srcList = files => Object.entries(files).map(([path, text]) => ({ path, text, role: path.startsWith('sim/') ? 'sim' : 'design' }));
// the sources with a conversion's files written (null: removed)
export function applied(sources, r) {
  const out = [];
  for (const s of sources) if (!(s.path in r.writes)) out.push(s); else if (r.writes[s.path] != null) out.push({ ...s, text: r.writes[s.path] });
  for (const [p, role] of Object.entries(r.newFiles)) out.push({ path: p, text: r.writes[p], role });
  return out;
}
// the waveforms of the testbench's signals (deltas collapsed)
export function waves(sources, top, until) {
  const r = simulate(sources, top, { until });
  assert.deepEqual(r.errors.map(e => `${e.file}:${e.line} ${e.message}`), []);
  const out = {};
  const inst = r.design.top;
  for (const s of [...inst.signals, ...inst.ports.map(p => p.sig)]) {
    if (!s.wave) continue;
    const pts = [];
    for (let i = 0; i < s.wave.t.length; i++) {
      const t = s.wave.t[i], v = V.toBin(s.wave.v[i]);
      if (pts.length && pts[pts.length - 1][0] === t) pts[pts.length - 1][1] = v; else pts.push([t, v]);
    }
    out[s.name] = pts.filter((p, i) => i === 0 || p[1] !== pts[i - 1][1]).map(([t, v]) => `${t}:${v}`).join(' ');
  }
  return { waves: out, log: r.sim.log.map(l => `${l.kind}:${l.text}`) };
}
export const kinds = doc => doc.symbols.reduce((a, s) => ({ ...a, [s.type]: (a[s.type] || 0) + 1 }), {});
// every compile / elaboration message of a module
export const messages = (sources, module) => {
  const lib = compile(sources);
  const d = elaborate(lib, module);
  return [...lib.errors, ...d.diags].map(e => `${e.severity}: ${e.message}`).sort();
};

// ------------------------------------------------------------------ every module of every example
/** Every module of these examples converted, its testbench passing the same (test/hdl-to-sch.test.js's; micro80's in
 *  test/hdl-to-sch-micro80.test.js, #7158: each file within a test file's 15 minutes). */
export function exampleConversionTests(names) {
  for (const name of names) {
    test(`every module of the example ${name} (its testbench too) converts to a schematic that behaves the same`, async () => {
      const ex = example(name);
      const base = await runTestbench(name);
      assert.ok(base.passed, `${name}: the testbench passes as it is`);
      const all = [...primitiveSources(ex.sources), ...ex.sources];
      const w0 = waves(all, ex.project.simTop, base.now);
      const lib = compile(ex.sources);
      const files = new Map(ex.sources.map(s => [s.path, s]));
      // (a digital circuit's HDL is the circuit's, its modules no schematic's: lock's sync, #3901, #5111)
      const circuits = new Set(fs.readdirSync(`${ex.dir}/src`).filter(f => f.endsWith('.circ.json')).map(f => JSON.parse(fs.readFileSync(`${ex.dir}/src/${f}`, 'utf8')).generatedFile));
      // (nor a schematic's HDL holding its blocks, their own entities marked silinx-symbol, #175: its drawing there
      // already, lock's sync and sync_fd, #8042)
      const blocks = modulesFromLibrary(lib, { sources: Object.fromEntries(ex.sources.map(s => [s.path, s.text])) });
      const withBlocks = new Set(Object.values(blocks).filter(b => b.block).map(b => b.file));
      const mods = [...lib.modules.values()].filter(m => files.has(m.archFile || m.file) && !circuits.has(m.archFile || m.file) && !withBlocks.has(m.archFile || m.file));
      assert.ok(mods.length >= 2);
      for (const m of mods) {
        const file = m.archFile || m.file;
        const r = await convertModuleToSchematic({ sources: ex.sources, module: m.name, layout });
        // (one module a file in the examples: the file becomes the schematic's HDL)
        assert.equal(r.moved, false, m.name);
        assert.equal(r.hdlPath, file);
        assert.deepEqual(Object.keys(r.writes), [file]);
        assert.equal(r.schPath, file.replace(/[^/]*$/, `${m.name}.sch.json`));
        assert.equal(r.doc.generatedFile, file);
        assert.deepEqual(r.warnings, [], `${name}/${m.name}: no warning`);
        assert.match(r.writes[file], new RegExp(`Generated by Silinx from ${m.name}\\.sch\\.json`, 'i'));
        // the schematic is a sound drawing: no error in it
        const modules = modulesFromLibrary(lib, { sources: Object.fromEntries(ex.sources.map(s => [s.path, s.text])) });
        assert.deepEqual(netlist(normalizeDoc(r.doc), { modules }).diagnostics.filter(d => d.severity === 'error'), [], m.name);
        // the same compile / elaboration messages, the same testbench log, the same waveforms
        const after = applied(ex.sources, r);
        assert.deepEqual(messages(after, ex.project.simTop), messages(ex.sources, ex.project.simTop), m.name);
        const tb = await runTestbench(name, { edit: r.writes });
        assert.ok(tb.passed, `${name}/${m.name}: ${tb.log.join(' | ')}`);
        assert.deepEqual(tb.log, base.log, m.name);
        assert.deepEqual(tb.warnings, base.warnings, m.name);
        const w1 = waves([...primitiveSources(after), ...after], ex.project.simTop, base.now);
        for (const [sig, w] of Object.entries(w0.waves)) assert.equal(w1.waves[sig], w, `${name}/${m.name}: waveform of ${sig}`);
        assert.deepEqual(w1.log, w0.log);
      }
    });
  }
}
