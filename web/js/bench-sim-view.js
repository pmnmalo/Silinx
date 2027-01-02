// The System's simulation view (#4701, docs/SPECIFICATION.md): Simulate Bench's and Simulate Device's document. Its System
// made ready (core/bench-run.js: the FPGA nodes' modules compiled by Yosys, the firmware read: `prepare`, the page's),
// then run in its Web Worker (web/js/bench-remote.js) in slices (Run, Pause, Run 100 ms, Restart), its time in the
// panel's bar; a
// serial terminal for each terminal node (its text received, a line typed sent with Enter), the link inspector (each
// wire's decoded bytes with their times), each processor's registers when the run stops (#6558), a processor stopped
// (#6565, #6609: at a breakpoint, by Pause) its steps (Step Into, Step Over, Step Out, Run to Cursor: the line of
// `cursor(file)`, its editor's) and its call stack and memory, and the System's waves in
// the waveform viewer (`openWaves`). The nodes' and the
// decoders' warnings go to the console (`onMessage`), never into the panel (docs/UI-GUIDELINES.md).
//
//   const v = mountSystemSim(host, { system: () => model, prepare(model, signal) -> run (startSystemRun's) | { error }, onMessage(text, level),
//     openWaves(design, now, name), ms() (its run's time, #5581), name() (Simulate Bench, Simulate Device <id>), status (a
//     document's status line, its time there), cursor(file) (its editor's cursor's line, #6609), onStop(stopped) (a processor
//     stopped at a line, { file, line }, or null when the run goes on, #9165: its line marked in its editor) });
//     lost ([addresses], #4690: the breakpoints by address of the view this one takes the place of, said once);
//     setTriggers(signals, apply) (its triggers changed by the user, #5497: apply(list) gives the run the new ones)
//   v.restart(); v.runFor(ps); v.step(mode); v.pause(); v.state(); v.held(); v.stats(); v.addresses(); v.destroy();
//
// Its run (#6255): the worker's slices one after another, the panel redrawn once a frame at most (a wire's section only
// when its traffic changed), held while the view is not seen (another document tab, the page hidden) with the Board
// Emulator's When hidden setting at Pause (web/js/when-hidden.js), as the System Emulator's.
import { h } from './ui.js';
import { t as tr } from './i18n.js';
import { bytesText, runTimeText, termCaption, esp32EngineText } from '/core/bench-run.js';
import { usText, byteText } from '/core/bench-decode.js';
import { unsaid } from '/core/bench-said.js';
import { stopText } from '/core/bench-breaks.js';
import { stackText } from '/core/bench-debug.js';
import { stepButtons, registerSections, debugSections, showCode } from './bench-debug-view.js';
import { nextFrame, watchSeen } from './when-hidden.js';

const SLICE = 5e9;        // a slice of the run, the worker's (ps): 5 ms
const SHOWN = 200;        // a wire's last bytes shown

