// The System's simulation view (#4701, docs/SYSTEMS.md): the System editor's bottom panel, Simulate System. Its System
// made ready (core/system-run.js: the FPGA nodes' modules compiled by Yosys, the firmware read: `prepare`, the page's),
// then run in its Web Worker (web/js/system-remote.js) in slices (Run, Pause, Run 100 ms, Restart), its time in the
// panel's bar; a
// serial terminal for each terminal node (its text received, a line typed sent with Enter), the link inspector (each
// wire's decoded bytes with their times), each processor's registers when the run stops (#6558) and the System's waves in
// the waveform viewer (`openWaves`). The nodes' and the
// decoders' warnings go to the console (`onMessage`), never into the panel (docs/UI-GUIDELINES.md).
//
//   const v = mountSystemSim(host, { system: () => model, prepare(model) -> run (startSystemRun's) | { error }, onMessage(text, level),
//     openWaves(design, now, name), ms() (its run's time, #5581), name() (Simulate System, Simulate Node <id>), status (a
//     document's status line, its time there) });
//   v.restart(); v.runFor(ps); v.step(); v.pause(); v.state(); v.destroy();
import { h } from './ui.js';
import { t as tr } from './i18n.js';
import { bytesText, runTimeText, termCaption, esp32EngineText } from '/core/system-run.js';
import { usText, byteText } from '/core/system-decode.js';
import { unsaid } from '/core/system-said.js';
import { stopText } from '/core/system-breaks.js';
import { nsText } from '/core/system-expect.js';

const SLICE = 5e9;        // a slice of the run between two frames (ps): 5 ms
const SHOWN = 200;        // a wire's last bytes shown

