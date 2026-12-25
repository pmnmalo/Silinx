// A real board's serial terminal from the local server (#5449, server/serial-monitor.js), never a real board:
// arduino-cli's monitor and the USB listing stand-ins (test/fixtures/arduino-cli-stub, test/fixtures/usb-devices-stub).
// A session on a port at a link's baud and frame (the monitor's arguments), the board's greeting and its echo of the text
// sent; the port not there; no arduino-cli; the port of a System node's board matched by its USB id (a terminal's: its
// link's board; an FPGA board with no serial port; no such node); the MCP's serial_terminal.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, isolatedPath, writeConfig, ROOT, POSIX_ONLY } from './server-helpers.js';
import { readBenchModel, systemFileText } from '../core/bench-doc.js';

const USB = path.join(ROOT, 'test/fixtures/usb-devices-stub/usb-devices');
const CLI = path.join(ROOT, 'test/fixtures/arduino-cli-stub/arduino-cli');
let tmp, oldPath, P, serialSession, serialPortOf, TOOLS;
const cfgFile = f => path.join(process.env.SILINX_CONFIG_DIR, f);
const monitorArgs = () => JSON.parse(fs.readFileSync(cfgFile('monitor.json'), 'utf8'));
const ADEPT = { vendor: '1443', product: '0007', serial: 'D1', name: 'Digilent USB Device' };
const port = (serial, address) => ({ port: { address, properties: { vid: '0x2341', pid: '0x0043', serialNumber: serial } } });
const boards = (devices, ports) => { fs.writeFileSync(cfgFile('usb-devices.json'), JSON.stringify(devices)); fs.writeFileSync(cfgFile('arduino-ports.json'), JSON.stringify(ports)); };

before(async () => {
  tmp = await scratchEnv('silinx-serial-monitor-');
  oldPath = process.env.PATH;
  process.env.PATH = isolatedPath(path.dirname(process.execPath));
  await writeConfig({ mode: 'silinx', paths: { 'usb-devices': USB, 'arduino-cli': CLI } });
  P = await import('../server/projects.js');
  ({ serialSession, serialPortOf } = await import('../server/serial-monitor.js'));
  ({ TOOLS } = await import('../server/mcp.js'));
});
after(() => { process.env.PATH = oldPath; delete process.env.STUB_MONITOR_FAIL; fs.rmSync(tmp, { recursive: true, force: true }); });

test('#5449 a session: the port at the link\'s baud and frame, the board\'s greeting and its echo; the port not there; no arduino-cli', { skip: POSIX_ONLY }, async () => {
  const r = await serialSession({ port: '/dev/cu.usbmodem101', link: { baud: 115200, frame: '7E2' }, send: [...Buffer.from('ping\n')], sendAfterMs: 50, listenMs: 600 });
  assert.deepEqual(monitorArgs(), ['monitor', '-p', '/dev/cu.usbmodem101', '-c', 'baudrate=115200,bits=7,parity=even,stop_bits=2', '--quiet']);
  assert.equal(r.text, 'Hello from the board\r\nping\n');
  assert.equal(r.sent, 5);
  assert.ok(r.bytes.every(b => b.t >= 0 && b.t <= 1000), JSON.stringify(r.bytes.map(b => b.t)));
  process.env.STUB_MONITOR_FAIL = '1';
  await assert.rejects(serialSession({ port: '/dev/none', listenMs: 2000 }), { message: 'arduino-cli monitor on /dev/none: Port monitor error: command \'open\' failed: Serial port not found' });
  delete process.env.STUB_MONITOR_FAIL;
  await assert.rejects(serialSession({ port: '/dev/x', link: { frame: '5N1' } }), { message: 'a serial port has 7 or 8 data bits, not 5 (the frame 5N1)' });
  await assert.rejects(serialSession({}), { message: 'no serial port: give the board\'s (its address: /dev/cu.usbmodem101, COM3) or its device' });
  await writeConfig({ mode: 'silinx', paths: { 'usb-devices': USB, 'arduino-cli': path.join(tmp, 'no-such-cli') } });
  try {
    await assert.rejects(serialSession({ port: '/dev/x' }), { message: 'a real board\'s serial port needs arduino-cli on the local server (its monitor opens the port; install it from arduino.cc)' });
  } finally { await writeConfig({ mode: 'silinx', paths: { 'usb-devices': USB, 'arduino-cli': CLI } }); }
});

