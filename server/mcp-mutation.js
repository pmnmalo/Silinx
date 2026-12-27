// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The MCP server's mutation check (#8707, the verification roadmap's phase 4, #8659, server/mcp.js): a test bench judged
// by the bugs it catches, core/mutation.js run on the simulation view's sources as simulate and the regression run them:
// the module's mutants, each killed or survived, the bench's score, and a weak bench warned of; module_spec gives a
// module's specification (core/module-spec.js), what the assistant writes a bench from before the check.
import * as P from './projects.js';
import { toolError, readProject, viewSourcesOf, PROJECT, PROJECT_UNTRUSTED, WHOSE, moduleInPlace } from './mcp-util.js';

export const MUTATION_TOOLS = [
  {
    name: 'mutation', title: 'Mutation Check',
    description: 'Judge a test bench by the bugs it catches: small changes (mutants) are made to a module one at a time (an operator swapped, a `not` dropped, a constant\'s bit flipped, a condition inverted, a state\'s transition dropped) and the bench run on each. A mutant the bench fails on, or that does not finish, is killed; one it still passes on survived: the bench does not check what it changes (or the change is equivalent to the design). The report: each survivor with its line and change, the score (killed of the mutants that compile), a weak bench (killing none) warned of. The bench must pass on the design first.',
    inputSchema: { type: 'object', properties: {
      project: PROJECT,
      bench: { type: 'string', description: 'The test bench (its module) run on each mutant.' },
      node: WHOSE,
      module: { type: 'string', description: 'The module mutated, a VHDL or Verilog module of the design (none: the one the bench tests, its unit under test).' },
      max: { type: 'integer', minimum: 1, maximum: 500, description: 'At most this many mutants, spread over the module (default 100).' },
      seed: { type: 'integer', minimum: 1, description: 'The simulation\'s random seed (a random bench\'s).' },
    }, required: ['project', 'bench'], additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false },
    async run({ project: name, bench, module, node, max, seed }, { signal } = {}) {
      const pj = await readProject(name);
      const { compile } = await import('../core/compile.js');
      const { isVerifyBench } = await import('../core/verify.js');
      const { benchesOf } = await import('../core/regression.js');
      const M = await import('../core/mutation.js');
      // the simulation view's sources, as simulate's and the regression's (a counterexample's test bench of Verify's left out)
      const srcs = (await viewSourcesOf(name, pj, true, null, { of: bench, place: (await moduleInPlace(name, bench, node))?.place })).filter(s => !isVerifyBench(s.text));
      const sims = new Set(srcs.filter(s => s.role === 'sim').map(s => s.path));
      const benches = benchesOf(compile(srcs), f => sims.has(f));
      const tb = benches.find(b => b.module.toLowerCase() === bench.toLowerCase());
      if (!tb) throw toolError(`bench: no test bench ${bench} in ${name}${benches.length ? ` (its test benches: ${benches.map(b => b.module).join(', ')})` : ''}`);
      const { dataFiles } = await import('./mcp-hdl.js');
      const files = await dataFiles(name, srcs);
      const r = await M.mutationCheck({ srcs, bench: tb.module, module, seed: seed ?? null, files, ...(max ? { max } : {}), onMutant: () => { if (signal?.aborted) throw toolError('cancelled'); } });
      if (r.error && !r.design) throw toolError(r.module ? `module: ${r.error}` : `bench: ${r.error}`);
      const text = M.mutationLines(r).join('\n');
      if (r.error) throw toolError(text);
      return { untrusted: PROJECT_UNTRUSTED, text, data: { project: name, bench: r.bench, module: r.module, file: r.file, counts: r.counts, score: r.score, weak: r.weak, mutants: r.mutants } };
    },
  },
  {
    name: 'module_spec', title: 'Module Specification',
    description: 'A module\'s specification, to verify it from: the comments above it (its header) and on its ports\' and generics\' lines, its ports and generics as declared, its clock and reset, the test benches that test it, and the project\'s own texts (a lab\'s statement: its .md and .txt files). Then the steps: write a self-checking test bench from it, simulate it, judge it with mutation, record it in the verification plan.',
    inputSchema: { type: 'object', properties: {
      project: PROJECT,
      module: { type: 'string', description: 'The module (of the design, not a test bench).' },
      node: WHOSE,
    }, required: ['project', 'module'], additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false },
    async run({ project: name, module, node }) {
      const pj = await readProject(name);
      const { isVerifyBench } = await import('../core/verify.js');
      const S = await import('../core/module-spec.js');
      const srcs = (await viewSourcesOf(name, pj, true, null, { of: module, place: (await moduleInPlace(name, module, node))?.place })).filter(s => !isVerifyBench(s.text));
      // (the project's own texts: its Markdown and text files, the build's aside)
      const paths = (await P.fileTree(name)).filter(f => /\.(md|txt)$/i.test(f) && !/^build\//.test(f));
      const texts = [];
      for (const path of paths) texts.push({ path, text: await P.readFile(name, path) });
      const spec = S.moduleSpec(srcs, module, { texts });
      if (!spec) throw toolError(`module: no module ${module} in ${name}'s design`);
      return { untrusted: PROJECT_UNTRUSTED, text: S.specLines(spec).join('\n'), data: { project: name, ...spec } };
    },
  },
];
