// A System's micro:bit node (#6646, core/bench-sim-nrf52.js, core/microbit-python.js): the ESP32's engine (its
// Worker + Atomics back end here, server/esp32-spawn.js) with the micro:bit's own `microbit`. Its display (an image, a
// character, a pixel's brightness, scrolled text at its times, an animation while the program goes on, off), its buttons
// A and B on P5 and P11 (pressed, its presses counted between two reads), its pins (digital, analog, PWM, touch; the
// display's pins refused while it is on), Image's operations, the guard (no JavaScript), its font against the DAL's
// glyphs, its board, the check, its fidelity, its console's engine line; its sensors (phase 2): the gestures against the
// micro:bit DAL's thresholds, its accelerometer, touch logo, light and temperature read, a shake waited for.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { prepareSystem, systemReport, disposeSystem } from '../core/bench-run.js';
import { esp32Prelude } from '../core/esp32-python.js';
import { esp32EngineText } from '../core/bench-sim-esp32.js';
import { MicrobitNode, MICROBIT_LEDS } from '../core/bench-sim-nrf52.js';
import { glyph, IMAGES, displayPinText, MICROBIT_PINS, BOARD_PULL_UPS } from '../core/microbit-python.js';
import { gestureOf, senseValue, MICROBIT_SENSES } from '../core/microbit-sense.js';
import { mcuBoard, newSystem, normalizeSystem } from '../core/bench-doc.js';
import { addNode } from '../core/bench-edit.js';
import { systemBuildPlan } from '../core/bench-plan.js';
import { checkSystem } from '../core/bench-check.js';
import { DENIED_TEXT } from '../core/micropython-guard.js';
import { engineOf } from '../core/bench-contract.js';

before(async () => { await import('../server/esp32-spawn.js'); });
const runs = [];
after(() => runs.forEach(disposeSystem));

const SYS = { format: 'silinx-system', version: 2, name: 's', nodes: [{ id: 'mb', kind: 'mcu', board: 'microbit-v2', lang: 'micropython', firmware: 'mb/main.py', interfaces: [] }], links: [] };
async function start(py) {
  const r = await prepareSystem(SYS, { firmware: async () => py });
  assert.ok(!r.error, r.error);
  runs.push(r);
  return { r, mb: () => r.sim.nodes.get('mb') };
}
async function run(py, ms) {
  const s = await start(py);
  s.r.sim.run(ms * 1e9);
  return { ...s, rep: systemReport(s.r) };
}
// the display now, as rows of digits (its brightness)
const shown = r => MICROBIT_LEDS.map(l => r.sim.nodes.get('mb').value(l));
const rows = levels => Array.from({ length: 5 }, (_, y) => levels.slice(y * 5, y * 5 + 5).join('')).join(':');
// (the node behind its adapter: its brightness)
const nodeOf = r => engineOf(r.sim.nodes.get('mb'));

test('#6646 the board: its edge connector\'s pins, the nRF52833 at 64 MHz, 3.3 V, MicroPython; its prelude the ESP32\'s and microbit\'s', () => {
  const b = mcuBoard('microbit-v2');
  assert.deepEqual([b.name, b.arch, b.mcu, b.clockHz, b.vio, b.firmwares, b.langs], ['BBC micro:bit v2', 'nrf52', 'nRF52833', 64e6, 3.3, ['py'], ['micropython']]);
  assert.deepEqual(b.pins, MICROBIT_PINS.map(n => `P${n}`));
  assert.equal(b.pins.includes('P17') || b.pins.includes('P18'), false);
  assert.deepEqual(MICROBIT_LEDS.slice(0, 6), ['LED00', 'LED10', 'LED20', 'LED30', 'LED40', 'LED01']);
  const p = esp32Prelude('print(1)', 'worker', [], null, 'microbit');
  assert.ok(p.includes('_module("machine", Pin=Pin') && p.includes('_mb = _module("microbit", Image=Image, display=display') && p.includes('_module("machine", freq=lambda *a: 64000000'));
  assert.equal(esp32Prelude('print(1)').includes('microbit'), false);
  assert.throws(() => new MicrobitNode({ id: 'x', board: 'esp32-devkitc', program: { name: 'x/main.py', data: '' } }), /no micro:bit board 'esp32-devkitc'/);
});

test('#6646 its font: the DAL\'s glyphs (A, g, ?), a character it has not shown as ?', () => {
  const pic = c => glyph(c).map(r => r.toString(2).padStart(5, '0').replace(/0/g, '.').replace(/1/g, '#'));
  assert.deepEqual(pic('A'), ['.##..', '#..#.', '####.', '#..#.', '#..#.']);
  assert.deepEqual(pic('g'), ['.###.', '#..#.', '.###.', '...#.', '.##..']);
  assert.deepEqual(pic('é'), pic('?'));
  assert.equal(Object.keys(IMAGES).length, 64);
});

