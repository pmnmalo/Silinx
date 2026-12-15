// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The micro:bit's sensors' controls (#6646, #7097, #7098): its accelerometer's x, y and z (mg) and the gesture they make, a
// Shake held while pressed, its compass's field x, y and z (nT) and its heading, the light on its display, its microphone's
// sound level, its temperature; its speaker's tone and its radio said. The old Try it view's, under its board (its
// emulator-microbit.js, gone with #8372 phase 6); on the bench's Try it (#8536) in the micro:bit's box of its panel, as
// an FPGA's VGA monitor and serial terminal are in its box (web/js/bench-emu-fpga.js), each set through the run's worker
// (core/bench-emu-microbit.js), as the MCP's try_it controls set them.
//
//   const views = microbitPanelViews(boards, { set(node, name, value) });   // a view by node: { paint(shown), mount(boxes) }
import { h } from './dom.js';
import { t } from './i18n.js';
import { MICROBIT_SENSES } from '/core/microbit-sense.js';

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

/** The bench's Try it's views of its micro:bits (`boards`, core/bench-emu.js emulationBoards'): each a box of the panel
 *  (`.sysemu-mcu`, its node's name its heading) with its sensors' controls, painted with what the board shows. */
export function microbitPanelViews(boards, { set }) {
  return new Map(boards.filter((b) => b.board?.id === 'microbit-v2').map((b) => {
    const sensors = sensorControls(h, (name, v) => set(b.id, name, v));
    return [b.id, { paint: (s) => sensors.paint(s),
      mount: (boxes) => boxes.append(h('div', { class: 'emu-box sysemu-mcu', 'data-node': b.id }, h('h4', { 'data-no-i18n': '' }, b.id), sensors.el)) }];
  }));
}
