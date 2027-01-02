// An ESP32's real firmware in QEMU on the bench (#9773), with the small program that stands for QEMU (test/fake-qemu.mjs; the
// real one is tried by hand): its choice in the Simulation Properties and its refusals; its cables' refusals, its pins left out;
// the MCP: set, refused until the project is trusted, simulated (its boot message, its answer to what is typed), its end, a
// QEMU or an image missing, a call cancelled, no QEMU left alive; the exact lines and warnings, in Portuguese too.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import './ui/core-hooks.js';
import { scratchEnv, writeConfig, POSIX_ONLY } from './server-helpers.js';
import { mcpTools } from './mcp-tools.js';
import { simulateSettingsOf, withSimulateSettings, deviceRun, withDeviceRun, canQemu } from '../core/bench-alone.js';
import { withRealDevices, realPlan, qemuText, qemuOldText, qemuNotHere, controlsWithReal } from '../core/bench-real.js';
import { MCU_BOARDS } from '../core/bench-doc.js';
import { QEMU_MACHINES } from '../server/qemu-machines.js';
import { prepareSystem } from '../core/bench-run.js';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: k => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
const { t: pt, lateDictionaries } = await import('../web/js/i18n.js');
await lateDictionaries;

const uart = name => ({ name, kind: 'uart', baud: 9600, frame: '8N1' });
const PC = { id: 'pc', kind: 'terminal', interfaces: [uart('uart')], x: 0, y: 0 };
const ESP = { id: 'esp', kind: 'mcu', board: 'esp32-devkitc', interfaces: [uart('UART2')], x: 0, y: 0 };
const bench = (over = {}) => ({ format: 'silinx-system', version: 2, name: 'loop', nodes: [PC, ESP], links: [{ id: 'serial', kind: 'uart', a: 'esp.UART2', b: 'pc.uart' }], ...over });
const IMAGE = 'esp/flash.bin';

test('#9773 the choice: kept in the Simulation Properties, left out when none; what cannot be refused', () => {
  const sys = bench({ nodes: [PC, ESP, { ...ESP, id: 's3', board: 'esp32-s3-devkitc' }, { ...ESP, id: 'uno', board: 'arduino-uno' }] });
  const pj = withSimulateSettings({}, sys, { qemu: { esp: IMAGE } });
  assert.deepEqual(pj, { system: { simulate: { qemu: { esp: IMAGE } } } });
  assert.deepEqual(simulateSettingsOf(pj, sys).qemu, { esp: IMAGE });
  assert.deepEqual(simulateSettingsOf(pj, { ...sys, nodes: [PC] }).qemu, {}, 'a device deleted since');
  assert.deepEqual(simulateSettingsOf({ system: { simulate: { qemu: { esp: 3, s3: 'x' } } } }, sys).qemu, {});
  assert.deepEqual(withSimulateSettings(pj, sys, { qemu: {} }), {});
  for (const [set, error] of [
    [{ qemu: ['esp'] }, 'qemu: { device: its flash image }'],
    [{ qemu: { s3: IMAGE } }, 'qemu: the ESP32s that run in QEMU: s3 is not one of esp'],
    [{ qemu: { uno: IMAGE } }, 'qemu: the ESP32s that run in QEMU: uno is not one of esp'],
    [{ qemu: { esp: ' ' } }, 'qemu: esp: its flash image\'s path'],
    [{ qemu: { esp: IMAGE }, real: ['esp'] }, 'esp: a real board or in QEMU, not both'],
  ]) assert.deepEqual(withSimulateSettings({}, sys, set), { error });
  assert.deepEqual(withSimulateSettings(pj, sys, { real: ['esp'] }), { error: 'esp: a real board or in QEMU, not both' });
});

