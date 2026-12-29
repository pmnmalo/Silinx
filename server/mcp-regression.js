// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The MCP server's verification plan and regression (#8704, the verification roadmap's phase 3, #8659, server/mcp.js):
// verification_plan reads a project's plan (verification.json, core/verification-plan.js) with what is wrong with it,
// or writes it; regression runs every check of the plan and every other test bench of the project (core/regression.js),
// a bench on the simulation view's sources as simulate runs it, a proof by Verify's functions (core/regression-prove.js, its counterexample's
// test bench not written), and keeps its result in build/regression.json, the plan shown against it.
import * as P from './projects.js';
import { benchIds, toolError, readProject, viewSourcesOf, PROJECT, PROJECT_UNTRUSTED } from './mcp-util.js';

const ITEM = {
  type: 'object', description: 'An item: { id, module, what, method (directed, random, formal), check }; check: a bench\'s { bench, seeds, time_ns, end, mutation (least score, %) }, a proof\'s { proof (equivalence, assertions, property), reference, property, state, outputs, depth }.',
  properties: { id: { type: 'string' }, module: { type: 'string' }, node: { type: 'string', description: 'The device whose module it is, when several have one of the name.' }, what: { type: 'string' }, method: { type: 'string', enum: ['directed', 'random', 'formal'] }, check: { type: 'object' } },
  required: ['id', 'module', 'what', 'method', 'check'],
};

const ESCAPE = {
  type: 'object', description: 'An escape: { id, module, node, seen (what was seen), foundBy (board, teacher, student, other), date (YYYY-MM-DD), cause, test (the bench keeping its case) }.',
  properties: { id: { type: 'string' }, module: { type: 'string' }, node: { type: 'string' }, seen: { type: 'string' }, foundBy: { type: 'string', enum: ['board', 'teacher', 'student', 'other'] }, date: { type: 'string' }, cause: { type: 'string' }, test: { type: 'string' } },
  required: ['id', 'module', 'seen', 'foundBy', 'date', 'cause', 'test'],
};

// the plan of a project: { plan, problems, exists }
async function planOf(name) {
  const { PLAN_PATH, parsePlan } = await import('../core/verification-plan.js');
  const text = await P.readFile(name, PLAN_PATH).catch(() => null);
  return { ...parsePlan(text), exists: text != null };
}

// the project's last regression, null when it has none (or it does not read)
async function lastRun(name) {
  const { REGRESSION_PATH } = await import('../core/regression.js');
  try { return JSON.parse(await P.readFile(name, REGRESSION_PATH)); } catch { return null; }
}

// a plan's items as lines, each with its last verdict (`last`: a regression's items)
function itemLines(plan, last) {
  const verdict = new Map((last?.items || []).map(i => [i.id, i]));
  return plan.items.map(it => {
    const v = verdict.get(it.id);
    const check = it.method === 'formal' ? `${it.check?.proof ?? '?'}${it.check?.reference ? ` with ${it.check.reference}` : ''}` : `${it.check?.bench ?? '?'}${it.check?.seeds?.length ? `, seeds ${it.check.seeds.join(', ')}` : ''}${it.check?.mutation != null ? `, mutation score at least ${it.check.mutation}%` : ''}`;
    return `${it.id} (${it.module}${it.node ? ` of ${it.node}` : ''}, ${it.method}: ${check}): ${it.what}${v ? ` [${v.done ? 'done' : 'NOT DONE'}: ${v.why}]` : ' [not run]'}`;
  });
}

// a plan's escapes as lines, each with its last verdict, under their heading
function escapeLines(plan, last) {
  if (!plan.escapes?.length) return [];
  const verdict = new Map((last?.escapes || []).map(e => [e.id, e]));
  return ['Escapes:', ...plan.escapes.map(e => {
    const v = verdict.get(e.id);
    return `${e.id} (${e.module}${e.node ? ` of ${e.node}` : ''}, found by ${e.foundBy} on ${e.date}, test ${e.test}): ${e.seen}; cause: ${e.cause}${v ? ` [${v.kept ? 'kept' : 'BACK'}: ${v.why}]` : ' [not run]'}`;
  })];
}

