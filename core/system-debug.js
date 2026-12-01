// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A processor's debugger in a Simulate run (#6609, #6541's phase 4a, after 2d's breakpoints, #6565): its stops and its
// steps, its call stack. Shared by the adapters (core/system-sim-avr.js, core/system-sim-pic24.js), which call check(pc)
// before each instruction (a stop's place, or null) and after(…) after it (the call stack kept). A step stops at the next
// instruction that starts a source line (its program's `code`, core/program-vars.js programDebug): Step Into anywhere,
// Step Over in its routine or a caller (a call run through), Step Out in a caller; Run to Cursor at its line's
// instruction; Pause before the next instruction. A breakpoint stops any of them. The call stack: a call is an
// instruction whose stack grew by a return address, the next instruction's (CALL, RCALL, an interrupt between two
// instructions); a return, the stack back to where it was before its call. Isomorphic module, no DOM.
//
//   const dbg = new ProgramDebug(firmware, { down: true, retBytes: 2, sizes: [1, 2] });   // an AVR's
//   const where = dbg.check(pc); if (where) halt(where); …; dbg.after(pc0, sp0, pc, sp, retAt);

/** A firmware's debugger: `firmware` its breaks (core/system-breaks.js nodeBreaks') and its debug (programDebug's:
 *  file, code, routines); `down`: its stack grows down (an AVR's) or up (a PIC24's); `retBytes` a return address's bytes
 *  on its stack; `sizes`: a call's instruction's lengths in PC units (a return address the call's PC plus one of them). */
export class ProgramDebug {
  constructor(firmware, { down, retBytes, sizes }) {
    const d = firmware?.debug;
    this.breaks = new Map((firmware?.breaks ?? []).map(b => [b.addr, { file: b.file, line: b.line }]));
    this.file = d?.file ?? null;
    this.code = d?.code ?? {};
    this.lineOf = new Map(d ? Object.entries(d.code).map(([line, addr]) => [addr, { file: d.file, line: Number(line) }]) : []);
    this.routines = (d?.routines ?? []).slice().sort((a, b) => a.addr - b.addr);
    // (its calls kept from its start when it has a source: a Simulate run's, its call stack whenever it stops)
    this.track = this.lineOf.size > 0;
    Object.assign(this, { down, retBytes, sizes });
    this.frames = [];   // ({ from: the call's PC, to: its routine's, sp: the stack before it })
    this.halted = false; this.hit = null; this.skip = false; this.mode = null;
  }

  /** Whether its program is run instruction by instruction (a breakpoint, a step, its call stack). */
  get active() { return this.track || this.breaks.size > 0 || !!this.mode; }

  /** Before the instruction at `pc`: where it stops ({ file, line }, {} where no line is known), or null. */
  check(pc) {
    if (this.skip) { this.skip = false; return null; }
    if (this.breaks.has(pc)) return this.stop(pc, this.breaks.get(pc));
    const m = this.mode;
    if (!m) return null;
    if (m.kind === 'pause') return this.stop(pc);
    if (m.kind === 'cursor') return pc === m.to ? this.stop(pc) : null;
    const at = this.lineOf.get(pc), depth = this.frames.length;
    if (!at || !m.ran) return null;
    if (m.kind === 'into' || (m.kind === 'over' && depth <= m.depth) || (m.kind === 'out' && depth < m.depth)) return this.stop(pc, at);
    return null;
  }

  // a stop at `pc`: its mode over
  stop(pc, where = null) { this.mode = null; return where ?? this.lineOf.get(pc) ?? {}; }

  /** After an instruction (its PC `pc0` and stack pointer `sp0` before, `pc` and `sp` after; `retAt()` the return
   *  address on top of the stack): a call kept, a return's frames left. */
  after(pc0, sp0, pc, sp, retAt) {
    if (this.mode) this.mode.ran = true;
    const grew = this.down ? sp0 - sp : sp - sp0;
    if (grew === this.retBytes && this.sizes.includes(retAt() - pc0)) { this.frames.push({ from: pc0, to: pc, sp: sp0 }); return; }
    const f = this.frames;
    while (f.length && (this.down ? sp >= f.at(-1).sp : sp <= f.at(-1).sp)) f.pop();
  }

