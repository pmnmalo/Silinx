// The examples' post-synthesis netlists simulated with a family's primitives' models (#2299: the ECP5's, Gowin's,
// GateMate's, Nexus's), shared by each family's files: test/<family>-netlist.test.js and, micro80's the longest,
// test/<family>-netlist-micro80.test.js (#6991: each file within a test file's 15 minutes).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { primitiveSources } from '../core/unisim.js';
import { flowFrontEnd } from '../core/synth-front.js';
import { dutGenerics } from '../core/sim-model.js';
import { Simulator } from '../core/simulator.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { example } from './examples-lib.mjs';

// a test bench's run: its log (warnings and errors marked: an assert … severity error's text says no ERROR, #4363), until it says it finished or failed
export function run(sources, top, until = 1e11) {
  const lib = compile([...primitiveSources(sources), ...sources]);
  const d = elaborate(lib, top);
  assert.deepEqual([...lib.errors, ...d.diags].map((x) => `${x.file}:${x.line} ${x.message}`), [], top);
  const s = new Simulator(d);
  for (const sig of d.signals) sig.wave = null;
  for (let t = until / 100; t <= until; t += until / 100) { const st = s.run(t); if (st.finished || s.log.some((e) => /Simulation finished OK|ERROR/.test(e.text))) break; }
  // (a test bench's assertion of severity error, its text without the word: ERROR)
  return s.log.map((e) => `${e.kind === 'warning' ? 'WARNING: ' : e.kind === 'error' ? 'ERROR: ' : ''}${e.text}`);
}

/** The tests of a family's netlists: name (ECP5, Gowin, GateMate), backend (its synth), id (the netlist's file and its
 *  primitives' library, <silinx>/<id>.vhd), names (the examples), cells (the cells their netlists are made of: all of
 *  them, or with some, at least those), same (another family's backend, whose netlist is the same text: simulated once). */
export function netlistTests({ name: family, backend, id, names, cells, some = false, same = null }) {
  const cellsSeen = new Set();
  for (const name of names) {
    test(`example ${name}: its test bench passes on its ${family} post-synthesis netlist as on its RTL, no warning`, { timeout: 900000 }, async () => {
      const ex = example(name), top = ex.project.top;
      const design = ex.design.map(({ path, lang, text }) => ({ path, lang, text }));
      const sim = ex.sim.map(({ path, lang, text }) => ({ path, lang, text }));
      const rtl = run([...design, ...sim], ex.project.simTop);
      assert.ok(rtl.includes('Simulation finished OK'), `${name} RTL: ${rtl.slice(-3).join(' | ')}`);
      // (synthesized with the test bench's generics, declared in the netlist: the test bench's generic map fits it)
      const all = [...design, ...sim];
      const g = dutGenerics(elaborate(compile([...primitiveSources(all), ...all]), ex.project.simTop), top);
      const fe = flowFrontEnd(design, top, { generics: g.generics });
      assert.deepEqual(fe.errors, [], name);
      const r = await backend.synth(fe.input(), { run: yosysNode });
      for (const c of Object.keys(r.cells)) cellsSeen.add(c);
      if (same) {
        const o = await same.synth(fe.input(), { run: yosysNode });
        assert.equal(o.files[`${o.top}_yosys.v`], r.files[`${r.top}_yosys.v`], `${name}: ${same.id}'s netlist`);
      }
      const gens = Object.entries(g.generics);
      const net = r.files[`${r.top}_yosys.v`].replace(/^(module [^;]*;\n)/m, `$1${gens.map(([k, v]) => `  parameter ${k} = ${v};\n`).join('')}`);
      const netlist = { path: `${top}_${id}.v`, lang: 'verilog', text: net };
      assert.deepEqual(primitiveSources([netlist]).map((s) => s.path), [`<silinx>/${id}.vhd`], name);
      const log = run([netlist, ...sim], ex.project.simTop);
      assert.ok(log.includes('Simulation finished OK'), `${name} netlist: ${log.slice(-3).join(' | ')}`);
      assert.deepEqual(log.filter((l) => /ERROR|WARNING/.test(l)), [], name);
    });
  }

  test(`the examples' netlists: the ${family} cells they are made of, each simulated above`, () => {
    if (some) for (const c of cells) assert.ok(cellsSeen.has(c), c);
    else assert.deepEqual([...cellsSeen].sort(), cells);
  });
}
