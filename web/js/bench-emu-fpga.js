// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A bench's FPGA board in the System Emulator with the Board Emulator's peripherals (#8051, phase 3a): its LCD (drawn by
// its board's layout, web/js/emulator-board.js mkLcd, its custom characters too), its VGA monitor (640×480) and its serial
// terminal (what its TX pin sent, at the baud rate chosen), painted from what the System's worker says the board showed
// (core/bench-emu.js boardStates': lcd, cgram, vga, serial). The VGA monitor and the serial terminal with the compiled
// engine only, as the Board Emulator's; what they have to say in the console. Phase 3c: the line typed to its RX pin
// (UART frames at the baud rate chosen), its rotary encoder's turns (ROT_A / ROT_B in quadrature) and its power switch
// (off: dark; on: its design started again), each to the worker (core/bench-host.js `sequence`, `power`: in the run's
// time, queued). Its XADC, Watch and oscilloscope are a later phase's.
//
//   const p = fpgaPeripherals({ b, compiled, say, setBaud, sequence, power });
//   mountBoardParts({ …, hasLcd: p.hasLcd, lcdView: p.lcdView, setLcdView: p.setLcdView, vgaDrawn: p.vgaDrawn, turn: p.turn,
//     powered: p.powered, setPower: p.setPower });
//   p.mount(main); p.wantsVga(); p.paint(shown); p.reset();
import { h } from './ui.js';
import { vgaPins, vgaPixels } from '/core/vga.js';
import { BAUDS, serialText, textBytes, uartFrames, uartPins } from '/core/uart.js';
import { pinOf } from '/core/bench-emu.js';

const MAX_TEXT = 20000;   // (the characters the terminal keeps, as the Board Emulator's)
const VGA_EVERY = 33;     // (ms: 30 pictures a second at most)

/** The FPGA node `b`'s peripherals (core/bench-emu.js emulationBoards' board); compiled: whether its engine is the
 *  compiled one; say(text, level): a message in the console (level 'warn': a warning); setBaud(baud): its serial port's
 *  baud rate to the worker; sequence(steps): levels on its pins in time ([{ dt, pin, level }]); power(on): its power
 *  switch, a promise of { restarted }. */
