// silinx-cortexm - the STM32's ADC1, its regular conversions (#6647, phase 3; RM0008 11, RM0368 11): SR (EOC, STRT),
// CR1 (EOCIE, SCAN; the F4's RES), CR2 (ADON, CONT, ALIGN; the F1's CAL and RSTCAL, a conversion started by ADON
// written 1 again or by SWSTART with EXTTRIG and EXTSEL 111; the F4's SWSTART), SMPR1 and SMPR2 (each channel's
// sampling time), SQR1-3 (the sequence: L + 1 channels), DR; the F4's common CCR (ADCPRE, TSVREFE). A conversion takes
// its channel's sampling time plus 12.5 ADC clocks (the F1's: PCLK2 / ADCPRE in RCC's CFGR) or the resolution's bits
// (the F4's: PCLK2 / ADCPRE in ADC_CCR); its value the channel's voltage against 3.3 V (an analog pin's, setAnalog;
// else its logic level's), the temperature sensor's at 25 °C, VREFINT's; EOC at the end of the sequence (the F4's after
// each conversion with EOCS), its interrupt with EOCIE; CONT starts the sequence again.
//
// Not modelled: the injected channels, the analog watchdog, the external triggers, the dual modes, DMA, the
// overrun (the F4's OVR).
import { Peripheral } from './stm32-periph.js';

const EOC = 2, STRT = 0x10, EOCS = 0x400;
const VDDA = 3.3;
const F1_SMP = [1.5, 7.5, 13.5, 28.5, 41.5, 55.5, 71.5, 239.5];
const F4_SMP = [3, 15, 28, 56, 84, 112, 144, 480];
// the internal channels' voltages: the temperature sensor at 25 °C, VREFINT
const INTERNAL = { f1: { 16: 1.43, 17: 1.2 }, f4: { 16: 0.76, 17: 1.21 } };

export class Adc extends Peripheral {
  constructor(soc, spec) {
    super(soc, spec);
    this.reset();
  }

  reset() {
    this.sr = 0; this.cr1 = 0; this.cr2 = 0; this.smpr = [0, 0]; this.sqr = [0, 0, 0]; this.dr = 0; this.htr = 0xfff; this.ltr = 0;
    this.ccr = 0;
    this.conv = null;        // { left (HCLK cycles), seq index }
    this.calibrating = 0;
    this.update();
  }

  /** The sequence's channels. */
  sequence() {
    const n = ((this.sqr[0] >>> 20) & 15) + 1, out = [];
    for (let i = 0; i < n; i++) out.push((this.sqr[2 - Math.floor(i / 6)] >>> (5 * (i % 6))) & 31);
    return (this.cr1 & 0x100) ? out : out.slice(0, 1);
  }

  /** The ADC's clock (Hz). */
  adcHz() {
    const c = this.soc.rcc.clocks;
    return this.soc.family === 'f1' ? c.adc : c.pclk2 / (2 * (((this.ccr >>> 16) & 3) + 1));
  }

  /** A channel's conversion time in HCLK cycles. */
  cycles(ch) {
    const smp = ch < 10 ? (this.smpr[1] >>> (3 * ch)) & 7 : (this.smpr[0] >>> (3 * (ch - 10))) & 7;
    const res = 12 - 2 * ((this.cr1 >>> 24) & 3);
    const adc = this.soc.family === 'f1' ? F1_SMP[smp] + 12.5 : F4_SMP[smp] + res;
    return adc * (this.soc.rcc.clocks.hclk / this.adcHz());
  }

  /** A channel's value now. */
  value(ch) {
    let v;
    if (ch < 16) {
      const pin = this.soc.map.adcPins[ch], p = this.soc.pins.get(pin);
      v = p?.analog ?? (p?.level === 1 ? VDDA : 0);
    } else v = INTERNAL[this.soc.family][ch] ?? 0;
    const bits = this.soc.family === 'f4' ? 12 - 2 * ((this.cr1 >>> 24) & 3) : 12;
    const x = Math.max(0, Math.min((1 << bits) - 1, Math.round((v / VDDA) * ((1 << bits) - 1))));
    return (this.cr2 & 0x800) ? (this.soc.family === 'f4' ? x << (16 - bits) : x << 4) & 0xffff : x;
  }

