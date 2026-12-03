// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A Pico's MicroPython debugged (#6649, #6541's phase 4; its CircuitPython, #6722): MicroPython's rp2 firmware is built
// without sys.settrace (CircuitPython's too), so nothing reports its program's lines; the program is run with a hook at
// each line instead (pyHooks), on the line itself so that its lines' numbers and its tracebacks stay as they are: `_d(5, "bump");count += n`, `if _d(7, "tick")
// or x:`, `while _d(13, "main") or n < 3:`, `for i in _d(9, "f") or range(3):`, `with _d(4, "f") or open(p) as f:`
// (None or x is x, so the program is the same). A line that cannot take one (def, class, else, try, except, finally, a
// decorator, a statement's continuation), or that settrace does not report either (global, nonlocal, `while True:`),
// has none: its breakpoint is the next line's that has one (hookedLine).
// The hook (pyDebugSetup's, run before the program in the same REPL) keeps its call stack by micropython.stack_use(),
// the C stack each Python call deepens (a line's frame the entries below its depth), asks whether it stops (a breakpoint,
// Step Into, Step Over and Step Out by that depth, Run to Cursor, Pause) and, stopped, writes its frames and globals
// (stopRecord) into its flag's buffer, a bytearray in its RAM whose address it printed first (a record between \x1f and
// a line's end, which its node takes off its console), and waits on its flag: its node, reading the flag as it runs,
// stops it there and then (its time not spent waiting on its USB), writes Pause (1) into it, and the next step (its mode
// and line) with 0 to go on. Each hook costs the program some tens of µs of the Pico's time: a run is
// hooked only when it is debugged (its breakpoints, Emulate's Pause, the MCP's pause or debug). Isomorphic module.

/** The flag's values: running, Pause asked, stopped. */
export const FLAG = { run: 0, pause: 1, halted: 2 };
/** A stop's record's most bytes, in its flag's buffer after its length. */
const RECORD_MAX = 1024;
/** The watched variables' changes' most bytes (#7070), after the stop's record. */
const VARS_MAX = 512;
/** Its buffer's bytes from its address: the flag, the step's mode (STEP_MODES' index) and line (two bytes), whether the
 *  program is in its hook (its node's clock still then), a stop's record's length (two bytes), its depth (three bytes:
 *  CircuitPython's, its node's stack's use when the hook began, #6722) and its record's text; then the watched
 *  variables' changes since its node last read them (#7070): their length (two bytes, 0 once read) and text. */
export const AT = { flag: 0, mode: 1, line: 2, hook: 4, length: 5, depth: 7, record: 10, varsLength: 10 + RECORD_MAX, vars: 12 + RECORD_MAX };
const STEP_MODES = ['continue', 'into', 'over', 'out', 'cursor'];
/** A record's first byte on the console (its flag's address). */
export const RECORD = 0x1f;

