// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The System Emulator's BBC micro:bit v2 (#6646): its front, 52 × 42 mm at 8 pixels a millimetre. The touch logo is at the
// top, the 5×5 LED display in the middle, buttons A and B on either side, and the edge connector along the bottom: its
// five rings (0, 1, 2, 3V, GND) and the strips of its other pins, each pin's level shown (lit high, dark low, hollow
// floating). The display's LEDs are lit by its outputs LED00…LED44. Buttons A and B are pressed on P5 and P11 (0 while
// held), unless a link drives those pins. Its drawing (microbitArt) is the Circuit editor's part's too, its edge's pins
// where the part has them (core/circuit-boards.js). A first drawing: #6646's phase 2 makes it the board's own (#5636).
import { boardFrame, svgText } from './emulator-pcb.js';
import { ledLook } from './emulator-paint.js';
import { MICROBIT_LEDS } from '/core/system-sim-nrf52.js';
import { BOARD_ART, BOARD_PARTS } from '/core/circuit-boards.js';

const C = { pcb: '#1b1d1f', edge: '#050505', gold: '#c9a54a', silk: '#f2f2f2', button: '#2a2a2a' };
const RINGS = new Set(['P0', 'P1', 'P2', '3V', 'GND']);
// the display's LEDs: 5 columns and rows, 38 pixels apart, around the board's middle
const LED_AT = (W, i) => ({ x: W / 2 + ((i % 5) - 2) * 38, y: 150 + (Math.floor(i / 5) - 2) * 38 });
const BUTTONS = [['A', 'P5', 46], ['B', 'P11', -46]];

/** The board's drawing, the Board Emulator's and the Circuit editor's (core/circuit-boards.js: BOARD_ART, its edge's
 *  pins): { art (an SVG's body), W, H, at(pin) its place, led(i) its display's LED i's place, buttons ([name, pin, x]) }. */
export function microbitArt() {
  const a = BOARD_ART['microbit-v2'], part = BOARD_PARTS.find(p => p.type === 'microbit-v2');
  const W = a.w, H = a.h, edge = a.pin1[1] - 30;
  const at = name => { const q = part.pins.find(p => p.name === name); return { x: a.pin1[0] + q.dx * a.pitch, y: a.pin1[1] + q.dy * a.pitch }; };
  // the edge connector: a gold strip a pin, its rings' holes and their names (0, 1, 2, 3V, GND)
  const strips = part.pins.map(q => {
    const { x } = at(q.name), ring = RINGS.has(q.name);
    return `<rect x="${x - 6}" y="${ring ? edge - 6 : edge + 8}" width="12" height="${H - (ring ? edge - 6 : edge + 8)}" fill="${C.gold}"/>`
      + (ring ? `<circle cx="${x}" cy="${edge + 6}" r="8" fill="${C.gold}"/><circle cx="${x}" cy="${edge + 6}" r="4.5" fill="${C.edge}"/>` + svgText(q.name === 'GND' ? x + 3 : x, edge - 12, q.name.replace(/^P/, ''), { size: 11, fill: C.silk, anchor: q.name === 'GND' ? 'end' : 'middle' }) : '');
  }).join('');
  const leds = MICROBIT_LEDS.map((_, i) => { const { x, y } = LED_AT(W, i); return `<rect x="${x - 4}" y="${y - 7}" width="8" height="14" rx="1" fill="#3a2a2a"/>`; }).join('');
  const buttons = BUTTONS.map(([t, , dx]) => { const x = dx > 0 ? dx : W + dx; return `<rect x="${x - 26}" y="124" width="52" height="52" rx="4" fill="${C.button}"/>` + svgText(x, 106, t, { size: 18, fill: C.silk }); }).join('');
  // the touch logo: its outline, the micro:bit's two eyes
  const logo = `<rect x="${W / 2 - 34}" y="24" width="68" height="34" rx="17" fill="none" stroke="${C.gold}" stroke-width="5"/>`
    + `<circle cx="${W / 2 - 15}" cy="41" r="5" fill="${C.gold}"/><circle cx="${W / 2 + 15}" cy="41" r="5" fill="${C.gold}"/>`;
  const art = `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="18" fill="${C.pcb}" stroke="${C.edge}" stroke-width="2"/>`
    + logo + leds + buttons + strips;
  return { art, W, H, at, led: i => LED_AT(W, i), buttons: BUTTONS.map(([t, pin, dx]) => [t, pin, dx > 0 ? dx : W + dx]) };
}

/** The board drawn: { wrap, paint(shown) } (shown: core/system-emu.js boardStates' { pins } of the board); `emu` its
 *  emulated board (its inputs: buttons A and B pressed only on a free pin), `set(pin, level)` drives a pin. */
export function microbitLayout({ h, emu, title, set }) {
  const board = emu.board, { art, W, H, at, led: ledAt, buttons } = microbitArt();
  const { put, wrap } = boardFrame({ h, W, H, art, board, title, clockNote: `${board.mcu}, MicroPython (behavioural)` });
  const dots = new Map(), leds = new Map();
  for (const p of board.pins) {
    const { x, y } = at(p);
    const dot = h('div', { class: 'sys-pin', 'data-pin': p, title: p });
    dots.set(p, dot);
    put(dot, x, y - 6);
  }
  MICROBIT_LEDS.forEach((l, i) => {
    const { x, y } = ledAt(i);
    const led = h('div', { class: 'emu-led sys-mb-led', 'data-led': l, title: l });
    leds.set(l, led);
    put(led, x, y - 8);
  });
  const free = new Set((emu.inputs || []).filter(x => x.kind === 'pin').map(x => x.pin));
  for (const [t, pin, x] of buttons) {
    const btn = h('div', { class: 'sys-mb-btn', 'data-button': t, title: `Button ${t} (${pin})` });
    if (free.has(pin)) {
      const up = () => { if (btn.classList.contains('pressed')) { btn.classList.remove('pressed'); set(pin, null); } };
      btn.addEventListener('pointerdown', e => { e.preventDefault(); btn.setPointerCapture?.(e.pointerId); btn.classList.add('pressed'); set(pin, 0); });
      btn.addEventListener('pointerup', up);
      btn.addEventListener('pointercancel', up);
    } else btn.classList.add('sys-mb-btn-off');
    put(btn, x, 133);
  }
  let shownKey = '';
  return {
    wrap,
    paint(s) {
      const key = s ? JSON.stringify(s) : '';
      if (key === shownKey) return;
      shownKey = key;
      for (const [p, dot] of dots) { const v = s?.pins?.[p]; dot.classList.toggle('high', v === 1); dot.classList.toggle('low', v === 0); }
      for (const [l, led] of leds) { const on = s?.pins?.[l] === 1; led.classList.toggle('on', on); Object.assign(led.style, ledLook(on ? 1 : 0, 'red')); }
    },
  };
}
