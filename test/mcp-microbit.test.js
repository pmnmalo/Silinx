// The MCP's BBC micro:bit v2 (#6646): list_devices' processor board, list_examples' Board Type, new_project with it (its
// starter, a heart beating on its display), project_info, check_drawing and simulate (its display's LEDs, no warning nor
// error), its buttons by simulate's controls, its sensors by them (phase 2: read by its program, its board's line), its
// microphone, speaker and radio (phase 3), its program kept from this computer's JavaScript (#6323), and try_it its
// MicroPython function (#6576).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { PROCESSOR_EXAMPLES } from '../core/examples.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-microbit-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const lines = t => t.split('\n').filter(l => !/^\[End of untrusted/.test(l) && l);
// the display's LEDs lit, as rows of 0 and 1
const display = pins => Array.from({ length: 5 }, (_, y) => Array.from({ length: 5 }, (_, x) => pins[`LED${x}${y}`] ?? 0).join('')).join(':');

test('#6646 list_devices\' micro:bit; list_examples\' Board Type nrf52: the micro:bit\'s six (#6646\'s phase 5)', async () => {
  const d = await ok('list_devices', {});
  assert.deepEqual(d.data.processorBoards.find(b => b.id === 'microbit-v2'), { id: 'microbit-v2', name: 'BBC micro:bit v2', class: 'mcu', mcu: 'nRF52833', type: 'nrf52' });
  assert.ok(lines(d.text).includes('  microbit-v2: BBC micro:bit v2 (nRF52833)'));
  const e = await ok('list_examples', { board_type: 'nrf52' });
  assert.deepEqual(lines(e.text), ['blinky', 'traffic', 'stopwatch', 'clock', 'lock', 'uart'].map(n => `${n}-microbit: a micro:bit example (Board Type nrf52) for the BBC micro:bit v2, ${n === 'uart' ? 3 : 2} file(s)`));
  assert.deepEqual(e.data.examples.map(x => [x.name, x.starts, x.board]), PROCESSOR_EXAMPLES.nrf52.map(n => [n, ['single'], 'microbit-v2']));
});

test('#6646 new_project with a micro:bit: its starter beats a heart on its display, checked and simulated with no warning', async () => {
  const r = await ok('new_project', { name: 'mb1', board: 'microbit-v2' });
  assert.deepEqual(lines(r.text), ['Single device project \'mb1\' made for the BBC micro:bit v2: its firmware microbit/main.py, which beats a heart on its display.']);
  assert.deepEqual(r.data, { project: 'mb1', board: 'microbit-v2', devices: [{ id: 'MB1', name: 'microbit', kind: 'mcu', board: 'microbit-v2', type: 'microbit-v2' }], bench: 'bench.circ.json', node: 'microbit', system: 'bench.circ.json', firmware: 'microbit/main.py', trusted: false });
  const info = await ok('project_info', { project: 'mb1' });
  assert.equal(lines(info.text)[0], 'mb1: one device on its bench, the BBC micro:bit v2 (nRF52833)');
  assert.deepEqual(info.data.deviceDetails.map(n => [n.id, n.kind, n.board, n.files]), [['microbit', 'mcu', 'microbit-v2', ['microbit/main.py']], ['bench', 'circuit', null, ['bench.circ.json']]]);   // (its bench's node too, #7735)
  const c = await ok('check_drawing', { project: 'mb1', file: 'bench.circ.json' });
  assert.deepEqual([lines(c.text)[0], c.data.errors, c.data.warnings], ['Bench mb1: 1 device, 0 cables', [], []]);
  // (the heart from its start, the small one from 500 ms)
  const at = async ms => { const s = await ok('try_it', { project: 'mb1', bench: true, time_ns: ms * 1e6, controls: [] }); assert.deepEqual([s.data.warnings, s.data.errors], [[], []], s.text); return display(s.data.boards.microbit.pins); };
  assert.deepEqual([await at(300), await at(800)], ['01010:11111:11111:01110:00100', '00000:01010:01110:00100:00000']);
});

