// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A bench's FPGA board in the System Emulator with the Board Emulator's peripherals (#8051, phase 3a): its LCD (drawn by
// its board's layout, web/js/emulator-board.js mkLcd, its custom characters too), its VGA monitor (640×480) and its serial
// terminal (what its TX pin sent, at the baud rate chosen), painted from what the System's worker says the board showed
// (core/system-emu.js boardStates': lcd, cgram, vga, serial). The VGA monitor and the serial terminal with the compiled
// engine only, as the Board Emulator's; what they have to say in the console. The line typed to its RX pin, the rotary
// encoder, the XADC and the modules are a later phase's.
//
//   const p = fpgaPeripherals({ b, compiled, say, setBaud });
//   mountBoardParts({ …, hasLcd: p.hasLcd, lcdView: p.lcdView, setLcdView: p.setLcdView, vgaDrawn: p.vgaDrawn });
//   p.mount(main); p.wantsVga(); p.paint(shown); p.reset();
import { h } from './ui.js';
import { vgaPins, vgaPixels } from '/core/vga.js';
import { BAUDS, serialText, uartPins } from '/core/uart.js';

const MAX_TEXT = 20000;   // (the characters the terminal keeps, as the Board Emulator's)
const VGA_EVERY = 33;     // (ms: 30 pictures a second at most)

/** The FPGA node `b`'s peripherals (core/system-emu.js emulationBoards' board); compiled: whether its engine is the
 *  compiled one; say(text, level): a message in the console (level 'warn': a warning); setBaud(baud): its serial port's baud rate to the worker. */
export function fpgaPeripherals({ b, compiled, say, setBaud }) {
  const wiring = b.wiring, board = b.board.board;
  const hasLcd = wiring.bits.some(x => x.res.name === 'lcd_e');
  const vgaWired = !!vgaPins(wiring, board);
  const uart = uartPins(wiring);
  let lcdView = null, vga = null, serial = null, last = null;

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
        if (px) { vgaPixels(v.fb, v.palette, px); ctx.putImageData(img, 0, 0); }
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
    const baudSel = h('select', { title: 'The baud rate (8 data bits, no parity, 1 stop bit)', onchange: e => setBaud(Number(e.target.value)) },
      ...BAUDS.map(b => h('option', { value: b, selected: b === 9600 }, `${b} baud`)));
    const clearBtn = h('button', { class: 'btn', onclick: () => { out.textContent = ''; } }, 'Clear');
    main.append(h('div', { class: 'emu-box emu-serial', 'data-module': 'serial' }, h('h4', {}, 'Serial terminal'), h('div', { class: 'emu-serial-bar' }, baudSel, clearBtn), out));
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
      vga?.paint(s?.vga);
      serial?.paint(s?.serial);
    },
    /** Power cycle: its terminal emptied, its monitor dark. */
    reset() { vga?.reset(); serial?.reset(); last = null; },
  };
}
