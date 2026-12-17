// Silinx - the Board Emulator on the compiled cycle simulator (#418, part 2 of #102): the design's
// word-level netlist (core/compiled-sim.js netlistOf) compiled with what the board shows counted cycle by
// cycle (core/emulate.js outputWatch), behind the part of the event-driven simulator's interface the
// Board Emulator used (web/js/emulator.js, removed with it, #8051): now (ps), run(until), force(sig, value), at(t, fn), reset(), log,
// finished; and outputs() / lcd() in place of the recorded waveforms, value(sig) for the Watch box.
//
// Time is the main clock's cycles times its period: run(until) runs the whole cycles up to `until`. A design
// with no main clock (a clock on a button, #347) counts cycles all the same, its flip-flops changing on the
// edges of the forced inputs.
//
// Isomorphic ES module (browser + Node), no DOM.
import * as V from './values.js';
import { compileNetlist, CompiledSim } from './compiled-sim.js';
import { boardWatch, BoardReader } from './emulate-board-watch.js';

export class CompiledBoard {
  /**
   * json, top: the netlist (netlistOf); design: the elaborated design (its top's ports and signals);
   * wiring: boardWiring's; clock: the main clock's port (null: none); period: its period (ps); board: its
   * resources (the VGA connector's widths, #420); model: compileNetlist's, already compiled (this.model), in place
   * of json and top. check: only compiled, to know what cannot be and its warnings, no code of the design run
   * (CompiledBoard.checked: the page's side, its policy with no 'unsafe-eval', #4741; the Board Emulator's worker
   * compiles and runs it, core/emulate-remote.js).
   */
  constructor({ json, top, design, wiring, clock = null, period = 20000, board = null, model = null, check = false }) {
    this.wiring = wiring;
    this.period = period;
    this.clock = clock;
    // (its LEDs, digits, LCD, VGA monitor and serial port watched: core/emulate-board-watch.js, a bench's FPGA's too, #8051)
    this.bw = boardWatch(json, top, wiring, board);
    this.watch = this.bw.watch;
    this.vgaPins = this.bw.vgaPins;
    this.widths = this.bw.widths;
    this.uartTx = this.bw.uartTx;
    model ??= compileNetlist(json, {
      top, clock: clock || false, watch: this.bw.spec,
      // (checked only: no activity profile, which runs the code it writes)
      ...(check ? { activity: false } : {}),
    });
    this.warnings = model.warnings;
    if (check) { Object.assign(this, { check, json, top }); return; }
    this.model = model;
    this.cs = new CompiledSim(model);
    this.board = new BoardReader(this.cs, this.bw, period, wiring);
    this.portOf = new Map(design.top.ports.filter((p) => p.dir === 'in').map((p) => [p.sig, p.name]));
    const pre = `${design.top.path || design.top.name}.`;
    this.netOf = (s) => (String(s.path || '').startsWith(pre) ? model.nets.get(s.path.slice(pre.length)) : model.nets.get(s.name)) || null;
    this.log = [];
    this.reset();
  }
  /** A design checked for the compiled engine, none of its code run (#4741): its warnings, colour widths, clock and period, and
   *  what the worker compiles it from (json, top); throws what cannot be compiled. */
  static checked(opts) { return new CompiledBoard({ ...opts, model: null, check: true }); }
  /** Back to the start (the inputs kept, as the FPGA after a new configuration). */
  reset() {
    this.cs.reset();
    this.cs.take();
    this.board.reset();
    this.now = 0;
    this.finished = false;
    this.queue = [];
  }
  /** An input port's value (a simulator value: its unknown bits as 0); the main clock is the compiled code's. */
  force(sig, val) {
    const name = this.portOf.get(sig);
    if (!name || name === this.clock) return;
    this.cs.set(name, val.v & ~(val.x || 0n));
  }
  /** fn at time t (ps), between two cycles: the rotary knob's quadrature steps. */
  at(t, fn) {
    this.queue.push({ t, fn });
    this.queue.sort((a, b) => a.t - b.t);
  }
  addClock() { /* the main clock is the compiled code's */ }
  /** Run the whole cycles up to `until` (ps). */
  run(until) {
    if (this.finished) return;
    const step = (t) => {
      const n = Math.floor((t - this.now) / this.period);
      if (n <= 0) return;
      try { this.cs.cycle(n); } catch (e) {
        this.finished = 'error';
        this.log.push({ kind: 'error', time: this.now, text: e.message });
        return;
      }
      this.now += n * this.period;
    };
    while (this.queue.length && this.queue[0].t <= until && !this.finished) {
      const { t, fn } = this.queue.shift();
      step(t);
      fn();
    }
    step(until);
  }
  /** What the board shows after the window [t0, t1] (boardOutputs), from what the cycles in it counted. */
  outputs(t0, t1, prev = null) { return this.board.outputs(t0, t1, prev); }
  /** The LCD's transfers since the last call (lcdFeed): true when there were some. */
  lcd(st) { return this.board.lcd(st); }
  /** The VGA monitor: { fb (the rgb bits' value of each pixel), widths, status: vgaStatus's } or null (no VGA connector). */
  vga() { return this.board.vga(); }
  /** The serial terminal's baud rate (9600 at first). */
  setBaud(baud) { this.board.setBaud(baud); }
  /** The bytes the design sent on the serial port's TX since the last call ([{ byte, error }]: UartDecoder's), [] without one. */
  serial() { return this.board.serial(); }
  /** A signal's value now (a simulator value), or null when the netlist has no net of its name. */
  value(sig) {
    const bits = this.netOf(sig);
    if (!bits || !sig.t || bits.length !== sig.t.w) return null;
    return V.fromInt(this.cs.bits(bits), sig.t.w, false);
  }
}