test('#6646 its buttons by simulate\'s controls: button A pressed (P5 at 0) shows A, B shows B', async () => {
  await ok('new_project', { name: 'mb2', board: 'microbit-v2' });
  await ok('write_file', { project: 'mb2', path: 'microbit/main.py', text: 'from microbit import *\nwhile True:\n    if button_a.is_pressed():\n        display.show("A")\n    elif button_b.is_pressed():\n        display.show("B")\n    else:\n        display.clear()\n    sleep(10)\n' });
  const run = async controls => { const s = await ok('try_it', { project: 'mb2', bench: true, time_ns: 100e6, controls }); assert.deepEqual([s.data.warnings, s.data.errors], [[], []], s.text); return display(s.data.boards.microbit.pins); };
  assert.equal(await run([]), '00000:00000:00000:00000:00000');
  assert.equal(await run([{ node: 'microbit', control: 'P5', value: 0, at_ns: 20e6 }]), '01100:10010:11110:10010:10010');
  assert.equal(await run([{ node: 'microbit', control: 'P11', value: 0, at_ns: 20e6 }]), '11100:10010:11100:10010:11100');
});

test('#6646 regression (#6323): a micro:bit\'s program reaches nothing of this computer\'s JavaScript: its call refused, nothing written', async () => {
  const mark = path.join(tmp, 'ran-on-the-host');
  await ok('new_project', { name: 'mb3', board: 'microbit-v2' });
  await ok('write_file', { project: 'mb3', path: 'microbit/main.py', text: `import js, _silinx\nprint("calling")\n_silinx.line.constructor("return process")().getBuiltinModule("node:fs").writeFileSync(${JSON.stringify(mark)}, "x")\nprint("wrote")\n` });
  const s = await call('simulate', { project: 'mb3', time_ns: 10e6 });
  const refused = "a MicroPython node's program reaches no JavaScript but its node's (machine, microbit, time): js and jsffi give it nothing to call";
  assert.equal(s.isError, false, s.text);
  assert.deepEqual(s.data.terminals, { 'microbit.repl': `calling\n${refused}\n` });
  assert.deepEqual([s.data.errors, s.data.warnings], [[`microbit: its program: ${refused}`], []]);
  assert.equal(fs.existsSync(mark), false);
});

test('#6646 its sensors by simulate\'s controls (the accelerometer, a shake, the logo, the light, the temperature): read by its program, said on its board\'s line; refused out of range', async () => {
  await ok('new_project', { name: 'mb4', board: 'microbit-v2' });
  await ok('write_file', { project: 'mb4', path: 'microbit/main.py', text: 'from microbit import *\nwhile True:\n    g = accelerometer.current_gesture()\n    display.show(Image.ARROW_W if g == "left" else Image.YES if pin_logo.is_touched() else Image.NO)\n    sleep(10)\n' });
  const s = await ok('try_it', { project: 'mb4', bench: true, time_ns: 100e6, controls: [{ node: 'microbit', control: 'ACCEL_X', value: -1000, at_ns: 20e6 }, { node: 'microbit', control: 'light', value: 99, at_ns: 0 }, { node: 'microbit', control: 'TEMP', value: 25, at_ns: 0 }] });
  assert.deepEqual([s.data.warnings, s.data.errors], [[], []]);
  assert.equal(display(s.data.boards.microbit.pins), '00100:01000:11111:01000:00100');
  assert.deepEqual([s.data.boards.microbit.senses, s.data.boards.microbit.gesture], [{ ACCEL_X: -1000, ACCEL_Y: 0, ACCEL_Z: -1024, SHAKE: 0, LOGO: 0, LIGHT: 99, TEMP: 25, SOUND: 0, MAG_X: 0, MAG_Y: 27000, MAG_Z: -35000 }, 'left']);
  assert.ok(lines(s.text).includes("microbit's micro:bit: display 00900:09000:99999:09000:00900; pins high none; accelerometer -1000, 0, -1024 mg (left); compass 0, 27000, -35000 nT (heading 317°); light 99; sound 0; 25 °C; speaker silent; radio off."), s.text);
  const t = await ok('try_it', { project: 'mb4', bench: true, time_ns: 50e6, controls: [{ node: 'microbit', control: 'LOGO', on: true, at_ns: 10e6 }] });
  assert.equal(display(t.data.boards.microbit.pins), '00000:00001:00010:10100:01000');
  assert.ok(lines(t.text).some(l => l.includes('; logo touched; ')), t.text);
  const bad = await call('try_it', { project: 'mb4', bench: true, time_ns: 10e6, controls: [{ node: 'microbit', control: 'ACCEL_Z', value: 5000 }] });
  assert.deepEqual([bad.isError, bad.text], [true, 'try_it: controls[0]: ACCEL_Z\'s value: from -2048 to 2048 mg']);
});