  start() {
    if (!(this.cr2 & 1)) { this.soc.say(`${this.name}: a conversion started with the ADC off (CR2's ADON)`, 'adc-off'); return; }
    if (this.conv) return;
    const max = this.soc.family === 'f1' ? 14e6 : 36e6;
    if (this.adcHz() > max * 1.0001) this.soc.say(`${this.name}'s clock at ${+(this.adcHz() / 1e6).toFixed(3)} MHz, past its ${max / 1e6} MHz (${this.soc.family === 'f1' ? 'RCC->CFGR\'s ADCPRE' : 'ADC->CCR\'s ADCPRE'})`, `adc-clock-${this.adcHz()}`);
    const seq = this.sequence();
    this.conv = { i: 0, seq, left: this.cycles(seq[0]) };
    this.sr |= STRT;
  }

  tick(cycles) {
    if (this.calibrating) { this.calibrating = Math.max(0, this.calibrating - cycles); if (!this.calibrating) this.cr2 &= ~0xc; }
    let left = cycles;
    while (this.conv && left > 0) {
      const step = Math.min(this.conv.left, left);
      left -= step;
      this.conv.left -= step;
      if (this.conv.left > 1e-9) break;
      const c = this.conv;
      this.dr = this.value(c.seq[c.i]);
      c.i++;
      if (c.i >= c.seq.length || (this.soc.family === 'f4' && (this.cr2 & EOCS))) this.sr |= EOC;
      if (c.i >= c.seq.length) {
        if (this.cr2 & 2) { c.i = 0; c.left = this.cycles(c.seq[0]); } else this.conv = null;
      } else c.left = this.cycles(c.seq[c.i]);
      this.update();
    }
  }

  next() {
    return Math.min(this.conv ? Math.max(1, Math.ceil(this.conv.left)) : Infinity, this.calibrating || Infinity);
  }

  update() { this.interrupt((this.sr & EOC) && (this.cr1 & 0x20)); }

  /** The STM32F446's ADC2 and ADC3, in the same block: not modelled, said once. */
  access(off, n, value) {
    const other = off >= 0x100 && off < 0x300 ? this.soc.map.adcsLeft[(off >>> 8) - 1] : null;
    if (!other) return super.access(off, n, value);
    this.soc.say(`${other} is not modelled yet: its registers read 0 and ignore writes (at 0x${(this.base + off).toString(16).toUpperCase()})`, `unmodelled-${other}`);
    return 0;
  }

  read(off, peek) {
    if (off >= 0x300) return off === 0x304 ? this.ccr : 0;
    switch (off) {
      case 0x00: return this.sr;
      case 0x04: return this.cr1;
      case 0x08: return this.cr2;
      case 0x0c: return this.smpr[0];
      case 0x10: return this.smpr[1];
      case 0x24: return this.htr;
      case 0x28: return this.ltr;
      case 0x2c: case 0x30: case 0x34: return this.sqr[(off - 0x2c) >> 2];
      case 0x4c:
        if (!peek) { this.sr &= ~EOC; this.update(); }
        return this.dr;
      default: return 0;
    }
  }

  write(off, value) {
    if (off >= 0x300) { if (off === 0x304) this.ccr = value & 0xc3e0f; return; }
    const f1 = this.soc.family === 'f1';
    switch (off) {
      case 0x00: this.sr &= value | ~0x3f; break;   // (written 0 to clear)
      case 0x04: this.cr1 = value >>> 0; break;
      case 0x08: {
        const was = this.cr2;
        this.cr2 = value & ~(f1 ? 0x400000 : 0x40400000);   // (the start bits are not kept)
        if (!(value & 1)) { this.conv = null; break; }
        if (f1 && (value & 0xc)) this.calibrating = 83 * (this.soc.rcc.clocks.hclk / this.adcHz());
        if (f1 && (was & 1) && ((was ^ value) & ~1) === 0) this.start();   // (ADON written 1 again, nothing else changed)
        if (f1 && (value & 0x400000) && (value & 0x100000) && ((value >>> 17) & 7) === 7) this.start();
        if (!f1 && (value & 0x40000000)) this.start();
        break;
      }
      case 0x0c: this.smpr[0] = value >>> 0; break;
      case 0x10: this.smpr[1] = value >>> 0; break;
      case 0x24: this.htr = value & 0xfff; break;
      case 0x28: this.ltr = value & 0xfff; break;
      case 0x2c: case 0x30: case 0x34: this.sqr[(off - 0x2c) >> 2] = value >>> 0; break;
      default: break;
    }
    this.update();
  }
}