test('#9773 a device\'s choice in its Properties: its QEMU left for its real board or for simulated, the others\' kept', () => {
  const sys = bench({ nodes: [PC, ESP, { ...ESP, id: 'esp2' }, { ...ESP, id: 'uno', board: 'arduino-uno' }] });
  const pj = withSimulateSettings({}, sys, { qemu: { esp: IMAGE, esp2: 'b.bin' }, real: ['uno'], ms: 50 });
  assert.deepEqual(['esp', 'esp2', 'uno', 'pc'].map(id => deviceRun(pj, sys, id)), ['qemu', 'qemu', 'real', '']);
  const real = withDeviceRun(pj, sys, 'esp', 'real'), off = withDeviceRun(pj, sys, 'esp', '');
  assert.deepEqual(real, { system: { simulate: { ms: 50, real: ['esp', 'uno'], qemu: { esp2: 'b.bin' } } } });
  assert.deepEqual(off, { system: { simulate: { ms: 50, real: ['uno'], qemu: { esp2: 'b.bin' } } } });
  assert.deepEqual(withDeviceRun(real, sys, 'esp', ''), off);
  assert.deepEqual(withDeviceRun(real, sys, 'esp', { qemu: 'c.bin' }), { system: { simulate: { ms: 50, real: ['uno'], qemu: { esp: 'c.bin', esp2: 'b.bin' } } } });
  assert.deepEqual(withDeviceRun(pj, sys, 'esp', { qemu: ' ' }), { error: 'qemu: esp: its flash image\'s path' });
  assert.deepEqual(withDeviceRun(pj, sys, 'uno', { qemu: IMAGE }), { error: 'qemu: the ESP32s that run in QEMU: uno is not one of esp, esp2' });
  assert.deepEqual(['esp', 'uno', 'pc'].map(id => canQemu(sys, id)), [true, false, false]);
  // the ESP32-C3's DevKitM-1 too; not the S3's, whose firmware never starts in that QEMU
  assert.deepEqual(MCU_BOARDS.filter(b => b.qemu).map(b => [b.id, b.qemu, QEMU_MACHINES[b.qemu]?.program]), [['esp32-devkitc', 'esp32', 'qemu-system-xtensa'], ['esp32-c3-devkitm', 'esp32c3', 'qemu-system-riscv32']]);
  const c3 = bench({ nodes: [PC, { ...ESP, board: 'esp32-c3-devkitm', interfaces: [uart('UART1')] }] });
  assert.deepEqual(withDeviceRun({}, c3, 'esp', { qemu: IMAGE }), { system: { simulate: { qemu: { esp: IMAGE } } } });
  assert.deepEqual(withDeviceRun(withSimulateSettings({}, sys, { qemu: { esp: IMAGE } }), sys, 'esp', ''), {});
  assert.equal(pt(qemuNotHere('esp')), 'esp: definido para correr o seu firmware no QEMU, o que precisa do servidor local do Silinx: aqui é simulado o programa do projeto');
  // a stimulus of a board's controls beside them
  assert.equal(controlsWithReal('s.txt', ['uno']), 's.txt: it sets a board\'s controls, in a run with real boards (uno): not together yet');
  assert.equal(pt(controlsWithReal('s.txt', ['uno'])), 's.txt: define os controlos de uma placa, numa execução com placas reais (uno): ainda não em conjunto');
  assert.equal(pt(controlsWithReal('s.txt', ['esp'], true)), 's.txt: define os controlos de uma placa, numa execução com dispositivos fora dela (esp): ainda não em conjunto');
});

test('#9773 its plan: one UART cable; the refusals; none outside the local server; its line', async () => {
  const plan = s => { const q = withRealDevices(s, [], { esp: IMAGE }); return realPlan(q, q.nodes.find(n => n.id === 'esp')); };
  const p = plan(bench());
  assert.deepEqual(p, { id: 'esp', link: 'serial', baud: 9600, frame: '8N1', qemu: IMAGE });
  const none = 'esp: a QEMU needs one UART cable, its serial port\'s: it has none', led = 'esp: a QEMU is on the bench by a UART cable alone: its cable led cannot reach it';
  assert.deepEqual(plan(bench({ links: [] })), { error: none });
  assert.deepEqual(plan(bench({ links: [...bench().links, { id: 'led', kind: 'gpio', a: 'esp.GPIO2', b: 'x.led' }] })), { error: led });
  assert.deepEqual(await prepareSystem(withRealDevices(bench(), [], { esp: IMAGE }), {}), { error: 'esp: QEMU runs on the local server only' });
  const line = `${qemuText(p, '9.2.2')}.`;
  assert.equal(line, 'esp runs esp/flash.bin in QEMU 9.2.2, its UART0 on the cable serial (9600 baud, 8N1): the bench runs in real time.');
  assert.equal(pt(line), 'esp corre esp/flash.bin no QEMU 9.2.2, a sua UART0 no cabo serial (9600 baud, 8N1): a bancada corre em tempo real.');
  assert.equal(pt('esp: a real board or in QEMU, not both'), 'esp: uma placa real ou no QEMU, não os dois');
  assert.equal(pt(none), 'esp: um QEMU precisa de um cabo UART, o da sua porta série: tem nenhum');
  assert.equal(pt(led), 'esp: um QEMU está na bancada só por um cabo UART: led não chega a ele');
  assert.equal(pt('esp: a QEMU, only its serial port is on the bench: its GPIO2 in the circuit is left out'), 'esp: um QEMU, só a sua porta série está na bancada: GPIO2 no circuito fica de fora');
  assert.equal(pt('uno: a real board, only its serial port is on the bench: its D13 in the circuit is left out'), 'uno: uma placa real, só a sua porta série está na bancada: D13 no circuito fica de fora');
});

