// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What a board shows, counted by the compiled engine (#418; one engine for every Try it, #8051): the board's LEDs and
// digits (core/emulate.js outputWatch), its LCD's transfers, its VGA monitor (core/vga.js) and its serial port's TX
// (core/uart.js), its WS2812's colour (core/ws2812.js, #8368), as compileNetlist's watch (core/compiled-sim.js) and as read from a CompiledSim after its cycles. The
// Board Emulator's compiled board (core/emulate-compiled.js) and a bench's FPGA node (core/bench-sim-compiled.js) read
// their boards so.
//
//   const w = boardWatch(json, top, wiring, board);    // w.spec: compileNetlist's watch (its `pins` added by a node)
//   const r = new BoardReader(cs, w, period);           // cs: the CompiledSim of a model compiled with w.spec
//   r.outputs(t0, t1, prev); r.lcd(st); r.vga(); r.serial(); r.ws2812();
//
// Isomorphic ES module (browser + Node), no DOM.
import { portBit } from './compiled-sim.js';
import { outputWatch, boardOutputsFromCounts, lcdFeedEdges } from './emulate.js';
import { vgaPins, vgaStatus } from './vga.js';
import { uartPins, UartDecoder } from './uart.js';
import { ws2812Pin, Ws2812Decoder } from './ws2812.js';

/** A board's watch (`wiring`: boardWiring's; `board`: its resources, the VGA connector's widths): { watch (outputWatch's),
 *  spec (compileNetlist's watch; null with no netlist, `json` null: a model compiled already, the Board Emulator's worker's),
 *  vgaPins, widths (its VGA connector's colours' widths: [red, green, blue], core/vga.js vgaPixels'), uartTx, ws2812 (its
 *  WS2812's data in, #8368) }. */
export function boardWatch(json, top, wiring, board = null) {
  const watch = outputWatch(wiring);
  const bit = (b) => (b ? portBit(json, top, b.port, b.pos) : '0');
  // the VGA monitor, when the constraints wire the board's VGA connector; the serial terminal, its serial port's TX (#2536)
  const vga = vgaPins(wiring, board);
  const uartTx = uartPins(wiring)?.tx || null, ws = ws2812Pin(wiring);
  return {
    watch, vgaPins: vga, widths: vga ? vga.widths : null, uartTx, ws2812: ws,
    spec: json && {
      levels: watch.levels.map((l) => ({ bit: bit(l.b), on: l.on })),
      pairs: watch.pairs.map(([a, b]) => [{ bit: bit(a.b), on: a.on }, { bit: bit(b.b), on: b.on }]),
      edges: watch.edges.map((e) => ({ bit: bit(e.b), capture: e.capture.map(bit) })),
      uart: uartTx && { tx: bit(uartTx) },
      ws2812: ws && { din: bit(ws) },
      vga: vga && { hs: bit(vga.hs), vs: bit(vga.vs), rgb: [...vga.red, ...vga.green, ...vga.blue].map(bit) },
    },
  };
}

/** What a board shows, read from the CompiledSim `cs` of a model compiled with `w`.spec (`w`: boardWatch's; `period`: the
 *  main clock's, ps). */
export class BoardReader {
  constructor(cs, w, period, wiring) {
    Object.assign(this, { cs, w, period, wiring });
    // (the netlist's bit of each LED, digit and segment watched: its level now, for a window with no cycle, #10301)
    this.bitOf = w.spec && new Map([...w.watch.levels.map((l, i) => [l.b, w.spec.levels[i].bit]),
      ...w.watch.pairs.flatMap((p, i) => p.map((x, j) => [x.b, w.spec.pairs[i][j].bit]))]);
    this.reset();
  }
  /** Back to the start (its serial decoder at its baud rate, its WS2812 dark, no edge kept). */
  reset() {
    this.decoder = this.w.uartTx ? new UartDecoder((this.baudBit ?? 1e12 / 9600) / this.period) : null;
    this.rgb = this.w.ws2812 && this.cs.ws2812 ? new Ws2812Decoder(this.period) : null;
    this.edges = [];
    this.at = this.cs.cycles ?? 0;   // (the cycles run when the last window was read)
  }
  /** Whether the constraints wire its LCD (its E watched). */
  get hasLcd() { return this.w.watch.edges.length > 0; }
  /** What the board shows after the window [t0, t1] (boardOutputs), from what the cycles in it counted; with no cycle in
   *  it (an empty one, a clock slowed to 1 Hz), from its bits' levels now (#10301: its LEDs were all dark). */
  outputs(t0, t1, prev = null) {
    const { counts, edges } = this.cs.take();
    for (let i = 1; i < edges.length; i += 2) this.edges.push(edges[i]);
    // (the cycles run in the window, its counts' whole, #8202; the simulator started again: all it ran)
    const now = this.cs.cycles ?? 0, n = now >= this.at ? now - this.at : now;
    this.at = now;
    return boardOutputsFromCounts(this.wiring, this.w.watch, counts, this.period, t0, t1, prev, n,
      n || !this.bitOf ? null : (b) => Number(this.cs.bits([this.bitOf.get(b)])));
  }
  /** The LCD's transfers since the last call (lcdFeed): true when there were some. */
  lcd(st) {
    const fed = lcdFeedEdges(st, this.w.watch, this.edges);
    this.edges = [];
    return fed;
  }
  /** The VGA monitor: { fb (the rgb bits' value of each pixel), widths (its colours', vgaPixels'), status: vgaStatus's } or
   *  null (no VGA connector). Its colours' widths, not a palette of every value (64 MB a frame at 8 bits a colour, #8499). */
  vga() {
    const v = this.cs.vga;
    return v ? { fb: v.fb, widths: this.w.widths, status: vgaStatus(v.state, this.period) } : null;
  }
  /** The serial terminal's baud rate (9600 at first). */
  setBaud(baud) {
    this.baudBit = 1e12 / baud;
    if (this.decoder) this.decoder.bit = this.baudBit / this.period;
  }
  /** The bytes the design sent on the serial port's TX since the last call ([{ byte, error }]: UartDecoder's), [] without one. */
  serial() {
    if (!this.decoder) return [];
    this.decoder.feed(this.cs.uart.take());
    this.decoder.flush(this.cs.cycles);
    return this.decoder.bytes();
  }
  /** Its WS2812 (#8368): { colour ([r, g, b], null: dark), errors (what its data had wrong since the last call) }, null
   *  without one. */
  ws2812() {
    if (!this.rgb) return null;
    this.rgb.feed(this.cs.ws2812.take());
    this.rgb.flush(this.cs.cycles);
    return { colour: this.rgb.colour(), errors: this.rgb.errors() };
  }
}