test('#6646 its display: an image, its LEDs its outputs (lit 1), their brightness; a pixel set; a character; off; no warnings', async () => {
  const { r, rep } = await run(['from microbit import *', 'display.show(Image.HEART)', 'sleep(1)', 'display.set_pixel(2, 4, 3)', 'sleep(1)',
    'print(display.get_pixel(1, 0), display.get_pixel(2, 4), display.is_on())', 'sleep(1)', 'display.show("A")', 'sleep(1)', 'display.off()', 'print(display.is_on())', ''].join('\n'), 6);
  assert.deepEqual([rep.warnings, rep.errors], [[], []]);
  assert.equal(rep.terminals['mb.repl'], '9 3 True\nFalse\n');
  // (at 6 ms: the heart then its pixel (2, 4) at 3, then A, then off: every LED dark)
  assert.deepEqual(shown(r), Array(25).fill(0));
  const { r: r2 } = await run('from microbit import *\ndisplay.show(Image.HEART)\ndisplay.set_pixel(2, 4, 3)\n', 1);
  assert.equal(rows(shown(r2)), '01010:11111:11111:01110:00100');
  assert.equal(rows(nodeOf(r2).brightness()), '09090:99999:99999:09990:00300');
});

test('#6646 scrolled text and show()\'s frames at their times: each frame `delay` ms; wait=False goes on while it runs', async () => {
  // (show("12", delay=2): "1" from its line, "2" 2 ms later; then the last stays)
  const s = await start('from microbit import *\ndisplay.show("12", delay=2)\nprint(running_time())\n');
  const at = async t => { s.r.sim.run(t * 1e9); return rows(shown(s.r)); };
  assert.equal(await at(1), rows(glyph('1').flatMap(r => [4, 3, 2, 1, 0].map(b => (r >> b) & 1))));
  assert.equal(await at(3), rows(glyph('2').flatMap(r => [4, 3, 2, 1, 0].map(b => (r >> b) & 1))));
  // (its last frame's delay waited too: the next line at 4 ms, "2" still shown)
  s.r.sim.run(5e9);
  assert.equal(systemReport(s.r).terminals['mb.repl'], '4\n');
  assert.equal(rows(shown(s.r)), rows(glyph('2').flatMap(r => [4, 3, 2, 1, 0].map(b => (r >> b) & 1))));
  // (scroll: the text enters from the right, a column a frame, and leaves; the display dark at its end)
  const sc = await start('from microbit import *\ndisplay.scroll("I", delay=1)\nprint("done", running_time())\n');
  sc.r.sim.run(1.5e9);
  // (its second frame: "I"'s first column (its bars' ends) and its second (its stem) at the right)
  assert.equal(rows(shown(sc.r)), '00011:00001:00001:00001:00011');
  sc.r.sim.run(20e9);
  // ("I": 3 columns and a blank, 9 frames of 1 ms from its start, the 4 before its first column's)
  assert.equal(systemReport(sc.r).terminals['mb.repl'], 'done 9\n');
  assert.deepEqual(shown(sc.r), Array(25).fill(0));
  // (wait=False: the program goes on, the frames by a timer)
  const bg = await run('from microbit import *\ndisplay.show(Image.ALL_CLOCKS, delay=1, wait=False)\nprint("on")\nsleep(5)\nprint(display.get_pixel(2, 0), display.get_pixel(3, 3), display.get_pixel(3, 4))\n', 8);
  // (CLOCK12 from its line, CLOCK1 1 ms later…: CLOCK5 at 5 ms, the program's sleep's end)
  assert.equal(bg.rep.terminals['mb.repl'], 'on\n0 9 9\n');
});

test('#6646 buttons A and B: is_pressed on P5 and P11 (0 pressed), was_pressed and get_presses between two reads', async () => {
  const s = await start(['from microbit import *', 'while True:', '    if button_b.is_pressed():', '        print("B", button_a.get_presses(), button_a.was_pressed(), button_a.was_pressed())', '        break', '    sleep(1)', ''].join('\n'));
  const press = (pin, t0) => { s.r.sim.run(t0 * 1e9); s.mb().setPin(pin, 0); s.r.sim.run((t0 + 1) * 1e9); s.mb().setPin(pin, null); };
  for (const t of [2, 5, 8]) press('P5', t);
  s.r.sim.run(12e9);
  s.r.sim.nodes.get('mb').setPin('P11', 0);
  s.r.sim.run(16e9);
  const rep = systemReport(s.r);
  assert.deepEqual([rep.warnings, rep.errors], [[], []]);
  assert.equal(rep.terminals['mb.repl'], 'B 3 True False\n');
});