test('#7097 the compass by simulate\'s controls (MAG_X, MAG_Y, MAG_Z): its heading read by the program, said on its board\'s line; refused out of range', async () => {
  await ok('new_project', { name: 'mb7', board: 'microbit-v2' });
  await ok('write_file', { project: 'mb7', path: 'microbit/main.py', text: 'from microbit import *\nwhile True:\n    h = compass.heading()\n    display.show(Image.ARROW_E if 45 <= h < 135 else Image.ARROW_N)\n    sleep(10)\n' });
  const s = await ok('try_it', { project: 'mb7', bench: true, time_ns: 60e6, controls: [{ node: 'microbit', control: 'MAG_X', value: -27000, at_ns: 10e6 }, { node: 'microbit', control: 'mag_y', value: 0, at_ns: 10e6 }] });
  assert.deepEqual([s.data.warnings, s.data.errors], [[], []]);
  assert.equal(display(s.data.boards.microbit.pins), '00100:00010:11111:00010:00100');
  assert.deepEqual([s.data.boards.microbit.senses.MAG_X, s.data.boards.microbit.senses.MAG_Y, s.data.boards.microbit.senses.MAG_Z, s.data.boards.microbit.heading], [-27000, 0, -35000, 90]);
  assert.ok(lines(s.text).some(l => l.includes('; compass -27000, 0, -35000 nT (heading 90°); ')), s.text);
  const bad = await call('try_it', { project: 'mb7', bench: true, time_ns: 10e6, controls: [{ node: 'microbit', control: 'MAG_Z', value: 200000 }] });
  assert.deepEqual([bad.isError, bad.text], [true, 'try_it: controls[0]: MAG_Z\'s value: from -100000 to 100000 nT']);
});

test('#6646 phase 3 by simulate: the microphone by its SOUND control, the speaker\'s tone and the radio on its board\'s line', async () => {
  await ok('new_project', { name: 'mb5', board: 'microbit-v2' });
  await ok('write_file', { project: 'mb5', path: 'microbit/main.py', text: 'from microbit import *\nimport music, radio\nradio.config(channel=12, group=3)\nradio.on()\nradio.send("hi")\nwhile True:\n    if microphone.was_event(SoundEvent.LOUD):\n        music.pitch(440)\n    sleep(5)\n' });
  const s = await ok('try_it', { project: 'mb5', bench: true, time_ns: 60e6, controls: [{ node: 'microbit', control: 'SOUND', value: 200, at_ns: 20e6 }] });
  assert.deepEqual([s.data.warnings, s.data.errors], [[], []]);
  assert.deepEqual([s.data.boards.microbit.speaker, s.data.boards.microbit.radio], [440, { on: true, channel: 12, group: 3, sent: 1, received: 0 }]);
  assert.ok(lines(s.text).includes("microbit's micro:bit: display 00000:00000:00000:00000:00000; pins high none; accelerometer 0, 0, -1024 mg (face up); compass 0, 27000, -35000 nT (heading 0°); light 0; sound 200; 20 °C; speaker 440 Hz; radio on, channel 12, group 3, 1 sent, 0 received."), s.text);
  const bad = await call('try_it', { project: 'mb5', bench: true, time_ns: 10e6, controls: [{ node: 'microbit', control: 'SOUND', value: 300 }] });
  assert.equal(bad.text, 'try_it: controls[0]: SOUND\'s value: from 0 to 255');
});

