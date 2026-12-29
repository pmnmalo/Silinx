// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A project's verification plan (#8704, the verification roadmap's phase 3, #8659): verification.json at the project's
// root, a document of the project (not a field of silinx.json: the project format's version is unchanged). Its items,
// one per thing to verify: the module, what is checked (a sentence), the method (directed, random or formal) and its
// check, a test bench (a random one's seeds: the simulation's random seed, #8695) or a proof (Verify's: an equivalence
// with a reference module, the module's assertions, a state diagram's property). The evidence that counts as done
// follows from the method (core/regression.js itemVerdicts): directed, the bench passes; random, it passes for every
// seed and every cover point is reached, and its bench's mutation score on the module is at least its `mutation` (#8707);
// formal, proved. Its escapes: each bug found late (on the board, by a teacher or a student), what was seen, who found it
// and when, its cause and the test bench that keeps its case, run by every regression. An item's or an escape's `node`:
// whose its module and its test bench are, when several devices have one of the name (#11308). Isomorphic: the MCP's
// verification_plan and regression
// (server/mcp-regression.js), the interface's.
//
//   parsePlan(text)       { plan, problems }: the file's plan (an empty one for no file), what is wrong with it
//   checkPlan(plan)       its problems, [] when right
//   planText(plan)        the file's text

export const PLAN_PATH = 'verification.json';
const PLAN_VERSION = 1;
const METHODS = ['directed', 'random', 'formal'];
const PROOFS = ['equivalence', 'assertions', 'property'];
const PROPERTIES = ['never', 'reach', 'exclusive', 'returns'];
// a bench's run, at most (core/regression.js): its simulated time, and a random item's seeds
const MAX_TIME_NS = 1e9;
const MAX_SEEDS = 100;
const SEED_MAX = 0xffffffff;
const MAX_DEPTH = 1000;
// who found an escape (#8704): on the board, a teacher, a student, someone else
const FOUND_BY = ['board', 'teacher', 'student', 'other'];

const ID_RE = /^[A-Za-z][\w.-]{0,63}$/;
const NAME_RE = /^[A-Za-z_][\w$]*$/;
const isText = v => typeof v === 'string' && v.trim() !== '';

/** An empty plan. */
export function emptyPlan() {
  return { version: PLAN_VERSION, items: [] };
}

/** The plan of verification.json's `text` (none: an empty plan): { plan, problems }; a plan that does not parse is
 *  an empty one, its problem said. */
export function parsePlan(text) {
  if (text == null || String(text).trim() === '') return { plan: emptyPlan(), problems: [] };
  let plan;
  try { plan = JSON.parse(text); } catch (e) { return { plan: emptyPlan(), problems: [`${PLAN_PATH} is not JSON: ${e.message}`] }; }
  if (!plan || typeof plan !== 'object' || Array.isArray(plan)) return { plan: emptyPlan(), problems: [`${PLAN_PATH}: not a plan (an object with its items)`] };
  if (!Array.isArray(plan.items)) plan.items = [];
  return { plan, problems: checkPlan(plan) };
}

/** What is wrong with `plan`: its problems, each naming its item, [] when it is right. */
export function checkPlan(plan) {
  const out = [];
  if (plan.version != null && plan.version !== PLAN_VERSION) out.push(`version ${plan.version}: this Silinx reads version ${PLAN_VERSION} of the plan`);
  if (!Array.isArray(plan.items)) return [...out, 'items: a list'];
  const ids = new Set();
  plan.items.forEach((it, i) => {
    const at = `item ${isText(it?.id) ? `'${it.id}'` : i + 1}`;
    if (!it || typeof it !== 'object') { out.push(`${at}: not an item`); return; }
    if (!ID_RE.test(String(it.id ?? ''))) out.push(`${at}: id: a name of letters, digits, '_', '.' and '-' (a letter first, at most 64)`);
    else if (ids.has(it.id.toLowerCase())) out.push(`${at}: id: another item has it`);
    else ids.add(it.id.toLowerCase());
    if (!NAME_RE.test(String(it.module ?? ''))) out.push(`${at}: module: the module it verifies`);
    if (it.node != null && !NAME_RE.test(String(it.node))) out.push(`${at}: node: the device its module and its test bench are of (bench, lib)`);
    if (!isText(it.what)) out.push(`${at}: what: what is checked, a sentence`);
    if (!METHODS.includes(it.method)) out.push(`${at}: method: ${METHODS.join(', ')}`);
    out.push(...checkOf(it).map(p => `${at}: ${p}`));
  });
  if (plan.escapes != null && !Array.isArray(plan.escapes)) return [...out, 'escapes: a list'];
  const eids = new Set();
  (plan.escapes || []).forEach((e, i) => {
    const at = `escape ${isText(e?.id) ? `'${e.id}'` : i + 1}`;
    if (!e || typeof e !== 'object') { out.push(`${at}: not an escape`); return; }
    if (!ID_RE.test(String(e.id ?? ''))) out.push(`${at}: id: a name of letters, digits, '_', '.' and '-' (a letter first, at most 64)`);
    else if (eids.has(e.id.toLowerCase())) out.push(`${at}: id: another escape has it`);
    else eids.add(e.id.toLowerCase());
    if (!NAME_RE.test(String(e.module ?? ''))) out.push(`${at}: module: the module the bug was in`);
    if (e.node != null && !NAME_RE.test(String(e.node))) out.push(`${at}: node: the device its module and its test bench are of (bench, lib)`);
    if (!isText(e.seen)) out.push(`${at}: seen: what was seen, a sentence`);
    if (!FOUND_BY.includes(e.foundBy)) out.push(`${at}: foundBy: ${FOUND_BY.join(', ')}`);
    if (!okDate(e.date)) out.push(`${at}: date: when it was found, YYYY-MM-DD`);
    if (!isText(e.cause)) out.push(`${at}: cause: its cause, a sentence`);
    if (!NAME_RE.test(String(e.test ?? ''))) out.push(`${at}: test: the test bench that keeps its case`);
  });
  return out;
}

