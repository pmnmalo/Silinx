// Usability (#9253, area B): a processor board's bench and its languages as a person goes through them
// (docs/PROJECT.md, docs/SPECIFICATION.md, #6322, #7192). Settings ▸ Device Languages… set to C++ and CircuitPython:
// New Project's single devices take them, an Arduino's C++ (its starter blink.asm), a Pico's CircuitPython (its
// starter code.py, with digitalio), a Nucleo's C (a board of C alone keeps it); set back. An Arduino Uno's new project:
// its row's Add Bench, an LED and a push button placed from the Parts panel and wired to its pins with the Wire tool
// (D2 to the LED, D12 to the button, each to a GND), Check Circuit; its row's Add Source…'s Arduino Sketch typed in
// the code editor (the LED lit while the button is pressed, its input pulled up), Build, its row's Try it, the button
// held and let go, the LED read. After every step the project's state, the Errors and Warnings tabs and the console's
// lines exactly. In Portuguese too (SILINX_USABILITY_LANG=pt). The Arduino's compiler the UI tests download, from the
// same pinned package, in the same temporary folder.
import { before, after } from 'node:test';
import os from 'node:os';
import path from 'node:path';
import { setupUi, uiTest } from '../ui/harness.js';
import { pickSourceType } from '../ui/new-source-helpers.js';
import { BenchSession } from './lib/bench-project.js';
import { NOT_SIMULATED } from './lib/not-simulated.js';
import { mcuActions, SLOW } from './lib/mcu-actions.js';
import { same } from './lib/project-session.js';
import { AVR_GCC } from '../../core/avr-gcc-pin.js';

process.env.SILINX_AVR_GCC_DIR ??= path.join(os.tmpdir(), 'silinx-avr-gcc-tests', AVR_GCC.version);

const FILE = 'test/usability/mcu-bench.test.js';
let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const DEFAULTS = { fpga: 'vhdl-93', python: 'micropython', c: 'c' };
const LANGS = (py, c) => `Device languages: FPGA VHDL-93, MicroPython boards ${py}, C boards ${c}.`;
const ALONE = (id, part) => `WARNING:Circuit - "bench.circ.json": ${id} (${part}) joins nothing`;

