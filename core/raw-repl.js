// Silinx - a MicroPython device's program written on its board over its raw REPL (#8945, docs/SPECIFICATION.md, Real
// boards): Program Device of a Pico, a Pico 2 or an ESP32 in MicroPython, as mpremote's `cp` does it, with no tool of the
// user's. Its program interrupted (Ctrl-C), the raw REPL entered (Ctrl-A, its banner awaited), each file written by
// Python's open() and write() in chunks, its folders made, each file read back (hexlified) and compared, then the raw REPL
// left (Ctrl-B) and the board soft-reset (Ctrl-D): MicroPython runs its main.py. The device's program (its top, `firmware`)
// is written as main.py, its folder's other .py files at their places. Over a transport: { write(bytes), read(n,
// timeoutMs) (n bytes, or throws on a timeout), drain(), delay(ms) }: Web Serial's (core/stk500.js serialTransport), the
// local server's (server/repl-program.js, arduino-cli's monitor), a simulated board's (core/raw-repl-sim.js).
//
//   const r = await replUpload(transport, [{ name: 'main.py', data }], { onFile });
//
// Isomorphic ES module, no DOM.
import { relInNode } from './bench-layout.js';

/** The raw REPL's control bytes and its banner, MicroPython's. */
export const REPL = { INTERRUPT: 0x03, RAW: 0x01, FRIENDLY: 0x02, END: 0x04, BANNER: 'raw REPL; CTRL-B to exit\r\n>' };
/** The baud rate a MicroPython board's REPL is opened at (a USB CDC port ignores it; an ESP32's USB-UART bridge's). */
export const REPL_BAUD = 115200;

// (each file written in chunks of this many bytes, a command each; the command's code sent in pieces of 256 bytes, the
// raw REPL's way (pyboard.py's), with a pause between them, so a board's small receive buffer keeps up)
const CHUNK = 128, PIECE = 256, PAUSE_MS = 10;
const BANNER_MS = 3000, ANSWER_MS = 2000, RUN_MS = 10000;

const ascii = s => [...s].map(c => c.charCodeAt(0));
const text = bytes => String.fromCharCode(...bytes);
// a str as Python's str literal: the printable ASCII as it is (but \ and '), the others escaped, \xHH, \uHHHH or
// \UHHHHHHHH, so a file name with a newline, a control character or a letter beyond ASCII stays one literal of ASCII (#8990)
const pyString = s => {
  let q = '';
  for (const c of String(s)) {
    const n = c.codePointAt(0), hex = w => n.toString(16).padStart(w, '0');
    q += c === '\\' ? '\\\\' : c === "'" ? "\\'" : n >= 0x20 && n < 0x7f ? c : n < 0x100 ? `\\x${hex(2)}` : n < 0x10000 ? `\\u${hex(4)}` : `\\U${hex(8)}`;
  }
  return `'${q}'`;
};

/** Bytes as Python's bytes literal: `b'…'`, the printable ASCII as it is (but \ and '), the others \xHH. */
export function pyBytes(bytes) {
  let s = '';
  for (const b of bytes) s += b === 0x5c ? '\\\\' : b === 0x27 ? "\\'" : b >= 0x20 && b < 0x7f ? String.fromCharCode(b) : `\\x${b.toString(16).padStart(2, '0')}`;
  return `b'${s}'`;
}

// the transport read until `end` (a string) arrives, within `ms`: what came before it; throws `why` on a timeout
async function readUntil(t, end, ms, why) {
  const got = [], deadline = Date.now() + ms, tail = ascii(end);
  while (got.length < tail.length || tail.some((b, i) => got[got.length - tail.length + i] !== b)) {
    const left = deadline - Date.now();
    if (left <= 0) throw new Error(why(text(got)));
    try { got.push(...await t.read(1, left)); } catch (e) { if (/timeout/.test(e.message)) throw new Error(why(text(got))); throw e; }
  }
  return text(got.slice(0, got.length - tail.length));
}

// a Python error's last line (its exception), from what the raw REPL sent on its error stream
const lastLine = err => err.trim().split(/\r?\n/).pop() || err.trim();

/** The board's program interrupted and its raw REPL entered (its banner); throws when it does not answer as MicroPython. */
export async function enterRawRepl(t) {
  await t.write([0x0d, REPL.INTERRUPT, REPL.INTERRUPT]);
  await t.delay(100);
  t.drain();
  await t.write([0x0d, REPL.RAW]);
  await readUntil(t, REPL.BANNER, BANNER_MS, got => `its board did not answer as MicroPython's raw REPL (no "raw REPL; CTRL-B to exit"${got.trim() ? `; it said ${JSON.stringify(got.trim().slice(-60))}` : ''}): is MicroPython on it?`);
}

