// Identify in the browser edition (#8232, phase 3: web/js/api-local-identify.js), never a real board: the boards this
// browser may use a fake WebUSB's (navigator.usb.getDevices()) of simulated ones: two Basys2 (test/fixtures/adept-sim.js,
// the Adept firmware in front of a JTAG chain) and two Nucleos (core/stlink-sim.js, an ST-Link in front of the Cortex-M
// emulator). The uart-avr example's Basys2: its candidates numbered in the browser's order, board 2 loaded with the
// identifying design (the toolchain's run a stand-in: the bitstream it writes), built once a session; a Nucleo's board 2
// blinking LD2 twice a round (its GPIOA's ODR read at each pause), its program run again; the Arduino's refused (Web
// Serial gives no serial number), an MSP430 LaunchPad's too; a number out of range, an untrusted project, no WebUSB: said;
// a real Basys2's Adept, which gives WebUSB no serial number: its own read from its EEPROM (#8482).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { localIdentify } from '../web/js/api-local-identify.js';
import { SimAdeptBoard } from './fixtures/adept-sim.js';
import { StLinkSim } from '../core/stlink-sim.js';
import { createStm32 } from '../packages/silinx-cortexm/src/index.js';
import { processorProject } from '../core/processor-board.js';
import { scratchEnv } from './server-helpers.js';

