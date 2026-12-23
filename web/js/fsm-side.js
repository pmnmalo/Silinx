// The FSM state diagram editor's side panel (#405: out of mountFsmEditor): the selection's properties (a state: its
// name, Moore outputs, encoding and transitions; a transition: its condition, Mealy outputs, priority) and the
// machine's (its name, clock and reset, inputs and outputs, encoding). mountSide(ctx) is called by mountFsmEditor
// where this code was. A state's or a transition's outputs: a table of the machine's outputs, its value editable
// (core/fsm-outputs.js, #3814; a value refused: the console, flash(text)). No Delete button: a state or a transition is
// deleted as any selection is, by the Delete key or the toolbar's (#3882). Its look last: web/js/fsm-look.js (#3883).
import { h } from './ui.js';
import { moduleNameInput } from './module-name-field.js';
import { lookFields } from './fsm-look.js';
import { drawnAsElse, ELSE_COND, FSM_ALL_ENCODINGS, isElseWord, outputLines, setEncoding, setStateCode, USER_ENCODING } from '/core/fsm.js';
import { FSM_ENCODING_NAMES } from './fsm-editor.js';
import { condAsText } from '/core/cond-notation.js';
import { drawnCond, onNotation } from './notation.js';
import { drawBarsIn } from './overbar.js';
import { dropOutputValues, outputRows, outputsWhere, setOutputValue } from '/core/fsm-outputs.js';
import { signalNameField } from './signal-field.js';
import { lockFields } from './lock-fields.js';

