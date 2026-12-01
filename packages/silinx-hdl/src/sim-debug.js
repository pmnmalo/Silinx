// Silinx simulator - its debugger (#6650, #6541's phase 2: the processors' debugger, core/system-debug.js, for VHDL and
// Verilog, as ISim and ModelSim have it): breakpoints on the lines of the processes' and always blocks' statements (and
// of the tasks and procedures they call), its steps, and where it stopped. The interpreter (interp.js exec) asks check()
// before each statement of a process; a stop is a request its process yields ({ stop }), the simulator (simulator.js)
// then ends its run there, in the middle of its delta, and goes on from that statement when it is resumed: a run with
// stops is the same as one with none. A function's statements are not stopped at (a function runs at once, inside its
// expression). Step Into stops at the next statement run, of any process; Step Over at its process's next one, a task's
// or a procedure's run through; Step Out at its process's next one after the task or the procedure returns (at a
// process's own level: after the process waits, the next statement run); Run to Cursor at a line's; Pause at the next
// statement run. A breakpoint stops any of them.
//
//   const dbg = simDebugger(sim), r = dbg.setBreakpoints([{ file: 'tb.vhd', line: 12 }]);   // r.warnings: those left out
//   sim.run(until); if (sim.stopped) { …; dbg.resume({ mode: 'over' }); sim.run(until); }
import { toStr, formatTime } from './interp-format.js';

// a stop's reason as it is said
const REASONS = { __proto__: null, breakpoint: 'breakpoint', step: 'step', cursor: 'Run to Cursor', pause: 'Pause' };

// the statements in a statement `s` (exec's): those a process runs in turn
function* inner(s) {
  switch (s.k) {
    case 'blk': yield* s.stmts; return;
    case 'if': for (let n = s; n; n = n.else?.k === 'if' ? n.else : null) { yield n.then; if (n.else && n.else.k !== 'if') yield n.else; } return;
    case 'case': for (const it of s.items) yield it.body; if (s.def) yield s.def; return;
    case 'for': case 'forrange': case 'while': case 'repeat': case 'forever': yield s.body; return;
    case 'delay': case 'event': if (s.stmt) yield s.stmt; return;
    case 'fork': yield* s.branches; return;
    case 'task': if (s.fn?.body) yield s.fn.body; return;
    default:
  }
}

/** The statements a debugger stops at in `design` (its processes', and the tasks' and procedures' they call): a Map of
 *  each file to a Map of each line to its statements, the first of the line (a line's statements after it are not stops
 *  of their own); a statement in a function, a loop's own steps (for's), the elsif's of an if and the statement after a
 *  delay or an event on its line left out; none in a run with no design (a recorded one, the System's waves). */
function statementLines(design) {
  const files = new Map(), seen = new Set();
  const add = (s, file) => {
    const line = s.loc?.line;
    if (!line || s.k === 'blk' || s.k === 'null') return;
    if (!files.has(file)) files.set(file, new Map());
    const lines = files.get(file), at = lines.get(line);
    const col = s.loc.col ?? 0;
    if (!at || col < at.col) lines.set(line, { col, stmts: new Set([s]) });
    else if (col === at.col) at.stmts.add(s);
  };
  for (const p of design?.procs ?? []) {
    if (p.mode === 'native' || !p.body || !p.file) continue;
    const stack = [[p.body, p.file, null]];
    while (stack.length) {
      const [s, file, outer] = stack.pop();
      if (!s || seen.has(s)) continue;
      seen.add(s);
      const f = s.file ?? file;
      // (the statement after a delay or an event on its line: one stop, the delay's)
      if (!(outer && (outer.k === 'delay' || outer.k === 'event') && outer.loc?.line === s.loc?.line)) add(s, f);
      for (const x of inner(s)) if (x) stack.push([x, s.k === 'task' ? (s.fn.file ?? f) : f, s]);
    }
  }
  return files;
}

/** A value as the debugger shows it (its type `t`'s image: a VHDL integer in decimal, a vector in bits), at most 120
 *  characters. */
export function valueText(v, t) {
  if (v == null) return '';
  let s;
  try { s = toStr(v, t); } catch { s = '?'; }
  return s.length > 120 ? `${s.slice(0, 117)}...` : s;
}

/** The debugger of the simulator `sim` (sim.dbg), made on first use. */
export const simDebugger = (sim) => (sim.dbg ??= new SimDebug(sim));

/** The debugger of a simulator `sim` (simDebugger(sim) makes it). */
class SimDebug {
  constructor(sim) {
    this.sim = sim;
    this.lines = statementLines(sim.design);
    this.stops = new Set([...this.lines.values()].flatMap(l => [...l.values()].flatMap(at => [...at.stmts])));   // (a step's)
    this.breaks = new Set();   // (the statements of its breakpoints)
    this.list = [];            // ({ file, line }: where each breakpoint stops, its line moved to the next statement's)
    this.mode = null;          // (a step going on: { kind, rt, depth, s, waited, stmts })
    this.on = false;
  }

  // the first line of `file` from `line` on with a statement: { line, stmts }, or null
  lineFrom(file, line) {
    const lines = this.lines.get(file);
    if (!lines) return null;
    let best = null;
    for (const [l, at] of lines) if (l >= line && (!best || l < best.line)) best = { line: l, stmts: at.stmts };
    return best;
  }

