// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The System Emulator's BBC micro:bit v2 (#6646): its front as it is (web/js/emulator-microbit-art.js), each LED of its
// display lit at its brightness (0 to 9), each pin of its edge connector its level (lit high, dark low, hollow floating).
// Buttons A and B are held by a press (their pins P5 and P11 at 0, unless a link drives them), its touch logo too (LOGO).
// Under it, its sensors (core/microbit-sense.js): its accelerometer's x, y and z (mg) and the gesture they make, a Shake
// held while pressed, its compass's field x, y and z (nT) and its heading (#7097), the light on its display, its
// microphone's sound level, its temperature; each set through the
// System's worker as the Explorer 16/32's potentiometer is. Its speaker's tone and its radio said (phase 3), the audio's
// sound playing with its tone (#7098).
import { boardFrame } from './emulator-pcb.js';
import { ledLook } from './emulator-paint.js';
import { MICROBIT_LEDS } from '/core/bench-sim-nrf52.js';
import { holdable, sensorControls } from './microbit-sensors.js';
import { microbitArt, microbitLedAt, microbitPinAt, MICROBIT_BUTTONS, MICROBIT_LOGO } from './emulator-microbit-art.js';

/** The board drawn: { wrap, paint(shown) } (shown: core/bench-emu-microbit.js microbitState's: its pins, its display's
 *  brightness, its sensors); `emu` its emulated board (its inputs: buttons A and B pressed only on a free pin), `set(pin,
 *  value)` drives a pin or sets a sensor. */
export function microbitLayout({ h, emu, title, set }) {
  const board = emu.board, { art, W, H } = microbitArt();
  const { put, wrap } = boardFrame({ h, W, H, art, board, title, clockNote: `${board.mcu}, MicroPython (behavioural)` });
  const dots = new Map(), leds = [];
  for (const p of board.pins) {
    const { x, y } = microbitPinAt(p);
    const dot = h('div', { class: 'sys-pin', 'data-pin': p, title: p });
    dots.set(p, dot);
    put(dot, x, y - 6);
  }
  MICROBIT_LEDS.forEach((l, i) => {
    const { x, y } = microbitLedAt(i % 5, Math.floor(i / 5));
    const led = h('div', { class: 'emu-led sys-mb-led', 'data-led': l, title: l });
    leds.push(led);
    put(led, x, y - 7);
  });
  const free = new Set((emu.inputs || []).filter(x => x.kind === 'pin').map(x => x.pin));
  for (const [name, pin, x, y] of MICROBIT_BUTTONS) {
    const btn = h('div', { class: 'sys-mb-btn', 'data-button': name, title: `Button ${name} (${pin})` });
    if (free.has(pin)) holdable(btn, () => set(pin, 0), () => set(pin, null)); else btn.classList.add('sys-mb-btn-off');
    put(btn, x, y - 14);
  }
  const logo = h('div', { class: 'sys-mb-logo', 'data-button': 'LOGO', title: 'Touch logo (held while pressed)', style: { width: `${MICROBIT_LOGO.w}px`, height: `${MICROBIT_LOGO.h}px` } });
  holdable(logo, () => set('LOGO', 1), () => set('LOGO', 0));
  put(logo, MICROBIT_LOGO.x, MICROBIT_LOGO.y - MICROBIT_LOGO.h / 2);
  const sensors = sensorControls(h, set);
  wrap.append(sensors.el);
  let shownKey = '';
  return {
    wrap,
    paint(s) {
      const key = s ? JSON.stringify(s) : '';
      if (key === shownKey) return;
      shownKey = key;
      for (const [p, dot] of dots) { const v = s?.pins?.[p]; dot.classList.toggle('high', v === 1); dot.classList.toggle('low', v === 0); }
      leds.forEach((led, i) => { const b = s?.brightness?.[i] ?? 0; led.classList.toggle('on', b > 0); Object.assign(led.style, b > 0 ? ledLook(b / 9, 'red') : { background: '', boxShadow: 'none' }); });
      logo.classList.toggle('on', !!s?.senses?.LOGO);
      sensors.paint(s);
    },
  };
}
