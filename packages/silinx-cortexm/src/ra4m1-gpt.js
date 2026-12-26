// silinx-cortexm - the RA4M1's general PWM timers (#10124): GPT320 and GPT321 of 32 bits, GPT162 to GPT167 of 16, their
// channels 0 to 7, on PCLKD / 1 to / 1024: the saw waves up and down, the one-shot pulses, the three triangle waves, their
// buffers, the outputs GTIOCnA and GTIOCnB by GTIOR, the 0 % and 100 % duties, their eight events, several started, stopped
// and cleared at once. The manual's (R01UH0887) section 22.
// What a count does is done as the counter leaves its value: an overflow is GTPR's change to 0 (22.2.16), and a compare
// match on GTPR falls with it (table 22.5, note 2), so an output set at 0 and cleared by GTCCRA is high GTCCRA + 1 counts
// (no real board has confirmed it).
// A trough is that of a count down: none as a triangle starts from 0. Not modelled, each said once: the starts, stops, clears
// and counts by the pins or the event link, the input capture, the dead time, the output disable; the clock's delay to start.
import { Block } from './ra4m1-periph.js';
import { EVENTS } from './ra4m1-maps.js';

const REGS = Object.fromEntries([...Array.from({ length: 17 }, (_, k) => 4 * k), 0x48, 0x4c, 0x50, 0x54, 0x58, 0x5c, 0x60, 0x64, 0x68, 0x88, 0x8c].map((o) => [o, 4]));
const CCR = { 0x4c: 'a', 0x50: 'b', 0x54: 'c', 0x58: 'e', 0x5c: 'd', 0x60: 'f' };
const FLAG = { a: 0, b: 1, c: 2, d: 3, e: 4, f: 5, over: 6, under: 7 };
const EVENT = ['CAPTURE_COMPARE_A', 'CAPTURE_COMPARE_B', 'COMPARE_C', 'COMPARE_D', 'COMPARE_E', 'COMPARE_F', 'COUNTER_OVERFLOW', 'COUNTER_UNDERFLOW'];
const PRESCALE = [1, 4, 16, 64, 256, 1024];
const SAW = 0, SHOT = 1, TRI1 = 4, TRI2 = 5, TRI3 = 6;
const BY_SOFTWARE = 0x80000000;
const CH = [{ out: 'a', buf: 'c', second: 'd' }, { out: 'b', buf: 'e', second: 'f' }];

/** An output after table 22.5's two bits: kept, 0, 1, toggled. */
const act = (how, level) => (how === 0 ? level : how === 3 ? 1 - level : how - 1);

export class Gpt extends Block {
  constructor(soc, spec) {
    super(soc, spec, REGS, 0x100);
    this.index = spec.index;
    this.mask = spec.bits === 32 ? 0xffffffff : 0xffff;
    this.reset();
  }

  reset() {
    this.wp = 0;
    this.cst = false;
    this.mode = SAW;
    this.tpcs = 0;
    this.up = true;
    this.count = 0;
    this.phase = 0;
    this.pr = this.pbr = this.dvu = this.mask;
    this.ccr = { a: this.mask, b: this.mask, c: this.mask, d: this.mask, e: this.mask, f: this.mask };
    this.temp = [this.mask, this.mask];
    this.level = [0, 0];     // the outputs by the compare matches, a duty of 0 or 100 % hiding them
    this.duty = [0, 0];      // that in force: OADTY's and OBDTY's values
    this.st = 0;
    this.kept = { 0x10: 0, 0x14: 0, 0x18: 0, 0x1c: 0, 0x20: 0, 0x24: 0, 0x28: 0, 0x30: 1, 0x34: 0, 0x38: 0, 0x40: 0, 0x88: 0 };
  }

  get triangle() { return this.mode >= TRI1; }
  get counting() { return this.cst && this.clocked && !this.kept[0x1c] && !this.kept[0x20] && !(this.triangle && !this.pr); }

  /** The core's cycles in one count. */
  period() {
    const c = this.soc.system.clocks, by = PRESCALE[this.tpcs];
    return by ? (c.ICLK / c.PCLKD) * by : Infinity;
  }

  // the outputs

