// Identify (#8232, server/board-identify.js, server/board-serials.js), never a real board: the FPGA programmers faked
// (test/server-helpers.js makeFakes), the USB listing a stand-in (test/fixtures/usb-devices-stub), the identifying
// bitstream one the cache already holds (no build). The uart-avr example's Basys2 with two of its boards connected: the
// candidates numbered, board 2 made to signal (djtgcfg on its serial number, the cached identifying design), the one
// picked stored on this computer (never in the project) and Program taking it without asking; that board gone and
// another of its kind there: never taken, said (use it, or identify it), then forgotten (any board of its kind); the
// project's own serial number read when this computer has none; a board whose USB listing gives no serial number (#8482):
// signalled when it is the only one of its kind, refused among several, the MCP's text; the Uno's Identify with none of its boards connected
// (its signs: test/board-identify-mcu.test.js); two Basys2 with no USB serial number told apart by adepttool's (#8484); the MCP's
// program_board identify, use and forget, their exact texts and refusals.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, makeFakes, isolatedPath, writeConfig, makeBit, waitJob, ROOT, POSIX_ONLY } from './server-helpers.js';
import { setBuildChannel } from '../core/build-channel.js';
import { fpgaSources } from '../core/bench-plan.js';
import { readBenchModel } from '../core/bench-doc.js';
import { avrAssemble } from '../core/avr-asm.js';

const USB = path.join(ROOT, 'test/fixtures/usb-devices-stub/usb-devices');
const CLI = path.join(ROOT, 'test/fixtures/arduino-cli-stub/arduino-cli');
let tmp, fakes, oldPath, P, jobs, I, S, TOOLS;
const cfgFile = f => path.join(process.env.SILINX_CONFIG_DIR, f);
const D1 = { vendor: '1443', product: '0007', serial: 'D1', name: 'Digilent USB Device' };
const D2 = { ...D1, serial: 'D2' };
const boards = (devices, ports = []) => { fs.writeFileSync(cfgFile('usb-devices.json'), JSON.stringify(devices)); fs.writeFileSync(cfgFile('arduino-ports.json'), JSON.stringify(ports)); };
const progLog = () => { try { return fs.readFileSync(process.env.FAKE_PROG_LOG, 'utf8'); } catch { return ''; } };
const tool = name => TOOLS.find(t => t.name === name);

before(async () => {
  tmp = await scratchEnv('silinx-identify-');
  fakes = await makeFakes(tmp);
  oldPath = process.env.PATH;
  process.env.PATH = isolatedPath(fakes.prog, path.dirname(process.execPath));
  await writeConfig({ mode: 'silinx', paths: { adepttool: fakes.adept, 'usb-devices': USB, 'arduino-cli': CLI } });
  setBuildChannel('dev');
  P = await import('../server/projects.js');
  jobs = await import('../server/jobs.js');
  I = await import('../server/board-identify.js');
  S = await import('../server/bench-program.js');
  ({ TOOLS } = await import('../server/mcp.js'));
  // (board 2's identifying design built before: in the cache, as a first Identify leaves it)
  const { resolveBoard } = await import('../server/devices.js');
  const r = resolveBoard('basys2');
  for (const n of [1, 2]) {
    const dir = cfgFile(path.join('identify', `basys2-${r.device.part}${r.device.package}-${n}`, 'build'));
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'identify.bit'), makeBit({ design: 'identify.ncd;UserID=0xFFFFFFFF', part: `${r.device.part.replace(/^xc/, '')}${r.device.package}` }));
  }
});
after(() => { process.env.PATH = oldPath; fs.rmSync(tmp, { recursive: true, force: true }); });

