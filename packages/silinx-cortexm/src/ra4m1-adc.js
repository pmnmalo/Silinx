// silinx-cortexm - the RA4M1's 14-bit A/D converter (#10124), ADC140 in the manual, ADC0 in Renesas's header: a scan of the
// channels ADANSA0 and ADANSA1 select, once or for ever (ADCS 0 and 2), started by the program's ADST; 14 or 12 bits, to the
// right or to the left; the sum or the mean of 2, 3, 4 or 16 conversions; the self-diagnosis; the temperature sensor and the
// internal reference; a data register cleared as it is read (ACE); the scan's end its event.
// The manual's (R01UH0887) section 35, its times 35.3.6's (table 35.10), in ADCLK's states, ADCLK being PCLKC: 4 to start (6 with
// the self-diagnosis; the table's are the most it takes), each conversion ADSSTRn + 0.5 of sampling, then 37.5 or 31.5 (14 or 12
// bits; 9 more in the low-power mode), 3 and 1 or 2 PCLKB to end. The voltage is the one at the sampling's end, to the
// nearest step of the reference / 2^bits; no noise and no error. Not modelled, said once: the triggers with the group scan and
// the double trigger, the windows' comparison, the disconnection detection.
import { Block } from './ra4m1-periph.js';
import { AN, EVENTS } from './ra4m1-maps.js';

const ADST = 0x8000, ADHSC = 0x400, TRGE = 0x200, DBLE = 0x80;
const INTERNAL = { TSN: 1.05, REF: 1.43 };   // (V: the temperature sensor's at 25 °C, the internal reference's as an input: the data sheet's 2.54, 2.50)
const VREF_INTERNAL = 1.45;                  // (as the high reference: 35.2.31)
const TIMES = [1, 2, 3, 4, 0, 16, 0, 0];     // (ADADC's ADC)
const CHANNELS = [...Array(15).keys(), ...Array.from({ length: 10 }, (_, k) => 16 + k)];
const AN_NAME = (n) => `AN${String(n).padStart(3, '0')}`;
const MHZ = (hz) => `${+(hz / 1e6).toFixed(3)} MHz`;

// (the registers of 16 bits a program writes, each with its bits; those of 8)
const WORDS = { 0: 0xe7df, 4: 0x7fff, 6: 0x3ff, 8: 0x7fff, 10: 0x3ff, 14: 0x8f26, 0x10: 0x3f3f, 0x12: 0x303, 0x14: 0x7fff, 0x16: 0x3ff, 0x80: 0x8003, 0x90: 0 };
const RESULTS = [0x18, 0x1a, 0x1c, 0x1e, 0x84, 0x86, ...CHANNELS.map((n) => 0x20 + 2 * n)];
const BYTES = { 0x0c: 0x87, 0x7a: 0x1f, 0x8a: 0x93 };
const SST = [0xdd, 0xde, 0xdf, ...Array.from({ length: 15 }, (_, k) => 0xe0 + k)];
// (what only the comparison uses: read as 0, a write nothing, ADCMPCR's said)
const WINDOWS = { 0x8c: 1, 0x92: 1, 0x93: 1, 0x94: 2, 0x96: 2, 0x98: 2, 0x9a: 2, 0x9c: 2, 0x9e: 2, 0xa0: 2, 0xa2: 2, 0xa4: 1, 0xa6: 1, 0xa8: 2, 0xaa: 2, 0xac: 1 };
const REGS = { ...WINDOWS, ...Object.fromEntries([...Object.keys(WORDS), ...RESULTS].map((o) => [o, 2])), ...Object.fromEntries([...Object.keys(BYTES), ...SST].map((o) => [o, 1])) };

export class Adc extends Block {
  /** avcc: AVCC0 and VREFH0, in volts. */
  constructor(soc, spec, avcc) {
    super(soc, spec, REGS, 0x200);
    this.avcc = avcc;
    this.reset();
  }

  reset() {
    this.r = Object.fromEntries(Object.keys(REGS).map((o) => [o, 0]));
    for (const o of SST) this.r[o] = 13;
    this.scan = null;    // { steps: [[its states, what it does at its end]…], i, left (states) }
    this.diag = 1;       // the self-diagnosis's next voltage: 1 0 V, 2 half the reference, 3 the reference
  }

  say(text, key) { this.soc.say(text, `${key}-${this.name}`); }

  get bits() { return (this.r[14] & 6) === 6 ? 14 : 12; }

  /** The reference's voltage. */
  reference() { return [this.avcc, this.avcc, VREF_INTERNAL, 0][this.r[0x8a] & 3]; }

  /** A voltage's code. */
  code(volts) {
    const full = 2 ** this.bits, ref = this.reference();
    return ref ? Math.max(0, Math.min(full - 1, Math.round((volts / ref) * full))) : 0;
  }

  /** A channel's voltage now: its circuit's, else its pin's level's. */
  volts(n) {
    const pin = AN[n];
    return pin ? this.soc.pin(pin).analog ?? (this.soc.pinLevel(pin) === 1 ? this.avcc : 0) : 0;
  }

