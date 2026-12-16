// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The MCP server's verification plan and regression (#8704, the verification roadmap's phase 3, #8659, server/mcp.js):
// verification_plan reads a project's plan (verification.json, core/verification-plan.js) with what is wrong with it,
// or writes it; regression runs every check of the plan and every other test bench of the project (core/regression.js),
// a bench on the simulation view's sources as simulate runs it, a proof through the verify tool (its counterexample's
// test bench not written), and keeps its result in build/regression.json, the plan shown against it.
import * as P from './projects.js';
import { toolError, readProject, viewSourcesOf, PROJECT, PROJECT_UNTRUSTED } from './mcp-util.js';

const ITEM = {
  type: 'object', description: 'An item: { id, module, what (a sentence), method (directed, random, formal), check }; check: a bench\'s { bench, seeds (random), time_ns, end }, a proof\'s { proof (equivalence, assertions, property), reference, property, state, outputs, depth }.',
  properties: { id: { type: 'string' }, module: { type: 'string' }, what: { type: 'string' }, method: { type: 'string', enum: ['directed', 'random', 'formal'] }, check: { type: 'object' } },
  required: ['id', 'module', 'what', 'method', 'check'],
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
    const check = it.method === 'formal' ? `${it.check?.proof ?? '?'}${it.check?.reference ? ` with ${it.check.reference}` : ''}` : `${it.check?.bench ?? '?'}${it.check?.seeds?.length ? `, seeds ${it.check.seeds.join(', ')}` : ''}`;
    return `${it.id} (${it.module}, ${it.method}: ${check}): ${it.what}${v ? ` [${v.done ? 'done' : 'NOT DONE'}: ${v.why}]` : ' [not run]'}`;
  });
}

export const REGRESSION_TOOLS = [
  {
    name: 'verification_plan', title: 'Verification Plan',
    description: 'A project\'s verification plan (verification.json): per module, what is checked, by which method (directed, random, formal) and its check (a test bench, a random one\'s seeds, or a proof), each item with its last regression\'s verdict. items: the plan written (replaced; [] empties it).',
    inputSchema: { type: 'object', properties: {
      project: PROJECT,
      items: { type: 'array', items: ITEM, description: 'The plan\'s items, written in place of its own (none: the plan read).' },
    }, required: ['project'], additionalProperties: false },
    // (items: the plan replaced)
    annotations: { readOnlyHint: false, destructiveHint: true },
    async run({ project: name, items }) {
      await readProject(name);
      const V = await import('../core/verification-plan.js');
      if (items !== undefined) {
        const { plan: had } = await planOf(name);
        const plan = { ...had, items };
        const problems = V.checkPlan(plan);
        if (problems.length) throw toolError(`the plan is not written: ${problems.slice(0, 5).join('; ')}${problems.length > 5 ? `; … ${problems.length - 5} more` : ''}`);
        await P.writeFile(name, V.PLAN_PATH, V.planText(plan));
        return { text: `Verification plan written: ${items.length} item${items.length === 1 ? '' : 's'} (${V.PLAN_PATH}).`, data: { project: name, path: V.PLAN_PATH, items } };
      }
      const { plan, problems, exists } = await planOf(name);
      const last = await lastRun(name);
      const head = exists ? `Verification plan of ${name}: ${plan.items.length} item${plan.items.length === 1 ? '' : 's'}.` : `${name} has no verification plan (${V.PLAN_PATH}): its regression runs its test benches.`;
      const lines = [head, ...itemLines(plan, last), ...problems.map(p => `WARNING: ${p}`)];
      return { untrusted: PROJECT_UNTRUSTED, text: lines.join('\n'), data: { project: name, path: V.PLAN_PATH, exists, items: plan.items, problems, lastRun: last ? { at: last.at, counts: last.counts, items: last.items } : null } };
    },
  },
  {
    name: 'regression', title: 'Run Regression',
    description: 'Run every check of a project in one run: its verification plan\'s (each item\'s test bench, a random one once per seed; its proof, as verify) and every other test bench. The report: each check passed, failed, did not finish or did not run, with its coverage; each plan item done or not, and why. Kept in build/regression.json.',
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
      const { compile } = await import('../core/compile.js');
      const { isVerifyBench } = await import('../core/verify.js');
      const srcs = (await viewSourcesOf(name, pj, true)).filter(s => !isVerifyBench(s.text));
      const sims = new Set(srcs.filter(s => s.role === 'sim').map(s => s.path));
      let benches = R.benchesOf(compile(srcs), f => sims.has(f));
      if (only) benches = benches.filter(b => runPlan.items.some(i => String(i.check?.bench).toLowerCase() === b.module.toLowerCase()));
      const { dataFiles } = await import('./mcp-hdl.js');
      const files = await dataFiles(name, srcs);
      const { VERIFY_TOOLS } = await import('./mcp-verify.js');
      const verify = VERIFY_TOOLS.find(t => t.name === 'verify');
      const prove = async c => {
        const p = c.proof;
        const r = await verify.run({ project: name, module: c.module, test_bench: false, ...(p.proof === 'equivalence' ? { reference: p.reference } : {}),
          ...(p.proof === 'property' ? { property: p.property, ...(p.state ? { state: p.state } : {}), ...(p.outputs ? { outputs: p.outputs } : {}) } : {}), ...(p.depth ? { depth: p.depth } : {}) });
        return { status: r.data.status, messages: r.data.status === 'proved' ? [] : r.text.split('\n').filter(Boolean).slice(0, 3) };
      };
      const result = await R.runRegression(runPlan, { benches, srcs, files, prove, onCheck: () => { if (signal?.aborted) throw toolError('cancelled'); } });
      const kept = { at: new Date().toISOString(), ...(only ? { only } : {}), ...result };
      await P.writeFile(name, R.REGRESSION_PATH, `${JSON.stringify(kept, null, 2)}\n`);
      const lines = R.regressionLines(result);
      if (!result.checks.length) lines.unshift(`${name} has no test bench and no verification plan: nothing to run.`);
      return { untrusted: PROJECT_UNTRUSTED, text: lines.join('\n'), data: { project: name, path: R.REGRESSION_PATH, ...kept } };
    },
  },
];
