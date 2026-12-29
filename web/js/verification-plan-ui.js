// The Verification Plan dialog (#8704, the verification roadmap's phase 3, #8659: the Simulation tab's menus,
// web/js/tasks-sim-tree.js): the project's verification plan (verification.json, core/verification-plan.js) shown against
// its last regression (each item done or not, and why), its items and its escapes (web/js/verification-escapes-ui.js)
// added, edited and removed, then saved, the plan's
// problems refused as the MCP's verification_plan refuses them; Run Regression from it. Loaded when chosen.
import { h, dialog } from './ui.js';
import { field, select } from './wizards.js';
import { S } from './app.js';
import { api } from './api.js';
import { uiLog } from './console.js';
import { designState } from './state-design.js';
import { fieldError } from './verify.js';
import { readPlan, lastRegression, regressionProcess } from './regression-run.js';
import { mountEscapes, whose } from './verification-escapes-ui.js';
import { checkPlan, planText, PLAN_PATH } from '/core/verification-plan.js';

const METHODS = [['directed', 'Directed'], ['random', 'Random'], ['formal', 'Formal']];
const PROOFS = [['equivalence', 'Equivalence with a reference'], ['assertions', 'Its assertions'], ['property', 'A property of its drawing']];
const PROPERTIES = [['never', 'Never reaches a state'], ['reach', 'Reaches a state'], ['exclusive', 'Outputs never 1 together'], ['returns', 'Always returns to a state']];

// the project's modules: its design's and its test benches (a simulation file's)
const sims = () => new Set(designState.sources.filter(s => s.role === 'sim').map(s => s.path));
const names = bench => designState.modules.filter(m => sims().has(m.file) === bench).map(m => m.name).sort();
const plain = t => h('span', { 'data-no-i18n': '' }, t);

/** An item's check in a few words. */
const checkWords = it => (it.method === 'formal' ? `${it.check?.proof ?? ''}${it.check?.reference ? ` with ${it.check.reference}` : ''}${it.check?.state ? ` ${it.check.property} ${it.check.state}` : it.check?.property ? ` ${it.check.property}` : ''}`
  : `${it.check?.bench ?? ''}${it.check?.seeds?.length ? `, seeds ${it.check.seeds.join(', ')}` : ''}${it.check?.mutation != null ? `, mutation ≥ ${it.check.mutation}%` : ''}`);

/** The item editor: an item (`it`, none: a new one) asked; the edited item, or null (cancelled). `others`: the plan's
 *  other items (an id must be its own). */