  /** GTIOR's half for a channel's pin. */
  io(ch) { return (this.kept[0x34] >>> (16 * ch)) & 0xffff; }
  /** What it gives GTIOCnA ('A') or GTIOCnB: 0, 1, or null, its output off or its register an input capture's. */
  output(signal) {
    const ch = signal === 'A' ? 0 : 1;
    return this.io(ch) & 0x100 && !this.kept[ch ? 0x28 : 0x24] ? this.shown(ch) : null;
  }

  shown(ch) { return this.cst && this.duty[ch] & 2 ? this.duty[ch] & 1 : this.level[ch]; }

  /** `fn` done, its pins told when their outputs changed. */
  changing(fn) {
    const a = this.output('A'), b = this.output('B');
    fn();
    if (a !== this.output('A') || b !== this.output('B')) this.soc.io.refreshOf(this.name);
  }

  // the counts

  flag(name) {
    this.st |= 1 << FLAG[name];
    this.soc.icu.event(EVENTS[`${this.name}_${EVENT[FLAG[name]]}`]);
  }

  /** The registers compared now: C to F only those that are no buffer (22.2.16). */
  compared() {
    if (this.mode === SHOT || this.mode === TRI3) return ['a', 'b'];
    const a = (this.kept[0x40] >>> 16) & 3, b = (this.kept[0x40] >>> 18) & 3;
    return ['a', 'b', ...(a ? [] : ['c']), ...(a > 1 ? [] : ['d']), ...(b ? [] : ['e']), ...(b > 1 ? [] : ['f'])];
  }

  /** The count's end the way it goes; past GTPR (22.9.3 forbids it), its last value. */
  end() { return !this.up ? 0 : this.count > this.pr ? this.mask : this.pr; }

  /** The counts to its next event, that one's own with them. */
  toEvent() {
    let n = Math.abs(this.end() - this.count);
    for (const r of this.compared()) { const d = this.up ? this.ccr[r] - this.count : this.count - this.ccr[r]; if (d >= 0 && d < n) n = d; }
    return n + 1;
  }

  /** The counter leaves its value: its matches, its end. */
  leave() {
    const matched = this.compared().filter((r) => this.ccr[r] === this.count), ends = this.count === this.end();
    const over = ends && this.up, last = ends && (!this.triangle || !this.up);   // (last: the cycle's end)
    for (const r of matched) this.flag(r);
    for (const ch of [0, 1]) {
      const match = matched.includes(CH[ch].out);
      // (both at once: the cycle's end alone in the saw-wave PWM mode, the match alone in the others: table 22.5, note 2)
      if (last && (this.mode === SAW || !match)) this.closes(ch);
      else {
        if (match) this.level[ch] = act(this.io(ch) & 3, this.level[ch]);
        if (last) this.duty[ch] = this.askedDuty(ch);
      }
      if (match && !ends && this.mode === SHOT && this.buffered) this.ccr[CH[ch].out] = this.temp[ch];
    }
    if (!ends) { this.count += this.up ? 1 : -1; return; }
    this.flag(over ? 'over' : 'under');
    if (this.triangle) {
      if (over) this.crest(); else this.transfer();
      this.up = !over;
      this.count = over ? this.count - 1 : 1;
    } else {
      this.transfer();
      this.up = !!(this.kept[0x30] & 1);
      this.count = this.up ? 0 : this.pr;
    }
  }

  askedDuty(ch) { return (this.kept[0x30] >>> (16 + 8 * ch)) & 3; }

  /** An output at its cycle's end: by GTIOR's bits 3 and 2, from what a duty just left showed or hid (table 22.6). */
  closes(ch) {
    const was = this.duty[ch], now = this.askedDuty(ch), hidden = (this.kept[0x30] >>> (19 + 8 * ch)) & 1;
    this.level[ch] = act((this.io(ch) >>> 2) & 3, was & 2 && !(now & 2) && !hidden ? was & 1 : this.level[ch]);
    this.duty[ch] = now;
  }

  // the buffers (22.3.2)

  get buffered() { return !(this.kept[0x40] & 1); }

  /** GTCCRA's and GTCCRB's at a cycle's end, GTPR's with them. */
  transfer() {
    if (this.buffered) this.compares();
    if ((this.kept[0x40] & 0x300002) === 0x100000) this.pr = this.pbr;
  }

