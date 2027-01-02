// Silinx - a bench device's QEMU run by the local server (#5501, docs/SPECIFICATION.md "OS-based devices"): the program the
// user installed (server/qemu-find.js) started for one device of a trusted project, its UART's bytes both ways, its state
// read and changed over QMP (server/qemu-qmp.js), and ended with the bench or with the server (server/qemu-guard.js).
//
// QEMU without hardware virtualization isolates nothing (qemu.org's system/security), so an image is a program run on the
// user's computer: refused unless the project is trusted, here, whoever asks; the arguments are this server's
// (server/qemu-machines.js); the images are the project's files or those of the folder the user chose (config.json's
// qemu.images, a setting the API cannot change), regular files, their links followed before they are checked; no network;
// the UART on a socket of a folder only the user can open, one connection taken; an environment with none of Silinx's own.
//
//   const q = await startQemu({ project, machine: 'esp32', files: { flash: 'esp/flash.bin' }, onBytes });
//   q.write(bytes); await q.status(); await q.pause(); await q.resume(); await q.stop(); await q.ended;   // { why, asked }
import fs from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { isTrusted, untrustedMessage } from '../core/trust.js';
import * as P from './projects.js';
import { hiddenIn, realOf, within } from './paths.js';
import { loadConfig } from './toolchain.js';
import { findQemu } from './qemu-find.js';
import { QEMU_MACHINES, qemuArgs } from './qemu-machines.js';
import { Qmp } from './qemu-qmp.js';

const GUARD = fileURLToPath(new URL('./qemu-guard.js', import.meta.url));
/** The QEMUs of this server at once, at most. */
export const MAX_QEMUS = 4;
// (a Unix socket's path at most, macOS's: 104 bytes with its end)
const MAX_SOCKET_PATH = 103;
// (the bytes kept for a UART whose program does not read them, at most: those over it are lost)
const MAX_UNREAD = 1 << 16;
let running = 0;

const refuse = (text, status = 400) => new P.HttpError(status, text);

// The image files of the machine `m`: { role: its real path }, each named by a project's path ('esp/flash.bin') or an
// absolute one in the folder the user chose.
async function imagesOf(project, m, files, images) {
  const extra = Object.keys(files).find(r => !Object.hasOwn(m.files, r));
  if (extra) throw refuse(`${m.name} takes no '${extra}' file (${Object.keys(m.files).join(', ')})`);
  const out = {};
  for (const [role, { label, sizeProblem }] of Object.entries(m.files)) {
    const given = files[role];
    if (typeof given !== 'string' || !given || /[\x00-\x1f]/.test(given)) throw refuse(`${m.name} needs its ${label}`);
    const abs = path.isAbsolute(given);
    if (abs && !images) throw refuse(`${label} ${given}: a file out of the project needs the folder of your images, qemu.images in config.json`);
    const dir = abs ? images : P.projectDir(project), full = path.resolve(dir, given);
    if (!within(dir, full) || hiddenIn(dir, full)) throw refuse(`${label} ${given}: not a file of ${abs ? 'the folder of your images (qemu.images in config.json)' : 'the project'}`);
    const real = realOf(full), st = await fs.stat(real).catch(() => null);
    if (!st?.isFile()) throw refuse(`${label} ${given}: no such file`);
    const why = sizeProblem?.(st.size);
    if (why) throw refuse(`${label} ${given}: ${m.name} takes ${why}, not one of ${st.size} bytes`);
    out[role] = real;
  }
  return out;
}

// a folder only the user can open, short enough for a socket in it
async function privateFolder() {
  for (const base of [os.tmpdir(), '/tmp']) {
    if (Buffer.byteLength(path.join(base, 'silinx-qemu-XXXXXX', 'uart')) <= MAX_SOCKET_PATH) return fs.mkdtemp(path.join(base, 'silinx-qemu-'));
  }
  throw new Error('no temporary folder with a path short enough for a socket');
}

// what QEMU and its libraries need of the environment, and nothing of Silinx's
const environment = dir => ({ ...Object.fromEntries(['PATH', 'HOME', 'LANG', 'LC_ALL'].filter(k => process.env[k]).map(k => [k, process.env[k]])), TMPDIR: dir });

/**
 * A QEMU started for a device of the project `project`: its machine (QEMU_MACHINES' id), its files ({ role: path }), what
 * its UART sends given to onBytes(Uint8Array). It starts paused, its UART joined, then runs: nothing it says is lost.
 * startMs: how long it may take to answer; stopMs: to end by itself once asked; signal: whoever asked for it gone while it
 * starts, ended at once. Returns its handle (above); throws why
 * it cannot run (nothing left behind).
 */
export async function startQemu({ project, machine, files = {}, onBytes = () => {}, startMs = 10000, stopMs = 2000, signal = null, platform = process.platform }) {
  const m = Object.hasOwn(QEMU_MACHINES, machine) ? QEMU_MACHINES[machine] : null;
  if (!m) throw refuse(`no QEMU machine '${machine}' (${Object.keys(QEMU_MACHINES).join(', ')})`);
  const pj = await P.readProject(project);
  if (!isTrusted(pj)) throw refuse(untrustedMessage(project, 'QEMU', pj), 403);
  if (platform === 'win32') throw refuse('a QEMU device runs on macOS and Linux only for now: its serial port is a Unix socket');
  const cfg = await loadConfig(), images = cfg.qemu?.images;
  const found = await findQemu(m, { cfg });
  if (!found.available) throw refuse(found.reason);
  const paths = await imagesOf(project, m, files, typeof images === 'string' && path.isAbsolute(images) ? images : null);
  if (running >= MAX_QEMUS) throw refuse(`${MAX_QEMUS} QEMUs run already: stop one first`, 409);
  running++;
  let run;
  try { run = await launch({ m, machine, found, paths, onBytes, startMs, stopMs, signal }); } catch (e) { running--; throw e; }
  run.ended.then(() => { running--; });
  return run;
}