// a date of the calendar, YYYY-MM-DD
const okDate = (d) => {
  if (!/^\d{4}-\d\d-\d\d$/.test(String(d ?? ''))) return false;
  const t = new Date(`${d}T00:00:00Z`);
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === d;
};

// an item's check: a test bench (directed, random) or a proof (formal)
function checkOf(it) {
  const c = it.check;
  if (!c || typeof c !== 'object') return [`check: ${it.method === 'formal' ? '{ proof }' : '{ bench }'}`];
  const out = [];
  if (it.method === 'formal') {
    if (!PROOFS.includes(c.proof)) return [`check: proof: ${PROOFS.join(', ')}`];
    if (c.bench != null) out.push('check: a proof has no test bench');
    if (c.proof === 'equivalence' && !NAME_RE.test(String(c.reference ?? ''))) out.push('check: reference: the reference module');
    if (c.proof !== 'equivalence' && c.reference != null) out.push(`check: reference: an equivalence's only`);
    if (c.proof === 'property') {
      if (!PROPERTIES.includes(c.property)) out.push(`check: property: ${PROPERTIES.join(', ')}`);
      else if (c.property === 'exclusive' ? !(Array.isArray(c.outputs) && c.outputs.length >= 2 && c.outputs.every(isText)) : !isText(c.state))
        out.push(c.property === 'exclusive' ? 'check: outputs: two or more 1-bit outputs' : 'check: state: the state of the drawing');
    }
    if (c.depth != null && !(Number.isInteger(c.depth) && c.depth >= 1 && c.depth <= MAX_DEPTH)) out.push(`check: depth: 1 to ${MAX_DEPTH} cycles`);
    if (c.mutation != null) out.push('check: mutation: a test bench\'s, not a proof\'s');
    return out;
  }
  if (c.proof != null) out.push(`check: a ${it.method} item's is a test bench, not a proof`);
  if (!NAME_RE.test(String(c.bench ?? ''))) out.push('check: bench: the test bench (its module)');
  if (c.seeds != null) {
    if (it.method !== 'random') out.push('check: seeds: a random item\'s');
    else if (!Array.isArray(c.seeds) || !c.seeds.length || c.seeds.length > MAX_SEEDS) out.push(`check: seeds: 1 to ${MAX_SEEDS} seeds`);
    else if (!c.seeds.every(s => Number.isInteger(s) && s >= 1 && s <= SEED_MAX)) out.push(`check: seeds: whole numbers from 1 to ${SEED_MAX}`);
    else if (new Set(c.seeds).size !== c.seeds.length) out.push('check: seeds: a seed twice');
  }
  if (c.time_ns != null && !(typeof c.time_ns === 'number' && c.time_ns > 0 && c.time_ns <= MAX_TIME_NS)) out.push(`check: time_ns: more than 0, at most ${MAX_TIME_NS} ns`);
  if (c.end != null && !isText(c.end)) out.push('check: end: the message that ends the bench');
  // (the least mutation score of the bench on the item's module, #8707)
  if (c.mutation != null && !(Number.isInteger(c.mutation) && c.mutation >= 0 && c.mutation <= 100)) out.push('check: mutation: the least mutation score, 0 to 100 (%)');
  return out;
}

/** verification.json's text of `plan`: its version first, two spaces of indent, a line at the end. */
export function planText(plan) {
  const { version: _, ...rest } = plan;
  return `${JSON.stringify({ version: PLAN_VERSION, ...rest }, null, 2)}\n`;
}