export function mountSystemSim(host, opts) {
  let ready = null, report = null, preparing = null, target = 0, timer = null, destroyed = false, said = new Map(), saidDecoded = new Set(), stopped = null;
  const btn = (label, title, onclick, cls = '') => h('button', { type: 'button', class: `asm-btn ${cls}`, title, onclick }, label);
  const runBtn = btn('▶ Run', 'Run the System until Pause', () => (timer ? pause() : runFor(Infinity)), 'sys-run');
  // (its run's time the Simulation Properties', 100 ms by default, #5581; `name` what the run is called: Simulate System,
  // Simulate Node <id>)
  const ms = () => opts.ms?.() ?? 100, NAME = () => opts.name?.() ?? 'Simulate System';
  const stepBtn = btn(`Run ${ms()} ms`, `Run the System for ${ms()} ms`, () => runFor(ms() * 1e9), 'sys-run-for');
  // (one instruction of the processor stopped at a breakpoint, #6565: shown only while one is)
  const stepOneBtn = btn('Step', 'One instruction of the stopped processor', () => step(), 'sys-step');
  stepOneBtn.hidden = true;
  const resetBtn = btn('Restart', 'Restart the System from time 0 (its modules compiled again)', () => restart(), 'sys-restart');
  const wavesBtn = btn('Waves', 'Show the System\'s waves in the waveform viewer', async () => { if (!ready) return; const w = await ready.waves(); opts.openWaves?.(w.design, w.now, opts.system().name); }, 'sys-waves');
  const timeEl = h('span', { class: 'sys-sim-time' }, '');
  // (its time: a document's status line, #5581's Simulate System, else its bar's)
  const setTime = t => { if (opts.status) opts.status.set(t ? [t] : []); else timeEl.textContent = t; };
  if (opts.status) timeEl.hidden = true;
  const terms = h('div', { class: 'sys-terms' });
  const wires = h('div', { class: 'sys-wires' });
  const regs = h('div', { class: 'sys-regs' });   // (each processor's registers when the run stops, #6558)
  host.replaceChildren(h('div', { class: 'sys-sim-bar' }, runBtn, stepBtn, stepOneBtn, resetBtn, wavesBtn, timeEl), h('div', { class: 'sys-sim-body' }, terms, wires, regs));
  const say = (text, level = 'info') => opts.onMessage?.(text, level);

  // the System made ready (once, again after Restart): its terminals' and wires' places
  async function prepare() {
    if (ready) return ready;
    preparing ??= (async () => {
      setTime(''); say(`${NAME()}: compiling…`);   // (in the console; the status line empty until the time is known, #6256)
      const r = await opts.prepare(opts.system());
      if (destroyed) { r.close?.(); return null; }   // (#6249: its worker closed with the view)
      if (r.error) { say(`ERROR: ${NAME()}: ${r.error}`, 'error'); setTime(''); return null; }
      ready = r; said = new Map(); saidDecoded = new Set();
      say(`${NAME()}: ${r.nodes.join(', ')} ready, ${r.wires.length} wire(s).`);
      for (const [id, b] of Object.entries(r.engines ?? {})) say(`${NAME()}: ${esp32EngineText(id, b)}.`);   // (#5658)
      report = (await r.run(0)).report;
      layout();
      return r;
    })().finally(() => { preparing = null; });
    return preparing;
  }
  function layout() {
    terms.replaceChildren(...ready.terminals.map((id) => {
      const u = opts.system().nodes.find(n => n.id === id)?.interfaces[0];
      const out = h('pre', { class: 'sys-term-out', 'data-term': id });
      const input = h('input', { type: 'text', class: 'asm-input sys-term-in', placeholder: 'Type a line, Enter sends it', spellcheck: 'false' });
      input.addEventListener('keydown', e => { if (e.key !== 'Enter') return; ready.send(id, [...new TextEncoder().encode(`${input.value}\n`)]); input.value = ''; if (!timer) runFor(ms() * 1e9); });
      return h('section', { class: 'sys-term' }, h('div', { class: 'sys-term-cap' }, termCaption(id, u, opts.system())), out, input);
    }));
    refresh();
  }
  // the panel as the run is now: the time, the terminals' text, the wires' bytes; the new warnings to the console
  function refresh() {
    if (!ready || !report) return;
    const rep = report;
    setTime(`t = ${runTimeText(rep.now)}`);
    for (const [id, text] of Object.entries(rep.terminals)) { const el = terms.querySelector(`[data-term="${CSS.escape(id)}"]`); if (el && el.textContent !== text) { el.textContent = text; el.scrollTop = el.scrollHeight; } }
    wires.replaceChildren(...rep.traffic.map(t => h('section', { class: 'sys-wire', 'data-wire': t.wire },
      h('div', { class: 'sys-wire-cap' }, `${t.wire}: ${t.from} → ${t.to} · ${t.kind === 'uart' ? `${t.baud} ${t.frame} · ${t.total ?? t.bytes.length} B` : `${t.changes} ${tr('change(s)')}`}`),
      t.kind === 'uart' ? h('div', { class: 'sys-wire-text' }, bytesText(t.bytes.slice(-SHOWN))) : null,
      t.kind === 'uart' ? h('div', { class: 'sys-wire-bytes' }, ...t.bytes.slice(-SHOWN).map(b => h('span', { class: `sys-byte${b.error ? ' err' : ''}`, title: `${usText(b.t)}${b.error ? `: a ${b.error} error` : ''}` }, byteText(b.byte)))) : null)));
    // (the nodes' errors and warnings, each once, wherever the rebuilt lists have them, #6248; then the decoders' once each)
    // (the stimulus's assertions in the order they were checked, #6555: one that did not hold an ERROR, not twice)
    const asserts = rep.asserts || [];
    const lines = [...rep.errors.filter(e => !asserts.some(a => a.text === e)).map(e => ['ERROR', e, 'error']), ...rep.warnings.filter(w => !rep.traffic.some(t => t.decoded.includes(w))).map(w => ['WARNING', w, 'warn']), ...asserts.map(a => (a.ok ? ['', a.text, 'info'] : ['ERROR', a.text, 'error']))];
    for (const [tag, text, level] of unsaid(lines, said)) say(`${tag ? `${tag}: ` : ''}${NAME()}: ${text}`, level);
    for (const w of rep.traffic.flatMap(t => t.decoded)) if (!saidDecoded.has(w)) { saidDecoded.add(w); say(`WARNING: ${NAME()}: ${w}`, 'warn'); }
  }

  /** Run for `ps` from now (Infinity: until Pause), in slices. */
  async function runFor(ps, { step = false } = {}) {
    if (timer || !(await prepare())) return;
    // (on from a breakpoint, or one instruction, #6565)
    if (stopped) { ready.resume(step); stopped = null; stepOneBtn.hidden = true; }
    target = report.now + ps;
    runBtn.textContent = '⏸ Pause';
    const run = ready;
    timer = true;
    while (timer && !destroyed && ready === run) {
      let st;
      try { st = await run.run(Math.min(target, report.now + SLICE)); } catch (e) { say(`ERROR: ${NAME()}: ${e.message}`, 'error'); break; }
      if (ready !== run) return;
      report = st.report;
      refresh();
      if (st.stopped) { stopped = st.stopped; break; }
      if (st.finished || report.now >= target) break;
    }
    if (ready === run) stop();
  }
  // one instruction of the processor stopped at its breakpoint, then stopped again
  const step = () => (stopped && !timer ? runFor(Infinity, { step: true }) : null);
  // (a run stopped: each SPI and I²C link's transfers and a register map's accesses, the MCP's lines, #5288; a circuit
  // node's lamps, #5215)
  const busLines = rep => rep.lines.filter(l => l.startsWith('circuit ') || [...(rep.spi || []), ...(rep.i2c || []), ...(rep.regs || [])].some(x => l.startsWith(`${x.link} (`)));
  function stop() {
    timer = null; runBtn.textContent = '▶ Run';
    if (!report) return;
    for (const l of busLines(report)) say(`${NAME()}: ${l}`);
    // (a processor at a breakpoint, #6565: said, Step offered)
    // (its line a link of the console's, to the source: the view stays in front)
    if (stopped) { say(`${NAME()}: ${stopText(stopped)}.`); stepOneBtn.hidden = false; }
    else say(`${NAME()}: paused at ${runTimeText(report.now)}.`);
    showRegisters(report);
  }
  // each processor's registers as the run stopped, a register's value in hexadecimal (#6558)
  function showRegisters(rep) {
    const hex = (k, v) => `0x${v.toString(16).toUpperCase().padStart(v > 0xffff ? 6 : /^(W|SP|PC|SR$)/.test(k) ? 4 : 2, '0')}`;
    regs.replaceChildren(...Object.entries(rep.registers || {}).map(([id, r]) => h('section', { class: 'sys-reg', 'data-node': id },
      h('div', { class: 'sys-reg-cap' }, `Registers of ${id} at ${nsText(rep.now / 1e3)}`),
      h('div', { class: 'sys-reg-grid' }, ...Object.entries(r).map(([k, v]) => h('span', { class: 'sys-reg-v', 'data-reg': k, 'data-no-i18n': true }, h('b', {}, k), ` ${hex(k, v)}`))))));
  }
  function pause() { if (timer) timer = null; }
  async function restart() { pause(); ready?.close(); ready = null; report = null; terms.replaceChildren(); wires.replaceChildren(); regs.replaceChildren(); stopped = null; stepOneBtn.hidden = true; setTime(''); runBtn.textContent = '▶ Run'; await prepare(); }

  return {
    runFor, pause, restart, refresh, step,
    state: () => (report ? { ...report, running: !!timer, stopped } : null),
    destroy() { destroyed = true; timer = null; ready?.close(); host.replaceChildren(); },
  };
}
