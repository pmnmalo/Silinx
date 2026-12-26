// Silinx - a MicroPython device's program written on its board by the local server (#8945, docs/SPECIFICATION.md, Real
// boards): Program Device and Program All of a Pico, a Pico 2 or an ESP32 in MicroPython, and the MCP's program_board.
// Its board's serial port opened by arduino-cli's monitor, as the server's serial terminal opens it (server/serial-monitor.js:
// Silinx adds no serial library), at 115200 baud, and the raw REPL spoken through it (core/raw-repl.js): its program as
// main.py, its folder's other .py files at their places, each read back and compared, then the board soft-reset.
//
//   const how = await programRepl(job, project, node, step);
import { spawn } from 'node:child_process';
import * as P from './projects.js';
import { loadConfig } from './toolchain.js';
import { arduinoCliPath } from './avr-compile.js';
import { monitorConfig } from '../core/serial-line.js';
import { REPL_BAUD, replFiles, replUpload } from '../core/raw-repl.js';

/** The programmer's name, as the summary says it. */
const REPL_PROGRAMMER = 'its raw REPL (arduino-cli monitor)';

/**
 * A transport (core/raw-repl.js's shape) on the serial port `port` through arduino-cli's monitor (`cli` its path), at
 * MicroPython's baud: its standard input the port's output, its standard output the port's input. Its errors (the port
 * not there, busy) said by a read once the monitor has ended.
 */
function monitorTransport(cli, port) {
  const child = spawn(cli, ['monitor', '-p', port, '-c', monitorConfig({ baud: REPL_BAUD, frame: '8N1' }), '--quiet'], { stdio: ['pipe', 'pipe', 'pipe'] });
  const queue = [], err = [];
  let wake = null, ended = null;
  child.stdout.on('data', d => { queue.push(...d); wake?.(); });
  child.stderr.on('data', d => err.push(String(d)));
  child.stdin.on('error', () => { /* (the monitor gone: said by its end) */ });
  const exited = new Promise(r => {
    const end = (code, e) => { ended ??= { code, why: e?.message || err.join('').trim().split('\n').filter(Boolean).slice(-2).join(' ') || `exit code ${code}` }; wake?.(); r(); };
    child.on('exit', code => end(code));
    child.on('error', e => end(-1, e));
  });
  return {
    child,
    async write(bytes) { if (!ended) child.stdin.write(Buffer.from(bytes)); },
    async read(n, ms) {
      const deadline = Date.now() + ms;
      while (queue.length < n) {
        if (ended) throw new Error(`arduino-cli monitor on ${port}: ${ended.why.slice(0, 300)}`);
        const left = deadline - Date.now();
        if (left <= 0) throw new Error('timeout');
        await new Promise(r => { const id = setTimeout(() => { wake = null; r(); }, left); wake = () => { clearTimeout(id); wake = null; r(); }; });
      }
      return queue.splice(0, n);
    },
    drain() { queue.length = 0; },
    delay: ms => new Promise(r => setTimeout(r, ms)),
    async close() {
      child.stdin.end();
      await Promise.race([exited, new Promise(r => setTimeout(r, 1000))]);
      if (!ended) { child.kill('SIGTERM'); await Promise.race([exited, new Promise(r => setTimeout(r, 1000))]); }
    },
  };
}

/**
 * The step `s` (core/bench-program.js programSteps's: its image, its sources, its board's serial port) of the node `n` of
 * the project `name` programmed over its board's raw REPL, its lines in the job `j`; its programmer's name. `open(cli,
 * port)`: the transport (the tests' own).
 */
export async function programRepl(j, name, n, s, { open = monitorTransport } = {}) {
  const cli = arduinoCliPath(await loadConfig());
  if (!cli) throw new Error('its programming needs arduino-cli on the local server (its monitor opens the board\'s serial port; install it from arduino.cc); or program it from the browser, over Web Serial');
  const { files, skipped } = replFiles(n.id, s.image, s.sources);
  for (const p of skipped) j.log(`WARNING: ${s.id}: ${p} not written: its program ${s.image} is written as main.py`);
  const data = [];
  for (const f of files) data.push({ name: f.name, data: await P.readFileBytes(name, f.path) });
  j.log(`${s.id}: writing ${files.map(f => (f.name === 'main.py' ? `${f.path} as main.py` : f.name)).join(', ')} on ${s.device.port} over its raw REPL (${REPL_BAUD} baud).`);
  const t = open(cli, s.device.port);
  try {
    await replUpload(t, data, { onFile: f => { j.log(`${s.id}: ${f.name} written (${f.bytes} bytes, read back the same).`); j.checkCancelled(); } });
  } finally { await t.close(); }
  j.log(`${s.id}: the board soft-reset: MicroPython runs its main.py.`);
  return REPL_PROGRAMMER;
}