test('#1830 a session ends once it has what it waits for, a little after; what it waits for never coming, at its time', { skip: POSIX_ONLY }, async () => {
  const got = () => { let seen = 0; return { seen: () => seen, until: (bytes) => { seen++; return bytes.map((b) => String.fromCharCode(b.byte)).join('').endsWith('ping\n'); } }; };
  const a = got(), t0 = Date.now();
  const r = await serialSession({ port: '/dev/cu.usbmodem101', send: [...Buffer.from('ping\n')], sendAfterMs: 50, listenMs: 25000, settleMs: 100, until: a.until });
  assert.equal(r.text, 'Hello from the board\r\nping\n');
  assert.ok(Date.now() - t0 < 20000, 'ended before its time');
  assert.ok(a.seen() >= 1);
  const n = await serialSession({ port: '/dev/cu.usbmodem101', listenMs: 1500, until: () => false });
  assert.equal(n.text, 'Hello from the board\r\n');
});

test('#5449 a System node\'s port: its board by its USB id, its UART\'s baud and frame; a terminal\'s board; the refusals', { skip: POSIX_ONLY }, async () => {
  await P.createProject({ name: 'ser', template: 'uart-avr' });
  boards([ADEPT], [port('A1', '/dev/cu.usbmodem101')]);
  assert.deepEqual(await serialPortOf({ project: 'ser', node: 'uno' }), { port: '/dev/cu.usbmodem101', link: { baud: 9600, frame: '8N1' }, node: 'uno' });
  assert.deepEqual(await serialPortOf({ project: 'ser', node: 'uno', baud: 115200, frame: '8e1' }), { port: '/dev/cu.usbmodem101', link: { baud: 115200, frame: '8E1' }, node: 'uno' });
  assert.deepEqual(await serialPortOf({ port: 'COM3' }), { port: 'COM3', link: { baud: 9600, frame: '8N1' }, node: null });
  // (the FPGA board: its programmer has no serial port; a USB-UART adapter's port given)
  await assert.rejects(serialPortOf({ project: 'ser', node: 'fpga' }), { message: 'fpga: its board (USB 1443:0007, serial D1 (Digilent USB Device)) has no serial port Silinx sees: give its port (an FPGA board\'s, its USB-UART adapter\'s)' });
  assert.deepEqual(await serialPortOf({ project: 'ser', node: 'fpga', port: '/dev/cu.usbserial-1' }), { port: '/dev/cu.usbserial-1', link: { baud: 9600, frame: '8N1' }, node: 'fpga' });
  // (a terminal: the board at its link's other end, at the terminal's settings)
  // (its System its bench's, #6477: the terminal a part of it, its link a cable, the bench's only one)
  const BENCH = 'bench.circ.json', file = path.join(P.projectDir('ser'), BENCH), text = fs.readFileSync(file, 'utf8');
  const sys = readBenchModel(text, { path: BENCH }).system;
  sys.nodes.push({ id: 'term', kind: 'terminal', interfaces: [{ name: 'serial', kind: 'uart', baud: 19200, frame: '8N2' }], x: 0, y: 300 });
  sys.links = [{ id: 'console', kind: 'uart', a: 'term.serial', b: 'uno.Serial' }];
  fs.writeFileSync(file, systemFileText(BENCH, sys, text, { cables: true }));
  assert.deepEqual(await serialPortOf({ project: 'ser', node: 'term' }), { port: '/dev/cu.usbmodem101', link: { baud: 19200, frame: '8N2' }, node: 'uno' });
  await assert.rejects(serialPortOf({ project: 'ser', node: 'nope' }), { message: 'no device \'nope\' on the bench of \'ser\' (uno, fpga, term, bench)' });
  await assert.rejects(serialPortOf({ node: 'uno' }), { message: 'node: a device of a project\'s bench, with its project' });
  await assert.rejects(serialPortOf({ project: 'ser' }), { message: 'project: with node, a device of its bench (or port alone)' });
  await assert.rejects(serialPortOf({}), { message: 'port or node: the board\'s serial port (its address), or a device of the bench whose board is connected' });
  boards([ADEPT], []);
  await assert.rejects(serialPortOf({ project: 'ser', node: 'uno' }), { message: 'uno: no board connected for it (Arduino Uno, USB 2341:0043 or 2341:0001 or 2341:0243 or 2a03:0043 or 1a86:7523); or give its port' });
});

