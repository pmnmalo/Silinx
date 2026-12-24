// The Arduino Pro Mini at 3.3 V and 8 MHz (#10430): the board of 5 V's (test/arduino-pro-mini.test.js) but its voltage, its clock and
// its bootloader's file. Its part, its drawing and its Show inside against the other's; its levels, a 5 V pin's cable warned; its
// starter's blink in the same time; programs built by Arduino's toolchain for each board, on each: on time at home, half or twice
// the speed on the other; its watchdog's reset, its notes, its messages, and its Portuguese.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import './ui/core-hooks.js';
import { AVR_BOARDS } from '../core/avr-chips.js';
import { avrAssemble, avrMessage } from '../core/avr-asm.js';
import { AVR_FQBN } from '../core/avr-compile.js';
import { AvrNode, loadAvr8js, AVR_PRO_MINI_FIDELITY, AVR_PRO_MINI_3V3_FIDELITY } from '../core/bench-sim-avr.js';
import { partFidelity } from '../core/bench-kinds.js';
import { MCU_USB, adapterNote } from '../core/bench-usb.js';
import { mcuBoard } from '../core/bench-doc.js';
import { MCU_CHIP, hasMcuChip } from '../core/board-chip-mcu.js';
import { partDef } from '../core/circuit-parts.js';
import { partInfo } from '../core/circuit-part-info.js';
import { starterFiles, examplesFit } from '../core/processor-board.js';
import { checkSystem } from '../core/bench-check.js';
import { buildTryProgram } from '../core/try-c-build.js';
import { tryCFunction } from '../core/try-c.js';
import { BOOTLOADERS } from '../core/stk500.js';
import { BOARDS as GCC_BOARDS, fcpuOf, compileSteps } from '../packages/silinx-avr-gcc/src/flags.js';

await loadAvr8js();
Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
const { t, lateDictionaries } = await import('../web/js/i18n.js');
await lateDictionaries;
const { arduinoArt } = await import('../web/js/emulator-arduino.js');
const ID = 'arduino-pro-mini-3v3', FIVE = 'arduino-pro-mini', MS = 1e9;
const texts = (n) => n.messages().map((m) => m.text);
const hexOf = (src) => { const a = avrAssemble(src); assert.deepEqual([a.errors.map(avrMessage), a.warnings.map(avrMessage)], [[], []]); return a.hex; };
const node = (board, hex) => new AvrNode({ board, firmware: { name: 'p.hex', data: hex } });
const edges = (n, pin, ms) => n.advanceTo(ms * MS).filter((c) => c.pin === pin && c.value !== null).map((c) => c.t / MS);

test('#10430 the Pro Mini at 3.3 V: the other\'s pins, places, chip and drawing; its name, its voltage and its clock its own', () => {
  const a = partDef(ID), b = partDef(FIVE), bare = (d) => d.pins.map(({ volts, ...p }) => p);
  assert.deepEqual(bare(a), bare(b));
  assert.deepEqual([a.title, a.vio, b.title, b.vio], ['Arduino Pro Mini 3.3 V', 3.3, 'Arduino Pro Mini', 5]);
  assert.deepEqual([...new Set(a.pins.map((p) => p.volts))], [3.3, undefined]);
  assert.deepEqual([mcuBoard(ID).clockHz, mcuBoard(ID).vio, mcuBoard(ID).adapter], [8e6, 3.3, true]);
  assert.deepEqual(AVR_BOARDS[ID], AVR_BOARDS[FIVE]);
  assert.equal(MCU_CHIP[ID], MCU_CHIP[FIVE]);
  assert.ok(hasMcuChip({ kind: 'board', board: ID }));
  const C = new Proxy({}, { get: (_, k) => String(k) }), [x, y] = [ID, FIVE].map((id) => arduinoArt(mcuBoard(id), C).art);
  assert.equal(x, y.replace('Arduino Pro Mini<', 'Arduino Pro Mini 3.3 V<').replace('16 MHz', '8 MHz'));
  assert.match(x, /Arduino Pro Mini 3\.3 V</);
  assert.match(x, />8 MHz</);
});