/** { renderSide } of an FSM editor (M(), sel(): its current model and selection; setSel(s) selects). */
export function mountSide(ctx) {
  const { M, sel, setSel, selSection, machineBody, machineSection = machineBody, btn, stateById, transById, encOf, commit,
    readOnly = false, locked = () => readOnly, render, updateToolbar, flash = () => {}, renameSignal = null, say = () => {}, count = null } = ctx;

  const field = (label, input, hintText) => h('label', { class: 'asm-field' }, h('span', { class: 'asm-label' }, label), input, hintText ? h('span', { class: 'asm-fhint' }, hintText) : null);
  const input = (value, onchange, { cls = '', ph = '', key = null, title = null, label = null } = {}) => {
    const el = h('input', { type: 'text', class: `asm-input ${cls}`, value: value ?? '', placeholder: ph || null, title, 'aria-label': label, spellcheck: 'false' });
    el.addEventListener('input', () => onchange(el.value, false));
    el.addEventListener('change', () => onchange(el.value, true));
    if (key) el.dataset.key = key;
    return el;
  };
  // (a state's or a transition's outputs, #3814: one row per output of the machine, its name and width as declared,
  // its value typed: checked as it is typed (a value refused marked, and when it is left, said in the console and
  // the value in force shown again); empty: not set; `base`: what an empty value stands for, a transition's state's)
  const outputsTable = (key, obj, where, base = null) => {
    const rows = outputRows(M(), obj().outputs, base);
    if (!rows.length) return h('p', { class: 'asm-muted fsm-noouts' }, 'The machine has no outputs');
    const tbl = h('table', { class: `asm-table fsm-outvals ${key}` }, h('tr', {}, h('th', {}, 'Name'), h('th', {}, 'Width'), h('th', {}, 'Value')));
    for (const r of rows) {
      const el = input(r.value, (v, done) => {
        const o = obj();
        if (!o) return;
        const s = setOutputValue(o.outputs, r.name, v, M().outputs);
        el.classList.toggle('bad', !!s.error);
        if (!s.error) { if (JSON.stringify(s.outputs) !== JSON.stringify(o.outputs)) { o.outputs = s.outputs; commit(`${key}:${o.id}:${r.name}`); } return; }
        if (done) { flash(`${where()}: ${s.error}`); el.value = o.outputs[r.name] ?? ''; el.classList.remove('bad'); }
      }, { cls: 'mono v', ph: r.placeholder, key: `${key}:${r.name}` });
      tbl.append(h('tr', {}, h('td', { class: 'mono n', 'data-no-i18n': '' }, r.name), h('td', { class: 'c' }, String(r.width)), h('td', {}, el)));
    }
    return tbl;
  };
  const outputsField = (label, table, hintText) => h('div', { class: 'asm-field' }, h('span', { class: 'asm-label' }, label), table, h('span', { class: 'asm-fhint' }, hintText));

  // (the field being typed in focused again, its caret where it was: a panel drawn anew under it, #3763)
  function renderSide() {
    const a = document.activeElement, key = (selSection.contains(a) || machineBody.contains(a)) ? a.dataset.key : null;
    const caret = key && a.selectionStart != null ? [a.selectionStart, a.selectionEnd] : null;
    renderSelection(); renderMachine(); updateToolbar(); lock();
    const b = key ? (selSection.querySelector(`[data-key="${CSS.escape(key)}"]`) || machineBody.querySelector(`[data-key="${CSS.escape(key)}"]`)) : null;
    if (b) { b.focus({ preventScroll: true }); if (caret) b.setSelectionRange(...caret); }
  }
  // (read-only, #2696, or in Try it, #3793: its fields shown, disabled; its buttons hidden)
  const lock = () => { if (locked()) lockFields([...selSection.querySelectorAll('input, select, textarea, button'), ...machineBody.querySelectorAll('input, select, textarea, button')], { hideButtons: true }); };

  function renderSelection() {
    selSection.textContent = '';
    // (nothing selected: no section, #2729; a state or a transition selected: its section alone, not the machine's, #3764)
    selSection.hidden = !sel();
    machineSection.hidden = !!sel();
    if (!sel()) return;
    if (count?.() > 1) { selSection.append(h('h3', {}, `${count()} objects selected`)); return; }   // (several, #7707)
    // (each field writes to the object of the model as it is now: a commit makes the model anew, and an object read
    // when the panel was drawn is no longer in it after the first key, #3763)
    if (sel().type === 'state') {
      const s = stateById(sel().id);
      if (!s) { setSel(null); return renderSelection(); }
      const id = s.id, cur = () => stateById(id);
      const e = encOf().get(s.id);
      const name = input(s.name, (v, done) => { if (!cur()) return; cur().name = v.trim(); commit(`sname:${id}`); if (done) renderMachine(); }, { cls: 'mono fsm-sname', key: 'sname' });
      const outs = outputsTable('souts', cur, () => outputsWhere(M(), { type: 'state', id }));
      const init = h('input', { type: 'checkbox', class: 'fsm-initial', checked: M().initial === s.id, disabled: M().initial === s.id });
      init.addEventListener('change', () => { if (init.checked) { M().initial = id; commit(); renderSelection(); } });
      const ts = M().transitions.filter((t) => t.from === s.id);
      // (its code, #4908: the encoding's, or the user's; one typed makes the encoding the user's, the other states
      // keeping the codes they had; none in the enumerated encoding, the synthesis tool's)
      const user = M().encoding === USER_ENCODING;
      const code = M().encoding === 'enum' ? null : input(user ? (s.code ?? '') : e?.bits ?? '', (v, done) => {
        if (!cur()) return;
        setStateCode(M(), id, v, (sid) => encOf().get(sid)?.bits);
        commit(`scode:${id}`);
        if (done || !user) renderMachine();
      }, { cls: 'mono fsm-scode', key: 'scode', title: user ? 'The state\'s code: binary digits, as wide as the other states\'' : 'The state\'s code: one typed makes the encoding User-defined' });
      // (a state with no comment, or no code: nothing there, not the text "null", #2722)
      selSection.append(...[h('h3', {}, 'State'),
        field('Name', name),
        s.comment ? h('p', { class: 'asm-muted fsm-scomment' }, s.comment) : null,
        outputsField('Outputs (Moore)', outs, 'The value of each output while in this state (empty: its default value; X or "1X0": don\'t care).'),
        h('label', { class: 'asm-check' }, init, 'Initial (reset) state'),
        code ? field('Code', code) : null,
        h('div', { class: 'asm-label' }, `Transitions out of ${s.name} (the first true condition is taken)`),
        // (a transition's outputs one per line under it, #3882)
        h('ol', { class: 'fsm-tlist' }, ...ts.map((t) => h('li', { class: 'link', onclick: () => { setSel({ type: 'trans', id: t.id }); render(); renderSide(); } },
          h('span', {}, h('span', { class: 'fsm-tcond', 'data-no-i18n': '' }, drawnAsElse(M(), t) ? 'else' : t.cond ? drawnCond(t.cond) : '1'), ` → ${stateById(t.to)?.name ?? '?'}${outputLines(t.outputs).length ? ' /' : ''}`),
          ...outputLines(t.outputs).map((o) => h('div', { class: 'mono fsm-tout' }, o))))),
        ...look('state', cur, id)].filter(Boolean));
      drawBarsIn(selSection, '.fsm-tcond');   // (the Engineering notation's bars, #4484)
      return;
    }
    const t = transById(sel().id);
    if (!t) { setSel(null); return renderSelection(); }
    const id = t.id, cur = () => transById(id);
    const stateOpts = (cur) => M().states.map((s) => h('option', { value: s.id, selected: s.id === cur, 'data-no-i18n': '' }, s.name));
    const from = h('select', { class: 'asm-select fsm-from' }, ...stateOpts(t.from));
    const to = h('select', { class: 'asm-select fsm-to' }, ...stateOpts(t.to));
    const reroute = (k, v) => { const c = cur(); if (!c) return; c[k] = v; delete c.bend; delete c.angle; commit(); renderSelection(); };
    from.addEventListener('change', () => reroute('from', from.value));
    to.addEventListener('change', () => reroute('to', to.value));
    // (text, whatever the notation: an overbar typed or pasted kept as /…, #4417)
    const cond = input(condAsText(t.cond), (v) => { if (!cur()) return; cur().cond = condAsText(v.trim()); commit(`cond:${id}`); }, { cls: 'mono fsm-cond', ph: 'e.g. x && !y   (empty = always)', key: 'cond' });
    // (the state's otherwise, StateCAD's @ELSE, #4489: ticked, `else` written and the condition not editable; unticked,
    // the condition emptied, to be typed)
    const elseBox = h('input', { type: 'checkbox', class: 'fsm-else-box', checked: isElseWord(t.cond) });
    cond.disabled = elseBox.checked;
    elseBox.addEventListener('change', () => {
      if (!cur()) return;
      cur().cond = elseBox.checked ? ELSE_COND : '';
      commit(); renderSelection();
      if (!elseBox.checked) selSection.querySelector('.fsm-cond')?.focus();
    });
    const outs = outputsTable('touts', cur, () => outputsWhere(M(), { type: 'trans', id }), stateById(t.from)?.outputs);
    const siblings = M().transitions.filter((x) => x.from === t.from);
    const pos = siblings.indexOf(t);
    const move = (dir) => {
      const all = M().transitions, mine = all.filter((x) => x.from === cur()?.from), k = mine.findIndex((x) => x.id === id);
      const other = k < 0 ? null : mine[k + dir];
      if (!other) return;
      const i = all.findIndex((x) => x.id === id), j = all.indexOf(other);
      [all[i], all[j]] = [all[j], all[i]];
      commit(); renderSelection();
    };
    selSection.append(h('h3', {}, 'Transition'),
      h('div', { class: 'asm-grid2' }, field('From', from), field('To', to)),
      field('Condition', cond, 'Boolean expression over the inputs: x, !x, x && y, x || !y, a == 2\'b01, b[0] (also and, or, not, =). Empty: always.'),
      h('label', { class: 'asm-check', title: 'The state\'s otherwise (StateCAD\'s @ELSE): taken in every case its other transitions are not; its condition is else' }, elseBox, 'Else (every other case)'),
      outputsField('Outputs (Mealy)', outs, 'The value of each output while this transition is taken (empty: the state\'s value; X or "1X0": don\'t care; a value makes the machine a Mealy machine).'),
      h('div', { class: 'asm-label' }, `Priority ${pos + 1} of ${siblings.length} in ${stateById(t.from)?.name ?? '?'}`),
      h('div', { class: 'asm-row' },
        btn('▲ Earlier', 'Try this condition before the previous one', () => move(-1), 'asm-small'),
        btn('▼ Later', 'Try this condition after the next one', () => move(1), 'asm-small'),
        btn('Straighten', 'Default shape of the arrow', () => { const c = cur(); if (c) { delete c.bend; delete c.angle; commit(); } }, 'asm-small')),
      ...look('trans', cur, id));
  }
  const look = (kind, obj, id) => lookFields({ kind, obj, host: selSection, commit, flash, field, btn, refresh: () => renderSide(),
    where: () => outputsWhere(M(), { type: kind, id }) });

  function renderMachine() {
    machineBody.textContent = '';
    const name = moduleNameInput(M().name, 'asm-input mono fsm-mname');   // (renamed by the Design pane's Rename… only, #5718)
    // (a signal's name, the clock's and the reset's too: renamed everywhere when it is left, #7644: web/js/signal-field.js)
    const named = (name, key) => signalNameField(name, { rename: renameSignal, M, commit: () => commit(), say, done: () => renderMachine(), key }).el;
    const clk = named(() => M().clock, 'clk');
    const rst = named(() => M().reset.name, 'rst');
    const act = h('select', { class: 'asm-select' }, h('option', { value: 'high', selected: M().reset.active === 'high' }, 'active high'), h('option', { value: 'low', selected: M().reset.active === 'low' }, 'active low'));
    act.addEventListener('change', () => { M().reset.active = act.value; commit(); });
    const sync = h('input', { type: 'checkbox', checked: M().reset.sync });
    sync.addEventListener('change', () => { M().reset.sync = sync.checked; commit(); });
    const ports = (list, kind) => {
      const L = () => (kind === 'out' ? M().outputs : M().inputs);
      const tbl = h('table', { class: 'asm-table' }, h('tr', {}, h('th', {}, 'Name'), h('th', {}, 'Width'), kind === 'out' ? h('th', {}, 'Default') : null, h('th', {})));
      list.forEach((p, i) => {
        // (renamed everywhere when it is left: its conditions, its values in the states and transitions, #3814, #7644)
        const nm = named(() => L()[i]?.name ?? p.name, `p${kind}${i}`);
        const w = input(String(p.width), (v) => { const n = parseInt(v, 10); if (Number.isFinite(n) && L()[i]) { L()[i].width = n; commit(`w${kind}${i}`); } }, { cls: 'w', key: `w${kind}${i}`, label: `Width of ${p.name}` });
        const df = kind === 'out' ? input(p.default, (v) => { if (!L()[i]) return; L()[i].default = v.trim() || '0'; commit(`d${i}`); }, { cls: 'mono d', key: `d${i}`, label: `Default of ${p.name}` }) : null;
        const x = h('button', { type: 'button', class: 'asm-x', title: 'Remove', onclick: () => { const [gone] = L().splice(i, 1); if (kind === 'out' && gone && !L().some((o) => o.name === gone.name)) dropOutputValues(M(), gone.name); commit(); renderMachine(); } }, '✕');
        tbl.append(h('tr', {}, h('td', {}, nm), h('td', { class: 'c' }, w), df ? h('td', {}, df) : null, h('td', { class: 'c' }, x)));
      });
      return tbl;
    };
    const addPort = (kind, base, extra) => () => {
      const list = kind === 'out' ? M().outputs : M().inputs;
      const used = new Set([...M().inputs, ...M().outputs].map((p) => p.name.toLowerCase()));
      let i = list.length, n;
      do n = `${base}${i++}`; while (used.has(n));
      list.push({ name: n, width: 1, ...extra });
      commit(); renderMachine();
    };
    // (the state encoding, #4908: out of the ⋮ menu; the user's: each state's code in its Properties, those it had kept)
    const enc = h('select', { class: 'asm-select fsm-encoding' }, ...FSM_ALL_ENCODINGS.map((v) => h('option', { value: v, selected: M().encoding === v }, FSM_ENCODING_NAMES[v])));
    enc.addEventListener('change', () => {
      setEncoding(M(), enc.value, (sid) => encOf().get(sid)?.bits);
      commit(); renderSide();
    });
    const desc = h('textarea', { class: 'asm-input', rows: 2, placeholder: 'What the machine does (written in the HDL header)' }, M().description || '');
    desc.addEventListener('change', () => { if (desc.value.trim()) M().description = desc.value.trim(); else delete M().description; commit(); });
    machineBody.append(
      field('Module name', name),
      h('div', { class: 'asm-ports fsm-inputs' }, h('div', { class: 'asm-ports-head' }, h('span', { class: 'asm-label' }, 'Inputs'), btn('+ Input', 'Add an input', addPort('in', 'x', {}), 'asm-small fsm-add-in')), ports(M().inputs, 'in')),
      h('div', { class: 'asm-ports fsm-outputs' }, h('div', { class: 'asm-ports-head' }, h('span', { class: 'asm-label' }, 'Outputs'), btn('+ Output', 'Add an output', addPort('out', 'z', { default: '0' }), 'asm-small fsm-add-out')), ports(M().outputs, 'out')),
      h('div', { class: 'asm-grid2' }, field('Clock', clk), field('Reset signal', rst)),
      h('div', { class: 'asm-grid2' }, field('Reset level', act), h('label', { class: 'asm-check', style: { marginTop: '18px' } }, sync, 'Synchronous reset')),
      field('Encoding', enc),
      field('Description', desc));
  }

  // (the notation changed: the arcs' conditions and the list of a state's drawn again, #4417; the editor closed, no more)
  const offNotation = onNotation(() => { if (ctx.destroyed?.()) offNotation(); else { render(); renderSide(); } });

  return { renderSide };
}