  /** The breakpoints `list` ([{ file, line }], the Simulation Properties'), each on its line's first statement, or the
   *  next line's with one: { breaks: [{ file, line }] (where each stops), warnings } (one with no statement there or
   *  after it, or in no file of the simulation, said and left out). */
  setBreakpoints(list = []) {
    this.breaks = new Set(); this.list = [];
    const warnings = [];
    for (const b of Array.isArray(list) ? list : []) {
      const file = String(b?.file ?? ''), line = Number(b?.line);
      if (!this.lines.has(file)) { if (/\.(vhdl?|s?v|vh)$/i.test(file)) warnings.push(`${file}:${line}: the breakpoint is in no file of the simulation`); continue; }
      const at = this.lineFrom(file, line);
      if (!at) { warnings.push(`${file}:${line}: no statement at this line or after it, the breakpoint left out`); continue; }
      for (const s of at.stmts) this.breaks.add(s);
      if (!this.list.some(x => x.file === file && x.line === at.line)) this.list.push({ file, line: at.line });
    }
    this.update();
    return { breaks: this.list.slice(), warnings };
  }

  update() { this.on = this.breaks.size > 0 || !!this.mode; }

  /** Before the statement `s` of the process the simulator runs (`ctx`: its context): where it stops, or null. */
  check(s, ctx) {
    const m = this.mode, rt = this.sim.curRt;
    let reason = null;
    if (this.breaks.has(s)) reason = 'breakpoint';
    else if (m) {
      if (!this.stops.has(s)) return null;
      const depth = ctx.calls ?? 0;
      if (m.kind === 'pause') reason = 'pause';
      else if (m.kind === 'cursor') reason = m.stmts.has(s) ? 'cursor' : null;
      else if (m.kind === 'into') reason = 'step';
      else if (m.kind === 'over') reason = rt === m.rt && depth <= m.depth ? 'step' : null;
      else if (m.kind === 'out') reason = m.depth > 0 ? (rt === m.rt && depth < m.depth ? 'step' : null) : (m.waited ? 'step' : null);
    }
    if (!reason) return null;
    this.mode = null; this.update();
    return this.where(s, ctx, rt, reason);
  }


  /** After its process `rt` yielded a request other than a stop (a wait, a delay): Step Out at a process's level goes on
   *  to the next statement run. */
  yielded(rt) { if (this.mode?.kind === 'out' && this.mode.rt === rt) this.mode.waited = true; }

  // where it stops: the statement's file and line, the process, its time and delta, its variables and the calls
  where(s, ctx, rt, reason) {
    const p = rt?.p ?? this.sim.curProc, sim = this.sim;
    const fileOf = (st, c) => st.file ?? c.fn?.file ?? p.file;
    const owner = ctx.fn ?? p;
    const vars = (owner.varNames ?? []).map((name, i) => (name ? { name, value: valueText(ctx.frame?.[i], owner.varTypes?.[i]) } : null)).filter(Boolean);
    // (the calls: the innermost first, each task's or procedure's line, then its caller's)
    const stack = [{ name: ctx.fn?.name ?? p.name, file: fileOf(s, ctx), line: s.loc.line }];
    for (let c = ctx; c.up; c = c.up) stack.push({ name: c.up.fn?.name ?? p.name, file: fileOf(c.callAt, c.up), line: c.callAt.loc?.line ?? null });
    return { reason, file: fileOf(s, ctx), line: s.loc.line, time: sim.now, delta: sim.delta, process: p.name, scope: p.inst?.path ?? '', vars, stack, s, depth: ctx.calls ?? 0 };
  }

  /** Run on after a stop: `mode` 'continue' (to the next breakpoint), 'into', 'over', 'out', 'cursor' (to the line `line`
   *  of `file`, the stop's file else: its statement, or the next line's), 'pause' (the next statement run). Its error ({ error })
   *  when there is no such line: still stopped then. */
  resume({ mode = 'continue', file = null, line = null } = {}) {
    const at = this.sim.stopped;
    if (mode === 'cursor') {
      const f = file ?? at?.file, to = f != null && line != null ? this.lineFrom(f, Number(line)) : null;
      if (!to) return { error: `${f ?? 'the simulation'}: no statement at line ${line} or after it` };
      this.mode = { kind: 'cursor', stmts: to.stmts };
    } else if (mode === 'pause' || mode === 'into' || mode === 'over' || mode === 'out') {
      this.mode = { kind: mode, rt: at?.rt ?? null, depth: at?.depth ?? 0, waited: false };
    } else if (mode === 'continue') this.mode = null;
    else return { error: `${mode}: continue, into, over, out, cursor or pause` };
    this.update();
    this.sim.stopped = null;
    return null;
  }

  /** Pause: the run stops at the next statement it runs. */
  pause() { this.mode = { kind: 'pause' }; this.update(); }
}

/** A stop (sim.stopped) as the console says it: its process, its line, its time and delta. */
export const stopText = (s) => `${s.scope ? `${s.scope}/` : ''}${s.process} stopped at ${s.file}:${s.line} (${REASONS[s.reason] ?? s.reason}), at ${formatTime(s.time)}, delta ${s.delta}`;
/** A stop's calls (its stack), the innermost first: 'inc (tb.vhd:9), process_14 (tb.vhd:18)'. */
export const stackText = (stack) => stack.map(f => `${f.name} (${f.file}:${f.line})`).join(', ');
/** A stop's variables: 'cnt = 1, i = 3'. */
export const varsText = (vars) => vars.map(v => `${v.name} = ${v.value}`).join(', ');