uiTest('usability: processor boards: Device Languages, C++ and CircuitPython, taken by New Project\'s single devices', E, async (page) => {
  await page.setViewport(1440, 900);
  const s = new BenchSession(page, env, { file: FILE, title: 'processor boards: device languages' });
  s.quiet = [SLOW];
  await s.start();
  const m = mcuActions(page, s.a);
  // (no project open yet: the start-up's warning still in its tab, on a computer with no programmer)
  const found = Object.values((await env.server.api('GET', '/api/toolchain')).programmers).some((p) => p.found);
  const atStart = found ? [] : (await s.trs(['Programmers found: none (install openFPGALoader, xc3sprog, Digilent Adept or ISE iMPACT)'])).map((l) => `WARNING:Silinx - ${l}`);
  try {
    await s.act('Device Languages…: C++, CircuitPython', { python: 'circuitpython', c: 'cpp' }, () => m.deviceLanguages({ python: 'circuitpython', c: 'cpp' }), {
      changes: false, lines: [LANGS('CircuitPython', 'C++')], warnings: atStart,
    });
    // (an Arduino: C++, its starter its assembly program, Build making its .hex)
    await s.act('New Project: Single device, Arduino', { name: 'UsabUnoCpp', type: 'avr' }, () => s.a.newProject({ start: 'single', name: 'UsabUnoCpp', type: 'avr' }), {
      want: { rows: ['UsabUnoCpp [Circuit*]', '  ▲uno [C++] (Arduino Uno)', '    blink.asm', '    blink.hex'], tree: ['bench.circ.json', 'uno/blink.asm'], files: [], devices: ['uno:arduino-uno'], cables: [], top: '', active: 'file:uno/blink.asm' },
      lines: ['Project "UsabUnoCpp" opened (the Arduino Uno board).', "Project 'UsabUnoCpp' made for the Arduino Uno: its program uno/blink.asm, which blinks its LED: Implement's Build makes its firmware uno/build/blink.hex."],
    });
    // (a Pico: CircuitPython, its code.py)
    await s.act('New Project: Single device, Pico', { name: 'UsabPicoCp', type: 'rp2040' }, () => s.a.newProject({ start: 'single', name: 'UsabPicoCp', type: 'rp2040' }), {
      want: { rows: ['UsabPicoCp [Circuit*]', '  ▲pico [CircuitPython] (Raspberry Pi Pico)', '    code.py'], tree: ['bench.circ.json', 'pico/code.py'], files: [], devices: ['pico:pico'], cables: [], top: '', active: 'file:pico/code.py' },
      lines: ['Project "UsabPicoCp" opened (the Raspberry Pi Pico board).', "Project 'UsabPicoCp' made for the Raspberry Pi Pico: its firmware pico/code.py, which blinks its LED."],
      expect: async () => {
        const t = await m.text();
        if (!/^# code\.py: the starter program of a Raspberry Pi Pico's project \(CircuitPython\)/.test(t) || !t.includes('import digitalio')) throw new Error(`the Pico's starter: ${t}`);
      },
    });
    // (a Nucleo: a board of C alone, C++ not taken)
    await s.act('New Project: Single device, Nucleo', { name: 'UsabNucleoC', type: 'stm32' }, () => s.a.newProject({ start: 'single', name: 'UsabNucleoC', type: 'stm32' }), {
      want: { rows: ['UsabNucleoC [Circuit*]', '  ▲nucleo [C] (Nucleo-F401RE)', '    main.c', '    nucleo.hex'], tree: ['bench.circ.json', 'nucleo/main.c'], files: [], devices: ['nucleo:nucleo-f401re'], cables: [], top: '', active: 'file:nucleo/main.c' },
      lines: ['Project "UsabNucleoC" opened (the Nucleo-F401RE board).', "Project 'UsabNucleoC' made for the Nucleo-F401RE: its program nucleo/main.c, which blinks its LED: Implement's Build makes its firmware nucleo/build/nucleo.hex."],
    });
    await s.act('Device Languages…: C, MicroPython', { python: 'micropython', c: 'c' }, () => m.deviceLanguages({ python: 'micropython', c: 'c' }), {
      changes: false, lines: [LANGS('MicroPython', 'C')],
    });
  } finally {
    await env.server.api('PUT', '/api/toolchain', { languages: DEFAULTS });
  }
}, { timeout: 240000 });

// the sketch typed into Add Source's Arduino Sketch (its setup's and its loop's lines after their braces)
const SKETCH = '// button.ino: the LED on D2 lit while the button on D12 is pressed (its input pulled up).\n\nvoid setup() { pinMode(2, OUTPUT); pinMode(12, INPUT_PULLUP);\n}\n\nvoid loop() { digitalWrite(2, digitalRead(12) == LOW ? HIGH : LOW);\n}\n';
// the wires drawn, from the board's pins (D2, D12, two GND below it) to the parts' (the LED's anode and cathode, the button's)
const WIRES = [
  ['D2 to the LED', [[16, 18], [16, 16], [34, 16], [34, 20]]],
  ['the LED to GND', [[35, 20], [35, 40], [10, 40], [10, 37]]],
  ['D12 to the button', [[5, 18], [5, 17], [-12, 17], [-12, 20]]],
  ['the button to GND', [[-9, 20], [-9, 39], [9, 39], [9, 37]]],
];

uiTest('usability: processor boards: an Arduino\'s Add Bench, an LED and a button wired, its sketch typed, Try it', E, async (page) => {
  await page.setViewport(1440, 900);
  const s = new BenchSession(page, env, { file: FILE, title: 'processor boards: Add Bench' });
  s.quiet = [SLOW];
  await s.start();
  const m = mcuActions(page, s.a), c = s.a.circ;
  const rows = (...more) => ['UsabUnoBench [Circuit*]', '  ▲uno [C] (Arduino Uno)', '    blink.asm', ...more, '    blink.hex'];
  await s.act('New Project: Single device, Arduino', { name: 'UsabUnoBench', type: 'avr' }, () => s.a.newProject({ start: 'single', name: 'UsabUnoBench', type: 'avr' }), {
    want: { rows: rows(), tree: ['bench.circ.json', 'uno/blink.asm'], devices: ['uno:arduino-uno'], active: 'file:uno/blink.asm' },
    lines: ['Project "UsabUnoBench" opened (the Arduino Uno board).', "Project 'UsabUnoBench' made for the Arduino Uno: its program uno/blink.asm, which blinks its LED: Implement's Build makes its firmware uno/build/blink.hex."],
  });
  await s.act('Add Bench', {}, () => s.a.rowMenu('uno', 'Add Bench'), {
    want: { active: 'circ:bench.circ.json' },
    lines: ["UsabUnoBench: a bench for its Arduino Uno, bench.circ.json: place parts and shields on it and wire them to the board's pins; its Try it runs the board with it."],
  });
  await s.act('Place an LED', { at: [34, 20] }, () => c.place('led', 34, 20), { lines: [], warnings: [ALONE('D1', 'LED')] });
  await s.act('Place a push button', { at: [-12, 20] }, () => c.place('button', -12, 20), { lines: [], warnings: [ALONE('D1', 'LED'), ALONE('B1', 'Push button (momentary, normally open)')] });
  const left = [ALONE('D1', 'LED'), ALONE('B1', 'Push button (momentary, normally open)')];
  for (const [k, [name, pts]] of WIRES.entries()) {
    if (k === 0 || k === 2) left.shift();   // (a part joined from its first wire on)
    // (the project's state holds no wire: a wire's step checks its own, the bench's last; changed only when a warning goes)
    await s.act(`Wire ${name}`, { points: pts }, () => c.addWire(pts), {
      changes: k === 0 || k === 2, lines: [], warnings: [...left],
      expect: async () => same((await c.getDoc()).wires.at(-1).points, pts, 'the wire drawn'),
    });
  }
  await s.act('Check Circuit', {}, () => c.check(), {
    changes: false, lines: ['Started : "Check Circuit" of bench.circ.json.', 'Process "Check Circuit" completed successfully'],
    expect: async () => same((await c.getDoc()).wires.slice(4).map((w) => w.points), WIRES.map(([, p]) => p), 'the wires drawn'),
  });
  // its sketch: Add Source… of its row, an Arduino Sketch, typed
  await s.act('Add Source…: Arduino Sketch', { name: 'button' }, async () => {
    const [srcL, finishL] = await s.trs(['Arduino Sketch', 'Finish']);
    await s.a.rowMenu('uno', 'Add Source…');
    await page.waitFor(() => !!document.querySelector('.dlg-overlay .src-types .st'), [], { what: 'Add Source' });
    await pickSourceType(page, srcL);
    await page.fill('.dlg-overlay .add-source-name input[type=text]', 'button');
    await page.dialogButton(finishL);
    await page.waitNoDialog();
  }, {
    want: { rows: rows('    button.ino'), tree: ['bench.circ.json', 'uno/blink.asm', 'uno/button.ino'], active: 'file:uno/button.ino' },
    lines: ["Created Arduino Sketch 'uno/button.ino'."],
  });
  await s.act('Type its sketch', {}, async () => {
    await m.replace('uno/button.ino', 'an Arduino sketch.', 'the LED on D2 lit while the button on D12 is pressed (its input pulled up).');
    await m.typeAfter('uno/button.ino', 'void setup() {', ' pinMode(2, OUTPUT); pinMode(12, INPUT_PULLUP);');
    await m.typeAfter('uno/button.ino', 'void loop() {', ' digitalWrite(2, digitalRead(12) == LOW ? HIGH : LOW);');
  }, { changes: false, lines: [], expect: async () => same(await m.text(), SKETCH, 'the sketch typed') });   // (its text, not in the project's state)
  let said;
  await s.act('Build (uno)', {}, async () => { said = await m.build('uno'); }, {
    lines: null,
    want: { tree: ['bench.circ.json', 'uno/blink.asm', 'uno/build/blink.hex', 'uno/button.ino'] },
    expect: async () => same(said, await s.trs(['Started : "Build (uno)".',
      "uno: its sketch uno/button.ino (1 file(s) of uno/) for arduino-uno, by Silinx's avr-gcc 7.3.0 (Arduino's toolchain in WebAssembly, @silinx/avr-gcc 0.3.0).",
      'uno: its firmware uno/build/blink.hex, 948 bytes of the flash.', 'Memory of uno (ATmega328P, Arduino Uno):', '  Flash: 948 of 32256 bytes (3%)',
      '  RAM: 9 of 2048 bytes (0%), its static data (its global variables)', 'Process "Build (uno)" completed successfully']), 'its Build\'s lines'),
  });
  await s.act('Try it', {}, () => m.tryIt('uno'), {
    want: { active: 'circ:bench.circ.json' }, ignore: [SLOW],
    lines: ['Try it: uno on its board', 'Try it: uno: compiling…', NOT_SIMULATED.avr('uno'), NOT_SIMULATED.circuit('bench'), 'Try it: uno: uno, bench ready, 2 board(s).'],
    expect: async () => same(await m.lit('D1'), false, 'the LED, the button let go'),
  });
  const until = async (want) => { for (const t0 = Date.now(); (await m.lit('D1')) !== want; await new Promise((r) => setTimeout(r, 100))) if (Date.now() - t0 > 10000) return; };
  await s.act('Hold the button', { id: 'B1' }, async () => { await m.hold('B1', true); await until(true); }, {
    changes: false, lines: [], ignore: [SLOW], expect: async () => same(await m.lit('D1'), true, 'the LED, the button held'),
  });
  await s.act('Let the button go', { id: 'B1' }, async () => { await m.hold('B1', false); await until(false); }, {
    changes: false, lines: [], ignore: [SLOW], expect: async () => same(await m.lit('D1'), false, 'the LED, the button let go'),
  });
  await s.act('Try it ✕', {}, () => m.stopTry(), { changes: false, lines: [], ignore: [SLOW] });
}, { timeout: 300000 });