test('#6646 its pins: write_digital its output, read_digital its input (the pull-down), read_analog 0 or 1023, write_analog a PWM, touch; the display\'s pins refused while it is on', async () => {
  const { r, rep } = await run(['from microbit import *', 'pin0.write_digital(1)', 'print(pin1.read_digital(), pin2.read_analog(), pin8.get_pull() == pin8.PULL_DOWN, pin0.get_mode())',
    'print(pin1.is_touched())', 'try:', '    pin5.read_analog()', 'except AttributeError:', '    print("no analog on 5")',
    'try:', '    pin6.write_digital(1)', 'except ValueError as e:', '    print(e)', 'try:', '    pin0.write_digital(2)', 'except ValueError as e:', '    print(e)',
    'display.off()', 'pin6.write_digital(1)', 'pin16.write_analog(511)', ''].join('\n'), 25);
  assert.deepEqual([rep.warnings, rep.errors], [[], []]);
  assert.equal(rep.terminals['mb.repl'], `0 0 True write_digital\nFalse\nno analog on 5\n${displayPinText(6)}\nvalue must be 0 or 1\n`);
  assert.deepEqual(['P0', 'P6'].map(p => r.sim.nodes.get('mb').value(p)), [1, 1]);
  assert.equal(displayPinText(3), "pin3 is the display's: display.off() frees it");
  // (a touch: its pin to GND)
  const t = await start('from microbit import *\nsleep(2)\nprint(pin0.is_touched(), pin1.is_touched())\n');
  t.r.sim.nodes.get('mb').setPin('P0', 0);
  t.r.sim.run(5e9);
  assert.equal(systemReport(t.r).terminals['mb.repl'], 'True False\n');
});

// (micro:bit's edge connector page, tech.microbit.org/hardware/edgeconnector, read 2026-12-23: "There are 4K7 pull-ups
// fitted to both pins on the board", P19 and P20; 10 kΩ ones on buttons A's and B's; the chip's own pulls about 12 kΩ)
test('#9845 P19 and P20 with nothing wired read 1, the board\'s 4.7 kΩ pull-ups stronger than the chip\'s pull-down; what drives them decides; P13 and P14 read 0', async () => {
  assert.deepEqual(BOARD_PULL_UPS, [5, 11, 19, 20]);
  const s = await start(['from microbit import *', 'def rd():', '    print(*[p.read_digital() for p in (pin13, pin14, pin19, pin20)])', 'rd()',
    'for pull in (pin19.PULL_DOWN, pin19.NO_PULL, pin19.PULL_UP):', '    for p in (pin13, pin14, pin19, pin20):', '        p.set_pull(pull)', '    rd()',
    'for p in (pin19, pin20):', '    p.set_pull(p.PULL_DOWN)', 'sleep(4)', 'rd()', 'sleep(4)', 'rd()', 'sleep(4)', 'rd()', 'pin19.write_digital(0)', 'print(pin19.read_digital())', ''].join('\n'));
  const mb = s.mb(), at = (ms, p19, p20) => { s.r.sim.run(ms * 1e9); mb.setPin('P19', p19); mb.setPin('P20', p20); };
  at(2, 0, 1);
  at(6, 1, 0);
  at(10, null, null);
  s.r.sim.run(20e9);
  const rep = systemReport(s.r);
  assert.deepEqual([rep.warnings, rep.errors], [[], []]);
  // (by default; pulled down, not pulled, pulled up; driven 0 and 1, 1 and 0; let go; an output then an input again)
  assert.equal(rep.terminals['mb.repl'], ['0 0 1 1', '0 0 1 1', '0 0 1 1', '1 1 1 1', '1 1 0 1', '1 1 1 0', '1 1 1 1', '1', ''].join('\n'));
});