  /** Run on after a stop: `mode` 'continue' (its breakpoint passed), 'into', 'over', 'out', 'cursor' (to the source's
   *  line `line`: its instruction, or the next one's); `step` true is
   *  'into' (#6565's Step). Its error ({ error }) when there is no such line. */
  resume({ mode = 'continue', step = false, line = null } = {}) {
    const kind = step ? 'into' : mode;
    this.halted = false;
    this.skip = true;
    if (kind === 'continue') { this.mode = null; return null; }
    if (kind === 'cursor') {
      const at = Object.keys(this.code).map(Number).sort((a, b) => a - b).find(l => l >= Number(line));
      if (at == null) { this.mode = null; return { error: `${this.file ?? 'its program'}: no instruction at line ${line} or after it` }; }
      this.mode = { kind, to: this.code[at] };
      return null;
    }
    if (!['into', 'over', 'out'].includes(kind)) throw new Error(`no step '${kind}'`);
    this.mode = { kind, depth: this.frames.length, ran: false };
    return null;
  }

  /** Stop before its next instruction (Pause, while it runs). */
  pause() { if (!this.halted) this.mode = { kind: 'pause' }; }

  // the routine whose code holds `pc` (the nearest label at or before it), or null
  routineOf(pc) { let r = null; for (const x of this.routines) { if (x.addr > pc) break; r = x; } return r?.name ?? null; }

  // the source line of an instruction (its own, else the last one before it)
  lineAt(pc) {
    if (this.lineOf.has(pc)) return this.lineOf.get(pc);
    let best = null;
    for (const [a, w] of this.lineOf) if (a <= pc && (!best || a > best[0])) best = [a, w];
    return best?.[1] ?? {};
  }

  /** Its call stack at `pc`, the innermost first: [{ routine, file, line, pc }] (each caller's at its call). */
  stack(pc) {
    const at = (p) => ({ routine: this.routineOf(p), ...this.lineAt(p), pc: p });
    return [at(pc), ...this.frames.slice().reverse().map(f => at(f.from))];
  }
}

/** A call stack as the console says it (`stack`: ProgramDebug's stack()): its frames, innermost first. */
export const stackText = (stack) => stack.map(f => `${f.routine ?? `0x${f.pc.toString(16)}`}${f.file ? ` (${f.file}:${f.line})` : ''}`).join(' ← ');

// a memory row's bytes
const ROW = 16;

/** The data memory a debugger shows (`byte(addr)` a byte of it; `labels` its data's, [{ name, addr, size }]; the stack:
 *  `sp`, its pointer, `down` its way, `start` and `end` the RAM's first and last bytes): [{ addr, bytes, labels }], the
 *  rows that hold a label's bytes and the stack's top (up to 64 bytes of it), in address order. */
export function memoryRows(byte, { labels = [], sp, down, start, end }) {
  const rows = new Set();
  const span = (a, b) => { for (let r = Math.floor(Math.max(a, start) / ROW) * ROW; r <= Math.min(b, end); r += ROW) rows.add(r); };
  for (const l of labels) span(l.addr, l.addr + Math.max(1, l.size) - 1);
  if (down) span(sp + 1, sp + 64); else span(sp - 64, sp - 1);
  return [...rows].sort((a, b) => a - b).map(addr => ({
    addr, bytes: Array.from({ length: ROW }, (_, i) => (addr + i >= start && addr + i <= end ? byte(addr + i) : null)),
    labels: labels.filter(l => l.addr >= addr && l.addr < addr + ROW).map(l => ({ name: l.name, at: l.addr - addr })),
  }));
}
