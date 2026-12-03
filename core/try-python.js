// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Try it a MicroPython function (#6603, #6541's phase 3c, "close to its REPL": `f(3)`, its result and its pins): a
// function of a Pico's, an ESP32's or a micro:bit's .py (its top-level `def`s: pyFunctions) called with its arguments as
// Python typed ('3, [1, 2], "a"'). Its program (tryProgram): the file's top level as it is, but its loops (`while`), its
// `if __name__ == "__main__":` and its bare calls of its own functions (`main()`), which would run the program rather
// than define it; then the call, between two markers its console prints with their times (time.ticks_us). It runs on its
// node alone, as Simulate runs it (core/system-run.js: an ESP32's MicroPython, a Pico's rp2040js, a micro:bit's
// the ESP32's engine with its microbit module, #6576), its pins recorded
// (core/system-waves.js): its result (repr), what it printed, the global variables it changed (their reprs), the pins it
// changed (its waves' levels at the two markers), its time. The run is where Simulate's is (`run`: runHere in Node, the
// page's System worker in the page). The code editor's Try it (web/js/try-routine-ui.js) and the MCP's try_routine say
// the same lines. Isomorphic module, no DOM.

// the most milliseconds of the node's simulated time the function runs, from its call (an ESP32's a line a µs)
export const TRY_PY_MS = 50;
// the most its program takes to reach the call (a Pico's MicroPython's start, its top level)
const START_MS = 2000;
// the run's step: its console read after each
const STEP_PS = 5e9;
const MARK = '@@silinx-try';

/** The functions of the Python file `text`: [{ name, params: [{ name, default }], line }], its top-level `def`s (those
 *  whose names start with `_` left out). */
export function pyFunctions(text) {
  const out = [];
  String(text).split(/\r?\n/).forEach((l, i, lines) => {
    const m = /^(?:async\s+)?def\s+([A-Za-z]\w*)\s*\(/.exec(l);
    if (!m) return;
    // (its parameters to the `)` of its `(`, over its lines)
    let s = l.slice(m[0].length), k = i, depth = 1, inner = '';
    for (;;) {
      for (const c of s) { if ('([{'.includes(c)) depth++; else if (')]}'.includes(c)) depth--; if (!depth) break; inner += c; }
      if (!depth || ++k >= lines.length) break;
      s = lines[k]; inner += ' ';
    }
    const params = splitTop(inner).map(p => p.trim()).filter(p => p && p !== '/' && p !== '*').map(p => {
      const d = /^([*]{0,2}\w+)\s*(?::[^=]*)?(?:=\s*(.*))?$/.exec(p);
      return { name: d?.[1] ?? p, default: d?.[2]?.trim() ?? null };
    });
    out.push({ name: m[1], params, line: i + 1 });
  });
  return out;
}

// a list's parts at its top level (no comma in brackets nor in a string)
function splitTop(text) {
  const parts = [];
  let depth = 0, q = null, cur = '';
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { cur += c; if (c === '\\') cur += text[++i] ?? ''; else if (c === q) q = null; continue; }
    if (c === '"' || c === '\'') q = c;
    else if ('([{'.includes(c)) depth++;
    else if (')]}'.includes(c)) depth--;
    else if (c === ',' && depth === 0) { parts.push(cur); cur = ''; continue; }
    cur += c;
  }
  if (cur.trim() || parts.length) parts.push(cur);
  return parts;
}

/** The arguments as typed (Python's: '3, [1, 2], "a b"'): { args: [their texts] } or { error }. */
export function parsePyArguments(text) {
  const t = String(text ?? '').trim();
  if (!t) return { args: [] };
  const args = splitTop(t).map(a => a.trim());
  if (args.some(a => !a)) return { error: `${t}: an empty argument (the arguments are Python's, separated by commas)` };
  let depth = 0, q = null;
  for (const c of t) { if (q) { if (c === q) q = null; } else if (c === '"' || c === '\'') q = c; else if ('([{'.includes(c)) depth++; else if (')]}'.includes(c)) depth--; }
  if (q || depth) return { error: `${t}: a bracket or a quote not closed` };
  return { args };
}