  compares() {
    for (const ch of [0, 1]) {
      const { out, buf, second } = CH[ch], how = (this.kept[0x40] >>> (16 + 2 * ch)) & 3, fixed = this.mode === SHOT || this.mode === TRI3;
      if (fixed || how) this.ccr[out] = this.ccr[buf];
      if (fixed) this.temp[ch] = this.ccr[second];
      else if (how > 1) this.ccr[buf] = this.ccr[second];
    }
  }

  crest() {
    if (!this.buffered) return;
    if (this.mode === TRI2) this.compares();
    if (this.mode === TRI3) for (const ch of [0, 1]) this.ccr[CH[ch].out] = this.temp[ch];
  }

  // the time

  tick(cycles, t0) {
    const p = this.counting ? this.period() : Infinity;
    if (p === Infinity) return;
    const from = this.phase, { soc } = this, was = soc.eventTime;
    this.phase += cycles / p;   // (of a count, not cycles: the core's clock may change in it)
    let n = Math.floor(this.phase + 1e-9), done = 0;
    if (!n) return;
    this.phase = Math.max(0, this.phase - n);
    while (n > 0) {
      const k = this.toEvent(), quiet = Math.min(n, k - 1);   // (the counts before it change nothing: taken at once)
      this.count += this.up ? quiet : -quiet;
      if (n < k) break;
      n -= k;
      done += k;
      soc.eventTime = t0 + (done - from) * p * soc.psPerCycle;
      this.changing(() => this.leave());
    }
    soc.eventTime = was;
  }

  next() {
    const p = this.counting ? this.period() : Infinity;
    return p === Infinity ? Infinity : Math.max(1, Math.ceil((this.toEvent() - this.phase) * p - 1e-6));
  }

  /** GTCR.CST set or cleared. */
  run(on) {
    if (on === this.cst) return;
    const ports = [0, 1].map((ch) => this.shown(ch));
    this.cst = on;
    if (on) {
      this.phase = 0;
      if (this.triangle && !this.pr) this.soc.say(`${this.name}'s GTPR is 0 in a triangle wave: it does not count`, `pr-${this.name}`);
      if (this.kept[0x88] & 1 && this.mode !== SAW) this.soc.say(`${this.name}'s dead time (GTDTCR's TDE) is not modelled: GTCCRB is as written`, `dead-${this.name}`);
      if (this.count > this.pr) this.soc.say(`${this.name}'s GTCNT starts past its GTPR, which the manual forbids: it counts to its last value`, `past-${this.name}`);
    }
    for (const ch of [0, 1]) this.level[ch] = this.io(ch) & 0x80 ? ports[ch] : on ? (this.io(ch) >>> 4) & 1 : (this.io(ch) >>> 6) & 1;
  }

  /** The counter cleared: a saw's cycle ended there. */
  clear() {
    if (this.cst && !this.triangle) { for (const ch of [0, 1]) this.closes(ch); this.transfer(); }
    this.count = this.triangle || this.up ? 0 : this.pr;
  }

  // the registers

  read(off) {
    if (CCR[off]) return this.ccr[CCR[off]];
    switch (off) {
      case 0x00: return this.wp;
      case 0x04: return this.soc.gpts.reduce((v, g) => v | (g.cst ? 1 << g.index : 0), 0);
      case 0x08: return ~this.read(4) >>> 0;
      case 0x0c: return 0;
      case 0x2c: return (this.tpcs << 24) | (this.mode << 16) | (this.cst ? 1 : 0);
      case 0x3c: {
        const a = this.output('A'), b = this.output('B'), same = a != null && a === b;
        return this.st | (this.up ? 0x8000 : 0) | (same ? (a ? 1 << 29 : 1 << 30) : 0);
      }
      case 0x48: return this.count;
      case 0x64: return this.pr;
      case 0x68: return this.pbr;
      case 0x8c: return this.dvu;
      default: return this.kept[off] ?? 0;
    }
  }

  write(off, v) {
    if (off === 0) { if (((v >>> 8) & 0xff) === 0xa5) this.wp = v & 1; return; }
    if (off <= 0x0c) { this.together(off, v); return; }
    if (this.wp) { this.soc.say(`${this.name}'s register at offset 0x${off.toString(16).toUpperCase()} written while its GTWP protects it (WP is 1): the write is lost`, `wp-${this.name}`); return; }
    this.changing(() => this.set(off, v));
  }