async function built(name) {
  await P.createProject({ name, template: 'uart-avr' });
  await P.writeFile(name, 'uno/build/hello.hex', avrAssemble(await P.readFile(name, 'uno/hello.asm')).hex);
  await P.deleteFile(name, 'uno/hello.asm');
  const dir = path.join(P.projectDir(name), 'build/nodes/fpga/build');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'uart.bit'), makeBit({ design: 'uart.ncd;UserID=0xFFFFFFFF' }));
  const { takeBuildRecord, writeBuildRecord } = await import('../server/bench-plan.js');
  const sys = readBenchModel(fs.readFileSync(path.join(P.projectDir(name), 'bench.circ.json'), 'utf8'), { path: 'bench.circ.json' }).system;
  const node = sys.nodes.find(n => n.id === 'fpga');
  await writeBuildRecord(name, node, await takeBuildRecord(name, node, fpgaSources(await P.fileTree(name), 'fpga')));
}
const fpgaStep = async (name) => (await S.programPlan(name, { node: 'fpga' })).steps[0];

test('#8232 two Basys2 boards: the candidates numbered, board 2 signals, the one picked stored on this computer and Program takes it', { skip: POSIX_ONLY }, async () => {
  process.env.FAKE_PROG_LOG = path.join(tmp, 'id.log');
  await built('id');
  boards([D1, D2]);
  const c = await I.identifyCandidates('id', 'fpga');
  assert.deepEqual(c, { node: 'fpga', board: 'Digilent Basys2', serial: null, how: 'fpga', refused: null, candidates: [
    { number: 1, device: D1, text: 'USB 1443:0007, serial D1 (Digilent USB Device)', of: null, key: 'D1', sign: 'LEDs blinking 1 (1 in binary), display "b 1"', signal: true },
    { number: 2, device: D2, text: 'USB 1443:0007, serial D2 (Digilent USB Device)', of: null, key: 'D2', sign: 'LEDs blinking 10 (2 in binary), display "b 2"', signal: true }] });
  // (board 2 signals: its identifying design, by djtgcfg on its serial number)
  const j = await waitJob(jobs, (await I.startIdentify('id', { node: 'fpga', number: 2 })).id, { timeoutMs: 30000 });
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.deepEqual(j.result, { node: 'fpga', number: 2, serial: 'D2', sign: 'LEDs blinking 10 (2 in binary), display "b 2"' });
  assert.match(progLog(), /^djtgcfg prog -d SN:D2 -i 0 -f .*identify\/basys2-xc3s250ecp132-2\/build\/identify\.bit$/m);
  assert.ok(j.lines.includes('Identify fpga: candidate 2 (serial D2) shows LEDs blinking 10 (2 in binary), display "b 2"; its FPGA holds Silinx\'s identifying design until it is programmed again.'), j.lines.join('\n'));
  assert.deepEqual(j.lines.filter(l => /^(WARNING|ERROR)/.test(l)), [], 'no warning');
  // (by its serial number too; an unknown one refused)
  await assert.rejects(I.startIdentify('id', { node: 'fpga', serial: 'Z9' }), { message: 'fpga: no connected Digilent Basys2 with the serial number Z9 (1: USB 1443:0007, serial D1 (Digilent USB Device); 2: USB 1443:0007, serial D2 (Digilent USB Device))' });
  // (before: neither is its board, Program asks)
  assert.equal((await fpgaStep('id')).choose, true);
  // (the one picked stored on this computer, not in the project)
  assert.deepEqual(await I.rememberBoard('id', { node: 'fpga', serial: 'D2' }), { node: 'fpga', serial: 'D2' });
  assert.doesNotMatch(fs.readFileSync(path.join(P.projectDir('id'), 'bench.circ.json'), 'utf8'), /D2/);
  const pj = await P.readProject('id');
  assert.deepEqual(JSON.parse(fs.readFileSync(cfgFile('board-serials.json'), 'utf8')).projects[pj.id ?? 'name:id'], { fpga: 'D2' });
  const s = await fpgaStep('id');
  assert.deepEqual([s.device, s.refused, s.choose], [D2, null, undefined]);
  assert.equal((await I.identifyCandidates('id', 'fpga')).candidates[1].of, 'fpga');
  // (a serial number that is not one refused)
  await assert.rejects(I.rememberBoard('id', { node: 'fpga', serial: '   ' }), { message: 'fpga: its USB serial number is a text of 1 to 64 characters' });
  await assert.rejects(I.identifyCandidates('id', 'nope'), { message: 'no device \'nope\' with a board in the project \'id\' (uno, fpga)' });
});