test('#10121 #10430 both Pro Minis\' names drawn clear of the parts and of the pins\' names around them', () => {
  // (a letter of Arial bold: at most half its size wide on average here, measured in Chrome; 1.2 px under its line, 0.92 of its size over it)
  const box = (x, y, t, size, anchor, turned) => {
    const w = t.length * size / 2, a = anchor === 'start' ? 0 : w / 2;
    return turned ? [x - 0.92 * size, y - w / 2, x + 1.3, y + w / 2] : [x - a, y - 0.92 * size, x - a + w, y + 1.3];
  };
  for (const id of [ID, FIVE]) {
    const art = arduinoArt(mcuBoard(id)).art.replace(/<g .*?<\/g>/g, '');
    const texts = [...art.matchAll(/<text x="([\d.]+)" y="([\d.]+)" [^>]*font-size="([\d.]+)" text-anchor="(\w+)"([^>]*)>([^<]*)</g)].map((m) => ({ t: m[6], b: box(+m[1], +m[2], m[6], +m[3], m[4], m[5].includes('rotate(')) }));
    const rects = [...art.matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/g)].slice(1).map((m) => ({ t: `the part at ${m[1]}, ${m[2]}`, b: [+m[1], +m[2], +m[1] + +m[3], +m[2] + +m[4]] }));
    const name = texts.find((q) => q.t === mcuBoard(id).name);
    assert.ok(name && rects.length > 10 && texts.length > 28, id);
    for (const q of [...rects, ...texts.filter((x) => x !== name)]) {
      const gap = Math.max(q.b[0] - name.b[2], name.b[0] - q.b[2], q.b[1] - name.b[3], name.b[1] - q.b[3]);
      assert.ok(gap >= 2, `${id}: its name ${gap.toFixed(1)} px from ${q.t}`);
    }
  }
});

test('#10430 its adapter, its bootloader, its builds: 57600 baud as the other\'s, arduino-cli\'s 8 MHz board, F_CPU 8000000', () => {
  assert.deepEqual([MCU_USB[ID], BOOTLOADERS[ID]], [MCU_USB[FIVE], BOOTLOADERS[FIVE]]);
  assert.equal(BOOTLOADERS[ID].baud, 57600);
  assert.equal(AVR_FQBN[ID], 'arduino:avr:pro:cpu=8MHzatmega328');
  const { fcpu, ...rest } = GCC_BOARDS[ID];
  assert.deepEqual([fcpu, rest], ['8000000L', GCC_BOARDS[FIVE]]);
  assert.deepEqual([ID, FIVE, 'arduino-uno'].map(fcpuOf), ['8000000L', '16000000L', '16000000L']);
  assert.ok(compileSteps('a.cpp', 'a.o', { board: ID })[0].args.includes('-DF_CPU=8000000L'));
  assert.match(adapterNote({ kind: 'mcu', board: ID }), /^the Arduino Pro Mini 3\.3 V has no USB: /);
  assert.equal(examplesFit('arduino-uno', ID), examplesFit('arduino-uno', FIVE));
});

test('#10430 a 5 V board\'s pin on one of its pins: warned; its own on a 5 V board\'s: no warning of a voltage too high', () => {
  const end = (id, board, dir) => ({ id, kind: 'mcu', board, firmware: `${id}/a.hex`, interfaces: [{ kind: 'gpio', name: 'g', dir, pins: ['D2'] }] });
  const said = (from, to) => checkSystem({ nodes: [end('a', from, 'out'), end('b', to, 'in')], links: [{ id: 'w', kind: 'gpio', a: 'a.g', b: 'b.g' }] }, { modules: {} }).map((d) => [d.severity, d.message]);
  assert.deepEqual(said(FIVE, ID), [['warning', 'w: a\'s D2, a 5 V output, drives b\'s D2, a 3.3 V input of the Arduino Pro Mini 3.3 V: the real board may be damaged; use a level shifter or a divider']]);
  assert.deepEqual([said(ID, FIVE), said(ID, ID)], [[], []]);
});

test('#10430 its starter blinks its LED about every quarter second, as the other\'s at twice its clock', () => {
  const half = (id) => { const f = starterFiles(id).files.find((x) => /\.asm$/.test(x.path)); const n = node(id, hexOf(f.text)), e = edges(n, 'D13', 1100); assert.deepEqual(texts(n), []); return [e.at(-1) - e.at(-2), f.text]; };
  const [[a, asm], [b]] = [half(ID), half(FIVE)];
  assert.ok(Math.abs(a - 247) < 3 && Math.abs(b - 259) < 3, `${a} ${b}`);
  assert.match(asm, /an ATmega328P at 8 MHz/);
  assert.match(asm, /about 2 million cycles: 10 x 256 x 256 x 3/);
});

test('#10430 a program built for one Pro Mini on the other: twice as slow, or twice as fast; at home on time', () => {
  const hex = (n) => fs.readFileSync(new URL(`./fixtures/avr-8mhz/${n}.hex`, import.meta.url), 'utf8');
  for (const [name, ms] of [['delay', 10], ['millis', 20]]) {
    for (const [built, id, want] of [[8, ID, ms], [16, FIVE, ms], [16, ID, 2 * ms], [8, FIVE, ms / 2]]) {
      const n = node(id, hex(`${name}-${built}`)), e = edges(n, 'D2', 12 * ms), at = (e[5] - e[1]) / 4;
      assert.ok(Math.abs(at - want) < want / 100, `${name} for ${built} MHz on ${id}: ${at} ms`);
      assert.deepEqual(texts(n), []);
    }
  }
});

