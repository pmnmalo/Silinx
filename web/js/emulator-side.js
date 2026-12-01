// The Board Emulator's VGA monitor and side panel (#405: out of mountEmulator in emulator.js): the picture the design
// scans out on the VGA connector (#420), the signals watched and the timing generics; what it has to say (the engine
// that runs the design and why, the timing's scale, the ports on no pin of the board, the VGA monitor's warnings) goes
// to the console (note(text, kind), #2718), its log too (web/js/messages.js follows it). The side panel is at the right of the board, as the diagram editors'
// Properties, folded as theirs (side-fold.js, #2666); over the board on a narrow window, shown by the bar's ☰ Properties
// (#2713).
import { h } from './dom.js';
import { vgaPixels } from '/core/vga.js';
import { mountSideFold } from './side-fold.js';
import { mountEmuXadc } from './emulator-xadc.js';
import { mountEmuScope } from './emulator-scope.js';
import { watchChoices, emulatorViewOf, withEmulatorView, resolveEmulatorView } from '/core/emulator-view.js';

/** { logEl, side, watched, xadc } of mountEmulator (compiled(), engineNote(), powered(), running(), vgaView(): its current values). */
export function mountEmuSide(ctx) {
  const {
    board, design, engine, timing, title, after, clockSigs, compiled, engineNote, main, note, powered, refresh, root, running, sim,
    vgaView, vgaWired, wiring, setVgaView, view = null
  } = ctx;

  if (vgaWired) {
    const canvas = h('canvas', { width: 640, height: 480 });
    const nosig = h('div', { class: 'emu-vga-nosig' }, compiled() ? 'No signal' : 'The VGA monitor needs the compiled engine (the event-driven one is too slow for a frame)');
    const statEl = h('div', { class: 'emu-vga-stat' });
    const box = h('div', { class: 'emu-box emu-vga', 'data-module': 'vga' }, h('h4', {}, 'VGA monitor (640×480)'), h('div', { class: 'emu-vga-frame' }, canvas, nosig), statEl);
    main.append(box);
    const shown = () => box.style.display !== 'none';   // (hidden, #2522: no picture fetched or drawn)
    const ctx = canvas.getContext('2d');
    const img = ctx?.createImageData(640, 480), px = img ? new Uint32Array(img.data.buffer) : null;
    let drawn = 0, warned = '', seen = '', since = 0;
    const dark = () => { ctx?.clearRect(0, 0, 640, 480); nosig.hidden = false; statEl.textContent = ''; seen = ''; };
    setVgaView({
      shown,
      draw() {
        if (!shown()) return;
        if (!compiled() || !powered()) { dark(); return; }
        const v = sim.vga();
        if (!v?.status.signal || !v.fb) { dark(); return; }
        const now = performance.now();
        if (now - drawn < 33 && running()) return;   // (30 pictures a second at most)
        drawn = now;
        nosig.hidden = true;
        if (px) { vgaPixels(v.fb, v.palette, px); ctx.putImageData(img, 0, 0); }
        statEl.textContent = `640×480 · ${v.status.summary}`;
        // its warnings in the console (#2718), once they last a second (not those of the first lines it measures)
        const w = v.status.warnings.join('\n');
        if (w !== seen) { seen = w; since = now; }
        else if (w !== warned && now - since >= 1000) { warned = w; for (const t of v.status.warnings) note(`the VGA monitor: ${t}`, 'warn'); }
      },
    });
  }

  // side: watch, timing generics, log (hidden: in the console)
  const side = h('aside', { class: 'emu-side' }, h('div', { class: 'asm-cap' }, 'Properties'));
  main.after(side);
  mountSideFold({ root, side, key: 'silinx.emulator.props.folded' });
  // the Watch (#6812): each signal by its name from the top (core/emulator-view.js), its whole path its tip, the name
  // wrapped rather than cut; a one-bit signal's row puts it on the oscilloscope's CH1 or CH2; kept in the project
  const watchBody = h('tbody');
  const watched = [];
  const sigList = watchChoices(design);
  const sigSel = h('select', { class: 'emu-watch-add', style: { maxWidth: '100%' }, title: 'A signal of the design to watch, by its name from the top (its whole path in its tip)' },
    h('option', { value: '' }, 'Add a signal to watch…'), ...sigList.map((c, i) => h('option', { value: String(i), title: c.full, 'data-no-i18n': '' }, c.name)));
  let scope = null;   // (the oscilloscope, mounted below)
  const saveWatch = () => view?.setProject(withEmulatorView(view.project(), view.module, { watch: watched.map((w) => w.c.name) }));
  function addWatch(c) {
    if (!c || watched.some((w) => w.s === c.s)) return;
    const val = h('td', { class: 'emu-watch-val' });
    const toScope = (k) => h('button', { class: `emu-watch-ch emu-watch-ch${k + 1}`, title: `Show this signal on the oscilloscope's CH${k + 1}`,
      onclick: () => { scope?.setChannel(k, c.name); } }, `CH${k + 1}`);
    const tr = h('tr', {}, h('td', { class: 'emu-watch-name', title: c.full, 'data-no-i18n': '' }, c.name), val,
      h('td', { class: 'emu-watch-keys' }, ...(c.s.t?.w === 1 && scope ? [toScope(0), toScope(1)] : []),
        h('a', { href: '#', title: 'Remove', onclick: (e) => { e.preventDefault(); tr.remove(); watched.splice(watched.findIndex((w) => w.s === c.s), 1); saveWatch(); watchChanged(); } }, '✕')));
    watched.push({ s: c.s, c, val });
    watchBody.append(tr);
  }
  sigSel.addEventListener('change', () => {
    const c = sigList[Number(sigSel.value)];
    sigSel.value = '';
    if (!c || watched.some((w) => w.s === c.s)) return;
    addWatch(c);
    saveWatch();
    watchChanged();
  });
  // (the compiled engine: the worker sends the watched signals' values with each run; paused, a run of no cycle)
  function watchChanged() {
    if (!compiled()) { refresh(); return; }
    sim.watch(watched.map((w) => w.s));
    if (!running()) after(sim.advance(0));
  }
  side.append(h('div', { class: 'emu-box emu-watch' }, h('h4', {}, 'Watch'), sigSel,
    h('table', {}, h('colgroup', {}, h('col'), h('col', { class: 'emu-watch-val-col' }), h('col', { class: 'emu-watch-keys-col' })), watchBody)));
  if (timing?.gens?.length) {
    const used = new Map((design.top.params || []).map((p) => [p.name, Number(p.value?.v ?? 0)]));
    side.append(h('div', { class: 'emu-box' }, h('h4', {}, timing.scale > 1 ? `Timing ÷${timing.scale.toLocaleString()} (emulation only)` : 'Timing generics'),
      h('table', {}, h('tbody', {}, ...timing.gens.map((g) => h('tr', {}, h('td', {}, g.name), h('td', { style: { textAlign: 'right' } }, g.value.toLocaleString()),
        h('td', { style: { textAlign: 'right' } }, timing.scale > 1 ? `→ ${(used.get(g.name) ?? 0).toLocaleString()}` : '')))))));
  }
  const logEl = h('div', { class: 'emu-log' });
  side.append(h('div', { class: 'emu-box' }, h('h4', {}, 'Messages'), logEl));
  // what it says of the design, in the console (#2718): the engine and why, the timing, the ports on no pin of the board;
  // the display's persistence only when a digit's anode is on a pin (#5292)
  const digits = wiring.bits.some((b) => b.kind === 'an');
  const persist = 'display digit keeps the last pattern it showed between its refreshes, as your eye does on the real board.';
  note(compiled()
    ? 'the design is compiled (its netlist, by Yosys) and runs at up to the board\'s clock rate; registers without an initial value start at 0, as on the FPGA; '
      + `the event-driven engine shows X values and the design's messages.${digits ? ` Each ${persist}` : ''}`
    : 'the design is simulated from its HDL (behavioural RTL) at a reduced clock rate; registers without an initial value start at 0, as on the FPGA'
      + (digits ? `; each ${persist}` : '.'));
  if (engineNote()) note(`not compiled (${engineNote()}): the event-driven simulator runs the design.`, 'warn');
  else if (engine?.auto && !compiled()) note(`the event-driven engine by default on this device (${engine.auto}): choose Engine ▸ Compiled to run the design at the board's real speed.`);
  for (const w of compiled()?.warnings || []) note(`compiled engine: ${w}`, 'warn');
  if (timing?.gens?.length) {
    note(timing.scale > 1
      ? `the timing generics divided by ${timing.scale.toLocaleString()} so that counters, dividers and debouncers advance at the emulator's speed (about 10^5 clock cycles per second instead of 50 MHz). The design and the bitstream are not changed.`
      : compiled() ? 'the timing generics at their real values: the compiled engine runs the design at up to the board\'s clock rate.'
        : 'the timing generics at their real values: at the emulator\'s speed, a design that counts millions of cycles moves very slowly.');
  }
  const unm = wiring.unmapped.filter((u) => !clockSigs.has(design.top.ports.find((p) => p.name === u.port)?.sig));
  if (unm.length) note(`${unm.length} port bit(s) have no LOC on a ${board.name} resource (inputs are held at 0): ${unm.map((u) => `${u.bit}${u.loc ? ` (${u.loc})` : ''}`).join(', ')}.`, 'warn');

  // (a design's XADC: its analog inputs, #5385, emulator-xadc.js)
  const xadc = mountEmuXadc({ design, sim, side, compiled, refresh });
  // (an oscilloscope on the design's signals, #5383, emulator-scope.js)
  scope = mountEmuScope({ design, sim, side, compiled, note, view });
  // (the project's Watch, #6812: its signals again, those no longer in the design said)
  const saved = view ? emulatorViewOf(view.project(), view.module) : {};
  if (saved.watch?.length) {
    const r = resolveEmulatorView({ watch: saved.watch }, design);
    r.watch.forEach(addWatch);
    if (r.missing.length) note(`the Watch's signals ${r.missing.map((n) => `'${n}'`).join(', ')}: no longer in the design, left out.`, 'warn');
    // (once the emulator is mounted: its painting is defined after the side panel)
    if (r.watch.length) Promise.resolve().then(watchChanged);
  }
  return { logEl, side, watched, xadc, scope };
}
