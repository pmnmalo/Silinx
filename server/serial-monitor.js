// Silinx - a real board's serial port from the local server (#5449, docs/SPECIFICATION.md, Real boards): the MCP's
// serial_terminal, the System terminal's Real Board of the interface (web/js/bench-serial-ui.js, over Web Serial) done
// by the server. arduino-cli's monitor (which the user installs; Silinx adds no serial library) opens the port at the
// link's baud and frame (core/serial-line.js monitorConfig), the bytes given are sent, and what the board sends for a
// while is read, as the terminal shows it (the simulation's text). The board's port: one given, or its System node's
// board matched by its USB id (core/bench-usb.js), as Program Device's.
//
//   const r = await serialSession({ port: '/dev/cu.usbmodem101', link: { baud: 9600, frame: '8N1' }, send, listenMs });
//   r.text, r.bytes, r.sent
import { spawn } from 'node:child_process';
import { loadConfig } from './toolchain.js';
import { arduinoCliPath } from './avr-compile.js';
import { listUsbDevices } from './usb-devices.js';
import { monitorConfig, serialOptions, terminalPeer } from '../core/serial-line.js';
import { bytesText } from '../core/bench-run.js';
import { deviceText, fitsUsbId, matchBoards, nodeSerialIds } from '../core/bench-usb.js';
import { usbIdText } from '../core/usb-id.js';
import { isTrusted, untrustedMessage } from '../core/trust.js';

// (the most a session listens, ms)
const MAX_LISTEN_MS = 30000;

/**
 * A session on the serial port `port` (an address: /dev/cu.usbmodem101, COM3) at `link`'s baud and frame: `send` (bytes)
 * written after `sendAfterMs` (an Arduino restarts when its port opens: its bootloader's half second), then the port read
 * until `listenMs` from its opening, or `settleMs` after `until(bytes)` says it has what it waits for (#1830). { text (the
 * terminal's), bytes: [{ t (ms), byte }], sent, cli }. Throws when there is no arduino-cli, or when the monitor ends with
 * an error before the time (the port not there, busy).
 */
export async function serialSession({ port, link = {}, send = [], sendAfterMs = 0, listenMs = 2000, until = null, settleMs = 300 } = {}) {
  if (!port) throw new Error('no serial port: give the board\'s (its address: /dev/cu.usbmodem101, COM3) or its device');
  const config = monitorConfig(link);
  const cli = arduinoCliPath(await loadConfig());
  if (!cli) throw new Error('a real board\'s serial port needs arduino-cli on the local server (its monitor opens the port; install it from arduino.cc)');
  const wait = Math.min(Math.max(0, Number(listenMs) || 0), MAX_LISTEN_MS);
  const child = spawn(cli, ['monitor', '-p', port, '-c', config, '--quiet'], { stdio: ['pipe', 'pipe', 'pipe'] });
  const t0 = Date.now(), bytes = [], err = [];
  child.stdout.on('data', d => { const t = Date.now() - t0; for (const byte of d) bytes.push({ t, byte }); });
  child.stderr.on('data', d => err.push(String(d)));
  child.stdin.on('error', () => { /* (the monitor gone: said by its exit) */ });
  const ended = new Promise(r => { child.on('exit', code => r({ code })); child.on('error', e => r({ code: -1, error: e })); });
  let sent = 0;
  const writer = setTimeout(() => { if (send.length) { child.stdin.write(Buffer.from(send)); sent = send.length; } }, Math.min(sendAfterMs, wait));
  let limit, settle;
  const timer = new Promise(r => {
    limit = setTimeout(() => r(null), wait);
    child.stdout.on('data', () => { if (!settle && until?.(bytes)) settle = setTimeout(() => r(null), settleMs); });
  });
  const early = await Promise.race([ended, timer]);
  for (const t of [writer, limit, settle]) clearTimeout(t);
  if (early) {
    const why = early.error?.message || err.join('').trim().split('\n').filter(Boolean).slice(-2).join(' ') || `exit code ${early.code}`;
    if (early.code !== 0) throw new Error(`arduino-cli monitor on ${port}: ${why.slice(0, 300)}`);
  } else {
    child.stdin.end();
    child.kill('SIGTERM');
    await Promise.race([ended, new Promise(r => setTimeout(r, 1000))]);
  }
  return { text: bytesText(bytes), bytes, sent, cli };
}

// (an Arduino restarts when its port opens: its bootloader's time before its program runs, ms)
const BOOT_MS = 2000;
// (the time the monitor has to say that it cannot open the port, ms)
const OPEN_MS = 1000;

/**
 * The serial port `port` open for a bench's run (#9248: core/bench-real.js's channel, its device a real board): { write(bytes),
 * close(), join(engine) }. What the board sends before join() is given to the engine then; the monitor's end (unplugged) is
 * engine.end(why). `boot`: waited for its program to start (an Arduino's). Throws when the port cannot be opened; when the
 * monitor says so later (slow to start), nothing heard from the board yet, failed(error) instead.
 */