export const REGRESSION_TOOLS = [
  {
    name: 'verification_plan', title: 'Verification Plan',
    description: 'A project\'s verification plan (verification.json): per module, what is checked, by which method (directed, random, formal) and its check (a test bench, a random one\'s seeds, or a proof), each item with its last regression\'s verdict; its escapes (bugs found late, each kept by a test). items, escapes: written (replaced).',
    inputSchema: { type: 'object', properties: {
      project: PROJECT,
      items: { type: 'array', items: ITEM, description: 'The plan\'s items, written in place of its own (none: the plan read).' },
      escapes: { type: 'array', items: ESCAPE, description: 'The plan\'s escapes (bugs found late), written in place of its own; each one\'s test runs in every regression.' },
    }, required: ['project'], additionalProperties: false },
    // (items, escapes: the plan's replaced)
    annotations: { readOnlyHint: false, destructiveHint: true },
    async run({ project: name, items, escapes }) {
      await readProject(name);
      const V = await import('../core/verification-plan.js');
      if (items !== undefined || escapes !== undefined) {
        const { plan: had } = await planOf(name);
        const plan = { ...had, ...(items !== undefined ? { items } : {}), ...(escapes !== undefined ? { escapes } : {}) };
        const problems = V.checkPlan(plan);
        if (problems.length) throw toolError(`the plan is not written: ${problems.slice(0, 5).join('; ')}${problems.length > 5 ? `; … ${problems.length - 5} more` : ''}`);
        await P.writeFile(name, V.PLAN_PATH, V.planText(plan));
        const n = plan.items.length, e = plan.escapes?.length ?? 0;
        return { text: `Verification plan written: ${n} item${n === 1 ? '' : 's'}${e ? `, ${e} escape${e === 1 ? '' : 's'}` : ''} (${V.PLAN_PATH}).`, data: { project: name, path: V.PLAN_PATH, items: plan.items, escapes: plan.escapes ?? [] } };
      }
      const { plan, problems, exists } = await planOf(name);
      const last = await lastRun(name);
      const head = exists ? `Verification plan of ${name}: ${plan.items.length} item${plan.items.length === 1 ? '' : 's'}.` : `${name} has no verification plan (${V.PLAN_PATH}): its regression runs its test benches.`;
      const lines = [head, ...itemLines(plan, last), ...escapeLines(plan, last), ...problems.map(p => `WARNING: ${p}`)];
      return { untrusted: PROJECT_UNTRUSTED, text: lines.join('\n'), data: { project: name, path: V.PLAN_PATH, exists, items: plan.items, escapes: plan.escapes ?? [], problems,
        lastRun: last ? { at: last.at, counts: last.counts, items: last.items, escapes: last.escapes ?? [] } : null } };
    },
  },
  {
    name: 'regression', title: 'Run Regression',
    description: 'Run every check of a project in one run: its verification plan\'s (each item\'s test bench, a random one once per seed; its proof, as verify), every escape\'s test and every other test bench. The report: each check passed, failed, did not finish or did not run, with its coverage; each plan item done or not, and why. Kept in build/regression.json.',
    inputSchema: { type: 'object', properties: {
      project: PROJECT,
      items: { type: 'array', items: { type: 'string' }, description: 'Only these plan items\' checks (their ids; none: every check).' },
    }, required: ['project'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false },
    async run({ project: name, items: only }, { signal } = {}) {
      const pj = await readProject(name);
      const R = await import('../core/regression.js');
      const { PLAN_PATH } = await import('../core/verification-plan.js');
      const { plan, problems } = await planOf(name);
      if (problems.length) throw toolError(`${PLAN_PATH}: ${problems.slice(0, 5).join('; ')}: fix the plan first (verification_plan)`);
      let runPlan = plan;
      if (only) {
        const ids = new Set(plan.items.map(i => i.id));
        const unknown = only.filter(i => !ids.has(i));
        if (unknown.length) throw toolError(`items: no item ${unknown.map(i => `'${i}'`).join(', ')} in the plan`);
        runPlan = { ...plan, items: plan.items.filter(i => only.includes(i.id)) };
      }
      // the simulation view's sources, as simulate's (an earlier counterexample's test bench of Verify's left out)
      const { isVerifyBench } = await import('../core/verify.js');
      const srcs = (await viewSourcesOf(name, pj, true)).filter(s => !isVerifyBench(s.text));
      const sims = new Set(srcs.filter(s => s.role === 'sim').map(s => s.path));
      const { dataFiles } = await import('./mcp-hdl.js');
      const files = await dataFiles(name, srcs);
      // (a proof by Verify's functions, as the interface's Run Regression: core/regression-prove.js)
      const { proveCheck } = await import('../core/regression-prove.js');
      const { yosysNode } = await import('../packages/silinx-fpga/src/node.js');
      const { drawingOf } = await import('./mcp-verify.js');
      // (each device's test benches, each and each proof on its own device's modules, #10308, #11308)
      const { regressionPlaces } = await import('../core/regression-places.js'), { benches, placesOf, srcsOf } = regressionPlaces(srcs, f => sims.has(f), await benchIds(name, pj));
      const prove = c => proveCheck(c, { srcs: srcsOf(c.module, c.node), run: yosysNode, drawingOf: m => drawingOf(name, m, c.node ?? null) });
      const result = await R.runRegression(runPlan, { benches, placesOf, rest: !only, srcs, srcsOf, files, prove, onCheck: () => { if (signal?.aborted) throw toolError('cancelled'); } });
      const kept = { at: new Date().toISOString(), ...(only ? { only } : {}), ...result };
      await P.writeFile(name, R.REGRESSION_PATH, `${JSON.stringify(kept, null, 2)}\n`);
      const lines = R.regressionLines(result);
      if (!result.checks.length) lines.unshift(`${name} has no test bench and no verification plan: nothing to run.`);
      return { untrusted: PROJECT_UNTRUSTED, text: lines.join('\n'), data: { project: name, path: R.REGRESSION_PATH, ...kept } };
    },
  },
];
