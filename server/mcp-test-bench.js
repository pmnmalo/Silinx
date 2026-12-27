// The MCP server's Test Bench Wizard (server/mcp.js, #2674), as the interface's wizard makes a self-checking test bench
// (web/js/tbwizard.js, tbwizard-vectors.js) through core/testbench.js: the module's ports, its clock and reset (guessed
// as the wizard guesses them, or given), the input vectors (every combination, random, counting, walking ones and
// zeros, given, or none: a skeleton), their expected outputs given or taken from a simulation of the design (Fill
// Expected from Current Design: a regression test), the test bench reporting each mismatch and TEST PASSED / FAILED.
import * as P from './projects.js';
import { toolError, readProject, viewSourcesOf, benchIds, STR, PROJECT } from './mcp-util.js';
import { deviceSources, devicesWith, sourcesOfTop, twinRefusal } from '../core/device-sources.js';
import { nodeOfPath } from '../core/bench-layout.js';
import { severalNodes } from '../core/bench-devices.js';
import { isFpga } from '../core/bench-constraints.js';
import { benchFileOf } from '../core/bench-doc.js';
import { benchTexts } from './bench-texts.js';
import { NAME_RE } from '../core/ident.js';
import { SOURCE_LANGUAGE_VALUES, asSourceChoice, hdlExtOf, hdlOf, sourceLanguageIn } from '../core/preferred-language.js';
import { simOf } from '../core/import-source.js';

const MODES = ['exhaustive', 'random', 'constrained', 'count', 'walking', 'vectors', 'none'];