async function launch({ m, machine, found, paths, onBytes, startMs, stopMs, signal }) {
  const dir = await privateFolder(), serial = path.join(dir, 'uart');
  let child = null, uart = null, asked = false, why = null, stderr = '';
  // (what its UART sends given on; a taker that throws ends this QEMU, said, never the server)
  const take = d => {
    try { onBytes(new Uint8Array(d)); } catch (e) { why ??= `what it sent could not be taken: ${e.message}`; uart.destroy(); kill(); }
  };
  // (the guard holds QEMU: its pipe closed, QEMU is killed)
  const kill = () => child?.stdio[3].destroy();
  // (its UART's socket: QEMU connects to it, once; no other connection taken; not read before its handle is given, below)
  const listener = net.createServer();
  listener.maxConnections = 1;
  const joined = new Promise((ok, fail) => {
    listener.on('error', fail);
    listener.once('connection', s => { listener.close(); uart = s; s.on('error', () => { /* (its end is the process's) */ }); s.pause(); s.on('data', take); ok(); });
  });
  joined.catch(() => { /* (said below) */ });
  const clean = async () => { listener.close(); uart?.destroy(); await fs.rm(dir, { recursive: true, force: true }).catch(() => {}); };
  try {
    await new Promise((ok, fail) => { listener.once('error', fail); listener.listen(serial, ok); });
    child = spawn(process.execPath, [GUARD, found.path, ...qemuArgs(machine, paths, serial)], { cwd: dir, env: environment(dir), stdio: ['pipe', 'pipe', 'pipe', 'pipe'] });
  } catch (e) { await clean(); throw e; }
  child.stderr.on('data', d => { stderr = (stderr + d).slice(-4000); });
  child.stdio[3].on('error', () => { /* (the guard gone: its end says it) */ });
  const ended = new Promise(ok => {
    const end = async text => { await clean(); ok({ why: asked ? 'stopped' : why ?? text, asked }); };
    child.on('error', e => end(e.message));
    child.on('close', code => {
      const said = stderr.trim().split('\n').filter(Boolean).slice(-2).join(' ').slice(0, 300);
      end(`QEMU ended${code ? ` (exit code ${code})` : ''}${said ? `: ${said}` : ''}`);
    });
  });
  const qmp = new Qmp(child.stdout, child.stdin, { timeoutMs: startMs, onEvent: ({ event, data }) => {
    if (event === 'SHUTDOWN') why ??= data.guest ? 'the machine shut down' : 'QEMU was shut down';
    if (event === 'GUEST_PANICKED') why ??= 'its program crashed (a kernel panic)';
  } });
  // (its end before it runs: why, whichever is seen first, its pipes' or its own)
  const orEnd = async p => {
    try { return await Promise.race([p, ended.then(e => { throw new Error(e.why); })]); }
    catch (e) { kill(); const end = await ended; throw new Error(`${m.name}: ${/closed|EPIPE|ECONNRESET/.test(e.message) ? end.why : e.message}`); }
  };
  const leave = () => { why ??= 'no longer wanted'; kill(); };
  if (signal?.aborted) leave(); else signal?.addEventListener('abort', leave, { once: true });
  let late;
  await orEnd(qmp.start());
  await orEnd(Promise.race([joined, new Promise((ok, fail) => { late = setTimeout(() => fail(new Error(`QEMU did not open its serial port in ${startMs / 1000} s`)), startMs); })]).finally(() => clearTimeout(late)));
  await orEnd(qmp.execute('cont'));
  signal?.removeEventListener('abort', leave);
  // (its UART read once whoever started it has its handle, and can hold it back: a program may flood it before QEMU's
  // answer that it runs is read)
  let taken = true;
  setImmediate(() => { if (taken) uart.resume(); });
  return {
    machine, version: found.version, old: found.old ?? null, path: found.path, ended,
    /** Bytes to its UART (none once it ended): false when they are lost, its program not reading those before them. */
    write(bytes) {
      if (uart.destroyed) return true;
      if (uart.writableLength + bytes.length > MAX_UNREAD) return false;
      uart.write(Uint8Array.from(bytes));
      return true;
    },
    /** What its UART sends taken (true) or left in it (false: its program waits, as on a real UART that is full). */
    flow(on) { taken = on; if (on) uart.resume(); else uart.pause(); },
    /** Its state, as QMP says it: 'running', 'paused', 'shutdown'… */
    async status() { return (await qmp.execute('query-status')).status; },
    pause: async () => { await qmp.execute('stop'); },
    resume: async () => { await qmp.execute('cont'); },
    /** Ended: asked to quit, killed when it does not in stopMs. */
    async stop() {
      asked = true;
      qmp.execute('quit').catch(() => { /* (gone, or hung: killed below) */ });
      const t = setTimeout(kill, stopMs);
      try { return await ended; } finally { clearTimeout(t); }
    },
  };
}