test('#10430 its watchdog\'s reset: at its own 16 ms, and stuck as the other\'s; the same words', () => {
  const src = 'ldi r16, 4\n out 0x0A, r16\n out 0x0B, r16\n ldi r17, 8\n sts 0x60, r17\nh: rjmp h';
  const said = [ID, FIVE].map((id) => { const n = node(id, hexOf(src)), w = n.advanceTo(3000 * MS).filter((c) => c.pin === 'D2'); assert.deepEqual(w.map((c) => [Math.round(c.t / MS), c.value]), [[0, 0], [0, 1], [16, null]]); return texts(n); });
  assert.deepEqual(said[0], said[1]);
  assert.equal(said[0].length, 1);
  assert.match(said[0][0], /^the watchdog reset the program \(no wdr within 16 ms\): the board's bootloader leaves the watchdog on at 16 ms/);
});

test('#10430 its notes and its part\'s words, in English and in Portuguese', () => {
  assert.deepEqual(partFidelity(partDef(ID)), [{ name: null, notes: AVR_PRO_MINI_3V3_FIDELITY }]);
  assert.match(AVR_PRO_MINI_3V3_FIDELITY[0].text, /^the ATmega328P at 8 MHz, /);
  assert.deepEqual(AVR_PRO_MINI_3V3_FIDELITY.slice(1), AVR_PRO_MINI_FIDELITY.slice(1));
  for (const { text } of [...AVR_PRO_MINI_3V3_FIDELITY, ...AVR_PRO_MINI_FIDELITY]) assert.notEqual(t(text), text, text);
  assert.match(t(AVR_PRO_MINI_3V3_FIDELITY[0].text), /^o ATmega328P a 8 MHz, /);
  const info = partInfo(ID);
  assert.match(info.about, /its VCC \(3\.3 V\) and GND power the breadboard, its pins at 3\.3 V: they take no 5 V;/);
  assert.equal(t('Arduino Pro Mini 3.3 V'), 'Arduino Pro Mini 3,3 V');
});

test('#10430 its sketch built by Silinx\'s avr-gcc, its Arduino core compiled for 8 MHz on the first build: on time on it; the core made once', { timeout: 300000 }, async () => {
  const { serverAvrGcc } = await import('../server/avr-gcc.js');
  const gcc = await serverAvrGcc(), ino = fs.readFileSync(new URL('./fixtures/avr-8mhz/millis.ino', import.meta.url), 'utf8');
  const r = await gcc.buildSketch({ files: { 'millis.ino': ino }, main: 'millis.ino', board: ID });
  // (no warning: its log arduino-cli's two lines of its sizes only)
  assert.deepEqual([r.ok, r.log.trim().split('\n').map((l) => l.slice(0, 20))], [true, ['Sketch uses 1046 byt', 'Global variables use']], r.log);
  const n = node(ID, r.hex), e = edges(n, 'D2', 240);
  assert.ok(Math.abs((e[5] - e[1]) / 4 - 20) < 0.2, String(e));
  assert.deepEqual(texts(n), []);
  const [a, b] = [await gcc.coreOf(ID), await gcc.coreOf(ID)];
  assert.deepEqual(a.archives, ['Wire.a', 'SPI.a', 'core.a']);
  assert.equal(a.files, b.files);
  // (a board at 16 MHz: the package's own archives)
  assert.deepEqual(await gcc.coreOf(FIVE), { archives: ['/arduino/lib/Wire.a', '/arduino/lib/SPI.a', '/arduino/lib/core.a'], files: {} });
});

test('#10430 Try it a C function of its sketch: built for 8 MHz with the core of 8 MHz: a delay() of 5 ms its 40,000 cycles, the other\'s 80,000', { timeout: 300000 }, async () => {
  const { serverAvrGcc } = await import('../server/avr-gcc.js');
  const gcc = await serverAvrGcc(), ino = 'int pause(int ms) { delay(ms); return F_CPU / 1000000; }\nvoid setup() {}\nvoid loop() {}\n';
  const tried = (board) => tryCFunction({ build: (x) => buildTryProgram(gcc, x), board, files: { 'm.ino': ino }, main: 'm.ino', file: 'm.ino', fn: 'pause', args: [5], maxCycles: 1e6 });
  for (const [board, mhz] of [[ID, 8], [FIVE, 16]]) {
    const r = await tried(board);
    assert.deepEqual([r.error, r.returned, r.result], [undefined, true, mhz], board);
    assert.ok(r.cycles > 4000 * mhz && r.cycles < 5200 * mhz, `${board}: ${r.cycles} cycles`);   // (delay() counts from a micros() of 4 µs or 8 µs steps)
    assert.equal(r.lines[0], `pause(5) returned ${mhz} after ${r.cycles} cycle(s).`);
  }
});