  /** A scan's conversions: each { volts, sst (its sampling's register), times, sum (stored as a sum), to (its data register), discharge }. */
  selected() {
    const { r } = this, count = TIMES[r[12] & 7] || 1, mean = !!(r[12] & 0x80);
    const added = (on) => (on ? { times: count, sum: count > 1 && !mean } : { times: 1, sum: false });
    if (r[0x12] & 0x300) {
      const t = !!(r[0x12] & 0x100);
      return [{ volts: () => INTERNAL[t ? 'TSN' : 'REF'], sst: t ? 0xde : 0xdf, to: t ? 0x1a : 0x1c, discharge: 15, ...added(r[0x12] & (t ? 1 : 2)) }];
    }
    return CHANNELS.filter((n) => (r[n < 16 ? 4 : 6] >>> (n & 15)) & 1).map((n) => ({
      volts: () => this.volts(n), sst: n < 16 ? 0xe0 + n : 0xdd, to: 0x20 + 2 * n, discharge: 0, ...added((r[n < 16 ? 8 : 10] >>> (n & 15)) & 1) }));
  }

  /** A scan's steps. */
  steps(first) {
    const { r } = this, sam = (this.bits === 14 ? 37.5 : 31.5) + (r[0] & ADHSC ? 9 : 0), out = [], diag = !!(r[14] & 0x800);
    const { PCLKB, PCLKC } = this.soc.system.clocks, wait = first ? (diag ? 6 : 4) : diag ? 2 : 0;
    let held = 0;
    if (wait) out.push([wait, null]);
    if (diag) {
      out.push([r[0xe0] + 0.5, null], [sam, () => this.diagnosed()], [2, null]);
    }
    for (const c of this.selected()) {
      let sum = 0;
      for (let k = 1; k <= c.times; k++) {
        out.push([c.discharge + r[c.sst] + 0.5, () => { held = this.code(c.volts()); }]);
        out.push([sam, () => { sum += held; if (k === c.times) this.keep(c, sum); }]);
      }
    }
    if ((r[0] >>> 13 & 3) === 2) out.push([0, () => this.ended()]);
    else out.push([3 + (PCLKC > PCLKB ? 2 : 1) * (PCLKC / PCLKB), () => { r[0] &= ~ADST; this.ended(); }]);
    return out;
  }

  ended() { this.soc.icu.event(EVENTS.ADC0_SCAN_END); }

  /** A conversion's result in its data register: to the left when ADRFMT says so. */
  keep(c, sum) {
    const wide = c.sum ? (c.times === 16 ? 4 : 2) : 0;
    this.r[c.to] = (c.sum ? sum : Math.floor(sum / c.times)) << (this.r[14] & 0x8000 ? 16 - this.bits - wide : 0);
  }

  /** The self-diagnosis's: 0 V, half the reference or the reference, which one with it. */
  diagnosed() {
    const { r } = this, fixed = !!(r[14] & 0x400), v = fixed ? (r[14] >>> 8) & 3 : this.diag, left = !!(r[14] & 0x8000);
    this.diag = fixed ? v || 1 : (v % 3) + 1;
    const x = this.code(((v - 1) / 2) * this.reference());
    r[0x1e] = left ? (x << (16 - this.bits)) | v : (v << 14) | x;
  }