// (#9395: the Explorer 16/32 is two USB devices, its PKOB4, the programmer's, and its MCP2221A, its USB-UART; the PKOB4's product
// id here made up, any of Microchip's but the MCP2221A's; its port here to be left alone)
test('#9395 an Explorer 16/32\'s port: its USB-UART\'s, never its PKOB4\'s; several, one for two boards, none, no port: refused, said', { skip: POSIX_ONLY }, async () => {
  const PKOB4 = { vendor: '04d8', product: 'abcd', serial: 'BUR214500001', name: 'PKOB4', port: '/dev/cu.usbmodemPKOB4' };
  const UART = { vendor: '04d8', product: '00dd', serial: '0001234567', name: 'MCP2221 USB-I2C/UART Combo', port: '/dev/cu.usbmodem1101' };
  const link = { baud: 9600, frame: '8N1' };
  await P.createProject({ name: 'pic', template: 'blinky-pic24' });
  const BENCH = 'bench.circ.json', file = path.join(P.projectDir('pic'), BENCH), text = fs.readFileSync(file, 'utf8');
  const sys = readBenchModel(text, { path: BENCH }).system, id = sys.nodes.find(n => n.board === 'explorer-1632').id;
  const at = () => serialPortOf({ project: 'pic', node: id });
  // (both connected, in any order; the USB-UART's cable alone; its port arduino-cli's list's)
  for (const ds of [[PKOB4, UART], [UART, PKOB4], [UART]]) { boards(ds, []); assert.deepEqual(await at(), { port: '/dev/cu.usbmodem1101', link, node: id }); }
  boards([PKOB4, { ...UART, port: undefined }], [{ port: { address: 'COM7', properties: { vid: '0x04D8', pid: '0x00DD', serialNumber: '0001234567' } } }]);
  assert.deepEqual(await at(), { port: 'COM7', link, node: id });
  boards([PKOB4], []);
  await assert.rejects(at(), { message: `${id}: its board's USB-UART (USB 04d8:00dd) is not connected; or give its port` });
  boards([PKOB4, { ...UART, port: undefined }], []);
  await assert.rejects(at(), { message: `${id}: its board's USB-UART (USB 04d8:00dd, serial 0001234567 (MCP2221 USB-I2C/UART Combo)) has no serial port Silinx sees: give its port` });
  boards([PKOB4, UART, { ...UART, serial: '2', port: '/dev/cu.usbmodem2' }], []);
  await assert.rejects(at(), { message: `${id}: 2 connected USB-UARTs could be its board's (USB 04d8:00dd, serial 0001234567 (MCP2221 USB-I2C/UART Combo, port /dev/cu.usbmodem1101); USB 04d8:00dd, serial 2 (MCP2221 USB-I2C/UART Combo, port /dev/cu.usbmodem2)): give its port` });
  assert.equal((await serialPortOf({ project: 'pic', node: id, port: '/dev/cu.usbmodem2' })).port, '/dev/cu.usbmodem2');
  // (the programmer's board still the PKOB4)
  const { matchBoards } = await import('../core/bench-usb.js');
  assert.equal(matchBoards(sys, [UART, PKOB4]).nodes[0].device, PKOB4);
  // (two Explorers on the bench, one USB-UART)
  const two = JSON.parse(text), part = two.parts.find(p => p.label === id || p.id === id) ?? two.parts.find(p => p.type === 'explorer-1632');
  two.parts.push({ ...part, id: 'X9', label: 'pic2', y: (part.y ?? 0) + 600 });
  fs.writeFileSync(file, JSON.stringify(two));
  boards([PKOB4, UART], []);
  await assert.rejects(at(), { message: `${id}, pic2: one connected USB-UART could be any of theirs (USB 04d8:00dd, serial 0001234567 (MCP2221 USB-I2C/UART Combo, port /dev/cu.usbmodem1101)): give the port` });
});