  /** GTSTR, GTSTP, GTCLR: one register, its bit n channel n's, for those whose GTSSR, GTPSR or GTCSR lets the software. */
  together(off, v) {
    for (const g of this.soc.gpts) {
      if (!((v >>> g.index) & 1) || !g.clocked || !(g.kept[off + 0x0c] & BY_SOFTWARE)) continue;
      g.changing(() => (off === 0x0c ? g.clear() : g.run(off === 4)));
    }
  }

  set(off, v) {
    if (CCR[off]) { this.ccr[CCR[off]] = (v & this.mask) >>> 0; return; }
    switch (off) {
      case 0x10: case 0x14: case 0x18:
        this.kept[off] = (v & 0x80ffffff) >>> 0;
        if (v & 0xffffff) this.soc.say(`${this.name}'s sources in ${{ 0x10: 'GTSSR', 0x14: 'GTPSR', 0x18: 'GTCSR' }[off]} (a pin's edges, events) are not modelled: only the program starts, stops and clears it`, `source-${off}-${this.name}`);
        break;
      case 0x1c: case 0x20:
        this.kept[off] = v & 0xffffff;
        if (this.kept[off]) this.soc.say(`${this.name}'s count of a pin's edges or of events (GTUPSR, GTDNSR) is not modelled: it does not count`, `count-${this.name}`);
        break;
      case 0x24: case 0x28:
        this.kept[off] = v & 0xffffff;
        if (this.kept[off]) this.soc.say(`${this.name}'s input capture (GTICASR, GTICBSR) is not modelled: nothing is captured`, `capture-${this.name}`);
        break;
      case 0x2c: this.control(v); break;
      case 0x30: this.direction(v); break;
      case 0x34:
        this.kept[off] = (v & 0xe7dfe7df) >>> 0;
        if (!this.cst) for (const ch of [0, 1]) if (!(this.io(ch) & 0x80)) this.level[ch] = (this.io(ch) >>> 6) & 1;
        break;
      case 0x38:
        this.kept[off] = v & 0x63000000;
        if (v & 0x60000000) this.soc.say(`${this.name}'s output disable (GTINTAD's GRPABH and GRPABL) is not modelled: its outputs go on`, `disable-${this.name}`);
        break;
      case 0x3c: this.st &= v; break;   // (cleared by 0)
      case 0x40:
        this.kept[off] = v & 0x3f0003;
        if (v & (1 << 22) && !this.cst) this.compares();   // (CCRSWT)
        break;
      case 0x48:
        if (this.cst) this.soc.say(`${this.name}'s GTCNT written while it counts: the write is lost`, `cnt-${this.name}`);
        else this.count = (v & this.mask) >>> 0;
        break;
      case 0x64: this.pr = (v & this.mask) >>> 0; break;
      case 0x68: this.pbr = (v & this.mask) >>> 0; break;
      case 0x88: this.kept[off] = v & 1; break;
      case 0x8c: this.dvu = (v & this.mask) >>> 0; break;
    }
  }

  /** GTCR: the mode and the prescaler, set while it is stopped (22.2.12). */
  control(v) {
    const mode = (v >>> 16) & 7, tpcs = (v >>> 24) & 7;
    if (mode !== this.mode || tpcs !== this.tpcs) {
      if (this.cst && v & 1) this.soc.say(`${this.name}'s mode or prescaler (GTCR's MD, TPCS) changed while it counts: they are to be set while it is stopped`, `cr-${this.name}`);
      if ([2, 3, 7].includes(mode)) this.soc.say(`${this.name}'s mode ${mode} (GTCR's MD) is prohibited: it counts as a saw wave`, `md-${this.name}`);
      if (tpcs > 5) this.soc.say(`${this.name}'s prescaler ${tpcs} (GTCR's TPCS) is prohibited: it does not count`, `tpcs-${this.name}`);
    }
    this.mode = [2, 3, 7].includes(mode) ? SAW : mode;
    this.tpcs = tpcs;
    this.run(!!(v & 1));
  }

  /** GTUDDTYC: taken at the cycle's end, or, while it is stopped, at once with UDF, OADTYF, OBDTYF (22.2.13). */
  direction(v) {
    this.kept[0x30] = v & 0x0f0f0003;
    if (this.cst) return;
    if (v & 2) this.up = !!(v & 1);
    for (const ch of [0, 1]) if ((v >>> (18 + 8 * ch)) & 1) this.duty[ch] = this.askedDuty(ch);
  }
}