export function fpgaPeripherals({ b, compiled, say, setBaud, sequence, power }) {
  const wiring = b.wiring, board = b.board.board;
  const hasLcd = wiring.bits.some(x => x.res.name === 'lcd_e');
  const vgaWired = !!vgaPins(wiring, board);
  const uart = uartPins(wiring);
  let lcdView = null, vga = null, serial = null, last = null, on = true;
  const switches = () => [...document.querySelectorAll(`.sys-emu-board[data-node="${b.id}"] .emu-power`)];

  // the VGA monitor: the picture the design scans out, as a monitor finds it in the sync pulses (core/vga.js)
  function mountVga(main) {
    const canvas = h('canvas', { width: 640, height: 480 });
    const nosig = h('div', { class: 'emu-vga-nosig' }, compiled ? 'No signal' : 'The VGA monitor needs the compiled engine (the event-driven one is too slow for a frame)');
    const statEl = h('div', { class: 'emu-vga-stat' });
    main.append(h('div', { class: 'emu-box emu-vga', 'data-module': 'vga' }, h('h4', {}, 'VGA monitor (640×480)'), h('div', { class: 'emu-vga-frame' }, canvas, nosig), statEl));
    const ctx = canvas.getContext('2d');
    const img = ctx?.createImageData(640, 480), px = img ? new Uint32Array(img.data.buffer) : null;
    let asked = 0, seen = '', since = 0, warned = '';
    const dark = () => { ctx?.clearRect(0, 0, 640, 480); nosig.hidden = false; statEl.textContent = ''; seen = ''; };
    return {
      // (a frame asked of the worker at most 30 times a second: 600 KB each)
      wants() { const now = performance.now(); if (!compiled || now - asked < VGA_EVERY) return false; asked = now; return true; },
      paint(v) {
        if (v === undefined) return;   // (not asked this time: the last picture stays)
        if (!v?.status.signal || !v.fb) { dark(); return; }
        nosig.hidden = true;
        if (px) { vgaPixels(v.fb, v.widths, px); ctx.putImageData(img, 0, 0); }
        statEl.textContent = `640×480 · ${v.status.summary}`;
        // (its warnings in the console once they last a second, not those of the first lines it measures, as the Board Emulator's)
        const w = v.status.warnings.join('\n'), now = performance.now();
        if (w !== seen) { seen = w; since = now; }
        else if (w !== warned && now - since >= 1000) { warned = w; for (const t of v.status.warnings) say(`${b.id}: the VGA monitor: ${t}`, 'warn'); }
      },
      reset: dark,
    };
  }

  // the serial terminal: what the design sent on the board's serial port (its TX pin), as text
  function mountSerial(main) {
    const out = h('pre', { class: 'emu-serial-out' });
    let baud = 9600;
    // (the line typed and a CR, frame after frame on its RX pin, #8051 phase 3c: the Board Emulator's)
    const line = h('input', { type: 'text', class: 'emu-serial-in', placeholder: 'Type a line, Enter sends it with CR', spellcheck: false });
    const send = () => {
      const steps = uartFrames(textBytes(`${line.value}\n`), 1e12 / baud).map(f => ({ dt: f.dt, pin: pinOf(uart.rx), level: f.level ? 1 : 0 }));
      line.value = '';
      sequence(steps);
    };
    const sendBtn = h('button', { class: 'btn', onclick: send }, 'Send');
    line.disabled = sendBtn.disabled = !compiled || !uart.rx;
    line.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); send(); } });
    const baudSel = h('select', { title: 'The baud rate (8 data bits, no parity, 1 stop bit)', onchange: e => { baud = Number(e.target.value); setBaud(baud); } },
      ...BAUDS.map(b => h('option', { value: b, selected: b === 9600 }, `${b} baud`)));
    const clearBtn = h('button', { class: 'btn', onclick: () => { out.textContent = ''; } }, 'Clear');
    main.append(h('div', { class: 'emu-box emu-serial', 'data-module': 'serial' }, h('h4', {}, 'Serial terminal'), h('div', { class: 'emu-serial-bar' }, baudSel, clearBtn), out, h('div', { class: 'emu-serial-bar' }, line, sendBtn)));
    const pin = x => (x ? `${x.bit} (pin ${x.loc})` : 'not connected in the UCF');
    if (compiled) say(`${b.id}: the serial terminal: TX: ${pin(uart.tx)} · RX: ${pin(uart.rx)}.`);
    else say(`${b.id}: the serial terminal needs the compiled engine (the event-driven one is too slow for a frame).`, 'warn');
    let prev = -1;
    return {
      paint(got) {
        if (!got?.length) return;
        const r = serialText(got, prev);
        prev = r.prev;
        const t = out.textContent + r.text;
        out.textContent = t.length > MAX_TEXT ? t.slice(-MAX_TEXT) : t;
        out.scrollTop = out.scrollHeight;
      },
      reset() { out.textContent = ''; prev = -1; },
    };
  }

  return {
    hasLcd, lcdView: () => lcdView, setLcdView: v => { lcdView = v; }, vgaDrawn: () => vgaWired,
    /** Its rotary encoder's turn (web/js/emulator-board.js turnKnob's: [{ dt, a, b }], its ROT_A and ROT_B bits). */
    turn: (seq, a, rb) => sequence(seq.flatMap(s => [{ dt: s.dt, pin: pinOf(a), level: s.a }, { dt: s.dt, pin: pinOf(rb), level: s.b }])),
    /** Its power switch: whether it is on; turned on or off (the console saying what it did). */
    powered: () => on,
    async setPower(v) {
      if (v === on) return;
      on = v;
      for (const el of switches()) { el.classList.toggle('on', on); el.setAttribute('aria-checked', String(on)); }
      // (this click's `v`, not `on` after the answer: a click again meanwhile changed it, #8525)
      const r = await power(v);
      if (!v) { vga?.reset(); return; }
      if (!r?.restarted) say(`${b.id}: its design not started again: the event-driven engine cannot (the toolbar's Reset does).`, 'warn');
    },
    /** Its VGA monitor and serial terminal under its board (`main`), when its constraints wire them. */
    mount(main) {
      if (vgaWired) vga = mountVga(main);
      if (uart?.tx) serial = mountSerial(main);
    },
    /** Whether the next run should bring its VGA frame. */
    wantsVga: () => !!vga?.wants(),
    /** What the board showed (`s`: boardStates' of the node) painted: its LCD's text, its VGA frame, its serial text. */
    paint(s) {
      if (s === last) return;   // (each state painted once: its serial bytes are what came since the last)
      last = s;
      if (lcdView && s && 'lcd' in s) lcdView.set(s.lcd, { cgram: s.cgram ?? [] });
      if (lcdView && s?.off) lcdView.set(null);   // (its power switch off: blank)
      vga?.paint(s?.vga);
      serial?.paint(s?.serial);
    },
    /** Power cycle: its terminal emptied, its monitor dark. */
    reset() { vga?.reset(); serial?.reset(); last = null; },
  };
}

/** The bench's Try it's FPGA boards (#8372: no board drawn but the bench's, its LCD there): each one's VGA monitor and
 *  serial terminal, when its constraints wire them, in its box of the Try it panel's body (fpgaSideBoxes' `data-node`),
 *  painted as the System Emulator's board; a Map of node → { wantsVga(), paint(shown), mount(boxes) }. `ready()` the
 *  run's worker, `say(text, level)` the run's message. */
export function fpgaPanelViews(boards, { ready, say }) {
  return new Map(boards.filter(b => b.wiring).map(b => {
    const r = () => ready();
    const p = fpgaPeripherals({ b, compiled: r().inputs.plan.fpga.find(f => f.id === b.id)?.engine !== 'event', setBaud: baud => r()?.baud?.(b.id, baud),
      sequence: s => r()?.sequence?.(b.id, s), power: on => r()?.power?.(b.id, on), say });
    return [b.id, { wantsVga: p.wantsVga, paint: s => p.paint(s), setPower: on => p.setPower(on), powered: () => p.powered(), mount: boxes => { const box = boxes.querySelector(`[data-node="${CSS.escape(b.id)}"]`); if (box) p.mount(box); } }];
  }));
}