export function mountSystemSim(host, opts) {
  let ready = null, report = null, preparing = null, target = 0, timer = null, destroyed = false, said = new Map(), saidDecoded = new Set(), stopped = null, lag = null;
  // (its breakpoints by address, #4690, of its run alone: a processor's id and an address each; those of the run before)
  const addresses = new Map();
  let lost = opts.lost ?? [];
  const gone = new AbortController();   // (the view closed: what it makes ready still, given up, #9248)
  const btn = (label, title, onclick, cls = '') => h('button', { type: 'button', class: `asm-btn ${cls}`, title, onclick }, label);
  const runBtn = btn('▶ Run', 'Run the bench until Pause', () => (timer || landing() ? pauseRun() : runFor(Infinity)), 'sys-run');
  // (its run's time the Simulation Properties', 100 ms by default, #5581; `name` what the run is called: Simulate Bench,
  // Simulate Device <id>)
  const ms = () => opts.ms?.() ?? 100, NAME = () => opts.name?.() ?? 'Simulate Bench';
  const stepBtn = btn(`Run ${ms()} ms`, `Run the bench for ${ms()} ms`, () => runFor(ms() * 1e9), 'sys-run-for');
  // (the stopped processor's steps, #6565, #6609: shown only while one is stopped; web/js/bench-debug-view.js)
  const { buttons: steps, show: showSteps } = stepButtons(btn, mode => step(mode));
  const resetBtn = btn('Restart', 'Restart the bench from time 0 (its modules compiled again)', () => restart(), 'sys-restart');
  const wavesBtn = btn('Waves', 'Show the bench\'s waves in the waveform viewer', async () => { if (!ready) return; const w = await ready.waves(); opts.openWaves?.(w.design, w.now, opts.system().name); }, 'sys-waves');
  // (its triggers, #5497: on the signals of the run made ready, from then on)
  const trigBtn = btn('Triggers…', 'What stops the run: a pin\'s edge, a UART byte, an SPI or an I²C transfer', async () => {
    const run = await prepare();
    // (given to the run before the project is saved: a Run right after OK has them)
    if (run) await opts.setTriggers?.(run.signals, list => ready?.triggers(list));
  }, 'sys-triggers');
  const timeEl = h('span', { class: 'sys-sim-time' }, '');
  // (its time: a document's status line, #5581's Simulate Bench, else its bar's)
  const setTime = t => { if (opts.status) opts.status.set(t ? [t] : []); else timeEl.textContent = t; };
  if (opts.status) timeEl.hidden = true;
  setTime('');   // (its document's run before this one: its time gone at once, not once this one starts, #10201)
  const terms = h('div', { class: 'sys-terms' });
  const wires = h('div', { class: 'sys-wires' });
  const regs = h('div', { class: 'sys-regs' });   // (each processor's registers when the run stops, #6558)
  const dbg = h('div', { class: 'sys-regs sys-dbg' });   // (the stopped processor's call stack and memory, #6609)
  host.replaceChildren(h('div', { class: 'sys-sim-bar' }, runBtn, stepBtn, ...steps, resetBtn, wavesBtn, ...(opts.setTriggers ? [trigBtn] : []), timeEl), h('div', { class: 'sys-sim-body' }, terms, wires, regs, dbg));
  const say = (text, level = 'info') => opts.onMessage?.(text, level);
  // (the panel's next redraw, a frame's cancel; the run waiting to be seen again, its wake; the slices run and the
  // panel's redraws, stats())
  let frame = null, wake = null, slices = 0, draws = 0;
  const seen = watchSeen(host, () => { if (!seen.held()) { wake?.(); wake = null; } });
  const draw = () => { frame ??= nextFrame(() => { frame = null; refresh(); }); };
  const flush = () => { frame?.(); frame = null; refresh(); };
  // (each wire's section and what it shows, drawn again only when that changed)
  const wireEls = new Map();

  // the System made ready (once, again after Restart): its terminals' and wires' places
  let failedToStart = false;   // (its last preparation, in error)
  async function prepare() {
    if (ready) return ready;
    failedToStart = false;
    preparing ??= (async () => {
      setTime(''); say(`${NAME()}: compiling…`);   // (in the console; the status line empty until the time is known, #6256)
      const r = await opts.prepare(opts.system(), gone.signal);
      if (destroyed) { r.close?.(); return null; }   // (#6249: its worker closed with the view)
      if (r.error) { failedToStart = true; say(`ERROR: ${NAME()}: ${r.error}`, 'error'); setTime(''); return null; }
      ready = r; said = new Map(); saidDecoded = new Set();
      say(`${NAME()}: ${r.nodes.join(', ')} ready, ${r.wires.length} wire(s).`);
      for (const [id, b] of Object.entries(r.engines ?? {})) say(`${NAME()}: ${esp32EngineText(id, b)}.`);   // (#5658)
      if (lost.length) say(`${NAME()}: its breakpoints by address (${lost.map(a => `0x${a.toString(16)}`).join(', ')}) were the last run's alone: none in this one.`);
      lost = [];
      for (const l of r.said ?? []) say(`${NAME()}: ${l}.`);   // (its real boards, on their ports, #9248)
      for (const l of r.warned ?? []) say(`WARNING: ${NAME()}: ${l}`, 'warn');   // (an older QEMU, #11695)
      report = (await r.run(0)).report;
      r.hold?.();   // (its clock from the run's start)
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
    draws++;
    const els = rep.traffic.map(t => {
      const key = `${t.total ?? t.bytes?.length}/${t.bytes?.length}/${t.bytes?.at(-1)?.t}/${t.changes}`, was = wireEls.get(t.wire);
      if (was?.key === key) return was.el;
      const el = wireSection(t);
      wireEls.set(t.wire, { key, el });
      return el;
    });
    if (els.length !== wires.children.length || els.some((el, i) => wires.children[i] !== el)) wires.replaceChildren(...els);
    // (the nodes' errors and warnings, each once, wherever the rebuilt lists have them, #6248; then the decoders' once each)
    // (the stimulus's assertions in the order they were checked, #6555: one that did not hold an ERROR, not twice)
    const asserts = rep.asserts || [];
    const lines = [...rep.errors.filter(e => !asserts.some(a => a.text === e)).map(e => ['ERROR', e, 'error']), ...rep.warnings.filter(w => !rep.traffic.some(t => t.decoded.includes(w))).map(w => ['WARNING', w, 'warn']), ...asserts.map(a => (a.ok ? ['', a.text, 'info'] : ['ERROR', a.text, 'error']))];
    for (const [tag, text, level] of unsaid(lines, said)) say(`${tag ? `${tag}: ` : ''}${NAME()}: ${text}`, level);
    for (const w of rep.traffic.flatMap(t => t.decoded)) if (!saidDecoded.has(w)) { saidDecoded.add(w); say(`WARNING: ${NAME()}: ${w}`, 'warn'); }
  }

  // a wire's section: its caption, a UART's last bytes (their text, each byte with its time)
  const wireSection = t => h('section', { class: 'sys-wire', 'data-wire': t.wire },
    h('div', { class: 'sys-wire-cap' }, `${t.wire}: ${t.from} → ${t.to} · ${t.kind === 'uart' ? `${t.baud} ${t.frame} · ${t.total ?? t.bytes.length} B` : `${t.changes} ${tr('change(s)')}`}`),
    t.kind === 'uart' ? h('div', { class: 'sys-wire-text' }, bytesText(t.bytes.slice(-SHOWN))) : null,
    t.kind === 'uart' ? h('div', { class: 'sys-wire-bytes' }, ...t.bytes.slice(-SHOWN).map(b => h('span', { class: `sys-byte${b.error ? ' err' : ''}`, title: `${usText(b.t)}${b.error ? `: a ${b.error} error` : ''}` }, byteText(b.byte)))) : null);

  // the run about to go on: the bench made ready, a stopped processor resumed; false: it does not (`off()`: Pause or
  // Restart clicked meanwhile)
  async function start({ mode, line }, off) {
    const run = await prepare();
    if (!run || off()) return false;
    // (on from a stop, or a step of it, #6565, #6609; a line with no instruction to run to: said, still stopped)
    if (stopped) {
      const r = await run.resume({ mode, line });
      if (ready !== run) return false;
      if (r?.error) { say(`ERROR: ${NAME()}: Run to Cursor: ${r.error}`, 'error'); return false; }
      stopped = null; showSteps(false); dbg.replaceChildren(); opts.onStop?.(null);
      if (off()) return false;
    }
    timer = true;
    return true;
  }
  let starting = null, asked = 0;   // (a run about to go on, until it does; how long it is asked for)
  // (the bench whose slices are being run, until the last one has landed; paused, its last slice still in the worker, #10668)
  let looping = null;
  const landing = () => !timer && !!ready && looping === ready;
  /** Run for `ps` from now (Infinity: until Pause), in slices. Asked again before it goes on (a click while the bench is
   *  made ready): one run, the longer of the two; Pause or Restart before it goes on: it does not (#10201). Asked while the
   *  last slice before a Pause is in the worker: the same run on from there (#10668). */
  async function runFor(ps, { mode = 'continue', line = null } = {}) {
    if (timer) return;
    opts.onRunStart?.();   // (its row's mark, #11307)
    if (landing()) { timer = true; target = report.now + ps; return; }
    if (starting) { asked = Math.max(asked, ps); return; }
    asked = ps;
    const mine = starting = {};
    let on = false;
    try { on = await start({ mode, line }, () => starting !== mine); }
    catch (e) { opts.onRunEnd?.({ errors: 0, at: null, ended: false, threw: true }); throw e; } finally { if (starting === mine) starting = null; }
    if (!on) { if (!starting && !timer) opts.onRunEnd?.({ errors: 0, at: failedToStart ? null : report?.now ?? 0, ended: false, threw: failedToStart }); return; }
    target = report.now + asked;
    runBtn.textContent = '⏸ Pause';
    const run = looping = ready;
    let finished = false, threw = false;
    while (timer && !destroyed && ready === run) {
      // (not seen, its When hidden Pause: held, on from where it was when seen again)
      if (seen.held()) { run.hold?.(); await new Promise(r => { wake = r; }); continue; }
      let st;
      try { st = await run.run(Math.min(target, report.now + SLICE)); } catch (e) { threw = true; say(`ERROR: ${NAME()}: ${e.message}`, 'error'); break; }
      if (ready !== run) return;
      report = st.report;
      lag = st.lag ?? null;
      slices++;
      draw();
      if (st.stopped) { stopped = st.stopped; break; }
      if (st.finished || report.now >= target) { finished = !!st.finished; break; }
    }
    if (ready === run) { stop(); opts.onRunEnd?.({ errors: report.errors.length, at: report.now, ended: finished || report.now >= target, finished, threw }); }
  }
  // a step of the stopped processor ('into', 'over', 'out', 'instruction'; 'cursor': to its editor's cursor's line), then stopped again
  function step(mode = 'into') {
    if (!stopped?.node || timer) return null;   // (a trigger's stop: no processor's, #5497)
    if (mode !== 'cursor') return runFor(Infinity, { mode });
    const line = stopped.file ? opts.cursor?.(stopped.file) : null;
    if (!line) { say(`ERROR: ${NAME()}: Run to Cursor: ${stopped.file ? `${stopped.file} is not open in an editor` : 'its program has no source'}`, 'error'); return null; }
    return runFor(Infinity, { mode, line });
  }
  // Pause: a processor with a source stopped where it runs (its steps then offered, #6609), else the run paused
  async function pauseRun() {
    if (!timer) return;
    const r = await ready?.pause?.().catch(() => null);
    if (!r?.node) { timer = null; wake?.(); wake = null; }
  }
  // (a run stopped: each SPI and I²C link's transfers and a register map's accesses, the MCP's lines, #5288; a circuit
  // node's lamps, #5215)
  const busLines = rep => rep.lines.filter(l => l.startsWith('circuit ') || [...(rep.spi || []), ...(rep.i2c || []), ...(rep.regs || [])].some(x => l.startsWith(`${x.link} (`)));
  function stop() {
    timer = looping = null; runBtn.textContent = '▶ Run';
    ready?.hold?.();   // (its real boards' wall clock, #9248)
    if (!report) return;
    flush();
    for (const l of busLines(report)) say(`${NAME()}: ${l}`);
    // (a node still starting when the run reached its time, #8606: its boot time said, the MCP's line)
    if (report.now >= target) for (const x of report.starting ?? []) say(`${NAME()}: ${x.text}`);
    // (a processor at a breakpoint, #6565: said, its steps offered, its call stack said; #6609)
    // (its line a link of the console's, to the source: the view stays in front)
    if (stopped) { say(`${NAME()}: ${stopText(stopped)}.`); if (report.debug?.stack) say(`${NAME()}: Call stack: ${stackText(report.debug.stack)}.`); showSteps(!!stopped.node, !!report.debug?.code?.length); opts.onStop?.(stopped); }
    else say(`${NAME()}: paused at ${runTimeText(report.now)}.`);
    if (lag) say(`${NAME()}: ${lag}.`);
    showRegisters(report);
    showDebug(report.debug);
  }
  // the stopped processor's call stack and memory, or its variables (#6609, #6619); each processor's registers (#6558)
  const showDebug = d => {
    dbg.replaceChildren(...debugSections(d, { onBreak: async (addr, on) => {
      const run = ready, r = await run?.breakAt(d.node, addr, on);
      if (!r || ready !== run) return false;
      if (r.error) { say(`ERROR: ${NAME()}: ${r.error}`, 'error'); return false; }
      if (on) addresses.set(`${d.node} ${addr}`, addr); else addresses.delete(`${d.node} ${addr}`);
      return true;
    } }));
    if (d?.code) showCode(dbg);
  };
  const showRegisters = rep => regs.replaceChildren(...registerSections(rep));
  function pause() { timer = starting = null; wake?.(); wake = null; }
  const setAddresses = () => [...new Set(addresses.values())].sort((a, b) => a - b);
  async function restart() { pause(); opts.onRunEnd?.({ errors: 0, at: 0, ended: false }); lost = [...new Set([...lost, ...setAddresses()])]; addresses.clear(); ready?.close(); ready = null; report = null; terms.replaceChildren(); wires.replaceChildren(); wireEls.clear(); regs.replaceChildren(); dbg.replaceChildren(); if (stopped) opts.onStop?.(null); stopped = null; showSteps(false); setTime(''); runBtn.textContent = '▶ Run'; await prepare(); }

  return {
    runFor, pause, restart, refresh, step,
    state: () => (report ? { ...report, running: !!timer || landing(), stopped } : null),
    /** Its breakpoints by address (#4690), or those of the run before not said yet. */
    addresses: () => [...new Set([...lost, ...setAddresses()])],
    /** Whether its run is held now (not seen, its When hidden Pause). */
    held: () => !!timer && seen.held(),
    /** The slices run and the panel's redraws since it was mounted (#6255: a redraw a frame at most). */
    stats: () => ({ slices, draws }),
    destroy() { if (stopped) opts.onStop?.(null); destroyed = true; gone.abort(); timer = null; frame?.(); frame = null; wake?.(); wake = null; seen.destroy(); ready?.close(); host.replaceChildren(); },
  };
}