export async function serialChannel({ port, link = {}, boot = false, bootMs = BOOT_MS, failed = null } = {}) {
  const config = monitorConfig(link);
  const cli = arduinoCliPath(await loadConfig());
  if (!cli) throw new Error('a real board\'s serial port needs arduino-cli on the local server (its monitor opens the port; install it from arduino.cc)');
  const child = spawn(cli, ['monitor', '-p', port, '-c', config, '--quiet'], { stdio: ['pipe', 'pipe', 'pipe'] });
  let engine = null, early = [], over = null, closed = false, heard = false, open = false;
  const err = [];
  child.stdout.on('data', d => { heard = true; if (engine) engine.receive(new Uint8Array(d)); else early.push(new Uint8Array(d)); });
  child.stderr.on('data', d => err.push(String(d)));
  child.stdin.on('error', () => { /* (the monitor gone: said by its exit) */ });
  const ended = new Promise(r => {
    const end = why => {
      over ??= why;
      if (!closed) engine?.end(over);
      if (open && !closed && !heard) failed?.(new Error(`arduino-cli monitor on ${port}: ${over}`));
      r();
    };
    child.on('error', e => end(e.message));
    // (once its output is read: its error's text)
    child.on('close', code => end(err.join('').trim().split('\n').filter(Boolean).slice(-2).join(' ').slice(0, 300) || `its serial monitor ended (exit code ${code})`));
  });
  const channel = {
    write: bytes => { if (over === null && !closed) child.stdin.write(Buffer.from(bytes)); },
    join(e) { engine = e; for (const b of early.splice(0)) e.receive(b); if (over !== null) e.end(over); },
    async close() {
      if (closed) return;
      closed = true;
      child.stdin.end();
      child.kill('SIGTERM');
      let limit;
      await Promise.race([ended, new Promise(r => { limit = setTimeout(r, 1000); })]);
      clearTimeout(limit);
    },
  };
  await Promise.race([ended, new Promise(r => setTimeout(r, boot ? bootMs : OPEN_MS))]);
  if (over !== null) throw new Error(`arduino-cli monitor on ${port}: ${over}`);
  open = true;
  return channel;
}

// The port of the node `n`'s USB-UART, a USB device of its own (`ids`, #9395: the Explorer 16/32's MCP2221A, not the PKOB4 it is
// programmed through): the one connected; several, or one that another node could have as well, told apart by nothing: refused
function usbUartPort(n, ids, model, devices) {
  const mine = devices.filter(d => ids.some(id => fitsUsbId(d, id))), text = mine.map(deviceText).join('; ');
  if (!mine.length) throw new Error(`${n.id}: its board's USB-UART (USB ${ids.map(usbIdText).join(' or ')}) is not connected; or give its port`);
  if (mine.length > 1) throw new Error(`${n.id}: ${mine.length} connected USB-UARTs could be its board's (${text}): give its port`);
  const nodes = model.nodes.filter(x => nodeSerialIds(x)?.some(id => fitsUsbId(mine[0], id)));
  if (nodes.length > 1) throw new Error(`${nodes.map(x => x.id).join(', ')}: one connected USB-UART could be any of theirs (${text}): give the port`);
  if (!mine[0].port) throw new Error(`${n.id}: its board's USB-UART (${text}) has no serial port Silinx sees: give its port`);
  return mine[0].port;
}

/**
 * The port and the link of a session: `port` given, or the board of the System node `node` of the project `project` (an
 * Arduino's or an FPGA board's matched by its USB id, as Program Device's; an Explorer 16/32's USB-UART by its own, #9395; a
 * terminal node: the board at its link's other end); its baud and frame given, else the node's UART's (the terminal's),
 * else 9600 8N1. { port, link: { baud, frame }, node (the board's node, or null) }; throws why there is none, and for a
 * device of a project not trusted.
 */
export async function serialPortOf({ project, node, port, baud, frame } = {}) {
  const pick = u => ({ baud: baud ?? u?.baud ?? 9600, frame: String(frame ?? u?.frame ?? '8N1').toUpperCase() });
  if (!node) {
    if (project) throw new Error('project: with node, a device of its bench (or port alone)');
    if (!port) throw new Error('port or node: the board\'s serial port (its address), or a device of the bench whose board is connected');
    const link = pick(null);
    serialOptions(link);
    return { port, link, node: null };
  }
  if (!project) throw new Error('node: a device of a project\'s bench, with its project');
  const { projectSystemOf } = await import('./bench-plan.js');
  const { model, pj } = await projectSystemOf(project);
  if (!isTrusted(pj)) throw new Error(`${untrustedMessage(project, 'a real board\'s serial port', pj)}; or give the port alone, without the project`);
  let n = model.nodes.find(x => x.id === node);
  if (!n) throw new Error(`no device '${node}' on the bench of '${project}' (${model.nodes.map(x => x.id).join(', ') || 'none'})`);
  const link = pick((n.interfaces || []).find(i => i.kind === 'uart'));
  serialOptions(link);
  if (n.kind === 'terminal') {
    const p = terminalPeer(model, n.id);
    if (!p.node) throw new Error(`the terminal ${n.id} has no UART link to a board`);
    n = p.node;
  }
  if (n.kind !== 'mcu' && n.kind !== 'fpga') throw new Error(`${n.id} is a ${n.kind} device: a real board's serial port is a microcontroller's or an FPGA board's`);
  if (!port) {
    const devices = await listUsbDevices();
    const own = nodeSerialIds(n);
    if (own?.length) return { port: usbUartPort(n, own, model, devices), link, node: n.id };
    const m = matchBoards(model, devices, { node: n.id }).nodes.find(x => x.id === n.id);
    if (!m?.device) throw new Error(`${(m?.message || `${n.id}: no board for it`)}; or give its port`);
    if (!m.device.port) throw new Error(`${n.id}: its board (${deviceText(m.device)}) has no serial port Silinx sees: give its port (an FPGA board's, its USB-UART adapter's)`);
    port = m.device.port;
  }
  return { port, link, node: n.id };
}
