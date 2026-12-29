// The Verification Plan dialog's escapes (#8704, web/js/verification-plan-ui.js): each bug found late (on the board, by
// a teacher or a student), what was seen, who found it and when, its cause and the test bench that keeps its case, shown
// against the last regression (kept while its test passes, back when it fails), added, edited and removed; an escape's
// problems refused beside its fields as the MCP's verification_plan refuses them (core/verification-plan.js).
import { h, dialog } from './ui.js';
import { field, select } from './wizards.js';
import { designState } from './state-design.js';
import { fieldError } from './verify.js';
import { hasTwins } from './place-modules.js';
import { benchDevices } from './top-sources.js';
import { checkPlan } from '/core/verification-plan.js';

const FOUND = [['board', 'On the board'], ['teacher', 'By a teacher'], ['student', 'By a student'], ['other', 'Someone else']];
const plain = t => h('span', { 'data-no-i18n': '' }, t);
const sims = () => new Set(designState.sources.filter(s => s.role === 'sim').map(s => s.path));
const names = bench => designState.modules.filter(m => sims().has(m.file) === bench).map(m => m.name).sort();
const today = () => new Date().toISOString().slice(0, 10);

/** Whose the module and the test bench of an item or an escape `x` are (its `node`, #11308), asked when places of the project have
 *  modules of one name: { rows: the dialog's (none), node(): { node } or {} (its module's place) }. */
export function whose(x) {
  if (!hasTwins() && x?.node == null) return { rows: [], node: () => ({}) };
  const of = [...new Set([...benchDevices(), ...(x?.node != null && !['bench', 'lib'].includes(x.node) ? [x.node] : [])])];
  const sel = select([['', '(not said)'], ...of.map(d => [d, d]), ['bench', 'Bench'], ['lib', 'Library']], x?.node ?? ''); sel.classList.add('vp-node');
  return { rows: field('Device:', sel), node: () => (sel.value ? { node: sel.value } : {}) };
}

/** The escape editor: an escape (`e`, none: a new one) asked; the edited escape, or null. `others`: the plan's other
 *  escapes. */
async function editEscape(e, others) {
  const id = h('input', { type: 'text', class: 've-id', value: e?.id ?? '', style: { width: '200px' } });
  const mod = select(names(false), e?.module ?? names(false)[0]); mod.classList.add('ve-module');
  const at = whose(e);
  const seen = h('input', { type: 'text', class: 've-seen', value: e?.seen ?? '', style: { width: '100%' } });
  const found = select(FOUND, e?.foundBy ?? 'board'); found.classList.add('ve-foundBy');
  const date = h('input', { type: 'text', class: 've-date', value: e?.date ?? today(), placeholder: 'YYYY-MM-DD' });
  const cause = h('input', { type: 'text', class: 've-cause', value: e?.cause ?? '', style: { width: '100%' } });
  const test = select(names(true), e?.test ?? names(true)[0]); test.classList.add('ve-test');
  const err = fieldError();
  const made = () => ({ id: id.value.trim(), module: mod.value, ...at.node(), seen: seen.value.trim(), foundBy: found.value, date: date.value.trim(), cause: cause.value.trim(), test: test.value });
  const validate = () => {
    // (this escape's problems: those the others do not have already)
    const before = new Set(checkPlan({ items: [], escapes: others }));
    const problems = checkPlan({ items: [], escapes: [...others, made()] }).filter(p => !before.has(p));
    return problems.length ? err.say(problems[0].replace(/^escape ('[^']*'|\d+): /, '')) : true;
  };
  const r = await dialog({
    title: e ? 'Edit Escape' : 'Add Escape', width: 560,
    body: h('div', {}, h('div', { class: 'form-grid' }, ...field('Name:', id), ...field('Module:', mod), ...at.rows, ...field('What was seen:', seen), ...field('Found:', found),
      ...field('Date:', date), ...field('Cause:', cause), ...field('Test bench:', test)), err.el),
    buttons: [{ label: 'OK', value: true, primary: true, validate }, { label: 'Cancel', value: null }],
  });
  return r ? made() : null;
}

/** The escapes' part of the dialog: { el, list() (the escapes as edited) }; `last`: the last regression. */
export function mountEscapes(escapes0, last) {
  const verdict = new Map((last?.escapes || []).map(e => [e.id, e]));
  const escapes = escapes0.slice();
  let chosen = -1;
  const tbody = h('tbody');
  const draw = () => {
    tbody.replaceChildren(...escapes.map((e, k) => {
      const v = verdict.get(e.id);
      return h('tr', { class: `ve-row${k === chosen ? ' selected' : ''}`, onclick: () => { chosen = k; draw(); }, ondblclick: () => edit() },
        h('td', {}, plain(e.id)), h('td', {}, plain(e.node ? `${e.module} (${e.node})` : e.module)), h('td', {}, FOUND.find(f => f[0] === e.foundBy)?.[1] ?? plain(String(e.foundBy)), h('div', { class: 'hint' }, plain(e.date))),
        h('td', {}, plain(e.seen), h('div', { class: 'hint' }, plain(e.cause))), h('td', {}, plain(e.test)),
        h('td', { class: `ve-verdict ${v ? (v.kept ? 'ok' : 'err') : ''}` }, v ? (v.kept ? 'Kept' : 'Back') : 'Not run'));
    }));
  };
  const add = async () => { const e = await editEscape(null, escapes); if (e) { escapes.push(e); chosen = escapes.length - 1; draw(); } };
  const edit = async () => { if (chosen < 0) return; const e = await editEscape(escapes[chosen], escapes.filter((_, k) => k !== chosen)); if (e) { escapes[chosen] = e; draw(); } };
  const remove = () => { if (chosen < 0) return; escapes.splice(chosen, 1); chosen = Math.min(chosen, escapes.length - 1); draw(); };
  draw();
  const head = ['Name', 'Module', 'Found', 'What was seen', 'Test bench', 'Last regression'];
  const el = h('div', { class: 've', style: { marginTop: '12px' } },
    h('div', { class: 've-title', style: { fontWeight: 'bold' } }, 'Escapes (bugs found late, each kept by a test)'),
    h('div', { style: { maxHeight: '30vh', overflow: 'auto', marginTop: '4px' } }, h('table', { class: 'grid ve-items' }, h('thead', {}, h('tr', {}, ...head.map(t => h('th', {}, t)))), tbody)),
    h('div', { style: { marginTop: '8px' } }, h('button', { class: 'btn ve-add', onclick: add }, 'Add Escape…'), ' ', h('button', { class: 'btn ve-edit', onclick: edit }, 'Edit…'), ' ',
      h('button', { class: 'btn ve-remove', onclick: remove }, 'Remove')));
  return { el, list: () => escapes };
}
