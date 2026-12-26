// Silinx - a simulated MicroPython board's REPL (#8945, core/raw-repl.js): its friendly REPL and its raw REPL as
// MicroPython's pyexec.c answers them (Ctrl-A's banner, a command's OK, its output and error streams each ended by
// Ctrl-D, the prompt), on a file system of its own, for the tests of Program Device (unit, and the interface's through a fake
// Web Serial port, core/stk500-sim.js simulatedPort) where no board is. It runs the commands the programmer sends (a
// folder made, a file opened, written, closed, read back hexlified), each by its form; any other code runs as nothing.
// Its faults, for the tests: silent (no MicroPython: it answers nothing), full (its flash holds `capacity` bytes: a write
// past it is OSError 28), corrupt (each file stored with its first byte changed).
//
//   const board = new MicroPythonBoard({ files: { 'main.py': 'old' }, faults });
//   board.feed(bytes) -> answer bytes; board.files, board.codes, board.resets
//   const port = simulatedPort(board, { usbVendorId: 0x2e8a, usbProductId: 0x0005 });   // Web Serial's shape
//
// Isomorphic ES module, no DOM.
import { REPL, REPL_BAUD } from './raw-repl.js';

const ascii = s => [...s].map(c => c.charCodeAt(0));
// a Python str literal's body read: \\xHH, \\uHHHH, \\UHHHHHHHH, and \\ followed by another character that character
const unquote = s => s.replace(/\\(?:x([0-9a-f]{2})|u([0-9a-f]{4})|U([0-9a-f]{8})|(.))/gs, (_, x, u, U, c) => c ?? String.fromCodePoint(parseInt(x ?? u ?? U, 16)));

/** A Python bytes literal's body (b'…' without b'') as bytes: \xHH, \\ and \' read. */
export function bytesOfLiteral(body) {
  const out = [];
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (c !== '\\') { out.push(c.charCodeAt(0)); continue; }
    const n = body[++i];
    if (n === 'x') { out.push(parseInt(body.slice(i + 1, i + 3), 16)); i += 2; } else out.push(n.charCodeAt(0));
  }
  return out;
}

export class MicroPythonBoard {
  /** files: its file system ({ path: text or bytes }); dirs: its folders; baud: its port's (a USB CDC's takes any, null);
   *  faults: { silent, full, corrupt }; capacity: its flash's bytes (the `full` fault's). */
  constructor({ files = {}, dirs = [], baud = REPL_BAUD, faults = {}, capacity = 1 << 20 } = {}) {
    this.files = Object.fromEntries(Object.entries(files).map(([k, v]) => [k, typeof v === 'string' ? ascii(v) : [...v]]));
    this.dirs = new Set(dirs);
    this.baud = baud;
    this.faults = faults;
    this.capacity = faults.full ? capacity : Infinity;
    this.mode = 'running';      // (its main.py running; 'friendly', 'raw')
    this.buf = [];
    this.codes = [];            // (each command's code, as the raw REPL received it)
    this.resets = 0;            // (its soft resets: main.py started again)
    this.open = null;           // ({ name, data }: the file being written)
  }

  // (a DTR edge: a USB CDC port's resets nothing)
  reset() {}

  /** Bytes received; the bytes it answers. */
  feed(bytes) {
    if (this.faults.silent) return [];
    const out = [];
    for (const b of bytes) out.push(...this.byte(b));
    return out;
  }

  byte(b) {
    if (this.mode === 'raw') {
      if (b === REPL.INTERRUPT) { this.buf = []; return []; }
      if (b === REPL.FRIENDLY) { this.mode = 'friendly'; this.buf = []; return ascii('\r\n>>> '); }
      if (b !== REPL.END) { this.buf.push(b); return []; }
      const code = String.fromCharCode(...this.buf);
      this.buf = [];
      if (!code) { this.resets++; return ascii('OK\r\nMPY: soft reboot\r\nraw REPL; CTRL-B to exit\r\n>'); }
      this.codes.push(code);
      const { out, err } = this.exec(code);
      return ascii(`OK${out}\x04${err}\x04>`);
    }
    if (b === REPL.INTERRUPT) { this.mode = 'friendly'; return ascii('\r\nKeyboardInterrupt: \r\n>>> '); }
    if (this.mode !== 'friendly') return [];
    if (b === REPL.RAW) { this.mode = 'raw'; this.buf = []; return ascii(`\r\n${REPL.BANNER}`); }
    if (b === REPL.END) { this.resets++; this.mode = 'running'; return ascii('\r\nMPY: soft reboot\r\n'); }
    return b === 0x0d ? ascii('\r\n>>> ') : [b];
  }

  // a command's code run by its form: { out, err }
  exec(code) {
    const error = e => ({ out: '', err: `Traceback (most recent call last):\r\n  File "<stdin>", line 1, in <module>\r\n${e}\r\n` });
    const parent = name => name.split('/').slice(0, -1).join('/');
    let m;
    if ((m = /os\.mkdir\('((?:[^'\\]|\\.)*)'\)/.exec(code))) {
      const d = unquote(m[1]);
      if (parent(d) && !this.dirs.has(parent(d))) return error('OSError: [Errno 2] ENOENT');
      this.dirs.add(d);   // (one there already: OSError, caught by the command)
      return { out: '', err: '' };
    }
    if ((m = /open\('((?:[^'\\]|\\.)*)','wb'\)/.exec(code))) {
      const name = unquote(m[1]);
      if (parent(name) && !this.dirs.has(parent(name))) return error('OSError: [Errno 2] ENOENT');
      this.open = { name, data: [] };
      return { out: '', err: '' };
    }
    if ((m = /^w\(b'((?:[^'\\]|\\.)*)'\)\n$/.exec(code))) {
      if (!this.open) return error("NameError: name 'w' isn't defined");
      const bytes = bytesOfLiteral(m[1]);
      const used = Object.entries(this.files).reduce((n, [k, v]) => n + (k === this.open.name ? 0 : v.length), 0);
      if (used + this.open.data.length + bytes.length > this.capacity) return error('OSError: 28');
      this.open.data.push(...bytes);
      return { out: '', err: '' };
    }
    if (/^f\.close\(\)/.test(code)) {
      if (!this.open) return error("NameError: name 'f' isn't defined");
      const data = this.open.data;
      if (this.faults.corrupt && data.length) data[0] ^= 0xff;
      this.files[this.open.name] = data;
      this.open = null;
      return { out: '', err: '' };
    }
    if ((m = /hexlify\(open\('((?:[^'\\]|\\.)*)','rb'\)\.read\(\)\)/.exec(code))) {
      const data = this.files[unquote(m[1])];
      if (!data) return error('OSError: [Errno 2] ENOENT');
      return { out: `${data.map(b => b.toString(16).padStart(2, '0')).join('')}\r\n`, err: '' };
    }
    return { out: '', err: '' };
  }

  /** A file of its file system as text, or null. */
  text(name) { return this.files[name] ? String.fromCharCode(...this.files[name]) : null; }
}

/** A transport (core/raw-repl.js's shape) straight onto the simulated board `board`, for the unit tests. */
export function boardTransport(board) {
  const queue = [];
  return {
    writes: [],
    async write(bytes) { this.writes.push([...bytes]); queue.push(...board.feed([...bytes])); },
    async read(n, ms) {
      if (queue.length < n) { await new Promise(r => setTimeout(r, Math.min(ms, 5))); if (queue.length < n) throw new Error('timeout'); }
      return queue.splice(0, n);
    },
    drain() { queue.length = 0; },
    delay: async () => {},
    async close() {},
  };
}
