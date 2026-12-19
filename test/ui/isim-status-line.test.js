// UI: SSim's status line and its names divider (#8953, docs/UI-GUIDELINES.md): the documents' status line
// (statusLine(), web/js/status-line.js), its last line, fields only, what the simulation is now (its state while it
// runs, how far, stopped at a line, finished; the marker's delta; the simulated time), never a message nor "Ready"; the
// names / values divider ui.js's splitter (dragged, ← → 10 px a press, its tip, the values column's width remembered for
// the next SSim opened). The window mounted in the page on a design of its own (web/js/isim.js); Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const VHDL = `library ieee; use ieee.std_logic_1164.all;
entity tb is end tb;
architecture sim of tb is
  signal clk : std_logic := '0';
begin
  clk <= not clk after 5 ns;
end sim;
`;

uiTest('#8953 SSim: its status line the documents\', fields only; its names divider ui.js\'s splitter, its width remembered; Portuguese', E, async (page) => {
  const out = await page.eval(async (text) => {
    const { compile, elaborate } = await import('/core/compile.js');
    const { Simulator } = await import('/core/simulator.js');
    const { mountISim } = await import('/js/isim.js');
    const { prefKey } = await import('/js/prefs.js');
    const key = prefKey('silinx.isim.valW');
    localStorage.removeItem(key);
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const open = async () => {
      const host = document.createElement('div');
      host.style.cssText = 'position: fixed; left: 0; top: 0; width: 1000px; height: 600px; z-index: 9999; background: white; display: flex';
      document.body.append(host);
      const design = elaborate(compile([{ path: 'tb.vhd', lang: 'vhdl', text }]), 'tb');
      const sim = new Simulator(design);
      const isim = mountISim(host, { design, sim, title: 'tb' });
      await wait(100);
      return { host, sim, isim, close: () => { isim.destroy(); host.remove(); } };
    };
    const fields = (host) => [...host.querySelectorAll('.isim-status .ds-f')].map((f) => f.textContent);
    const r = {};
    const a = await open();
    const line = a.host.querySelector('.isim-status');
    r.line = [line.classList.contains('doc-status'), line === line.parentElement.lastElementChild, !!line.querySelector('.hint'), line.querySelector('.hint').textContent];
    // a run: the simulated time alone after it, no "Ready"
    a.isim.runFor?.(100000);
    if (!a.isim.runFor) { const v = a.host.querySelector('.isim-rf-val'); v.value = '100'; a.host.querySelector('.isim-rf-unit').value = 'ns'; v.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); }
    for (let i = 0; i < 50 && (a.sim.now < 100000 || a.isim.state.running); i++) await wait(20);
    await wait(100);
    r.idle = fields(a.host);
    // the divider: a separator, focusable, its tip; ← → 10 px a press; dragged; remembered
    const div = a.host.querySelector('.isim-split-names');
    r.divider = [div.classList.contains('splitter'), div.getAttribute('role'), div.getAttribute('aria-orientation'), div.tabIndex, div.title];
    const w0 = a.isim.state.valW;
    div.focus();
    div.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    div.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    div.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    r.keys = [w0, a.isim.state.valW, localStorage.getItem(key)];
    const b = div.getBoundingClientRect(), x = b.left + 2, y = b.top + 20;
    div.dispatchEvent(new PointerEvent('pointerdown', { clientX: x, clientY: y, pointerId: 1, isPrimary: true, bubbles: true }));
    dispatchEvent(new PointerEvent('pointermove', { clientX: x + 30, clientY: y, pointerId: 1, isPrimary: true }));
    dispatchEvent(new PointerEvent('pointerup', { clientX: x + 30, clientY: y, pointerId: 1, isPrimary: true }));
    await wait(50);
    r.drag = [a.isim.state.valW, localStorage.getItem(key), getComputedStyle(a.host.querySelector('.isim-wavebody')).getPropertyValue('--names-w').trim()];
    // (at least 40 px)
    for (let i = 0; i < 30; i++) div.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    r.min = a.isim.state.valW;
    for (let i = 0; i < 12; i++) div.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    a.close();
    // the next SSim opened: the width remembered
    const c = await open();
    r.next = [c.isim.state.valW, c.isim.state.nameW + c.isim.state.valW];
    // Portuguese
    (await import('/js/i18n.js')).setLanguage('pt');
    await wait(200);
    r.pt = [fields(c.host), c.host.querySelector('.isim-split-names').title];
    (await import('/js/i18n.js')).setLanguage('en');
    c.close();
    localStorage.removeItem(key);
    return r;
  }, VHDL);
  assert.deepEqual(out.line, [true, true, true, ''], 'the documents\' status line, the last line, no hint');
  assert.deepEqual(out.idle, ['Sim Time: 100,000 ps'], 'idle: no state, no "Ready"');
  assert.deepEqual(out.divider, [true, 'separator', 'vertical', 0, 'Drag to resize the values column (← → with the keyboard)']);
  assert.deepEqual(out.keys, [120, 130, '130px']);
  assert.deepEqual(out.drag, [160, '160px', `${180 + 160}px`]);
  assert.equal(out.min, 40);
  assert.deepEqual(out.next, [160, 340], 'the next SSim: the width remembered');
  assert.deepEqual(out.pt, [['Tempo de Simulação: 0 ps'], 'Arraste para redimensionar a coluna dos valores (← → com o teclado)']);
});

uiTest('#8953 SSim\'s status line alone (isim-status.js): running and how far, stopped at a line, finished, an error; Portuguese', E, async (page) => {
  const out = await page.eval(async () => {
    const { mountStatus } = await import('/js/isim-status.js');
    const { statusLine } = await import('/js/status-line.js');
    const host = document.createElement('div');
    host.append(Object.assign(document.createElement('span'), { className: 'isim-cursor-info' }));
    const line = statusLine('isim-status');
    host.append(line.el);
    document.body.append(host);
    const btn = () => ({ disabled: null });
    const btns = { brk: btn(), restart: btn(), runAll: btn(), runFor: btn(), step: btn() };
    const sim = { now: 0 };
    const st = { cursor: 30000, markers: [], activeMarker: { id: 1, t: 10000 }, running: false, runStart: 0, runTarget: 0 };
    const s = mountStatus({ $: (q) => host.querySelector(q), btns, ensureVisible() {}, invalidate() {}, itemWave: () => null, line, logLine() {},
      objDirty: () => false, selectedItems: () => [], sim, st, setObjDirty() {} });
    const fields = () => [...line.el.querySelectorAll('.ds-f')].map((f) => f.textContent);
    const r = {};
    // a run for 100 ns, at 45 ns
    st.running = true; st.runStart = 0; st.runTarget = 100000; sim.now = 45000;
    s.setRunState('Running...');
    r.running = [fields(), btns.brk.disabled, btns.runAll.disabled];
    // Run All: no end, no percentage
    st.runTarget = Infinity;
    s.updateStatus();
    r.runAll = fields();
    st.running = false;
    s.setRunState('Stopped at src/counter.v:25');
    r.stopped = [fields(), btns.brk.disabled, btns.runAll.disabled];
    s.setRunState('Finished');
    r.finished = fields();
    s.setRunState('Stopped with an error');
    r.error = fields();
    (await import('/js/i18n.js')).setLanguage('pt');
    await new Promise((res) => setTimeout(res, 200));
    r.ptError = fields();
    s.setRunState('Finished');
    await new Promise((res) => setTimeout(res, 100));
    r.ptFinished = fields();
    st.running = true; st.runTarget = 100000;
    s.setRunState('Running...');
    await new Promise((res) => setTimeout(res, 100));
    r.ptRunning = fields();
    (await import('/js/i18n.js')).setLanguage('en');
    s.setRunState('');
    st.running = false; s.updateStatus();
    r.idle = fields();
    host.remove();
    return r;
  });
  assert.deepEqual(out.running, [['Running...', '45 %', 'Marker: 10 ns   Δ = 20 ns', 'Sim Time: 45,000 ps'], false, true]);
  assert.deepEqual(out.runAll, ['Running...', 'Marker: 10 ns   Δ = 20 ns', 'Sim Time: 45,000 ps']);
  assert.deepEqual(out.stopped, [['Stopped at src/counter.v:25', 'Marker: 10 ns   Δ = 20 ns', 'Sim Time: 45,000 ps'], true, false]);
  assert.deepEqual(out.finished, ['Finished', 'Marker: 10 ns   Δ = 20 ns', 'Sim Time: 45,000 ps']);
  assert.deepEqual(out.error, ['Stopped with an error', 'Marker: 10 ns   Δ = 20 ns', 'Sim Time: 45,000 ps']);
  assert.deepEqual(out.ptError, ['Parada com um erro', 'Marcador: 10 ns   Δ = 20 ns', 'Tempo de Simulação: 45,000 ps']);
  assert.deepEqual(out.ptFinished, ['Terminada', 'Marcador: 10 ns   Δ = 20 ns', 'Tempo de Simulação: 45,000 ps']);
  assert.deepEqual(out.ptRunning, ['Em curso...', '45 %', 'Marcador: 10 ns   Δ = 20 ns', 'Tempo de Simulação: 45,000 ps']);
  assert.deepEqual(out.idle, ['Marker: 10 ns   Δ = 20 ns', 'Sim Time: 45,000 ps']);
});
