// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A register map's Try it (#8654): its panel below the map's table (web/js/try-panel.js, every Try it's shape), its slave
// stepped by core/regmap-try.js as the MCP's try_it steps it. Its body: the registers, each with its value (an ro
// register's an input, its logic's value, written there); a transaction (Write or Read, a register, a value) and Step; the
// module's outputs after it. Each step's accesses and its bytes on the bus, and its warnings, go to the console; the bar's
// Reset puts every register back to its reset. Started, the Properties panel collapses and is disabled; an edit of the
// map ends it (its registers are no longer those it tried).
//
//   const tryer = mountRegmapTry({ root, main, side, fold, model: () => M, log(text, kind) });
//   tryer.toggle(); tryer.stop(); tryer.active(); tryer.step(tx); tryer.destroy();
import { h } from './ui.js';
import { foldPanel, mountTryDock, tryBtn, tryPanel, trySides } from './try-panel.js';
import { prepareRegmapTry, regmapTryReset, regmapTryStep, regmapTryText, regmapTryOutputs, regmapBusName } from '/core/regmap-try.js';
import { hexByte } from '/core/regmap.js';

const hexOf = (v, w) => `0x${(v >>> 0).toString(16).padStart(2 * Math.max(1, Math.ceil(w / 8)), '0')}`;
// a value typed: a number (0x…, 0b…, decimal), else NaN
const num = s => (String(s).trim() === '' ? NaN : Number(String(s).trim()));

export function mountRegmapTry({ root, main, side, fold, model, log }) {
  let T = null;   // { sim, st }: trying it
  const regsEl = h('table', { class: 'regs-try-table' });
  const op = h('select', { class: 'asm-input regs-try-op', title: 'What the program does on the bus' }, h('option', { value: 'write' }, 'Write'), h('option', { value: 'read' }, 'Read'));
  const reg = h('select', { class: 'asm-input regs-try-reg', title: 'The register it writes or reads', 'data-no-i18n': '' });
  const value = h('input', { type: 'text', class: 'asm-input mono regs-try-value', value: '0', title: 'The value written (0x…, 0b… or decimal)', spellcheck: 'false' });
  const valueField = h('label', { class: 'regs-try-value-field' }, h('span', {}, 'Value'), value);
  const outsEl = h('span', { class: 'mono regs-try-outs', 'data-no-i18n': '' });
  const stepBtn = tryBtn('Step', 'Do the transaction on the bus: its bytes and the accesses they make said in the console', () => doStep(), 'asm-wide regs-try-step');
  value.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); doStep(); } });
  op.addEventListener('change', () => { valueField.hidden = op.value !== 'write'; });
  const tp = tryPanel({ close: () => stop(), cls: 'regs-try-panel', tools: [
    tryBtn('Reset', 'Every register back to its reset value, every input to 0', () => { if (T) start(); }, 'asm-small regs-try-reset')],
  body: [h('div', { class: 'try-row' }, h('b', {}, 'Registers:'), regsEl),
    h('div', { class: 'try-row regs-try-tx' }, h('b', {}, 'Transaction:'), op, reg, valueField, stepBtn),
    h('div', { class: 'try-row' }, h('b', {}, 'Outputs:'), outsEl)] });
  main.append(tp.panel);
  const dock = mountTryDock({ main, panel: tp.panel, bar: tp.bar, kind: 'regmap', size: 0.4 });
  // (the Properties collapsed while it is tried out, and disabled: an edit of the map ends trying it, #8138)
  const sides = trySides(() => [foldPanel(side, { root, cls: 'props-folded', setFolded: fold.setFolded }, false)], { root });

  // the registers' values, an ro register's an input (its logic's value), written with Enter or by leaving it
  function draw() {
    const { sim, st } = T;
    regsEl.replaceChildren(h('tr', {}, ...['Address', 'Name', 'Access', 'Value'].map(c => h('th', {}, c))), ...sim.regs.map(r => {
      const v = st.values[r.name];
      let cell;
      if (r.access === 'ro') {
        const i = h('input', { type: 'text', class: 'asm-input mono regs-try-input', value: hexOf(v, r.width), title: 'Its input, the module\'s logic\'s value: what a read gives', spellcheck: 'false', 'data-no-i18n': '' });
        i.addEventListener('change', () => step({ op: 'set', reg: r.name, value: num(i.value) }));
        cell = i;
      } else cell = h('span', { class: `mono regs-try-v${st.strobes.includes(r.name) ? ' regs-try-strobed' : ''}`, 'data-no-i18n': '' }, hexOf(v, r.width));
      return h('tr', { class: 'regs-try-row', 'data-name': r.name },
        h('td', { class: 'mono', 'data-no-i18n': '' }, sim.m.bus === 'axi' ? `0x${r.addr.toString(16).padStart(3, '0')}` : hexByte(r.addr)),
        h('td', { 'data-no-i18n': '' }, r.name), h('td', { 'data-no-i18n': '' }, r.access), h('td', {}, cell));
    }));
    outsEl.textContent = Object.entries(regmapTryOutputs(sim, st)).map(([n, x]) => `${n}=${x}`).join('  ');
  }
  function start() {
    const p = prepareRegmapTry(model());
    if (p.errors) { log(`Try it: ${model().name}: it cannot be tried: correct its errors first (${p.errors.join('; ')})`, 'error'); stop(); return false; }
    T = { sim: p.sim, st: regmapTryReset(p.sim) };
    const keep = reg.value;
    reg.replaceChildren(...p.sim.regs.map(r => h('option', { value: r.name }, r.name)));
    if (p.sim.regs.some(r => r.name === keep)) reg.value = keep;
    valueField.hidden = op.value !== 'write';
    log(`Try it: ${p.sim.m.name} on ${regmapBusName(p.sim.m)} from its reset`);
    draw();
    return true;
  }
  /** One transaction (core/regmap-try.js's) stepped: said in the console, its registers and outputs drawn. */
  function step(tx) {
    if (!T) return null;
    let x;
    try { x = regmapTryStep(T.sim, T.st, tx); } catch (e) { log(`Try it: ${T.sim.m.name}: ${e.message}`, 'error'); draw(); return null; }
    T.st = x.st;
    for (const w of x.step.warnings) log(`WARNING: ${w}`, 'warn');
    log(`Try it: ${T.sim.m.name}: ${regmapTryText(T.sim, x.step)}`);
    draw();
    return x.step;
  }
  const doStep = () => step(op.value === 'write' ? { op: 'write', reg: reg.value, value: num(value.value) } : { op: 'read', reg: reg.value });
  function toggle() {
    if (T) { stop(); return; }
    if (!start()) return;
    tp.panel.hidden = false;
    root.classList.add('regs-trying');
    sides.start();
    dock.bottom();
    reg.focus();
  }
  function stop() {
    if (!T && tp.panel.hidden) return;
    T = null;
    tp.panel.hidden = true;
    root.classList.remove('regs-trying');
    sides.end();
  }
  return { toggle, stop, step, active: () => !!T, destroy: () => dock.destroy() };
}