test('#6646 Image: its string, its size, set_pixel and its bounds, a built-in image read only, shift, invert, crop, +, *, repr and str', async () => {
  const { rep } = await run(['from microbit import *', 'i = Image("90009:09090:00900:09090:90009")', 'print(i.width(), i.height(), i == Image.NO, repr(Image.HEART))',
    'j = Image(3, 2)', 'j.set_pixel(2, 1, 7)', 'print(repr(j), repr(j.invert()))', 'print(repr(Image.YES.shift_left(1)), repr(Image.SQUARE.crop(1, 1, 3, 3)))',
    'print(repr(Image.HEART_SMALL + Image.DIAMOND_SMALL), repr(Image("9:") * 0.5))', 'print(str(Image("12:34:")))',
    'for f in ["j.set_pixel(3, 0, 1)", "j.set_pixel(0, 0, 10)", "Image.HEART.set_pixel(0, 0, 1)"]:', '    try:', '        exec(f)', '    except Exception as e:', '        print(type(e).__name__, e)', ''].join('\n'), 5);
  assert.deepEqual([rep.warnings, rep.errors], [[], []]);
  assert.equal(rep.terminals['mb.repl'], ["5 5 True Image('09090:99999:99999:09990:00900:')", "Image('000:007:') Image('999:992:')",
    "Image('00000:00090:00900:09000:90000:') Image('000:000:000:')", "Image('00000:09990:09990:00900:00000:') Image('5:')",
    "Image(\n    '12:'\n    '34:'\n)", 'ValueError index out of bounds', 'ValueError brightness out of bounds', 'TypeError image cannot be modified (try copying first)', ''].join('\n'));
});

test('#6646 guarded as the ESP32\'s (#6323): js gives it nothing, its bridge\'s constructor is refused', async () => {
  const { rep } = await run(['import js, _silinx', 'try:', '    js.globalThis.process', 'except AttributeError:', '    print("nothing")', '_silinx.line.constructor("return process")()', ''].join('\n'), 2);
  assert.equal(rep.terminals['mb.repl'], `nothing\n${DENIED_TEXT}\n`);
  assert.deepEqual([rep.errors, rep.warnings], [[`mb: its program: ${DENIED_TEXT}`], []]);
});

test('#6646 the check (a micro:bit in C refused, a .py its program), the editor\'s micro:bit, its plan; its fidelity; its console\'s engine line', async () => {
  const said = sys => checkSystem(normalizeSystem(sys), { files: [sys.nodes[0].firmware] }).map(d => `${d.severity}: ${d.message}`);
  const withNode = f => ({ ...SYS, nodes: [{ ...SYS.nodes[0], ...f }] });
  assert.deepEqual(said(SYS), []);
  assert.deepEqual(said(withNode({ lang: 'c' })), ['error: mb: the BBC micro:bit v2 runs MicroPython, not C']);
  assert.deepEqual(said(withNode({ firmware: 'mb/main.hex' })), ['error: mb: its firmware mb/main.hex is not a .py']);
  const a = addNode(newSystem('x'), { kind: 'mcu', board: 'microbit-v2', id: 'mb' });
  // (its UART its System's interface, on P1 and P2, #6646's phase 3)
  assert.deepEqual([a.system.nodes[0].lang, a.system.nodes[0].interfaces], ['micropython', [{ name: 'UART', kind: 'uart', baud: 9600, frame: '8N1' }]]);
  // (its .hex its Build's, its Program onto its MICROBIT drive, #6646's phase 4)
  assert.deepEqual(systemBuildPlan(SYS, { files: ['mb/main.py'] }).nodes.map(e => [e.id, e.programmer, e.state]), [['mb', 'microbit', 'not built']]);
  const { r } = await run('print(1)\n', 1);
  assert.deepEqual(r.sim.nodes.get('mb').fidelity.map(f => f.kind), ['models', 'approximates', 'omits']);
  assert.equal(esp32EngineText('mb', { backend: 'worker', name: 'BBC micro:bit v2' }), 'BBC micro:bit v2 mb: MicroPython in a Worker (Atomics)');
  assert.equal(esp32EngineText('esp', 'jspi'), 'ESP32 esp: MicroPython on this thread (JSPI)');
});