// the statements a hook goes before as `kw _d(…) or …` (their expression first), and those that take none
const EXPR_HEAD = /^(if|elif|while|with)(?=[\s(\[{"'])/;
// (`while True:`: compiled with no test, its line never run again, as settrace says none)
const FOREVER = /^while\s*\(?\s*(True|1)\s*\)?\s*:\s*(#.*)?$/;
const NO_HOOK = /^(def|class|async|else|try|except|finally|global|nonlocal|match|case)\b|^@/;

/** The Python program `text` with its line hooks: { code, lines (the hooked lines, in order), scopes (each hooked line's
 *  function, its top level '<module>') }. */
export function pyHooks(text) {
  const src = String(text).split('\n');
  const out = [], lines = [], scopes = new Map(), stack = [];
  let depth = 0, quote = null, cont = false;
  src.forEach((l, i) => {
    const starts = depth === 0 && !quote && !cont;
    let line = l;
    const body = l.trimStart(), indent = l.length - body.length;
    if (starts && body && !body.startsWith('#')) {
      while (stack.length && indent <= stack.at(-1).indent) stack.pop();
      const fn = stack.at(-1)?.name ?? '<module>', n = i + 1, hook = `_d(${n}, ${JSON.stringify(fn)})`;
      const head = EXPR_HEAD.exec(body), forIn = /^for\s+.+?\s+in(?=[\s(\[{"'])\s*/.exec(body);
      let hooked = null;
      if (head && FOREVER.test(body)) hooked = null;
      else if (head) hooked = `${head[1]} ${hook} or ${body.slice(head[1].length).trimStart()}`;
      else if (forIn) hooked = `${forIn[0].trimEnd()} ${hook} or ${body.slice(forIn[0].length)}`;
      else if (!NO_HOOK.test(body) && !/^for\b/.test(body)) hooked = `${hook};${body}`;
      if (hooked != null) { line = l.slice(0, indent) + hooked; lines.push(n); scopes.set(n, fn); }
      const d = /^(?:async\s+)?(?:def|class)\s+([A-Za-z_]\w*)/.exec(body);
      if (d) stack.push({ indent, name: d[1] });
    }
    ({ depth, quote, cont } = scan(l, { depth, quote }));
    out.push(line);
  });
  return { code: out.join('\n'), lines, scopes };
}

// a line's brackets' depth and its open string (a triple-quoted one) at its end, and whether it goes on (a `\`)
function scan(l, { depth, quote }) {
  for (let i = 0; i < l.length; i++) {
    const c = l[i];
    if (quote) {
      if (c === '\\') { i++; continue; }
      if (l.startsWith(quote, i)) { i += quote.length - 1; quote = null; }
      continue;
    }
    if (c === '#') break;
    if (c === '"' || c === '\'') { quote = l.startsWith(c.repeat(3), i) ? c.repeat(3) : c; i += quote.length - 1; continue; }
    if ('([{'.includes(c)) depth++;
    else if (')]}'.includes(c)) depth = Math.max(0, depth - 1);
  }
  // (a one-quote string ends with its line)
  if (quote && quote.length === 1) quote = null;
  return { depth, quote, cont: !quote && /\\$/.test(l) };
}

/** The hooked line a breakpoint or Run to Cursor on `line` stops at: it, else the next one with a hook; null if none. */
export function hookedLine(lines, line) { return lines.find(n => n >= Number(line)) ?? null; }

// its variables' watch (#7070): a change written as its value's text for its node, which reads it as the hook ends, its
// clock still meanwhile: the change at the line's time, as an ESP32's (core/esp32-python.js _watch); the buffer full,
// the rest seen at a later line. Compared as they are, text made only for a change: the less it allocates, the less it
// moves the program's garbage collections.
const watchSetup = (watch, globals) => [
  `_dwn = (${watch.map(n => JSON.stringify(String(n))).join(', ')}${watch.length === 1 ? ',' : ''})`,
  '_dwl = {}',
  'def _dw():',
  `    g = ${globals}`,
  `    o = _df[${AT.varsLength}] | (_df[${AT.varsLength + 1}] << 8)`,
  '    for k in _dwn:',
  '        v = g.get(k)',
  '        if type(v) is not int and type(v) is not bool:',
  '            v = None',
  '        if k not in _dwl or _dwl[k] != v or type(_dwl[k]) is not type(v):',
  '            b = (k + "=" + ("" if v is None else str(int(v))) + chr(30)).encode()',
  `            if o + len(b) > ${VARS_MAX}:`,
  '                break',
  '            _dwl[k] = v',
  `            _df[${AT.vars} + o:${AT.vars} + o + len(b)] = b`,
  '            o += len(b)',
  `    _df[${AT.varsLength}] = o & 255`,
  `    _df[${AT.varsLength + 1}] = o >> 8`,
];

/** The hook's Python, run before the program (its breakpoints `breaks`, hooked lines): it prints its flag's address.
 *  `circuitpython` (#6722): CircuitPython's, which has neither uctypes nor micropython.stack_use(): a module of its drive
 *  (CP_MODULE, imported by its program's first line, CP_PRELUDE: the program's globals given it), its depth the one its
 *  node writes into its buffer as its hook begins (its core's stack pointer's), its address its bytearray's object's (its
 *  node reads its data's pointer there: cpData). */
export function pyDebugSetup(breaks = [], { circuitpython = false, watch = [] } = {}) {
  const depth = circuitpython ? `_df[${AT.depth}] | (_df[${AT.depth + 1}] << 8) | (_df[${AT.depth + 2}] << 16)` : 'micropython.stack_use()';
  const globals = circuitpython ? '_g[0]' : 'globals()';
  return [
    ...(circuitpython ? ['_g = [{}]'] : ['import micropython, uctypes']),
    `_df = bytearray(${watch.length ? AT.vars + VARS_MAX : AT.record + RECORD_MAX})`,
    ...(watch.length ? watchSetup(watch, globals) : []),
    `_db = set((${breaks.map(Number).join(', ')}${breaks.length === 1 ? ',' : ''}))`,
    '_dm = [0, 0, 0]',
    '_ds = []',
    'def _dstop(n, su):',
    '    st = [f + ":" + str(k) for _, f, k in reversed(_ds)]',
    '    g = []',
    `    for k, v in ${globals}.items():`,
    '        if not k.startswith("_") and type(v) in (int, float, bool, str, bytes, bytearray, list, tuple, dict):',
    '            r = repr(v)',
    '            g.append(k + "=" + (r if len(r) <= 80 else r[:77] + "..."))',
    `    b = (chr(30).join(st) + "\\x1d" + chr(30).join(g)).encode()[:${RECORD_MAX}]`,
    `    _df[${AT.length}] = len(b) & 255`,
    `    _df[${AT.length + 1}] = len(b) >> 8`,
    `    _df[${AT.record}:${AT.record} + len(b)] = b`,
    '    _df[0] = 2',
    '    while _df[0] == 2:',
    '        pass',
    '    _dm[0] = _df[1]',
    '    _dm[1] = su',
    '    _dm[2] = _df[2] | (_df[3] << 8)',
    'def _d(n, fn):',
    `    _df[${AT.hook}] = 1`,
    ...(watch.length ? ['    _dw()'] : []),
    `    su = ${depth}`,
    '    s = _ds',
    '    while s and s[-1][0] >= su:',
    '        s.pop()',
    '    s.append((su, fn, n))',
    '    m = _dm[0]',
    '    if _df[0] or n in _db or (m and (m == 1 or (m == 2 and su <= _dm[1]) or (m == 3 and su < _dm[1]) or (m == 4 and n == _dm[2]))):',
    '        _dm[0] = 0',
    '        _dstop(n, su)',
    `    _df[${AT.hook}] = 0`,
    circuitpython ? 'print("\\x1f#" + str(id(_df)))' : 'print("\\x1f@" + str(uctypes.addressof(_df)))',
    '',
  ].join('\n');
}

/** CircuitPython's hook's module on its drive (#6722), and its program's first line, before the program's own (its
 *  lines' numbers one more: its tracebacks' given back, cpTraceback). */
export const CP_MODULE = '_silinx_debug.py';
export const CP_PRELUDE = 'import _silinx_debug as _sd;_d = _sd._d;_sd._g[0] = globals()';

/** The address of a bytearray's data from its object's (`id`: CircuitPython's id(), #6722): its items' pointer, the
 *  object's fourth word (MicroPython's mp_obj_array_t: its type, its typecode, its length, its items). */
export function cpData(read, id) { const [a, b, c, d] = read(id + 12, 4); return (a | (b << 8) | (c << 16) | (d << 24)) >>> 0; }

/** A CircuitPython traceback's lines (core/circuitpython-drive.js tracebackOf's) with code.py's line numbers its source's
 *  (its prelude's line taken out, #6722). */
export const cpTraceback = lines => lines.map(l => l.replace(/^(\s*File "code\.py", line )(\d+)/, (m, a, n) => a + (Number(n) - 1)));

/** A record of the hook's: its printed one (its text after \x1f), { addr } (its flag's address; CircuitPython's { id },
 *  its object's, #6722); a stop's (its flag's
 *  buffer's), { stack: [{ name, line }] (the innermost first), vars: [{ name, value }] }. */
export function stopRecord(text) {
  text = String(text).replace(/\r$/, '');
  if (text.startsWith('@')) return { addr: Number(text.slice(1)) };
  if (text.startsWith('#')) return { id: Number(text.slice(1)) };
  const [st, g = ''] = text.split('\x1d');
  const stack = st ? st.split('\x1e').map(f => { const i = f.lastIndexOf(':'); return { name: f.slice(0, i), line: Number(f.slice(i + 1)) }; }) : [];
  const vars = g ? g.split('\x1e').map(v => { const i = v.indexOf('='); return { name: v.slice(0, i), value: v.slice(i + 1) }; }) : [];
  return { stack, vars };
}

/**
 * A hooked program's debugger on its node's side (an RP2040's: core/system-sim-rp2040.js): `path` its file, `text` its
 * source, `breaks` its breakpoints' lines, `read(addr, n)` and `write(addr, bytes)` its RAM. Its `code` and `setup` run
 * on the node; the record its console says goes to `record(text)`, and `check(t)` as it runs (its flag read: stopped);
 * then the scheduler's takeBreak, resume, pause, debuggable, debugging and debugState (core/system-sim.js), as a
 * processor's.
 */
export class PyLineDebug {
  constructor({ path, text, breaks = [], read, write, circuitpython = false, watch = [] }) {
    this.path = String(path);
    const h = pyHooks(text);
    this.code = h.code;
    this.lines = h.lines;
    this.breaks = [...new Set(breaks.map(b => hookedLine(h.lines, b)).filter(n => n != null))];
    this.setup = pyDebugSetup(this.breaks, { circuitpython, watch });
    this.watch = watch;   // (its variables watched, #7070: their changes read as a hook ends, changes())
    // (CircuitPython's, #6722: its depth written by its node as its hook begins; its program's first line its prelude)
    this.sp = circuitpython;
    if (circuitpython) this.code = `${CP_PRELUDE}\n${this.code}`;
    this.read = read;
    this.write = write;
    this.addr = null;       // (its flag's address, once its setup said it)
    this.asked = null;      // (Pause asked before then)
    this.halted = false;
    this.stepping = false;  // (a step under way: narrow windows)
    this.hit = null;
    this.stopState = null;
  }

  /** The record its console said (its text after \x1f): its flag's address. */
  record(text) {
    const r = stopRecord(text);
    if (r.addr == null && r.id == null) return;
    this.addr = r.addr ?? cpData(this.read, r.id);
    if (this.asked) { this.asked = null; this.pause(); }
  }

  /** Its hook begun, its node's stack's use then `use` (bytes): written as its depth, CircuitPython's (#6722). */
  begun(use) { if (this.sp) this.write(this.addr + AT.depth, [use & 0xff, (use >> 8) & 0xff, (use >> 16) & 0xff]); }

  /** Whether its program stopped (its flag), at the node's time `t` (ps): its stop then taken. */
  check(t) {
    if (this.halted || this.addr == null || this.read(this.addr + AT.flag, 1)[0] !== FLAG.halted) return false;
    const [lo, hi] = this.read(this.addr + AT.length, 2);
    const r = stopRecord(new TextDecoder().decode(this.read(this.addr + AT.record, lo | (hi << 8))));
    const top = this.path.split('/').pop().replace(/\.py$/i, '');
    const stack = r.stack.map(f => ({ routine: f.name === '<module>' ? top : f.name, file: this.path, line: f.line, pc: 0 }));
    this.halted = true;
    this.stepping = false;
    this.hit = { pc: 0, t, file: this.path, line: stack[0]?.line ?? null };
    this.stopState = { stack, memory: [], vars: r.vars };
    return true;
  }

  takeBreak() { const h = this.hit; this.hit = null; return h; }

  /** Its watched variables' changes its hooks wrote since the last call (#7070): [{ name, value (its decimal text, ''
   *  none or not an int) }], then cleared. */
  changes() {
    if (this.addr == null || !this.watch.length) return [];
    const [lo, hi] = this.read(this.addr + AT.varsLength, 2), n = lo | (hi << 8);
    if (!n) return [];
    const text = new TextDecoder().decode(this.read(this.addr + AT.vars, n));
    this.write(this.addr + AT.varsLength, [0, 0]);
    return text.split('\x1e').filter(Boolean).map(c => { const i = c.indexOf('='); return { name: c.slice(0, i), value: c.slice(i + 1) }; });
  }

  /** On from a stop: `mode` 'continue', 'into', 'over', 'out', 'cursor' (to `line`: its hooked line), `step` true 'into';
   *  null, or { error } (no line to run to: still stopped). */
  resume({ mode = 'continue', step = false, line = null } = {}) {
    if (!this.halted) return null;
    const kind = step ? 'into' : mode;
    if (!STEP_MODES.includes(kind)) throw new Error(`no step '${kind}'`);
    const to = kind === 'cursor' ? hookedLine(this.lines, line) : 0;
    if (to == null) return { error: `${this.path}: no statement at line ${line} or after it` };
    this.write(this.addr + AT.mode, [STEP_MODES.indexOf(kind), to & 0xff, to >> 8]);
    this.write(this.addr + AT.flag, [FLAG.run]);
    this.halted = false;
    this.stepping = kind !== 'continue';
    this.stopState = null;
    return null;
  }

  /** Pause: stopped before its next hooked line. */
  pause() {
    if (this.halted) return;
    if (this.addr == null) { this.asked = true; return; }
    this.write(this.addr + AT.flag, [FLAG.pause]);
    this.stepping = true;
  }

  debuggable() { return true; }
  debugging() { return this.breaks.length > 0 || this.stepping || this.halted || !!this.asked; }
  debugState() { return this.stopState ?? { stack: [], memory: [], vars: [] }; }
}
