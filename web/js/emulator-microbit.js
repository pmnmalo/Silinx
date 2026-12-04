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
import { t } from './i18n.js';
import { ledLook } from './emulator-paint.js';
import { MICROBIT_LEDS } from '/core/system-sim-nrf52.js';
import { MICROBIT_SENSES } from '/core/microbit-sense.js';
import { microbitArt, microbitLedAt, microbitPinAt, MICROBIT_BUTTONS, MICROBIT_LOGO } from './emulator-microbit-art.js';

// a press held on `el`: `down()` on the press, `up()` once let go
function holdable(el, down, up) {
  const off = () => { if (el.classList.contains('pressed')) { el.classList.remove('pressed'); up(); } };
  el.addEventListener('pointerdown', e => { e.preventDefault(); try { el.setPointerCapture(e.pointerId); } catch { /* (a test's event) */ } el.classList.add('pressed'); down(); });
  el.addEventListener('pointerup', off);
  el.addEventListener('pointercancel', off);
}

// the sensors' controls, under the board: a slider each (the accelerometer's axes, the light), the temperature's number,
// Shake held; their values kept as the board's state says them
function sensorControls(h, set) {
  const inputs = new Map();
  const slider = (name, label, step) => {
    const d = MICROBIT_SENSES[name];
    const el = h('input', { type: 'range', class: 'sys-mb-sense', 'data-sense': name, min: String(d.min), max: String(d.max), step: String(step), value: String(d.rest), title: label });
    el.addEventListener('input', () => set(name, Number(el.value)));
    inputs.set(name, el);
    return h('label', { class: 'sys-mb-row' }, h('span', {}, label), el);
  };
  const td = MICROBIT_SENSES.TEMP;
  const temp = h('input', { type: 'number', class: 'asm-input sys-mb-temp', 'data-sense': 'TEMP', min: String(td.min), max: String(td.max), step: '1', value: String(td.rest), title: 'Temperature, °C' });
  temp.addEventListener('change', () => set('TEMP', Number(temp.value)));
  inputs.set('TEMP', temp);
  const shake = h('button', { class: 'sys-mb-shake', 'data-sense': 'SHAKE', title: 'Shake (held while pressed)' }, 'Shake');
  holdable(shake, () => set('SHAKE', 1), () => set('SHAKE', 0));
  const gesture = h('span', { class: 'sys-mb-gesture', 'data-no-i18n': true }), heading = h('span', { class: 'sys-mb-heading', 'data-no-i18n': true });
  // (its speaker's tone and its radio, phase 3: said, not heard)
  const speaker = h('span', { class: 'sys-mb-speaker' }), radio = h('span', { class: 'sys-mb-radio' });
  const el = h('div', { class: 'sys-mb-sensors' },
    slider('ACCEL_X', 'Accelerometer x, mg', 16), slider('ACCEL_Y', 'Accelerometer y, mg', 16), slider('ACCEL_Z', 'Accelerometer z, mg', 16),
    h('div', { class: 'sys-mb-row' }, h('span', {}, 'Gesture:'), gesture, shake),
    slider('MAG_X', 'Compass x, nT', 500), slider('MAG_Y', 'Compass y, nT', 500), slider('MAG_Z', 'Compass z, nT', 500),
    h('div', { class: 'sys-mb-row' }, h('span', {}, 'Heading:'), heading),
    slider('LIGHT', 'Light level', 1), slider('SOUND', 'Sound level', 1), h('label', { class: 'sys-mb-row' }, h('span', {}, 'Temperature, °C'), temp),
    h('div', { class: 'sys-mb-row' }, h('span', {}, 'Speaker:'), speaker), h('div', { class: 'sys-mb-row' }, h('span', {}, 'Radio:'), radio));
  return {
    el,
    paint(s) {
      for (const [k, x] of inputs) if (s?.senses && document.activeElement !== x) x.value = String(s.senses[k]);
      gesture.textContent = s?.gesture || '—';
      heading.textContent = s?.heading != null ? `${s.heading}°` : '—';
      shake.classList.toggle('on', !!s?.senses?.SHAKE);
      speaker.textContent = s?.speaker ? `♪ ${s.speaker} Hz${s.sound ? ` (${s.sound})` : ''}` : t('no tone');
      const r = s?.radio;
      radio.textContent = r?.on ? t(`channel ${r.channel}, group ${r.group}: ${r.sent} sent, ${r.received} received`) : t('off');
    },
  };
}

/** The board drawn: { wrap, paint(shown) } (shown: core/system-emu-microbit.js microbitState's: its pins, its display's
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
