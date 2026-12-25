// The Petri net editor's side panel (#405: out of mountPetriEditor in petri-editor.js): the selection's fields (a
// place's name, tokens, capacity and outputs; a transition's name, guard, pulses and priority; an arc's weight and
// inhibitor), the net's (its name, inputs and outputs in a table as the state diagram's, clock, reset, description; a
// signal's name renamed everywhere when it is left, #7644) and the link to its HDL; its problems go to the console
// (opts.onProblems, #2718).
import { formatOutputs, parseOutputs } from '/core/fsm.js';
import { h } from './ui.js';
import { moduleNameInput } from './module-name-field.js';
import { validatePetri } from '/core/petri.js';
import { checkPetri } from '/core/petri-analysis.js';
import { signalNameField } from './signal-field.js';

/** { check, refreshLink, renderSide } of mountPetriEditor (M(), sel(): its current values). */
export function mountPetriSide(ctx) {
  const {
    opts, M, btn, commit, linkHost, netBody, nodeOf, placeOf, render, sel, selSection, status,
    transOf, setSel, count = null
  } = ctx;

  let said = null;   // (the problems last said)
  let checked = null;   // (Check's, the token game's too, #2803: { net, diags } until the net changes)
  // ---------------------------------------------------------------- side panel
  // (`note`: the format its value takes; `tip`: what it is, #10766)
  const field = (label, input, note, tip = null) => h('label', { class: 'asm-field', ...(tip ? { title: tip } : {}) }, h('span', { class: 'asm-label' }, label), input, note ? h('span', { class: 'asm-fhint' }, note) : null);
  const text = (value, onChange, cls = '') => { const i = h('input', { type: 'text', class: `asm-input ${cls}`, value: value ?? '', spellcheck: 'false' }); i.addEventListener('change', () => onChange(i.value)); return i; };
  const number = (value, min, max, onChange) => { const i = h('input', { type: 'number', class: 'asm-input', value: String(value), min: String(min), max: String(max) }); i.addEventListener('change', () => onChange(Math.max(min, Math.min(max, Math.round(+i.value || min))))); return i; };
  // a signal's name (an input's, an output's, the clock's, the reset's): renamed everywhere when it is left (#7644)
  const named = (name, key) => signalNameField(name, { rename: opts.renameSignal ?? null, M, commit, say: (t) => opts.onMessage?.(t, true), done: () => renderSide(), key }).el;
  // the net's inputs or outputs (`kind` in, out): a table as the state diagram's (#7644), Name, Width and ✕, + Input / + Output
  const ports = (kind) => {
    const L = () => (kind === 'out' ? M().outputs : M().inputs);
    const tbl = h('table', { class: 'asm-table pn-ports' }, h('tr', {}, h('th', {}, 'Name'), h('th', {}, 'Width'), h('th', {})));
    L().forEach((p, i) => {
      const w = number(p.width, 1, 32, v => { if (L()[i]) { L()[i].width = v; commit(); } });
      w.setAttribute('aria-label', `Width of ${p.name}`);
      // (an output removed: its values in the places and the transitions too)
      const x = h('button', { type: 'button', class: 'asm-x', title: 'Remove', onclick: () => {
        const [gone] = L().splice(i, 1);
        if (kind === 'out' && gone) for (const o of [...M().places, ...M().transitions]) delete o.outputs?.[gone.name];
        commit(); renderSide();
      } }, '✕');
      tbl.append(h('tr', {}, h('td', {}, named(() => L()[i]?.name ?? '', `pn-${kind}${i}`)), h('td', { class: 'c' }, w), h('td', { class: 'c' }, x)));
    });
    const add = () => {
      const used = new Set([...M().inputs, ...M().outputs].map(q => q.name.toLowerCase()));
      let k = L().length, n;
      do n = `${kind === 'out' ? 'z' : 'x'}${k++}`; while (used.has(n));
      L().push({ name: n, width: 1 }); commit(); renderSide();
    };
    const out = kind === 'out';
    return h('div', { class: `asm-ports pn-${out ? 'outputs' : 'inputs'}` }, h('div', { class: 'asm-ports-head' }, h('span', { class: 'asm-label' }, out ? 'Outputs' : 'Inputs'),
      btn(out ? '+ Output' : '+ Input', out ? 'Add an output' : 'Add an input', add, `asm-small pn-add-${kind}`)), tbl);
  };
  function renderSide() {
    selSection.replaceChildren();
    selSection.hidden = !sel();   // (nothing selected: nothing said, #2735)
    if (!sel()) { /* the net's fields only */ }
    else if (count?.() > 1) selSection.append(h('h3', {}, `${count()} objects selected`));   // (several, #7707)
    else if (sel().kind === 'place') {
      const p = placeOf(sel().id);
      if (p) selSection.append(h('h3', {}, `Place ${p.name}`),
        field('Name', text(p.name, v => { p.name = v.trim() || p.name; commit(); }, 'mono')),
        field('Initial tokens', number(p.tokens, 0, 255, v => { p.tokens = v; p.capacity = Math.max(p.capacity, v); commit(); })),
        field('Capacity', number(p.capacity, 1, 255, v => { p.capacity = v; p.tokens = Math.min(p.tokens, v); commit(); }), '1: a safe place (one flip-flop); more: a counter'),
        field('Outputs while marked', text(formatOutputs(p.outputs), v => { const o = parseOutputs(v); if (o.error) status(o.error, true); else { p.outputs = o.outputs; commit(); } }, 'mono'), 'e.g. busy=1, st=2'));
    } else if (sel().kind === 'transition') {
      const t = transOf(sel().id);
      const pos = M().transitions.indexOf(t);
      const move = d => { const k = pos + d; if (k < 0 || k >= M().transitions.length) return; M().transitions.splice(pos, 1); M().transitions.splice(k, 0, t); commit(); };
      if (t) selSection.append(h('h3', {}, `Transition ${t.name}`),
        field('Name', text(t.name, v => { t.name = v.trim() || t.name; commit(); }, 'mono')),
        field('Guard', text(t.guard, v => { t.guard = v.trim(); commit(); }, 'mono'), 'a condition on the inputs, e.g. go & !stop (empty: always)'),
        field('Pulses when it fires', text(formatOutputs(t.outputs), v => { const o = parseOutputs(v); if (o.error) status(o.error, true); else { t.outputs = o.outputs; commit(); } }, 'mono'), null, '1 during the clock cycle after it fired'),
        h('div', { class: 'asm-label' }, `Priority ${pos + 1} of ${M().transitions.length} (in a conflict, the first takes the tokens)`),
        h('div', { class: 'asm-row' }, btn('▲ Higher', 'Fire before the others', () => move(-1), 'asm-small'), btn('▼ Lower', 'Fire after the others', () => move(1), 'asm-small')));
    } else {
      const a = M().arcs.find(x => x.id === sel().id);
      if (a) selSection.append(h('h3', {}, `Arc ${nodeOf(a.from)?.name ?? '?'} → ${nodeOf(a.to)?.name ?? '?'}`),
        field('Weight', number(a.weight, 1, 255, v => { a.weight = v; commit(); }), null, a.inhibitor ? 'the transition fires while the place holds fewer tokens than this' : placeOf(a.from) ? 'the tokens it takes' : 'the tokens it puts'),
        ...(placeOf(a.from) ? [h('label', { class: 'asm-check' }, (() => { const c = h('input', { type: 'checkbox', checked: !!a.inhibitor }); c.addEventListener('change', () => { if (c.checked) a.inhibitor = true; else delete a.inhibitor; commit(); }); return c; })(), ' Inhibitor arc')] : []));
    }
    // the net
    netBody.replaceChildren(
      field('Module name', moduleNameInput(M().name, 'asm-input mono')),   // (renamed by the Design pane's Rename… only, #5718)
      ports('in'), ports('out'),
      field('Clock', named(() => M().clock, 'pn-clk')),
      field(M().reset.sync ? 'Reset (synchronous, to the initial marking)' : 'Reset (asynchronous, to the initial marking)',   // (as the net's file says, #10794)
         named(() => M().reset.name, 'pn-rst')),
      field('Description', (() => { const ta = h('textarea', { class: 'asm-input', rows: 2 }, M().description || ''); ta.addEventListener('change', () => { M().description = ta.value; commit(); }); return ta; })()));
    // its problems: to the console (#2718), when they changed
    if (checked && checked.net !== JSON.stringify(M())) checked = null;
    say(checked ? checked.diags : validatePetri(M()));
  }
  function say(diags) {
    const key = JSON.stringify(diags.map(d => [d.severity, d.message]));
    if (key !== said) { said = key; opts.onProblems?.(diags); }
  }
  // Check (#2803): the net's validation and its token game's analysis, in the console's tabs until the net changes
  function check() {
    checked = { net: JSON.stringify(M()), diags: checkPetri(M()) };
    say(checked.diags);
    return checked.diags.slice();
  }
  function refreshLink() {
    const li = opts.linkInfo?.();
    // (the file in sync unsaid, as the other drawings', its name in data-hdl, #2505)
    linkHost.dataset.hdl = li?.file ? li.file.split('/').pop() : '';
  }

  return { check, refreshLink, renderSide };
}