// the file's top-level statements: [{ first, lines }] (a statement with its block, its brackets' lines)
function statements(text) {
  const lines = String(text).split(/\r?\n/), out = [];
  let depth = 0;
  for (const l of lines) {
    const top = depth === 0 && /^\S/.test(l) && !/^#/.test(l) && !(out.length && /^(else|elif|except|finally)\b/.test(l));
    if (top || !out.length) out.push({ first: l, lines: [l] }); else out.at(-1).lines.push(l);
    for (const c of l.replace(/#.*$/, '').replace(/(['"]).*?\1/g, '')) { if ('([{'.includes(c)) depth++; else if (')]}'.includes(c)) depth = Math.max(0, depth - 1); }
  }
  return out;
}

/** The program run for a call of `f` (pyFunctions') with `args` (their texts): the file `text`'s top level without
 *  its loops, its main and its own functions' bare calls; then the call between its markers, the globals compared. */
export function tryProgram(text, f, args) {
  const own = new Set(pyFunctions(text).map(x => x.name));
  const kept = statements(text).filter(({ first }) => !/^(while\b|if\s+__name__\s*==)/.test(first)
    && !(/^(\w+)\s*\(.*\)\s*(#.*)?$/.test(first) && own.has(/^(\w+)/.exec(first)[1]))
    && !/^(asyncio|uasyncio)\.run\(/.test(first));
  const call = `${f.name}(${args.join(', ')})`;
  return [...kept.flatMap(s => s.lines), '',
    `# Silinx's Try it: ${call} called, its program's loops and main not run`,
    'try:', '    from time import ticks_us as __silinx_us', 'except ImportError:', '    from time import monotonic_ns', '    __silinx_us = lambda: monotonic_ns() // 1000',
    'def __silinx_vars():', '    return {k: repr(v) for k, v in globals().items() if not k.startswith("_") and type(v) in (int, float, bool, str, bytes, list, tuple, dict)}',
    '__silinx_v0 = __silinx_vars()',
    `print("${MARK} begin", __silinx_us())`,
    'try:', `    __silinx_r = ${call}`, `    print("${MARK} end", __silinx_us(), repr(__silinx_r))`,
    'except Exception as __silinx_e:', `    print("${MARK} raised", __silinx_us(), type(__silinx_e).__name__ + ":", __silinx_e)`,
    'for __k, __v in __silinx_vars().items():', '    if __silinx_v0.get(__k) != __v:', `        print("${MARK} global", __k, __silinx_v0.get(__k, "(none)"), "\\t", __v)`,
    `print("${MARK} done")`, ''].join('\n');
}

// a node's level of a pin at a time (ps) from its waves' signal: 0, 1 or null
function levelAt(sig, t) {
  let v = null;
  for (let i = 0; i < sig.wave.t.length && sig.wave.t[i] <= t; i++) { const x = sig.wave.v[i]; v = x.x ? null : Number(x.v); }
  return v;
}

/** What the run said (`console`: its node's REPL's text; `design`: its waves', systemWaves'; `node`: its id):
 *  the run over before its end marker): { returned, raised, result, printed, globals, pins, us, lines } or { error }. */
function tryPyResult({ f, args, console: text, design, node, ms = TRY_PY_MS }) {
  const lines = String(text).replace(/\r/g, '').split('\n');
  const at = kind => lines.findIndex(l => l.startsWith(`${MARK} ${kind}`));
  const call = `${f.name}(${args.join(', ')})`;
  const b = at('begin'), e = Math.max(at('end'), at('raised'));
  if (b < 0) {
    const tb = lines.findIndex(l => /^Traceback/.test(l));
    const why = tb >= 0 ? lines.slice(tb).filter(l => l && !/^>>>/.test(l)).at(-1) : null;
    return { error: why ? `its program stopped before the call: ${why}` : `its program did not reach the call within ${START_MS} ms` };
  }
  const t0 = Number(lines[b].split(' ')[2]);
  const sigs = design?.top?.children?.find(c => c.name === node)?.signals ?? [];
  const pinsAt = t => Object.fromEntries(sigs.map(s => [s.name, levelAt(s, t)]));
  if (e < 0) {
    const printed = lines.slice(b + 1).filter(l => l && !/^>>>/.test(l));
    return { returned: false, raised: null, result: null, printed, globals: [], pins: [], us: null, lines: [`${call} did not return within ${ms} ms: stopped.`, ...printedLine(printed)] };
  }
  const [, kind, t1s, ...rest] = lines[e].split(' ');
  const t1 = Number(t1s), raised = kind === 'raised' ? rest.join(' ') : null, result = raised ? null : rest.join(' ');
  const printed = lines.slice(b + 1, e);
  const globals = lines.filter(l => l.startsWith(`${MARK} global `)).map(l => { const [head, after] = l.slice(MARK.length + 8).split(' \t '); const [name, ...before] = head.split(' '); return { name, before: before.join(' '), after }; });
  const p0 = pinsAt(t0 * 1e6), p1 = pinsAt((t1 + 1) * 1e6);
  const pins = Object.keys(p1).filter(p => p0[p] !== p1[p]).map(p => ({ pin: p, before: p0[p], after: p1[p] }));
  const lv = v => (v == null ? 'z' : String(v)), us = t1 - t0;
  return {
    returned: !raised, raised, result, printed, globals, pins, us,
    lines: [raised ? `${call} raised after ${us} µs: ${raised}` : `${call} returned ${result} after ${us} µs.`,
      ...printedLine(printed),
      `Globals changed: ${globals.map(g => `${g.name} ${g.before} → ${g.after}`).join(', ') || 'none'}.`,
      `Pins changed: ${pins.map(p => `${p.pin} ${lv(p.before)} → ${lv(p.after)}`).join(', ') || 'none'}.`],
  };
}

const printedLine = printed => (printed.length ? [`Printed: ${printed.join(' | ')}`] : []);

// its console's text (`text`, at `now` ps) has said all it will: the call's end, its program's error before it, or the
// call's time (`ms`) over
function over(text, now, ms) {
  if (text.includes(`${MARK} done`)) return true;
  const b = new RegExp(`${MARK} begin (\\d+)\\n`).exec(text.replace(/\r/g, ''));
  if (b) return now > (Number(b[1]) + ms * 1000) * 1e6;
  return /Traceback/.test(text) && />>> ?$/.test(text.trimEnd() + ' ');
}

/**
 * The function `fn` of the file `file` (a path of the project; `files`: the node's folder's, path → text) of the node
 * `node` (a System's MicroPython node: a Pico, an ESP32, a micro:bit) of the System `sys`, called with `args` (their texts). `run({
 * system, firmware, nodeFiles, done, limit })` runs the System of that node alone until `done(console, now)` or `limit` ms: { console,
 * design } or { error } (runHere, or the page's). Its lines, as tryPyResult's, or { error }.
 */
export async function tryPythonFunction({ run, sys, node, files, file, fn, args = [], ms = TRY_PY_MS }) {
  if (!/\.py$/i.test(file)) return { error: `${file}: a MicroPython function is tried in a .py` };
  const f = pyFunctions(files[file] ?? '').find(x => x.name === fn);
  if (!f) return { error: `no function '${fn}' in ${file} (its functions: ${pyFunctions(files[file] ?? '').map(x => x.name).join(', ') || 'none'})` };
  const need = f.params.filter(p => p.default == null && !p.name.startsWith('*')).length, most = f.params.some(p => p.name.startsWith('*')) ? Infinity : f.params.length;
  if (args.length < need || args.length > most) return { error: `${fn} takes ${need === most ? need : `${need} to ${most === Infinity ? 'any' : most}`} argument(s) (${f.params.map(p => p.name).join(', ') || 'none'}), not ${args.length}` };
  const program = tryProgram(files[file], f, args);
  const system = { ...sys, nodes: [{ ...node, firmware: file }], links: [] };
  const r = await run({ system, firmware: async p => (p === file ? program : files[p] ?? ''), nodeFiles: () => Object.keys(files), done: (text, now) => over(text, now, ms), limit: START_MS + ms, node: node.id });
  if (r.error) return r;
  const out = tryPyResult({ f, args, console: r.console, design: r.design, node: node.id, ms });
  return out.error ? out : { name: fn, ...out };
}

/** `run` where the System runs here (Node: the MCP server, the tests): core/system-run.js's, its node recorded, in steps
 *  until `done` or `limit` (ms). */
export async function runHere({ system, firmware, nodeFiles, done, limit, node }) {
  const { prepareSystem, systemReport, disposeSystem } = await import('./system-run.js');
  const { recordNodes, systemWaves } = await import('./system-waves.js');
  const r = await prepareSystem(system, { firmware, nodeFiles });
  if (r.error) return r;
  try {
    recordNodes(r.sim, system);
    const text = () => systemReport(r).terminals[`${node}.repl`] ?? '';
    while (r.sim.now < limit * 1e9 && !done(text(), r.sim.now)) {
      const until = r.sim.now + STEP_PS;
      if (r.sim.async) await r.sim.runAsync(until); else r.sim.run(until);
    }
    return { console: text(), design: systemWaves(r.sim).design };
  } finally { disposeSystem(r); }
}

/** `run` in the page: the System's worker (web/js/system-remote.js startSystemRun, given), its inputs read by
 *  core/system-run.js systemInputs. */
export async function runInWorker(start, { system, firmware, nodeFiles, done, limit, node }) {
  const { systemInputs } = await import('./system-run.js');
  const inputs = await systemInputs(system, { firmware, nodeFiles });
  if (inputs.error) return inputs;
  const w = await start(inputs.system, inputs);
  if (w.error) return w;
  try {
    let console = '';
    for (let t = STEP_PS; t <= limit * 1e9 && !done(console, t - STEP_PS); t += STEP_PS) console = (await w.run(t)).report?.terminals?.[`${node}.repl`] ?? console;
    return { console, design: (await w.waves()).design };
  } finally { w.close(); }
}