test('#8232 the stored board gone, another of its kind there: never taken, said; forgotten: any board of its kind; the project\'s own serial read when this computer has none', { skip: POSIX_ONLY }, async () => {
  await built('swap');
  await I.rememberBoard('swap', { node: 'fpga', serial: 'D2' });
  boards([D1]);
  const s = await fpgaStep('swap');
  assert.deepEqual([s.device, s.choose, s.refused], [null, true, 'its board (serial D2) is not connected; another Digilent Basys2 is (USB 1443:0007, serial D1 (Digilent USB Device)): use it, or identify it']);
  // (two others: identify the one to use)
  boards([D1, { ...D1, serial: 'D3' }]);
  assert.equal((await fpgaStep('swap')).refused, 'its board (serial D2) is not connected; 2 other boards of its kind are (USB 1443:0007, serial D1 (Digilent USB Device); USB 1443:0007, serial D3 (Digilent USB Device)): identify the one to use');
  // (forgotten: any board of its kind, the one there taken)
  boards([D1]);
  assert.deepEqual(await I.rememberBoard('swap', { node: 'fpga', serial: null }), { node: 'fpga', serial: null });
  assert.deepEqual((await fpgaStep('swap')).device, D1);
  // (the project's own serial number, an older project's: read when this computer has none; Forget wins over it)
  const bench = JSON.parse(await P.readFile('swap', 'bench.circ.json'));
  bench.parts.find(p => (p.label || p.id) === 'fpga').usb = { serial: 'D9' };
  await P.writeFile('swap', 'bench.circ.json', JSON.stringify(bench));
  assert.deepEqual((await fpgaStep('swap')).device, D1, 'forgotten on this computer');
  const { setLocalSerial } = await import('../server/board-serials.js');
  await setLocalSerial(await P.readProject('swap'), 'swap', 'fpga', undefined);
  assert.match((await fpgaStep('swap')).refused, /^its board \(serial D9\) is not connected; another Digilent Basys2 is/);
});

test('#8232 a microcontroller\'s Identify with none of its boards connected; the MCP\'s program_board identify, use and forget', { skip: POSIX_ONLY }, async () => {
  process.env.FAKE_PROG_LOG = path.join(tmp, 'mcp.log');
  await built('mcp');
  boards([D1, D2]);
  const uno = await I.identifyCandidates('mcp', 'uno');
  assert.deepEqual([uno.how, uno.refused, uno.candidates], ['reset', null, []]);
  await assert.rejects(I.startIdentify('mcp', { node: 'uno', number: 1 }), { message: 'uno: no connected Arduino Uno numbered 1 (none connected)' });
  const pb = tool('program_board');
  const list = await pb.run({ project: 'mcp', device: 'fpga', identify: true });
  assert.equal(list.text, [
    'fpga (Digilent Basys2): 2 connected board(s) of its kind. identify N makes board N signal; use <serial> stores the one picked.',
    '  1: USB 1443:0007, serial D1 (Digilent USB Device): LEDs blinking 1 (1 in binary), display "b 1"',
    '  2: USB 1443:0007, serial D2 (Digilent USB Device): LEDs blinking 10 (2 in binary), display "b 2"'].join('\n'));
  const sig = await pb.run({ project: 'mcp', device: 'fpga', identify: 1 });
  assert.equal(sig.isError, false);
  assert.equal(sig.text.split('\n')[0], 'fpga: board 1 (serial D1) signals: LEDs blinking 1 (1 in binary), display "b 1". use \'D1\' stores it as fpga\'s board.');
  assert.match(progLog(), /^djtgcfg prog -d SN:D1 -i 0 -f .*identify\.bit$/m);
  assert.equal((await pb.run({ project: 'mcp', device: 'fpga', use: 'D1' })).text, 'fpga: its board is the one with the serial number D1, on this computer: Program takes it without asking.');
  assert.match((await pb.run({ project: 'mcp', device: 'fpga', identify: true })).text, /^fpga \(Digilent Basys2\): 2 connected board\(s\) of its kind; its own: serial D1\. /);
  assert.equal((await pb.run({ project: 'mcp', device: 'fpga', forget: true })).text, 'fpga: any board of its kind (its serial number forgotten on this computer).');
  // (their refusals)
  await assert.rejects(pb.run({ project: 'mcp', identify: true }), { message: 'device: the device whose boards to identify (its id, not *)' });
  await assert.rejects(pb.run({ project: 'mcp', device: 'fpga', identify: 1, use: 'D1' }), { message: 'identify, or use / forget: one at a time' });
  await assert.rejects(pb.run({ project: 'mcp', device: 'fpga', use: 'D1', forget: true }), { message: 'use or forget, not both' });
  await assert.rejects(pb.run({ project: 'mcp', device: 'fpga', identify: true, connected: 'D1' }), { message: 'identify, use and forget take device alone (no tool, position, force, connected or ps)' });
  await assert.rejects(pb.run({ project: 'mcp', device: 'uno', identify: 1 }), { message: 'uno: no connected Arduino Uno numbered 1 (none connected)' });
});