// a project as the browser edition loads one ({ json, files }): made by the local server's store (its migrations the same)
let tmp, P;
before(async () => { tmp = await scratchEnv('silinx-identify-web-'); P = await import('../server/projects.js'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
async function loaded(name) {
  const files = {};
  for (const f of await P.fileTree(name)) files[f] = fs.readFileSync(path.join(P.projectDir(name), f), 'utf8');
  return { json: await P.readProject(name), files };
}
async function example(name, template) { await P.createProject({ name, template }); return loaded(name); }
async function processor(name, board) {
  await P.createProject({ name, start: 'multi', bench: false });
  const r = processorProject(await P.readProject(name), board);
  for (const w of r.writes) await P.writeFile(name, w.path, w.text);
  await P.updateProject(name, () => r.project);
  return loaded(name);
}
// a bitstream for the Basys2's XC3S250E (adept.test.js's: its header, the sync word, its data)
function fakeBit(n = 4000, part = '3s250ecp132') {
  const field = (k, v) => [k.charCodeAt(0), 0, v.length + 1, ...[...v].map(c => c.charCodeAt(0)), 0];
  const head = Uint8Array.from([0, 9, 0x0f, 0xf0, 0x0f, 0xf0, 0x0f, 0xf0, 0x0f, 0xf0, 0, 0, 1, ...field('a', 'identify.ncd;UserID=0xFFFFFFFF'), ...field('b', part),
    ...field('c', '2026/12/13'), ...field('d', '02:00:00'), 0x65, 0, 0, 0x0f, 0xb0]);
  const body = Uint8Array.from({ length: n }, (_, i) => (i * 37 + 11) & 0xff);
  const bit = new Uint8Array(head.length + 8 + 4 + n);
  bit.set(head); bit.fill(0xff, head.length, head.length + 8);
  bit.set([0xaa, 0x99, 0x55, 0x66], head.length + 8);
  bit.set(body, head.length + 12);
  return { bit, sync: head.length + 8 };
}
const adept = serial => Object.assign(new SimAdeptBoard(), { serialNumber: serial });
const stlink = serial => Object.assign(new StLinkSim(createStm32('stm32f401re')), { serialNumber: serial, productName: 'STM32 STLink' });

// the browser's Identify on `projects`, its USB devices `devices`, its jobs run at once ({ status, lines, result, error })
function browser(projects, devices, { serials = {}, usb = true } = {}) {
  const runs = [], jobs = [];
  const { bit } = fakeBit();
  const I = localIdentify({
    load: async name => projects[name],
    serials: async name => ({ serials: serials[name] || {}, ask: [] }),
    job: (kind, run) => { const j = { kind, lines: [] }; jobs.push(j); j.done = run(l => j.lines.push(l)).then(r => Object.assign(j, { status: 'ok', result: r }), e => Object.assign(j, { status: 'error', error: e.message })); return { job: j }; },
    run: async o => { runs.push(o); o.onWrite('build/identify.bit', bit); return { ok: true }; },
    usb: () => (usb ? { getDevices: async () => devices } : undefined),
    sleep: async () => {},
  });
  const signal = async (name, node, n) => { const { job } = I.identify(name, node, n); await job.done; return job; };
  return { I, runs, signal, bit };
}

test('#8232 the browser: two Basys2 boards, board 2 loaded with the identifying design, built once a session', async (t) => {
  const D1 = adept('D1'), D2 = adept('D2');
  const { I, runs, signal, bit } = browser({ id: await example('id', 'uart-avr') }, [D1, D2], { serials: { id: { fpga: 'D1' } } });
  const c = await I.identifyCandidates('id', 'fpga');
  assert.deepEqual({ ...c, add: c.add.length }, { node: 'fpga', board: 'Digilent Basys2', serial: 'D1', how: 'fpga', refused: null, add: c.add.length, candidates: [
    { number: 1, device: { vendor: '1443', product: '0007', serial: 'D1', name: 'Digilent Basys2' }, text: 'USB 1443:0007, serial D1 (Digilent Basys2)', of: 'fpga', sign: 'LEDs blinking 1 (1 in binary), display "b 1"' },
    { number: 2, device: { vendor: '1443', product: '0007', serial: 'D2', name: 'Digilent Basys2' }, text: 'USB 1443:0007, serial D2 (Digilent Basys2)', of: null, sign: 'LEDs blinking 10 (2 in binary), display "b 2"' }] });
  assert.ok(c.add.some(f => f.vendorId === 0x1443), 'Add a Board… asks for a Digilent board');
  const j = await signal('id', 'fpga', 2);
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.deepEqual(j.result, { node: 'fpga', number: 2, serial: 'D2', sign: 'LEDs blinking 10 (2 in binary), display "b 2"' });
  assert.ok(D2.done && !D1.done, 'board 2 configured, board 1 untouched');
  assert.deepEqual([...D2.config], [...bit.subarray(bit.length - 4004)], 'its bitstream from the sync word');
  assert.equal(runs.length, 1);
  assert.deepEqual([runs[0].project.top, runs[0].project.board, Object.keys(runs[0].files)], ['identify', 'basys2', ['src/identify.v', 'constraints/identify.ucf']]);
  assert.match(runs[0].files['src/identify.v'], /^module identify/m);
  assert.deepEqual(j.lines.filter(l => /^Identify/.test(l)), [
    'Identify fpga: candidate 2, USB 1443:0007, serial D2 (Digilent Basys2): LEDs blinking 10 (2 in binary), display "b 2".',
    'Identify: building Silinx\'s identifying design for the Digilent Basys2, candidate 2 (LEDs blinking 10 (2 in binary), display "b 2"), with the Silinx toolchain.',
    'Identify fpga: candidate 2 (serial D2) shows LEDs blinking 10 (2 in binary), display "b 2"; its FPGA holds Silinx\'s identifying design until it is programmed again.']);
  assert.deepEqual(j.lines.filter(l => /^(WARNING|ERROR)/.test(l)), [], 'no warning');
  // (a second signal: built before, this session)
  const again = await signal('id', 'fpga', 2);
  assert.equal(again.status, 'ok');
  assert.equal(runs.length, 1);
  assert.ok(again.lines.includes('Identify: Silinx\'s identifying design for the Digilent Basys2, candidate 2, built before (this session).'));
  // (a number out of range)
  assert.equal((await signal('id', 'fpga', 3)).error, 'fpga: no Digilent Basys2 numbered 3 in this browser (1: USB 1443:0007, serial D1 (Digilent Basys2); 2: USB 1443:0007, serial D2 (Digilent Basys2))');
  t.diagnostic('the FPGA board signalled through the simulated Adept');
});

test('#8482 the browser: a Basys2\'s Adept gives no USB serial number: its own read from its EEPROM; one with none still signals', async () => {
  // (as Chrome lists a real Basys2: serialNumber empty, productName "Digilent Adept USB Device")
  const real = serial => Object.assign(new SimAdeptBoard({ serial }), { serialNumber: '', productName: 'Digilent Adept USB Device' });
  const B1 = real('10146A2B3C4D'), B2 = real('10146A2B3C4E');
  const { I, signal } = browser({ id: await loaded('id') }, [B1, B2], { serials: { id: { fpga: '10146A2B3C4E' } } });
  const c = await I.identifyCandidates('id', 'fpga');
  assert.deepEqual(c.candidates.map(x => [x.device.serial, x.text, x.of]), [
    ['10146A2B3C4D', 'USB 1443:0007, serial 10146A2B3C4D (Digilent Adept USB Device)', null],
    ['10146A2B3C4E', 'USB 1443:0007, serial 10146A2B3C4E (Digilent Adept USB Device)', 'fpga']]);
  assert.equal(B1.opened, false, 'closed after its serial number is read');
  const j = await signal('id', 'fpga', 1);
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.deepEqual(j.result, { node: 'fpga', number: 1, serial: '10146A2B3C4D', sign: 'LEDs blinking 1 (1 in binary), display "b 1"' });
  assert.ok(B1.done && !B2.done, 'board 1 configured (its FPGA\'s SRAM), board 2 untouched');
  // (an Adept whose EEPROM holds none: listed with none, still signalled, the browser holding its device)
  const bare = browser({ id: await loaded('id') }, [real('')]);
  assert.deepEqual((await bare.I.identifyCandidates('id', 'fpga')).candidates.map(x => x.text), ['USB 1443:0007, no serial number (Digilent Adept USB Device)']);
  const b = await bare.signal('id', 'fpga', 1);
  assert.equal(b.status, 'ok', b.lines.join('\n'));
  assert.equal(b.result.serial, null);
  assert.equal(b.lines.at(-1), 'Identify fpga: candidate 1 shows LEDs blinking 1 (1 in binary), display "b 1"; its FPGA holds Silinx\'s identifying design until it is programmed again.');
  assert.deepEqual(b.lines.filter(l => /^(WARNING|ERROR)/.test(l)), [], 'no warning');
});

test('#8232 the browser: two Nucleos, board 2\'s LD2 blinking twice a round through its ST-Link, its program run again', async () => {
  const N1 = stlink('066DFF551'), N2 = stlink('066DFF552');
  const odr = [];
  const { I, signal } = browser({ nu: await processor('nu', 'nucleo-f401re') }, [N1, N2]);
  const c = await I.identifyCandidates('nu', 'nucleo');
  assert.deepEqual([c.how, c.refused, c.candidates.map(x => [x.text, x.sign])], ['stlink', null, [
    ['USB 0483:374b, serial 066DFF551 (STM32 STLink)', 'LED LD2 blinking 1 time, 3 rounds, then its program running again'],
    ['USB 0483:374b, serial 066DFF552 (STM32 STLink)', 'LED LD2 blinking 2 times, 3 rounds, then its program running again']]]);
  // (GPIOA's ODR, its LD2's bit 5, read at each pause)
  const own = localIdentify({ load: async () => loaded('nu'), serials: async () => ({ serials: {}, ask: [] }), run: null,
    job: (kind, run) => { const j = { lines: [] }; j.done = run(l => j.lines.push(l)).then(r => Object.assign(j, { status: 'ok', result: r }), e => Object.assign(j, { status: 'error', error: e.message })); return { job: j }; },
    usb: () => ({ getDevices: async () => [N1, N2] }),
    sleep: async ms => { odr.push([ms, (N2.soc.bus.read(0x40020014, 4) >> 5) & 1]); } });
  const { job } = own.identify('nu', 'nucleo', 2);
  await job.done;
  assert.equal(job.status, 'ok', job.lines.join('\n'));
  const round = [[300, 1], [300, 0], [300, 1], [300, 0], [1200, 0]];
  assert.deepEqual(odr, [...round, ...round, ...round]);
  assert.equal(N1.commands.length, 0, 'board 1 untouched');
  assert.equal(N2.opened, false, 'its ST-Link closed');
  assert.deepEqual(job.lines, [
    'Identify nucleo: candidate 2, USB 0483:374b, serial 066DFF552 (STM32 STLink): LED LD2 blinking 2 times, 3 rounds, then its program running again.',
    'Identify nucleo: candidate 2 (serial 066DFF552) shows LED LD2 blinking 2 times, 3 rounds, then its program running again.']);
  assert.equal((await signal('nu', 'nucleo', 1)).status, 'ok');
});

test('#8232 the browser: an Arduino\'s, an MSP430 LaunchPad\'s and an Explorer 16/32\'s (#8492) refused; an untrusted project, no WebUSB said', async () => {
  const { I, signal } = browser({ id: await loaded('id'), msp: await processor('msp', 'msp-exp430g2et') }, []);
  const uno = await I.identifyCandidates('id', 'uno');
  assert.deepEqual([uno.how, uno.add, uno.candidates], [null, null, []]);
  assert.equal(uno.refused, 'Web Serial gives no serial number of an Arduino Uno\'s port: in this browser its board is chosen by its port at each Program; identify its boards from the local server');
  assert.equal((await signal('id', 'uno', 1)).error, `uno: ${uno.refused}`);
  const mspNode = await I.identifyCandidates('msp', 'x').catch(e => e.message.match(/\((\w+)\)$/)[1]);
  const msp = await I.identifyCandidates('msp', mspNode);
  assert.equal(msp.refused, 'mspdebug and MSP430Flasher cannot pick an eZ-FET by its serial number: connect one MSP-EXP430G2ET at a time');
  // (an Explorer 16/32's PKOB4: its protocol Microchip's own, no browser reaches it, #8492)
  const ex = browser({ ex: await processor('ex', 'explorer-1632') }, []);
  const pic = await ex.I.identifyCandidates('ex', 'pic');
  assert.deepEqual([pic.how, pic.refused, pic.add], [null, 'the browser edition reaches no PKOB4 (its protocol is Microchip\'s own): identify its boards from the local server, with MPLAB IPE', null]);
  assert.equal((await ex.signal('ex', 'pic', 1)).error, `pic: ${pic.refused}`);
  await assert.rejects(I.identifyCandidates('id', 'nope'), { message: 'no device \'nope\' with a board in the project \'id\' (uno, fpga)' });
  // (an untrusted project's)
  const id = await loaded('id');
  const untrusted = browser({ u: { ...id, json: { ...id.json, name: 'u', trusted: false, madeBy: 'import' } } }, []);
  await assert.rejects(untrusted.I.identifyCandidates('u', 'fpga'), { message: 'project \'u\' came from outside (imported): programming the boards runs only once you trust it (Trust Project, in the console when the project opens)' });
  // (no WebUSB: said, nothing listed)
  const none = browser({ id }, [], { usb: false });
  const c = await none.I.identifyCandidates('id', 'fpga');
  assert.match(c.refused, /WebUSB/);
  assert.deepEqual([c.add, c.candidates], [null, []]);
});