async function editItem(it, others) {
  const c = it?.check || {};
  const id = h('input', { type: 'text', class: 'vp-id', value: it?.id ?? '', style: { width: '200px' } });
  const mod = select(names(false), it?.module ?? names(false)[0]); mod.classList.add('vp-module');
  const at = whose(it);
  const what = h('input', { type: 'text', class: 'vp-what', value: it?.what ?? '', style: { width: '100%' } });
  const method = select(METHODS, it?.method ?? 'directed'); method.classList.add('vp-method');
  const bench = select(names(true), c.bench ?? names(true)[0]); bench.classList.add('vp-bench');
  const seeds = h('input', { type: 'text', class: 'vp-seeds', value: (c.seeds || []).join(', '), placeholder: '1, 2, 3' });
  const time = h('input', { type: 'text', class: 'vp-time', value: c.time_ns ?? '', placeholder: '(until it ends)' });
  const end = h('input', { type: 'text', class: 'vp-end', value: c.end ?? '' });
  // (the least mutation score of the bench on the module, #8707; empty: none asked)
  const mutation = h('input', { type: 'text', class: 'vp-mutation', value: c.mutation ?? '', placeholder: '(none)' });
  const proof = select(PROOFS, c.proof ?? 'equivalence'); proof.classList.add('vp-proof');
  const reference = select(names(false).concat(names(true)), c.reference ?? ''); reference.classList.add('vp-reference');
  const property = select(PROPERTIES, c.property ?? 'never'); property.classList.add('vp-property');
  const state = h('input', { type: 'text', class: 'vp-state', value: c.state ?? '' });
  const outputs = h('input', { type: 'text', class: 'vp-outputs', value: (c.outputs || []).join(', '), placeholder: 'a, b' });
  const depth = h('input', { type: 'text', class: 'vp-depth', value: c.depth ?? '', placeholder: '20' });
  const rows = {
    bench: field('Test bench:', bench), seeds: field('Seeds:', seeds), time: field('Time (ns):', time), end: field('End message:', end), mutation: field('Least mutation score (%):', mutation),
    proof: field('Proof:', proof), reference: field('Reference:', reference), property: field('Property:', property), state: field('State:', state),
    outputs: field('Outputs:', outputs), depth: field('Depth (cycles):', depth),
  };
  const show = () => {
    const formal = method.value === 'formal', p = proof.value, pr = property.value;
    const on = { bench: !formal, seeds: method.value === 'random', time: !formal, end: !formal, mutation: !formal, proof: formal, reference: formal && p === 'equivalence',
      property: formal && p === 'property', state: formal && p === 'property' && pr !== 'exclusive', outputs: formal && p === 'property' && pr === 'exclusive', depth: formal };
    for (const [k, els] of Object.entries(rows)) for (const el of els) el.style.display = on[k] ? '' : 'none';
  };
  for (const s of [method, proof, property]) s.addEventListener('change', show);
  const err = fieldError();
  const list = t => t.split(',').map(x => x.trim()).filter(Boolean);
  const num = t => (t.trim() === '' ? undefined : Number(t.trim()));
  const made = () => {
    const formal = method.value === 'formal';
    const check = formal
      ? { proof: proof.value, ...(proof.value === 'equivalence' ? { reference: reference.value } : {}),
        ...(proof.value === 'property' ? { property: property.value, ...(property.value === 'exclusive' ? { outputs: list(outputs.value) } : { state: state.value.trim() }) } : {}),
        ...(num(depth.value) !== undefined ? { depth: num(depth.value) } : {}) }
      : { bench: bench.value, ...(method.value === 'random' && list(seeds.value).length ? { seeds: list(seeds.value).map(Number) } : {}),
        ...(num(time.value) !== undefined ? { time_ns: num(time.value) } : {}), ...(end.value.trim() ? { end: end.value.trim() } : {}),
        ...(num(mutation.value) !== undefined ? { mutation: num(mutation.value) } : {}) };
    return { id: id.value.trim(), module: mod.value, ...at.node(), what: what.value.trim(), method: method.value, check };
  };
  const validate = () => {
    // (this item's problems: those the others do not have already)
    const before = new Set(checkPlan({ items: others }));
    const problems = checkPlan({ items: [...others, made()] }).filter(p => !before.has(p));
    return problems.length ? err.say(problems[0].replace(/^item ('[^']*'|\d+): /, '')) : true;
  };
  show();
  const r = await dialog({
    title: it ? 'Edit Plan Item' : 'Add Plan Item', width: 560,
    body: h('div', {}, h('div', { class: 'form-grid' }, ...field('Name:', id), ...field('Module:', mod), ...at.rows, ...field('What is checked:', what), ...field('Method:', method),
      ...Object.values(rows).flat()), err.el),
    buttons: [{ label: 'OK', value: true, primary: true, validate }, { label: 'Cancel', value: null }],
  });
  return r ? made() : null;
}

/** Verification Plan…: the plan shown against its last regression, edited, saved. */
export async function verificationPlan() {
  if (!S.project) return;
  const project = S.project.name;
  const { plan, problems } = await readPlan();
  const last = await lastRegression();
  const verdict = new Map((last?.items || []).map(i => [i.id, i]));
  let items = plan.items.slice(), chosen = -1;
  const escapes = mountEscapes(plan.escapes || [], last);
  const whole = () => ({ ...plan, items, escapes: escapes.list() });
  const valid = () => { const p = checkPlan(whole()); return p.length ? err.say(p[0]) : true; };
  const tbody = h('tbody');
  const err = fieldError();
  const draw = () => {
    tbody.replaceChildren(...items.map((it, k) => {
      const v = verdict.get(it.id);
      const tr = h('tr', { class: `vp-row${k === chosen ? ' selected' : ''}`, onclick: () => { chosen = k; draw(); }, ondblclick: () => edit() },
        h('td', {}, plain(it.id)), h('td', {}, plain(it.node ? `${it.module} (${it.node})` : it.module)), h('td', {}, METHODS.find(m => m[0] === it.method)?.[1] ?? plain(String(it.method))),
        h('td', {}, plain(checkWords(it))), h('td', {}, plain(it.what)),
        h('td', { class: `vp-verdict ${v ? (v.done ? 'ok' : 'err') : ''}` }, v ? (v.done ? 'Done' : 'Not done') : 'Not run', v ? h('div', { class: 'hint' }, plain(v.why)) : ''));
      return tr;
    }));
  };
  const add = async () => { const it = await editItem(null, items); if (it) { items.push(it); chosen = items.length - 1; draw(); } };
  const edit = async () => { if (chosen < 0) return; const it = await editItem(items[chosen], items.filter((_, k) => k !== chosen)); if (it) { items[chosen] = it; draw(); } };
  const remove = () => { if (chosen < 0) return; items.splice(chosen, 1); chosen = Math.min(chosen, items.length - 1); draw(); };
  draw();
  if (problems.length) err.say(`${PLAN_PATH}: ${problems[0]}`);
  const head = ['Name', 'Module', 'Method', 'Check', 'What is checked', 'Last regression'];
  const r = await dialog({
    title: 'Verification Plan', width: 860,
    body: h('div', { class: 'vp' },
      h('div', { class: 'vp-last' }, last ? `Last regression: ${last.counts.passed} passed, ${last.counts.failed} failed, ${last.counts.timeout} did not finish, ${last.counts.error} did not run.` : 'No regression run yet.'),
      h('div', { style: { maxHeight: '50vh', overflow: 'auto', marginTop: '8px' } }, h('table', { class: 'grid vp-items' }, h('thead', {}, h('tr', {}, ...head.map(t => h('th', {}, t)))), tbody)),
      h('div', { style: { marginTop: '8px' } }, h('button', { class: 'btn vp-add', onclick: add }, 'Add…'), ' ', h('button', { class: 'btn vp-edit', onclick: edit }, 'Edit…'), ' ',
        h('button', { class: 'btn vp-remove', onclick: remove }, 'Remove')), escapes.el, err.el),
    buttons: [{ label: 'Save', value: 'save', primary: true, validate: valid }, { label: 'Save and Run Regression', value: 'run', validate: valid },
      { label: 'Cancel', value: null }],
  });
  if (!r || S.project?.name !== project) return;
  const saved = whole();
  if (!saved.escapes.length) delete saved.escapes;
  await api.writeFile(project, PLAN_PATH, planText(saved));
  uiLog(saved.escapes ? `Verification plan saved: ${items.length} item(s), ${saved.escapes.length} escape(s) (verification.json).` : `Verification plan saved: ${items.length} item(s) (verification.json).`, 'ok');
  if (r === 'run') await regressionProcess();
}