test('#8482 a Basys2 with no serial number in the USB listing: the only one signals (its programmer takes it unpicked), several refused; the MCP\'s', { skip: POSIX_ONLY }, async () => {
  process.env.FAKE_PROG_LOG = path.join(tmp, 'bare.log');
  await built('bare');
  const N = { vendor: '1443', product: '0007', name: 'Digilent Adept USB Device' };
  boards([N]);
  const c = await I.identifyCandidates('bare', 'fpga');
  assert.deepEqual(c.candidates, [{ number: 1, device: N, text: 'USB 1443:0007, no serial number (Digilent Adept USB Device)', of: 'fpga', key: null, sign: 'LEDs blinking 1 (1 in binary), display "b 1"', signal: true }]);
  const j = await waitJob(jobs, (await I.startIdentify('bare', { node: 'fpga', number: 1 })).id, { timeoutMs: 30000 });
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.deepEqual(j.result, { node: 'fpga', number: 1, serial: null, sign: 'LEDs blinking 1 (1 in binary), display "b 1"' });
  assert.match(progLog(), /^djtgcfg prog -d Basys2 -i 0 -f .*identify\/basys2-xc3s250ecp132-1\/build\/identify\.bit$/m);
  assert.equal(j.lines.at(-1), 'Identify fpga: candidate 1 shows LEDs blinking 1 (1 in binary), display "b 1"; its FPGA holds Silinx\'s identifying design until it is programmed again.');
  assert.deepEqual(j.lines.filter(l => /^(WARNING|ERROR)/.test(l)), [], 'no warning');
  const sig = await tool('program_board').run({ project: 'bare', device: 'fpga', identify: 1 });
  assert.equal(sig.isError, false);
  assert.equal(sig.text.split('\n')[0], 'fpga: board 1 (no serial number) signals: LEDs blinking 1 (1 in binary), display "b 1". The only board of its kind: Program takes it without asking (forget clears a stored one).');
  // (two with none: neither can be picked)
  boards([N, { ...N }]);
  const two = await I.identifyCandidates('bare', 'fpga');
  assert.deepEqual(two.candidates.map(x => x.signal), [false, false]);
  await assert.rejects(I.startIdentify('bare', { node: 'fpga', number: 2 }), { message: 'fpga: the board USB 1443:0007, no serial number (Digilent Adept USB Device) has no serial number: its programmer cannot pick it among the others' });
});