// (#6646's phase 2) its sensors
test('#6646 the gestures as the micro:bit DAL\'s: a shake first, a free fall, 3g / 6g / 8g, a tilt past 800 mg, face up or down, none', () => {
  const g = (x, y, z, more = {}) => gestureOf({ ACCEL_X: x, ACCEL_Y: y, ACCEL_Z: z, ...more });
  assert.deepEqual([g(0, 0, -1024), g(0, 0, 1024), g(-900, 0, -400), g(900, 0, -400), g(0, -900, -400), g(0, 900, -400), g(0, 0, 0), g(0, 0, -300), g(2000, 2000, 1500), g(0, 0, -1024, { SHAKE: 1 }), g(500, 500, 500)],
    ['face up', 'face down', 'left', 'right', 'up', 'down', 'freefall', 'freefall', '3g', 'shake', '']);
  // (at the thresholds: 800 mg is no tilt yet)
  assert.deepEqual([g(-800, 0, -600), g(-801, 0, -600)], ['', 'left']);
  assert.deepEqual(Object.entries(MICROBIT_SENSES).map(([k, d]) => [k, d.rest]), [['ACCEL_X', 0], ['ACCEL_Y', 0], ['ACCEL_Z', -1024], ['SHAKE', 0], ['LOGO', 0], ['LIGHT', 0], ['TEMP', 20], ['SOUND', 0], ['MAG_X', 0], ['MAG_Y', 27000], ['MAG_Z', -35000]]);
  assert.deepEqual([senseValue('ACCEL_X', '12.6'), senseValue('LOGO', true), senseValue('TEMP', 21.5)], [13, 1, 21.5]);
  assert.throws(() => senseValue('ACCEL_X', 3000), { message: 'ACCEL_X\'s value: from -2048 to 2048 mg' });
  assert.throws(() => senseValue('COMPASS', 1), { message: '\'COMPASS\' is no sensor of the micro:bit (ACCEL_X, ACCEL_Y, ACCEL_Z, SHAKE, LOGO, LIGHT, TEMP, SOUND, MAG_X, MAG_Y, MAG_Z)' });
});

test('#6646 its sensors read by its program: the accelerometer, its range, the gesture now and those made since, the touch logo, the light, the temperature', async () => {
  const s = await start(['from microbit import *', 'print(accelerometer.get_values(), accelerometer.get_strength(), accelerometer.current_gesture(), accelerometer.is_gesture("face up"))',
    'print(temperature(), display.read_light_level(), pin_logo.is_touched())', 'sleep(5)',
    'print(accelerometer.get_x(), accelerometer.current_gesture(), accelerometer.was_gesture("left"), accelerometer.was_gesture("left"), accelerometer.get_gestures(), accelerometer.get_gestures())',
    'accelerometer.set_range(1)', 'print(accelerometer.get_x())', 'print(pin_logo.is_touched(), display.read_light_level(), temperature())',
    'try:', '    accelerometer.is_gesture("jump")', 'except ValueError as e:', '    print(e)', ''].join('\n'));
  s.r.sim.run(2e9);
  for (const [k, v] of [['ACCEL_X', -2048], ['LOGO', 1], ['LIGHT', 120], ['TEMP', 31]]) s.mb().control('setSense', k, v);
  s.r.sim.run(10e9);
  const rep = systemReport(s.r);
  assert.deepEqual([rep.warnings, rep.errors], [[], []]);
  assert.equal(rep.terminals['mb.repl'], ['(0, 0, -1024) 1024 face up True', '20 0 False', "-2000 left True False ('face up', 'left') ()", '-2000', 'True 120 31', 'invalid gesture', ''].join('\n'));
  assert.deepEqual(nodeOf(s.r).sensed(), { ACCEL_X: -2048, ACCEL_Y: 0, ACCEL_Z: -1024, SHAKE: 0, LOGO: 1, LIGHT: 120, TEMP: 31, SOUND: 0, MAG_X: 0, MAG_Y: 27000, MAG_Z: -35000 });
  assert.throws(() => nodeOf(s.r).setSense('LIGHT', 300), { message: 'LIGHT\'s value: from 0 to 255' });
});

test('#6646 a shake while the program waits: was_gesture("shake") once, the gesture back to face up when let go', async () => {
  const s = await start(['from microbit import *', 'while not accelerometer.was_gesture("shake"):', '    sleep(1)', 'print("shaken", running_time(), accelerometer.current_gesture())', 'sleep(3)', 'print(accelerometer.current_gesture())', ''].join('\n'));
  s.r.sim.run(4e9);
  s.mb().control('setSense', 'SHAKE', 1);
  s.r.sim.run(6e9);
  s.mb().control('setSense', 'SHAKE', 0);
  s.r.sim.run(12e9);
  assert.equal(systemReport(s.r).terminals['mb.repl'], 'shaken 4 shake\nface up\n');
});

test('#9268 read_analog at a circuit\'s voltage (its voltage pin): its share of 3.3 V in 10 bits; null, its level\'s again', async () => {
  const { r } = await start('from microbit import *\nprint(pin2.read_analog())\nsleep(2)\nprint(pin2.read_analog())\n');
  const node = r.sim.nodes.get('mb');
  assert.ok(node.inputs.includes('~P2') && !node.inputs.includes('~P5'));
  node.setPin('~P2', 1.1);
  r.sim.run(1e9);
  node.setPin('P2', 1);
  node.setPin('~P2', null);
  r.sim.run(5e9);
  assert.equal(systemReport(r).terminals['mb.repl'], `${Math.round(1.1 / 3.3 * 1023)}\n1023\n`);
});
