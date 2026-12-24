// SparkFun's Pro Micro at 3.3 V and 8 MHz (#10430), a board apart from the one at 5 V: the other's pins, places, chip and drawing, its
// own voltage and clock; its USB's ids; its builds, a Leonardo's at 8 MHz, by Silinx's avr-gcc and by arduino-cli; its Serial over its
// USB; a program built for the other board, whose USB is not seen; its starter, its notes, its words, in English and in Portuguese.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import './ui/core-hooks.js';
import { AVR_BOARDS } from '../core/avr-chips.js';
import { avrAssemble, avrMessage } from '../core/avr-asm.js';
import { AVR_FQBN, AVR_PROPERTIES } from '../core/avr-compile.js';
import { AvrNode, loadAvr8js, AVR_PRO_MICRO_FIDELITY, AVR_PRO_MICRO_3V3_FIDELITY } from '../core/bench-sim-avr.js';
import { checkSystem } from '../core/bench-check.js';
import { mcuBoard, normalizeSystem } from '../core/bench-doc.js';
import { partFidelity } from '../core/bench-kinds.js';
import { systemInputs, systemFromInputs, loadEngines, disposeSystem, systemReport } from '../core/bench-run.js';
import { runSteps } from '../core/bench-stimulus.js';
import { MCU_USB, adapterNote } from '../core/bench-usb.js';
import { hasMcuChip, MCU_CHIP } from '../core/board-chip-mcu.js';
import { partDef } from '../core/circuit-parts.js';
import { partInfo } from '../core/circuit-part-info.js';
import { starterFiles, examplesFit, processorProject } from '../core/processor-board.js';
import { BOARDS as GCC_BOARDS, fcpuOf } from '../packages/silinx-avr-gcc/src/flags.js';
import { ROOT, scratchEnv, waitJob, writeConfig } from './server-helpers.js';