export const TEST_BENCH_TOOLS = [
  {
    name: 'test_bench_wizard', title: 'Test Bench Wizard',
    description: 'Make a self-checking test bench of a module, as the Test Bench Wizard does: input vectors applied, the outputs compared with the expected values, each mismatch and TEST PASSED / TEST FAILED reported (run it with simulate). The clock and reset are guessed from the ports or given ("" for none: a combinational test). Given vectors: { inputs: { port: value }, drive: { inout port: value or Z }, expected: { port: value } }, values 0101, 0x1F, d12, - or x a bit not checked; none: a skeleton. expected design: a regression test.',
    inputSchema: { type: 'object', properties: {
      project: PROJECT, module: STR('The module to test, the bench (its circuit) too (default: the simulation top when a design module, else the top).'), name: STR('The test bench\'s name (default tb_<module>).'),
      language: { type: 'string', enum: SOURCE_LANGUAGE_VALUES, description: 'Its language, one of New Source\'s five (#6801, #8034): project (the Preferred Language, the default), vhdl-93, vhdl-2008, verilog or systemverilog; vhdl and verilog as before.' }, location: STR('Its folder (default: its module\'s place\'s sim; sim: the bench\'s own).'),
      clock: STR('The clock port, or "" for none (default: guessed).'), period_ns: { type: 'number', description: 'The clock\'s period (default 20 ns).' },
      reset: STR('The reset port, or "" for none (default: guessed).'), reset_active: { type: 'string', enum: ['1', '0'], description: 'The reset\'s active level (default: guessed).' },
      reset_cycles: { type: 'integer', description: 'The reset\'s length in clock cycles (default 2).' }, settle_ns: { type: 'number', description: 'A combinational test\'s settling time (default 10 ns).' },
      stimulus: { type: 'string', enum: MODES, description: 'The vectors (default exhaustive, random when there are too many).' },
      count: { type: 'integer', description: 'random, constrained and count: how many vectors (default 32).' }, seed: { type: 'integer', description: 'random, constrained: the seed (default 1).' },
      constraints: STR('constrained: SystemVerilog constraints on the inputs (a inside {[0:15]}; b != 0;).'),
      sequences: { type: 'array', items: { type: 'object' }, description: 'constrained: phases in turn, [{name, count, constraints}] (default one of count).' },
      vectors: { type: 'array', items: { type: 'object' }, description: 'stimulus vectors: the vectors.' },
      expected: { type: 'string', enum: ['design', 'model', 'none'], description: 'Generated vectors\' expected outputs: design (simulated), model (the reference model\'s) or none (default; unchecked). Given vectors keep their own.' },
      model: STR('expected model: the reference model\'s file, C (.c) or Python (.py): void model(ins, *outs) or def model(t) -> dict.'),
      directed: { type: 'boolean', description: 'constrained: a seed\'s vectors as a directed test (default name tb_<module>_seed<S>), no generator.' },
      model_function: STR('Its function (default model).'), latency: { type: 'integer', description: 'expected model: its outputs compared this many cycles later (default 0).' },
      handshake: { anyOf: [{ type: 'boolean' }, { type: 'object' }], description: 'A block-level handshake (HLS\'s ap_start / ap_done, #8696): each vector a transaction. true: guessed (the default when there is one); false: none; or {start, done, valid: {output: port}, ignore: [outputs], timeout_cycles}.' },
    }, required: ['project'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false },
    async run(a) {
      const name = a.project;
      const pj = await readProject(name);
      const T = await import('../core/testbench.js');
      const { compile, elaborate, simulate } = await import('../core/compile.js');
      const { primitiveSources } = await import('../core/unisim.js');
      const { clocksOf } = await import('../core/schematic.js');
      const { reservedError } = await import('../core/reserved.js');
      const { typeText } = await import('../core/type-text.js');
      // the design sources (the drawings' HDL among them), as the wizard's
      // (the bench that holds a circuit among them, #9135)
      const all = (await viewSourcesOf(name, pj, false, null, { bench: true })).filter(s => (s.role || 'design') === 'design'), ids = await benchIds(name, pj);
      // (on a bench of several devices, those of the device whose folder it goes to, as it is run there, #11287; none said, the
      // module's)
      const at = ids.length > 1 && a.location !== undefined ? nodeOfPath(`${String(a.location).trim()}/x`, ids) : null;
      const design = at != null ? deviceSources(all, at) : a.module == null ? all : sourcesOfTop(all, a.module, ids);
      const lib = compile(design);
      // (a circuit's ICs' modules are the circuit's, not modules to test, #4216)
      const mods = (await import('../core/circuit-modules.js')).projectModulesOf(lib, design).filter(m => m.kind !== 'package');
      if (!mods.length) throw toolError('The project has no design modules to test.');
      // (by default the design module chosen to simulate, the bench too, as the Simulation tab's [Add], #9135, else the top)
      const same = n => m => m.name.toLowerCase() === String(n ?? '').toLowerCase();
      // (of several devices, its place's top, else the first FPGA's: the project has none)
      const files = ids.length > 1 && a.module == null ? await P.fileTree(name) : null, nodes = files && severalNodes(pj, { files, texts: await benchTexts(name, files, benchFileOf(files)) });
      const devTop = nodes && (at != null ? nodes.find(n => n.id === at) : nodes.find(n => isFpga(n) && n.module))?.module;
      const uut = mods.find(same(a.module ?? devTop ?? (pj.simTop && mods.some(same(pj.simTop)) ? pj.simTop : pj.top))) || (a.module ? null : mods[0]);
      if (!uut) throw toolError(`no design module '${a.module}' in the project`);
      const twins = ids.length > 1 ? devicesWith(all, uut.name, ids) : [];
      if (twins.length > 1 && !twins.includes(at)) throw toolError(twinRefusal(uut.name, twins));
      // (a bench has no HDL test bench, #8219)
      const B = await import('../core/bench-hdl.js');
      if ((await B.benchDrawingsOf(P, name))(uut.file)) throw toolError(B.benchTestBenchRefusal(uut.name));
      const tbName = String(a.name ?? (a.directed ? `tb_${uut.name}_seed${a.seed ?? 1}` : `tb_${uut.name}`)).trim();
      const choice = asSourceChoice(pj, a.language ?? ''), id = sourceLanguageIn(pj, choice), lang = hdlOf(id);   // (the five choices, #6801, #8034)
      if (!NAME_RE.test(tbName)) throw toolError('Enter a valid test bench name (a letter, then letters, digits and _).');
      const r = reservedError(tbName);
      if (r) throw toolError(`${r}: choose another name.`);
      // (a bench's own module's the root's sim/, #7427)
      const loc = String(a.location ?? simOf(pj, uut.file)).trim().replace(/\/+$/, '');
      if (!/^[A-Za-z0-9_/-]+$/.test(loc) || loc.split('/').some(s => !s || s.startsWith('.')) || /^build(\/|$)/i.test(loc)) throw toolError('Invalid location.');
      const path = `${loc}/${tbName}${hdlExtOf(id)}`;
      // a module of that name in another file: refused; the file itself is not replaced either
      const { projectNames, takenMessage } = await import('../core/module-names.js');
      const taken = (await projectNames(P, name)).taken(tbName, path);
      if (taken) throw toolError(takenMessage(tbName, taken, path));
      if ((await P.fileTree(name)).includes(path)) throw toolError(`${path} already exists: choose another name.`);
      // the module's ports, its clocks (the wizard's analyse)
      const d = elaborate(compile([...primitiveSources(design), ...design]), uut.name);
      if (!d.top) throw toolError(`'${uut.name}' cannot be elaborated: ${[...lib.errors, ...d.diags].filter(x => x.severity === 'error').slice(0, 3).map(x => x.message).join('; ')}`);
      const ports = T.tbPorts(d, Object.fromEntries(uut.ports.map(p => [p.name, typeText(p.type, uut.lang)])));
      const bad = ports.filter(p => p.kind === 'other' || (p.dir === 'inout' && p.kind === 'int'));
      if (bad.length) throw toolError(`The wizard cannot drive these ports: ${bad.map(p => `${p.name} (type)`).join(', ')}.`);
      const clockSigs = new Set();
      const visit = inst => { for (const pr of inst.procs || []) for (const c of clocksOf(pr).clocks) clockSigs.add(c); (inst.children || []).forEach(visit); };
      visit(d.top);
      const clkNames = new Set(d.top.ports.filter(p => clockSigs.has(p.sig)).map(p => p.name));
      const g = T.guessClockReset(ports, clkNames);
      const st = { clock: g.clock || '', period: 20, reset: g.reset || '', active: g.resetActive, cycles: 2, settle: 10 };
      if (!clockSigs.size && !clkNames.size) st.clock = '';
      if (a.clock !== undefined) st.clock = a.clock;
      if (a.reset !== undefined) st.reset = a.reset;
      if (a.reset_active !== undefined) st.active = a.reset_active;
      if (a.period_ns !== undefined) st.period = a.period_ns;
      if (a.reset_cycles !== undefined) st.cycles = Math.max(1, a.reset_cycles);
      if (a.settle_ns !== undefined) st.settle = a.settle_ns;
      const single = ports.filter(p => p.dir === 'in' && p.kind === 'sl').map(p => p.name);
      for (const [what, v] of [['clock', st.clock], ['reset', st.reset]]) if (v && !single.includes(v)) throw toolError(`${what}: '${v}' is not a one-bit input of ${uut.name} (${single.join(', ') || 'none'})`);
      if (st.clock && st.clock === st.reset) throw toolError('The clock and the reset must be different ports.');
      if (st.clock && !(st.period >= 2)) throw toolError('The clock period must be at least 2 ns.');
      if (!st.clock && !(st.settle >= 1)) throw toolError('The settling time must be at least 1 ns.');
      // (a handshake, #8696: guessed from Silinx HLS's ports, given, or none)
      const H = await import('../core/testbench-handshake.js');
      const guessed = H.guessHandshake(ports);
      const ask = a.handshake ?? (guessed && st.clock && a.stimulus !== 'none' ? true : false);
      if (ask === true && !guessed) throw toolError('handshake: the module has no ap_start and ap_done to guess it from: give {start, done}');
      const hsGiven = ask === true ? guessed : ask && typeof ask === 'object' ? { ...(guessed ?? { valid: {}, ignore: [] }), ...ask, timeoutCycles: ask.timeout_cycles ?? guessed?.timeoutCycles } : null;
      if (hsGiven && a.stimulus === 'none') throw toolError('handshake: a skeleton has no transactions');
      let hs = null;
      try { hs = hsGiven && H.handshakeOf(ports, hsGiven, st.clock ? { port: st.clock } : null); } catch (e) { throw toolError(e.message); }
      const special = new Set([st.clock, st.reset, hs?.start].filter(Boolean));
      const ins = ports.filter(p => p.dir === 'in' && !special.has(p.name)), outs = ports.filter(p => p.dir === 'out' && !hs?.control.has(p.name)), ios = ports.filter(p => p.dir === 'inout');
      const chk = [...outs, ...ios];
      const bits = [...ins, ...ios].reduce((n, p) => n + p.width, 0);
      const exhaustive = 2 ** bits * (ios.length ? 2 : 1);
      let mode = a.stimulus || (exhaustive > T.MAX_VECTORS ? 'random' : 'exhaustive');
      if (mode === 'exhaustive' && exhaustive > T.MAX_VECTORS) throw toolError(`stimulus exhaustive: ${exhaustive} vectors, more than ${T.MAX_VECTORS} (random, count or walking)`);
      if ((mode === 'vectors') !== (a.vectors !== undefined)) throw toolError(mode === 'vectors' ? 'stimulus vectors: give the vectors' : 'vectors: with stimulus vectors');
      if (mode !== 'constrained' && (a.constraints !== undefined || a.sequences !== undefined)) throw toolError('constraints, sequences: with stimulus constrained');
      if (mode === 'none' && a.expected === 'design') throw toolError('expected design: a skeleton has no vectors');
      if (mode === 'none' && a.expected === 'model') throw toolError('expected model: a skeleton has no vectors');
      if ((a.expected === 'model') !== (a.model !== undefined)) throw toolError(a.expected === 'model' ? 'expected model: give the model\'s file' : 'model: with expected model');
      if (a.directed && mode !== 'constrained') throw toolError('directed: with stimulus constrained');
      if (a.expected !== 'model' && (a.model_function !== undefined || a.latency !== undefined)) throw toolError('model_function, latency: with expected model');
      const opts = (vectors, extra = {}) => ({ name: tbName, lang, uut: { name: uut.name, params: [] }, ports, vectors,
        clock: st.clock ? { port: st.clock, periodNs: st.period } : null, reset: st.reset ? { port: st.reset, active: st.active, cycles: st.cycles } : null, settleNs: st.settle, ...(hs ? { handshake: hsGiven } : {}), ...extra });
      let text, vectors = [], random = null;
      if (mode === 'none') text = T.generateSkeleton(opts([]));
      else {
        // the rows as the wizard's table holds them, then as bits (its vectorsBits)
        const count = Math.max(1, Math.min(T.MAX_VECTORS, a.count ?? 32));
        let drawn = null;
        if (mode === 'constrained') {
          // (the inputs drawn under constraints, #8689: core/testbench-random.js)
          const { randomVectors } = await import('../core/testbench-random.js');
          try { drawn = randomVectors(ins, { seed: a.seed ?? 1, count, constraints: a.constraints, sequences: a.sequences }, lang); } catch (e) { throw toolError(e.message); }
          random = a.directed ? null : drawn.random;   // (a directed test: the seed's vectors alone, #8689)
        }
        const rows = mode === 'vectors' ? a.vectors.map(v => ({ in: { ...(v?.inputs || {}) }, drv: { ...(v?.drive || {}) }, exp: { ...(v?.expected || {}) } }))
          : mode === 'constrained' ? drawn.vectors.map(v => ({ in: { ...v.in }, drv: {}, exp: {} }))
          : T.makeVectors([...ins, ...ios], { mode, count, seed: a.seed ?? 1 }).map(v => ({ in: { ...v.in }, drv: Object.fromEntries(ios.map(p => [p.name, /Z/.test(v.drv?.[p.name] || 'Z') ? 'Z' : T.showValue(v.drv[p.name], p.width)])), exp: {} }));
        if (!rows.length) throw toolError('vectors: none given');
        if (rows.length > T.MAX_VECTORS) throw toolError(`vectors: at most ${T.MAX_VECTORS}`);
        const known = new Set(ports.map(p => p.name));
        for (const [k, row] of rows.entries()) for (const n of [...Object.keys(row.in), ...Object.keys(row.drv), ...Object.keys(row.exp)]) if (!known.has(n) || special.has(n)) throw toolError(`vector ${k}: no port '${n}' to set or check`);
        const toBits = withExp => rows.map((row, k) => {
          const v = { in: {}, drv: {}, exp: {} };
          for (const p of ins) {
            let b;
            try { b = T.parseValue(row.in[p.name], p.width); } catch (e) { throw toolError(`vector ${k}, input ${p.name}: ${e.message}`); }
            if (b != null && /-/.test(b)) throw toolError(`vector ${k}, input ${p.name}: an input cannot be '-'`);
            v.in[p.name] = b ?? '0'.repeat(p.width);
          }
          for (const p of ios) { try { v.drv[p.name] = T.parseDrive(row.drv?.[p.name], p.width); } catch (e) { throw toolError(`vector ${k}, ${p.name} (drive): ${e.message}`); } }
          if (withExp) for (const p of chk) { try { v.exp[p.name] = T.parseValue(row.exp[p.name], p.width); } catch (e) { throw toolError(`vector ${k}, expected ${p.name}: ${e.message}`); } }
          return v;
        });
        if (a.expected === 'model') {
          // (a reference model's outputs, #8689: core/refmodel.js; the design's ports by name)
          const mf = String(a.model).trim(), language = /\.(c|h)$/i.test(mf) ? 'c' : /\.py$/i.test(mf) ? 'python' : null;
          if (!language) throw toolError(`model: ${mf} is no C (.c) or Python (.py) file`);
          if (!(await P.fileTree(name)).includes(mf)) throw toolError(`model: no file ${mf} in the project`);
          const { modelExpected } = await import('../core/refmodel.js');
          let exp;
          try { exp = await modelExpected({ language, source: await P.readFile(name, mf), fn: a.model_function ?? 'model', file: mf, ins, outs: chk, vectors: toBits(false), latency: a.latency ?? 0 }); } catch (e) { throw toolError(e.message); }
          rows.forEach((row, k) => { for (const p of chk) if (exp[k][p.name] != null) row.exp[p.name] = T.showValue(exp[k][p.name], p.width); });
        }
        if (a.expected === 'design') {
          // Fill Expected from Current Design: the test bench with a trace, simulated on the design
          const traced = `${tbName}_trace`;
          const tb = { path: `${traced}.${lang === 'vhdl' ? 'vhd' : 'v'}`, lang, text: T.generateTestbench(opts(toBits(false), { name: traced, trace: true })) };
          const s = simulate([...primitiveSources([...design, tb]), ...design, tb], traced, { until: 1e15 });
          if (s.errors.length) throw toolError(`Cannot simulate the design: ${s.errors.slice(0, 3).map(e => `${e.file}:${e.line} ${e.message}`).join('\n')}`);
          const exp = T.expectedFromTrace(s.sim.log.map(l => l.text), chk, rows.length);
          if (exp.some(e => !e)) throw toolError('Cannot simulate the design: the simulation did not reach every vector');
          rows.forEach((row, k) => { for (const p of chk) row.exp[p.name] = T.showValue(exp[k][p.name], p.width); });
        }
        vectors = toBits(true);
        try { text = T.generateTestbench(opts(vectors, { random })); } catch (e) { throw toolError(e.message); }
      }
      await P.writeFile(name, path, text);
      await (await import('./drawing-sync.js')).keepSourceLanguage(P, name, path, choice);   // (its own, #6801)
      const nexp = vectors.filter(x => chk.some(p => x.exp[p.name] && /[01]/.test(x.exp[p.name]))).length;
      const lines = [`Test Bench Wizard: created ${path} (${lang === 'vhdl' ? 'VHDL' : 'Verilog'}), the test bench ${tbName} of ${uut.name}.`,
        st.clock ? `Clock: ${st.clock}, ${st.period} ns${mode === 'none' ? '' : hs ? '' : ' (sequential test, one vector per clock cycle)'}` : `Combinational test${mode === 'none' ? '' : `, settling time ${st.settle} ns`}`,
        st.reset ? `Reset: ${st.reset}, active '${st.active}' for ${st.cycles} ${st.clock ? 'clock cycle(s)' : 'x 10 ns'}` : 'Reset: none',
        mode === 'none' ? 'Vectors: none — a skeleton: write the stimulus (set the inputs, wait, check the outputs) where the comments show.'
          : `Vectors: ${vectors.length} (${mode}); expected values: ${nexp ? `${nexp} vector(s) checked` : 'none (the outputs are only reported)'}.`,
        ...(hs ? [`Handshake: each vector a transaction: ${hs.start} raised, ${hs.done} waited for (at most ${hs.timeout} cycle(s)), the outputs read then${Object.keys(hs.valid).length ? ` (${Object.entries(hs.valid).map(([o, v]) => `${o} when ${v} says it is valid`).join(', ')})` : ''}${hs.ignore.length ? `; ${hs.ignore.join(', ')} not checked` : ''}.`] : []),
        ...(a.expected === 'model' ? [`Expected values: the reference model ${String(a.model).trim()}'s (${a.model_function ?? 'model'}${a.latency ? `, compared ${a.latency} cycle(s) later` : ''}).`] : []),

        ...(random ? [`Seed ${random.seed}: the same seed gives the same vectors; the first mismatch is reported with its cycle and the seed.`,
          ...random.phases.map(ph => `Sequence ${ph.name}: vectors ${ph.from} to ${ph.from + ph.count - 1}${ph.constraints ? `, ${ph.constraints}` : ''}`),
          `Cover points: ${[...random.bins.map(b => b.name), ...(random.phases.length > 1 ? random.phases.map(ph => `sequence_${ph.name}`) : [])].join(', ') || 'none'} (simulate with coverage counts them).`,
          ...(random.solved === 'search' ? ['The constraints were solved by search (their variables\' values too many to list): near uniform.'] : [])] : []),
        'Run it with simulate (top: the test bench): the log shows each mismatch and TEST PASSED / TEST FAILED.'];
      return { text: lines.join('\n'), data: { project: name, path, testBench: tbName, module: uut.name, clock: st.clock || null, reset: st.reset || null, handshake: hs ? { start: hs.start, done: hs.done, valid: hs.valid, ignore: hs.ignore, timeoutCycles: hs.timeout } : null, vectors: vectors.length, checked: nexp, ...(random ? { seed: random.seed, sequences: random.phases.map(ph => ({ name: ph.name, from: ph.from, count: ph.count })), coverPoints: random.bins.map(b => b.name) } : {}) } };
    },
  },
];