/** Python code run in the raw REPL: { out, err } (its output and its error streams); throws when the REPL does not take it. */
export async function execRaw(t, code) {
  const bytes = ascii(code);
  for (let i = 0; i < bytes.length; i += PIECE) {
    await t.write(bytes.slice(i, i + PIECE));
    if (i + PIECE < bytes.length) await t.delay(PAUSE_MS);
  }
  await t.write([REPL.END]);
  const ok = text(await t.read(2, ANSWER_MS).catch(() => []));
  if (ok !== 'OK') throw new Error(`the raw REPL did not take its command (it said ${JSON.stringify(ok)})`);
  const why = what => () => `the raw REPL's ${what} did not end in time`;
  const out = await readUntil(t, '\x04', RUN_MS, why('output'));
  const err = await readUntil(t, '\x04', ANSWER_MS, why('error stream'));
  await readUntil(t, '>', ANSWER_MS, why('prompt'));
  return { out, err };
}

// code run, its error a JavaScript one (Python's exception, its last line)
async function run(t, code, what) {
  const r = await execRaw(t, code);
  if (r.err.trim()) throw new Error(`${what}: ${lastLine(r.err)}`);
  return r.out;
}

/** The raw REPL left (Ctrl-B) and the board soft-reset (Ctrl-D): MicroPython runs its main.py. */
async function leaveAndRun(t) {
  await t.write([0x0d, REPL.FRIENDLY]);
  await t.delay(50);
  await t.write([REPL.END]);
  await t.delay(100);
}

/** The folders a file's path needs on the board, outermost first: `lib/a/b.py` -> ['lib', 'lib/a']. */
export const parentDirs = name => name.split('/').slice(0, -1).map((_, i, a) => a.slice(0, i + 1).join('/'));

/**
 * The files `files` ([{ name (its path on the board), data (bytes) }]) written on the board over the raw REPL of the
 * transport `t`, each read back and compared, then the board soft-reset to run its main.py. `onFile({ name, bytes })`
 * after each one. Its result: { files: [{ name, bytes }] }; throws with why (the REPL silent, Python's error, a file
 * read back different).
 */
export async function replUpload(t, files, { onFile = () => {} } = {}) {
  await enterRawRepl(t);
  const made = new Set(), done = [];
  for (const f of files) {
    const data = Uint8Array.from(f.data);
    for (const d of parentDirs(f.name)) {
      if (made.has(d)) continue;
      await run(t, `import os\ntry:\n os.mkdir(${pyString(d)})\nexcept OSError:\n pass\n`, `its folder ${d} not made`);
      made.add(d);
    }
    await run(t, `f=open(${pyString(f.name)},'wb')\nw=f.write\n`, `${f.name} not opened`);
    for (let i = 0; i < data.length; i += CHUNK) await run(t, `w(${pyBytes(data.subarray(i, i + CHUNK))})\n`, `${f.name} not written`);
    await run(t, 'f.close()\n', `${f.name} not written`);
    const back = (await run(t, `try:\n import binascii\nexcept ImportError:\n import ubinascii as binascii\nprint(binascii.hexlify(open(${pyString(f.name)},'rb').read()).decode())\n`, `${f.name} not read back`)).trim();
    const want = [...data].map(b => b.toString(16).padStart(2, '0')).join('');
    if (back !== want) throw new Error(`${f.name} read back different from what was written (${back.length / 2} bytes for ${data.length}): its flash may be full or failing`);
    done.push({ name: f.name, bytes: data.length });
    onFile(done[done.length - 1]);
  }
  await leaveAndRun(t);
  return { files: done };
}

/**
 * What a MicroPython device's Program writes on its board: its program `image` (a project file, its top) as main.py, its
 * folder's other .py files (`sources`, the plan's) at their places in its folder (`id`), but another main.py (the
 * program's place), said in `skipped`. { files: [{ name, path }], skipped: [path] }.
 */
export function replFiles(id, image, sources = []) {
  const files = [{ name: 'main.py', path: image }], skipped = [];
  for (const p of sources) {
    if (p === image) continue;
    const rel = relInNode(p, id);
    if (rel == null) continue;
    if (rel === 'main.py') { skipped.push(p); continue; }
    files.push({ name: rel, path: p });
  }
  return { files, skipped };
}