await loadAvr8js();
Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
const { t, lateDictionaries } = await import('../web/js/i18n.js');
await lateDictionaries;
const { arduinoArt } = await import('../web/js/emulator-arduino.js');
const { ledTip } = await import('../web/js/circuit-draw-tips.js');
const { programOverWebSerial } = await import('../web/js/bench-serial-program.js');
let tmp;
before(async () => { tmp = await scratchEnv('silinx-pro-micro-3v3-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const ID = 'pro-micro-3v3', FIVE = 'pro-micro', MS = 1e9;
const texts = (n) => n.messages().map((m) => m.text);

test('#10430 the Pro Micro at 3.3 V: the other\'s pins, places, chip and drawing; its name, its voltage and its clock its own', () => {
  const a = partDef(ID), b = partDef(FIVE), bare = (d) => d.pins.map(({ volts, ...p }) => p);
  assert.deepEqual(bare(a), bare(b));
  assert.deepEqual([a.title, a.vio, b.title, b.vio], ['SparkFun Pro Micro 3.3 V', 3.3, 'SparkFun Pro Micro', 5]);
  assert.deepEqual([...new Set(a.pins.map((p) => p.volts))].sort(), [3.3, undefined]);
  assert.deepEqual([mcuBoard(ID).clockHz, mcuBoard(ID).led, mcuBoard(ID).ledOn], [8e6, 'D17', 0]);
  assert.deepEqual(AVR_BOARDS[ID], AVR_BOARDS[FIVE]);
  assert.equal(MCU_CHIP[ID], MCU_CHIP[FIVE]);
  assert.ok(hasMcuChip({ kind: 'board', board: ID }));
  const [x, y] = [ID, FIVE].map((id) => arduinoArt(mcuBoard(id)).art);
  assert.equal(x, y.replace('16 MHz', '8 MHz').replace('16.000', '8.000'));
  assert.ok(x.includes('>8 MHz<') && x.includes('>8.000<'));
});

test('#10430 its USB\'s ids, its builds: a Leonardo\'s at 8 MHz; not Web Serial\'s to program; the Uno\'s examples not made on it', async () => {
  assert.deepEqual(MCU_USB[ID].map((u) => `${u.vendor}:${u.product}`), ['1b4f:9203', '1b4f:9204', '2341:8036']);
  assert.equal(adapterNote({ board: ID }), null);
  assert.deepEqual([AVR_FQBN[ID], AVR_PROPERTIES], ['arduino:avr:leonardo', { [ID]: ['build.f_cpu=8000000L'] }]);
  const { fcpu, ...rest } = GCC_BOARDS[ID];
  assert.deepEqual([fcpu, rest, fcpuOf(FIVE)], ['8000000L', GCC_BOARDS[FIVE], '16000000L']);
  assert.deepEqual([examplesFit('arduino-uno', ID), examplesFit(ID, ID)], [false, true]);
  const said = [];
  assert.equal(await programOverWebSerial({ project: 'p', node: { id: 'micro', board: ID }, image: 'x.hex', log: (l, c) => said.push([l, c]), nav: {} }), false);
  assert.deepEqual(said, [['ERROR: micro: Silinx loads a firmware over Web Serial on an Arduino Uno, Nano or Pro Mini: a SparkFun Pro Micro is programmed by the local server, with arduino-cli', 'err']]);
});

test('#10430 a 5 V board\'s pin on one of its pins: warned; its own on a 5 V board\'s: no warning of a voltage too high', () => {
  const end = (id, board, dir) => ({ id, kind: 'mcu', board, firmware: `${id}/a.hex`, interfaces: [{ kind: 'gpio', name: 'g', dir, pins: ['D2'] }] });
  const said = (from, to) => checkSystem({ nodes: [end('a', from, 'out'), end('b', to, 'in')], links: [{ id: 'w', kind: 'gpio', a: 'a.g', b: 'b.g' }] }, { modules: {} }).map((d) => [d.severity, d.message]);
  assert.deepEqual(said(FIVE, ID), [['warning', 'w: a\'s D2, a 5 V output, drives b\'s D2, a 3.3 V input of the SparkFun Pro Micro 3.3 V: the real board may be damaged; use a level shifter or a divider']]);
  assert.deepEqual([said(ID, FIVE), said(ID, ID)], [[], []]);
});

test('#10430 its starter blinks its RX LED about every quarter second, as the other\'s at twice its clock', () => {
  const half = (id) => {
    const f = starterFiles(id).files.find((x) => /\.asm$/.test(x.path)), a = avrAssemble(f.text);
    assert.deepEqual([a.errors.map(avrMessage), a.warnings.map(avrMessage)], [[], []]);
    const n = new AvrNode({ board: id, firmware: { name: 'p.hex', data: a.hex } });
    const e = n.advanceTo(1100 * MS).filter((c) => c.pin === 'D17' && c.value !== null).map((c) => c.t / MS);
    assert.deepEqual(texts(n), []);
    return [e.at(-1) - e.at(-2), f.text];
  };
  const [[a, asm], [b]] = [half(ID), half(FIVE)];
  assert.ok(Math.abs(a - 247) < 3 && Math.abs(b - 259) < 3, `${a} ${b}`);
  assert.match(asm, /an ATmega32U4 at 8 MHz\): its RX LED \(D17, PB0, lit at 0\)/);
  assert.match(asm, /about 2 million cycles: 10 x 256 x 256 x 3/);
});

test('#10430 its sketch built by Silinx\'s avr-gcc for 8 MHz: its Serial on its USB, with no warning; a program of the other board, either way: its USB not seen, said', { timeout: 300000 }, async () => {
  const { serverAvrGcc } = await import('../server/avr-gcc.js');
  const gcc = await serverAvrGcc(), ino = 'void setup() { Serial.begin(9600); while (!Serial) {} Serial.println(F_CPU / 1000000); }\nvoid loop() { if (Serial.available()) Serial.write(Serial.read() + 1); }\n';
  const built = {};
  for (const id of [ID, FIVE]) {
    const r = await gcc.buildSketch({ files: { 's.ino': ino }, main: 's.ino', board: id });
    assert.deepEqual([r.ok, r.log.trim().split('\n').map((l) => l.replace(/\d.*/, ''))], [true, ['Sketch uses ', 'Global variables use ']], r.log);
    built[id] = r.hex;
  }
  const run = async (board, hex) => {
    const system = normalizeSystem({ format: 'silinx-system', version: 2, name: 's', nodes: [{ id: 'micro', kind: 'mcu', board, firmware: 'm/p.hex', interfaces: [] }], links: [] });
    const inputs = await systemInputs(system, { firmware: async () => hex, netlist: () => null });
    await loadEngines(system);
    const r = systemFromInputs(system, inputs), go = async (end) => { while (r.sim.now < end) await runSteps(r, [], end, { deadline: performance.now() + 1000 }); };
    try {
      await go(100 * MS);
      r.terminals.get('micro.usb').send([...Buffer.from('HAL')]);
      await go(130 * MS);
      return [systemReport(r).terminals['micro.usb'] ?? '', r.sim.messages('error').map((m) => m.text ?? m), r.sim.messages('warning').map((m) => m.text ?? m)];
    } finally { disposeSystem(r); }
  };
  assert.deepEqual(await run(ID, built[ID]), ['8\r\nIBM', [], []]);
  assert.deepEqual(await run(FIVE, built[FIVE]), ['16\r\nIBM', [], []]);
  for (const [board, other] of [[ID, FIVE], [FIVE, ID]]) {
    const [said, errors, warnings] = await run(board, built[other]);
    assert.deepEqual([said, errors, warnings.length], ['', [], 1], board);
    assert.match(String(warnings[0]), /the USB's clock is not 48 MHz \(PLLFRQ, PLLCSR's PINDIV\): the computer does not see the board/);
  }
});

const WIN = process.platform === 'win32' ? 'the stand-in for arduino-cli is a script run by its #! line, not on Windows' : false;
test('#10430 built by arduino-cli on the local server: as a Leonardo, told its clock', { skip: WIN }, async () => {
  await writeConfig({ mode: 'silinx', paths: { 'arduino-cli': path.join(ROOT, 'test/fixtures/arduino-cli-stub/arduino-cli') } });
  const P = await import('../server/projects.js'), jobs = await import('../server/jobs.js');
  const { startFirmwareCompile } = await import('../server/avr-compile.js');
  const args = async (name, board) => {
    // (made as the interface makes it: the user's own, trusted)
    await P.createProject({ name, start: 'multi' });
    const r = processorProject(await P.readProject(name), board, {});
    for (const w of r.writes) await P.writeFile(name, w.path, w.text);
    await P.updateProject(name, () => r.project);
    await P.writeFile(name, 'micro/hello.ino', 'void setup() {}\nvoid loop() {}\n');
    const j = await waitJob(jobs, (await startFirmwareCompile(name, { node: 'micro' })).id);
    assert.equal(j.status, 'ok', j.lines.join('\n'));
    assert.deepEqual(j.lines.filter((l) => /WARNING|ERROR/.test(l)), []);
    const a = JSON.parse(fs.readFileSync(path.join(P.projectDir(name), 'build/nodes/micro/firmware/args.json'), 'utf8'));
    return a.slice(0, a.indexOf('--warnings'));
  };
  assert.deepEqual(await args('m3', ID), ['compile', '--fqbn', 'arduino:avr:leonardo', '--build-property', 'build.f_cpu=8000000L']);
  assert.deepEqual(await args('m5', FIVE), ['compile', '--fqbn', 'arduino:avr:leonardo']);
});

test('#10430 its notes and its part\'s words, in English and in Portuguese', () => {
  assert.deepEqual(partFidelity(partDef(ID)), [{ name: null, notes: AVR_PRO_MICRO_3V3_FIDELITY }]);
  assert.match(AVR_PRO_MICRO_3V3_FIDELITY[0].text, /^the ATmega32U4 at 8 MHz, /);
  assert.deepEqual(AVR_PRO_MICRO_3V3_FIDELITY.slice(1), AVR_PRO_MICRO_FIDELITY.slice(1));
  for (const { text } of [...AVR_PRO_MICRO_3V3_FIDELITY, ...AVR_PRO_MICRO_FIDELITY]) assert.notEqual(t(text), text, text);
  assert.match(t(AVR_PRO_MICRO_3V3_FIDELITY[0].text), /^o ATmega32U4 a 8 MHz, /);
  const { about } = partInfo(ID);
  assert.match(about, /its VCC \(3\.3 V\) and GND power the breadboard, its pins at 3\.3 V: they take no 5 V;/);
  assert.notEqual(t(about), about);
  assert.deepEqual([ledTip(ID), t(ledTip(ID)), t('SparkFun Pro Micro 3.3 V')], ['RX LED (D17)', 'LED RX (pino D17)', 'SparkFun Pro Micro 3,3 V']);
});