test('#8484 two Basys2 with no USB serial number: their own from adepttool, board 2 signals by it, stored, Program takes it; the MCP\'s', { skip: POSIX_ONLY }, async () => {
  process.env.FAKE_PROG_LOG = path.join(tmp, 'adept.log');
  await built('adept');
  const N = { vendor: '1443', product: '0007', name: 'Digilent Adept USB Device' };
  boards([N, { ...N }]);
  process.env.FAKE_ADEPT_SERIALS = JSON.stringify([{ serial: '10146A2B3C4D', product: 'Digilent Basys2' }, { serial: '10146A2B3C4E', product: 'Digilent Basys2' }]);
  // (adepttool's stand-in that lists them, test/fixtures/adept-serials-stub)
  await writeConfig({ mode: 'silinx', paths: { adepttool: path.join(ROOT, 'test/fixtures/adept-serials-stub'), 'usb-devices': USB, 'arduino-cli': CLI } });
  try {
    const c = await I.identifyCandidates('adept', 'fpga');
    assert.deepEqual(c.candidates.map(x => [x.text, x.signal]), [
      ['USB 1443:0007, serial 10146A2B3C4D (Digilent Adept USB Device)', true], ['USB 1443:0007, serial 10146A2B3C4E (Digilent Adept USB Device)', true]]);
    const j = await waitJob(jobs, (await I.startIdentify('adept', { node: 'fpga', number: 2 })).id, { timeoutMs: 30000 });
    assert.equal(j.status, 'ok', j.lines.join('\n'));
    assert.equal(j.result.serial, '10146A2B3C4E');
    assert.match(progLog(), /^python -c READ_SERIALS$/m);
    assert.match(progLog(), /^djtgcfg prog -d SN:10146A2B3C4E -i 0 -f .*identify\/basys2-xc3s250ecp132-2\/build\/identify\.bit$/m);
    assert.deepEqual(j.lines.filter(l => /^(WARNING|ERROR)/.test(l)), [], 'no warning');
    const list = await tool('program_board').run({ project: 'adept', device: 'fpga', identify: true });
    assert.deepEqual(list.text.split('\n').slice(1), [
      '  1: USB 1443:0007, serial 10146A2B3C4D (Digilent Adept USB Device): LEDs blinking 1 (1 in binary), display "b 1"',
      '  2: USB 1443:0007, serial 10146A2B3C4E (Digilent Adept USB Device): LEDs blinking 10 (2 in binary), display "b 2"']);
    await I.rememberBoard('adept', { node: 'fpga', serial: '10146A2B3C4E' });
    const s = await fpgaStep('adept');
    assert.deepEqual([s.device.serial, s.device.adept, s.refused], ['10146A2B3C4E', 1, null]);
    // (adepttool not listing them: neither is told apart, nor signalled)
    process.env.FAKE_ADEPT_SERIALS = '{"error": "LIBUSB_ERROR_ACCESS"}';
    assert.deepEqual((await I.identifyCandidates('adept', 'fpga')).candidates.map(x => [x.device.serial, x.signal]), [[undefined, false], [undefined, false]]);
  } finally {
    delete process.env.FAKE_ADEPT_SERIALS;
    await writeConfig({ mode: 'silinx', paths: { adepttool: fakes.adept, 'usb-devices': USB, 'arduino-cli': CLI } });
  }
});

test('#8485 a DE10-Lite: a connected Basys2 is not one of its boards, its USB-Blaster is; openFPGALoader cannot pick it: refused, said; the MCP\'s', { skip: POSIX_ONLY }, async () => {
  await built('de');
  const bench = JSON.parse(await P.readFile('de', 'bench.circ.json'));
  const part = bench.parts.find(p => (p.label || p.id) === 'fpga');
  part.type = 'fpga-de10-lite';
  delete part.variant;
  await P.writeFile('de', 'bench.circ.json', JSON.stringify(bench));
  const B1 = { vendor: '09fb', product: '6001', serial: 'B1', name: 'USB-Blaster' };
  boards([D1, B1]);
  const c = await I.identifyCandidates('de', 'fpga');
  assert.deepEqual(c.candidates.map(x => x.device), [B1], 'its USB-Blaster, not the Basys2\'s Adept');
  assert.equal(c.refused, 'openFPGALoader picks only an FTDI cable by its serial number, not this board\'s: connect one board of its kind at a time');
  await assert.rejects(I.startIdentify('de', { node: 'fpga', number: 1 }), { message: `fpga: ${c.refused}` });
  const list = await tool('program_board').run({ project: 'de', device: 'fpga', identify: true });
  assert.equal(list.text, [`fpga (Terasic DE10-Lite): 1 connected board(s) of its kind. Identify cannot signal them: ${c.refused}`, '  1: USB 09fb:6001, serial B1 (USB-Blaster) (now fpga\'s)'].join('\n'));
});