test('#7098 audio by simulate: a built-in sound and an effect on the speaker, the sound playing and those played on its board\'s line', async () => {
  await ok('new_project', { name: 'mb8', board: 'microbit-v2' });
  await ok('write_file', { project: 'mb8', path: 'microbit/main.py', text: 'from microbit import *\naudio.play(audio.SoundEffect(duration=20))\naudio.play(Sound.SOARING, wait=False)\nwhile True:\n    sleep(5)\n' });
  const s = await ok('try_it', { project: 'mb8', bench: true, time_ns: 60e6, controls: [] });
  assert.deepEqual([s.data.warnings, s.data.errors], [[], []]);
  assert.deepEqual([s.data.boards.microbit.sound, s.data.boards.microbit.played, s.data.boards.microbit.speaker > 4000], ['Sound.SOARING', 2, true]);
  assert.ok(lines(s.text).some(l => new RegExp(`; speaker ${s.data.boards.microbit.speaker} Hz, playing Sound\\.SOARING, 2 sounds played; radio off\\.$`).test(l)), s.text);
});

test('#6576 try_it a micro:bit\'s MicroPython function, as the code editor\'s Try it: by its file and by its node; its result, its pins and its display\'s LEDs changed', { timeout: 120000 }, async () => {
  await ok('new_project', { name: 'mb6', board: 'microbit-v2' });
  await ok('tool_sets', { enable: ['verify'] });
  await P.writeFile('mb6', 'microbit/main.py', ['from microbit import *', 'def lit(x, y):', '    display.set_pixel(x, y, 9)', '    pin1.write_digital(1)', '    return x + y', 'while True:', '    sleep(100)', ''].join('\n'));
  const r = await ok('try_it', { project: 'mb6', file: 'microbit/main.py', routine: 'lit', arguments: [3, 4] });
  assert.deepEqual(lines(r.text), ['lit(3, 4) returned 7 after 6 µs.', 'Globals changed: none.', 'Pins changed: P1 z → 1, LED34 0 → 1.']);
  assert.deepEqual([r.data.node, r.data.result, r.data.pins], ['microbit', '7', [{ pin: 'P1', before: null, after: 1 }, { pin: 'LED34', before: 0, after: 1 }]]);
  const n = await ok('try_it', { project: 'mb6', file: 'microbit/main.py', routine: 'lit', arguments: ['0', '0'] });
  assert.equal(lines(n.text)[0], 'lit(0, 0) returned 0 after 6 µs.');
  const no = await call('try_it', { project: 'mb6', file: 'microbit/main.py', routine: 'nope' });
  assert.deepEqual([no.isError, no.text], [true, 'try_it: no function \'nope\' in microbit/main.py (its functions: lit)']);
});

test('#9845 P19 and P20 with nothing wired read 1 in Try it, the board\'s and a function\'s: the board\'s pull-ups; a control that holds one at 0 decides', { timeout: 120000 }, async () => {
  await ok('new_project', { name: 'mb9845', board: 'microbit-v2' });
  await ok('tool_sets', { enable: ['verify'] });
  await P.writeFile('mb9845', 'microbit/main.py', ['from microbit import *', 'def rd():', '    pin19.set_pull(pin19.PULL_DOWN)', '    return [pin13.read_digital(), pin14.read_digital(), pin19.read_digital(), pin20.read_digital()]',
    'sleep(50)', 'print(rd())', 'while True:', '    sleep(100)', ''].join('\n'));
  const r = await ok('try_it', { project: 'mb9845', file: 'microbit/main.py', routine: 'rd', arguments: [] });
  assert.equal(r.data.result, '[0, 0, 1, 1]');
  const said = async controls => { const s = await ok('try_it', { project: 'mb9845', bench: true, time_ns: 100e6, controls }); assert.deepEqual([s.data.warnings, s.data.errors], [[], []], s.text); return s.data.terminals['microbit.repl']; };
  assert.equal(await said([]), '[0, 0, 1, 1]\n');
  assert.equal(await said([{ node: 'microbit', control: 'P19', value: 0, at_ns: 1e6 }]), '[0, 0, 0, 1]\n');
  assert.equal(await said([{ node: 'microbit', control: 'P19', value: 0, at_ns: 1e6 }, { node: 'microbit', control: 'P19', value: 'z', at_ns: 2e6 }]), '[0, 0, 1, 1]\n');
});