const OLD = 'esp: this computer\'s Espressif QEMU is the release 20260417: what a firmware receives while it boots can crash it (a fault of that QEMU, corrected in the release 20261109: github.com/espressif/qemu/releases)';
test('#11695 the warning of an older Espressif\'s QEMU, in Portuguese too', () => {
  assert.equal(qemuOldText('esp', '20260417'), OLD);
  assert.equal(pt(OLD), 'esp: o QEMU da Espressif deste computador é a versão 20260417: o que um firmware recebe enquanto arranca pode fazê-lo falhar (um defeito desse QEMU, corrigido na versão 20261109: github.com/espressif/qemu/releases)');
});

let tmp, log;
before(async () => { tmp = await scratchEnv('silinx-esp-qemu-'); log = path.join(tmp, 'qemu.log'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const FAKE = fileURLToPath(new URL('./fake-qemu.mjs', import.meta.url));
async function fake(mode, release = '20261109') {
  const bin = path.join(tmp, `qemu-${mode}`), q = s => `'${s.replaceAll('\'', '\'\\\'\'')}'`;
  fs.writeFileSync(bin, `#!/bin/sh\nexec ${[process.execPath, FAKE, mode, `9.2.2 (esp_develop_9.2.2_${release})`, log].map(q).join(' ')} "$@"\n`, { mode: 0o755 });
  await writeConfig({ paths: { 'qemu-system-xtensa': bin } });
}
const up = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
const started = () => (fs.existsSync(log) ? JSON.parse(fs.readFileSync(log, 'utf8')).pid : null);
async function gone() {
  const pid = started();
  assert.ok(pid);
  for (let i = 0; i < 200 && up(pid); i++) await new Promise(r => setTimeout(r, 25));
  assert.equal(up(pid), false, 'its QEMU ended with the run');
  fs.rmSync(log);
}

test('#9773 the MCP: an ESP32 set to QEMU, simulated, each end of its run; exact lines', { skip: POSIX_ONLY, timeout: 120000 }, async () => {
  const { handle } = await import('../server/mcp.js');
  const P = await import('../server/projects.js');
  const { call, ok } = mcpTools(handle);
  const no = async (name, args, text) => { const r = await call(name, args); assert.deepEqual([r.isError, r.text], [true, text]); };
  // (but what a busy computer adds: the bench slower than real time)
  const problems = r => r.text.split('\n').filter(l => /^(WARNING|ERROR)/.test(l) && !/^WARNING: esp: the bench is slower than real time: [\d.]+ s behind/.test(l));
  const LINK = 'WARNING: Simulate Device esp: link serial: fpga is not run, its end esp.UART2 is the terminal serial here (9600 baud, 8N1)';
  await fake('ok');
  await ok('new_project_from_example', { name: 'q', example: 'uart-fpga-esp32' });
  const flash = path.join(P.projectDir('q'), IMAGE);
  fs.writeFileSync(flash, '');
  fs.truncateSync(flash, 4 << 20);
  // the ESP32 alone, a terminal in place of the FPGA
  const set = await ok('set_process_properties', { project: 'q', simulation: { qemu: { esp: IMAGE }, nodes: ['esp'], ms: 1000 } });
  assert.match(set.text, /Simulate Bench runs esp for 1000 ms, in QEMU esp \(esp\/flash\.bin\)\.$/);
  assert.deepEqual(set.data.simulation.qemu, { esp: IMAGE });
  // made by an assistant, not trusted: no QEMU started
  const kept = await call('simulate', { project: 'q' });
  assert.equal(kept.isError, true);
  assert.match(kept.text, /^simulate: project 'q' was made through the MCP server \(by an assistant\): a QEMU on the bench runs only once you trust it/);
  assert.equal(started(), null);
  await P.trustProject('q');
  const one = await ok('simulate', { project: 'q', type: { serial: 'ab' } });
  assert.match(one.text, /^Simulate Device esp: esp runs esp\/flash\.bin in QEMU 9\.2\.2, its UART0 on the cable serial \(9600 baud, 8N1\): the bench runs in real time\.$/m);
  assert.match(one.text, /^terminal serial: "boot\\nAB"$/m);
  assert.match(one.text, /^Simulate Device esp: the bench was at most \d+ ms behind real time/m);
  assert.deepEqual(problems(one), [LINK]);
  // what of it is not simulated (#5499): said by its run and by its bench's check
  const OMITS = 'esp: not simulated: its pins in the circuit (GPIO, PWM), its ADC, SPI and I²C, its UARTs but UART0, its Wi-Fi and Bluetooth.';
  assert.deepEqual(one.text.split('\n').filter(l => /^esp: not simulated: /.test(l)), [OMITS]);
  assert.equal(pt(OMITS), 'esp: não simulado: os seus pinos no circuito (GPIO, PWM), o seu ADC, SPI e I²C, as suas UARTs além da UART0, o seu Wi-Fi e Bluetooth.');
  const checked = await ok('check_drawing', { project: 'q', file: 'bench.circ.json' });
  assert.ok(checked.text.split('\n').includes(OMITS), checked.text);
  await gone();
  // #11695: an Espressif's QEMU from before its interrupts' correction: run, with a warning
  await fake('ok', '20260417');
  const old = await ok('simulate', { project: 'q', type: { serial: 'ab' } });
  assert.match(old.text, /^terminal serial: "boot\\nAB"$/m);
  assert.deepEqual(problems(old), [LINK, `WARNING: Simulate Device esp: ${OLD}`]);
  await gone();
  await fake('ok');
  // its port is no serial port of the computer's
  await no('simulate', { project: 'q', ports: { esp: '/dev/x' } }, 'simulate: ports: \'esp\' is not a real device of the run (set_process_properties\' simulation: { real })');
  assert.equal(started(), null);
  // it ends on its own: an error, the run gone on with
  await fake('off');
  const off = await call('simulate', { project: 'q', type: { serial: 'x' } });
  assert.deepEqual(problems(off), [LINK, 'ERROR: esp: no longer connected: the machine shut down']);
  await gone();
  // cancelled: over long before its 10 s, no QEMU left
  await fake('ok');
  const stop = new AbortController(), t0 = Date.now();
  const poll = setInterval(() => { if (started()) { clearInterval(poll); setTimeout(() => stop.abort(), 300); } }, 25);
  await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'simulate', arguments: { project: 'q', time_ns: 1e10 } } }, undefined, { signal: stop.signal });
  assert.ok(Date.now() - t0 < 8000, `${Date.now() - t0} ms`);
  await gone();
  // no image, no QEMU: why
  fs.rmSync(flash);
  await no('simulate', { project: 'q' }, 'simulate: bench.circ.json: esp: flash image esp/flash.bin: no such file');
  fs.writeFileSync(flash, 'x');
  const small = await call('simulate', { project: 'q' });
  assert.match(small.text, /esp: flash image esp\/flash\.bin: ESP32 \(Espressif's QEMU\) takes a flash image of 2, 4, 8 or 16 MB .*, not one of 1 bytes$/);
  fs.truncateSync(flash, 4 << 20);
  await writeConfig({ paths: { 'qemu-system-xtensa': '/no/such' } });
  const missing = await call('simulate', { project: 'q' });
  assert.equal(missing.isError, true);
  assert.match(missing.text, /esp: .*qemu-system-xtensa/);
  assert.equal(started(), null);
  // simulated again
  const back = await ok('set_process_properties', { project: 'q', simulation: { qemu: {} } });
  assert.equal(back.data.simulation.qemu, undefined);
});