  /** What a scan starts with that the manual forbids or the part cannot do, said; whether it starts. */
  startable() {
    const { r } = this, { PCLKB, PCLKC } = this.soc.system.clocks, mode = (r[0] >>> 13) & 3, n = this.name;
    if (r[0x8a] & 0x80) { this.say(`${n} started while it is in standby (ADHVREFCNT's ADSLP is 1): it does not convert`, 'standby'); return false; }
    const list = this.selected();
    if (!list.length && !(r[14] & 0x800)) { this.say(`${n} started with no channel selected (ADANSA0, ADANSA1): nothing is converted`, 'none'); return false; }
    if (mode === 1) this.say(`${n}'s group scan (ADCSR's ADCS is 1) is not modelled: group A is scanned once, as the program starts it`, 'group');
    if (mode === 3) this.say(`${n}'s scan mode 3 (ADCSR's ADCS) is prohibited: it scans once`, 'mode');
    if (r[0] & DBLE) this.say(`${n}'s double trigger mode (ADCSR's DBLE) is not modelled: the channels of ADANSA0 and ADANSA1 are scanned`, 'double');
    if (r[0x12] & 0x300 && (r[4] || r[6] || (r[0x12] & 0x300) === 0x300 || mode)) this.say(`${n}'s temperature sensor or internal reference (ADEXICR) is converted alone, in a single scan: its other channels are not`, 'alone');
    if (r[14] & 6 && (r[14] & 6) !== 6) this.say(`${n}'s accuracy ${(r[14] >>> 1) & 3} (ADCER's ADPRC) is prohibited: it converts in 12 bits`, 'accuracy');
    const add = r[12] & 7, most = (r[0x8a] & 3) === 2 ? 2e6 : r[0] & ADHSC ? 24e6 : 64e6;
    if ((r[8] || r[10] || r[0x12] & 3) && (!TIMES[add] || (add === 5 && this.bits === 14) || (r[12] & 0x80 && add !== 1 && add !== 3))) {
      this.say(`${n}'s ADADC at 0x${r[12].toString(16).toUpperCase().padStart(2, '0')} is prohibited (a mean of 2 or 4 conversions; a sum of 16 in 12 bits only)`, `add-${r[12]}`);
    }
    if ((r[0x8a] & 3) === 3) this.say(`${n} started with no reference (ADHVREFCNT's HVSEL is 3): its results are 0`, 'reference');
    if ((r[0x8a] & 3) === 2 && r[0x12] & 0x300) this.say(`${n}'s temperature sensor or internal reference cannot be converted against the internal reference (ADHVREFCNT's HVSEL is 2)`, 'against');
    if (PCLKC > most * 1.0001 || PCLKC < 1e6) this.say(`${n}'s clock (PCLKC) at ${MHZ(PCLKC)}, out of its range, 1 to ${most / 1e6} MHz`, `clock-${PCLKC}-${most}`);
    if (![8, 4, 2, 1, 0.5, 0.25].includes(PCLKB / PCLKC)) this.say(`${n}'s PCLKB at ${MHZ(PCLKB)} and PCLKC at ${MHZ(PCLKC)}: their ratio is to be 8, 4, 2, 1, 1/2 or 1/4`, `ratio-${PCLKB / PCLKC}`);
    for (const c of list) {
      if (r[c.sst] < 5) this.say(`${n}'s sampling time of ${r[c.sst]} states (its register at offset 0x${c.sst.toString(16).toUpperCase()}): at least 5`, `sst-${c.sst}`);
      if (c.discharge && r[c.sst] / PCLKC < 5e-6) this.say(`${n}'s temperature sensor or internal reference sampled for ${+((r[c.sst] / PCLKC) * 1e6).toFixed(2)} µs: at least 5 µs (ADSSTRT, ADSSTRO)`, 'sst-internal');
    }
    return true;
  }

  start() {
    if (!this.startable()) { this.r[0] &= ~ADST; return; }
    if (!(this.r[0x12] & 0x300)) for (const n of CHANNELS) if ((this.r[n < 16 ? 4 : 6] >>> (n & 15)) & 1) this.channel(n);
    this.begin(true);
  }

  /** A channel converted whose pin is not on the package, or is not given to it. */
  channel(n) {
    if (!AN[n]) this.say(`${AN_NAME(n)} converted: the board's part has no pin for it, it reads 0`, `pin-${n}`);
    else if (!this.soc.io.analog(AN[n])) this.say(`${AN_NAME(n)} (${AN[n]}) converted while its pin is not an analog one (PmnPFS's ASEL is 0)`, `asel-${n}`);
  }

  begin(first) { const steps = this.steps(first); this.scan = { steps, i: 0, left: steps[0][0] }; }

  /** The core's cycles in a state of ADCLK. */
  get state() { const c = this.soc.system.clocks; return c.ICLK / c.PCLKC; }

  tick(cycles) {
    if (!this.scan || !this.clocked) return;
    let n = cycles / this.state;
    for (;;) {
      const s = this.scan;
      if (s.left > n + 1e-7) { s.left -= n; return; }
      n = Math.max(0, n - s.left);
      s.steps[s.i][1]?.();
      if (++s.i < s.steps.length) s.left = s.steps[s.i][0];
      else if (this.r[0] & ADST) this.begin(false);
      else { this.scan = null; return; }
    }
  }

  next() { return this.scan && this.clocked ? Math.max(1, Math.ceil(this.scan.left * this.state - 1e-6)) : Infinity; }

  read(off, peek) {
    const v = this.r[off];
    if (!peek && RESULTS.includes(off) && this.r[14] & 0x20) this.r[off] = 0;
    return v;
  }

  write(off, v) {
    const { r, name } = this;
    if (RESULTS.includes(off)) return;
    if (off in WINDOWS || off === 0x90) {
      if (off === 0x90 && v) this.say(`${name}'s comparison with its windows (ADCMPCR) is not modelled: no event and no flag of it comes`, 'windows');
      return;
    }
    const was = r[off];
    r[off] = v & (WORDS[off] ?? BYTES[off] ?? 0xff);
    if (off === 0x7a && r[off]) this.say(`${name}'s disconnection detection (ADDISCR) is not modelled: it converts as without it`, 'disconnection');
    if (this.scan && was !== r[off] && (off !== 0 || v & ADST)) {
      this.say(`${name}'s register at offset 0x${off.toString(16).toUpperCase()} changed during a scan: it is to be set while ADST is 0`, 'busy');
    }
    if (off !== 0) return;
    if ((was ^ v) & ADHSC && !(r[0x8a] & 0x80)) this.say(`${name}'s ADHSC changed while it is not in standby (ADHVREFCNT's ADSLP is 0)`, 'adhsc');
    if (v & TRGE) this.say(`${name}'s start by a trigger (ADCSR's TRGE) is not modelled: only the program's ADST starts it`, 'trigger');
    if (!(v & ADST)) this.scan = null;
    else if (!this.scan) this.start();
  }
}