test('#5449 MCP: serial_terminal on a node\'s board, its text and data; on a port; a refusal the tool\'s error', { skip: POSIX_ONLY }, async () => {
  await P.createProject({ name: 'mser', template: 'uart-avr' });
  boards([ADEPT], [port('A1', '/dev/cu.usbmodem101')]);
  const tool = TOOLS.find(t => t.name === 'serial_terminal');
  const r = await tool.run({ project: 'mser', device: 'uno', send: 'hi\n', send_after_ms: 50, listen_ms: 600 });
  assert.equal(r.isError, undefined);
  assert.deepEqual(r.text.split('\n'), ['Serial port /dev/cu.usbmodem101 (the board of uno) at 9600 baud, 8N1: 25 byte(s) received in 600 ms, 3 sent.', '', 'Hello from the board\r', 'hi', '']);
  assert.deepEqual(r.data, { port: '/dev/cu.usbmodem101', device: 'uno', baud: 9600, frame: '8N1', sent: 3, received: 25, text: 'Hello from the board\r\nhi\n', warnings: [] });
  assert.equal(r.untrusted, 'what the board sent on its serial port');
  const p = await tool.run({ port: '/dev/cu.usbserial-1', baud: 57600, listen_ms: 300 });
  assert.equal(p.text.split('\n')[0], 'Serial port /dev/cu.usbserial-1 at 57600 baud, 8N1: 22 byte(s) received in 300 ms, 0 sent.');
  assert.equal(monitorArgs()[4], 'baudrate=57600,bits=8,parity=none,stop_bits=1');
  await assert.rejects(tool.run({ project: 'mser', device: 'fpga' }), { toolError: true });
});

test('serial_terminal on a device of a project not trusted: refused, no port opened; a port alone, and the project once trusted, opened', { skip: POSIX_ONLY }, async () => {
  await P.createProject({ name: 'out', template: 'uart-avr' });
  boards([ADEPT], [port('A1', '/dev/cu.usbmodem101')]);
  const tool = TOOLS.find(t => t.name === 'serial_terminal'), args = { project: 'out', device: 'uno', send: 'hi\n', listen_ms: 300 };
  fs.rmSync(cfgFile('monitor.json'), { force: true });
  for (const [madeBy, from] of [[undefined, 'came from outside (imported)'], ['mcp', 'was made through the MCP server (by an assistant)']]) {
    await P.updateProject('out', pj => ({ ...pj, trusted: false, madeBy }));
    const message = `project 'out' ${from}: a real board's serial port runs only once you trust it (Trust Project, in the console when the project opens); or give the port alone, without the project`;
    for (const more of [{}, { port: '/dev/cu.usbmodem101' }]) await assert.rejects(tool.run({ ...args, ...more }), { toolError: true, message });
  }
  assert.equal(fs.existsSync(cfgFile('monitor.json')), false, 'no port opened');
  assert.equal((await tool.run({ port: '/dev/cu.usbmodem101', listen_ms: 300 })).data.port, '/dev/cu.usbmodem101');
  await P.updateProject('out', ({ trusted, madeBy, ...pj }) => pj);
  assert.equal((await serialPortOf({ project: 'out', node: 'uno' })).port, '/dev/cu.usbmodem101');
});
