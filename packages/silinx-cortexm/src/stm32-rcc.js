// silinx-cortexm - the STM32's clocks (#6647, phase 3): the RCC and the flash interface's ACR. RM0008 (the F1: 7.3)
// and RM0368 (the F4: 6.3), RM0383 and RM0390 (the STM32F411, the STM32F446) give their registers:
//   - CR: HSION and HSIRDY, HSEON (with HSEBYP) and HSERDY, PLLON and PLLRDY (ready as soon as on: the oscillators'
//     start-up time not modelled; an HSE the board has no crystal for, the Nucleo's without HSEBYP, never ready);
//   - CFGR: SW and SWS (a switch to a source that is not ready is ignored), the AHB, APB1 and APB2 prescalers, the F1's
//     ADC prescaler and PLL (its source, HSE / 2, its multiplier); the F4's PLLCFGR (M, N, P, its source);
//   - the reset and enable registers: a peripheral's clock off, its registers read 0 and ignore writes (stm32-periph.js);
//     its reset bit resets it;
//   - CSR's reset flags (the power-on's at the start; a system reset's added, #10223), BDCR kept through a system reset;
//   - FLASH->ACR's LATENCY, checked against HCLK (too few wait states said once: the part would fetch wrong
//     instructions); PWR->CR's voltage scale, checked against HCLK on the STM32F411 and the STM32F446 (3.4.1), with the
//     F446's over-drive.
// The clocks: SYSCLK, HCLK (the core's: cpu.cycles count it), PCLK1, PCLK2, the timers' (× 2 when their APB's prescaler
// divides), the F1's ADC clock. A clock out of the part's range is said.
import { Peripheral } from './stm32-periph.js';
import { FlashInterface } from './stm32-flash.js';

const AHB_DIV = [1, 1, 1, 1, 1, 1, 1, 1, 2, 4, 8, 16, 64, 128, 256, 512];
const APB_DIV = [1, 1, 1, 1, 2, 4, 8, 16];
const MHZ = (hz) => `${+(hz / 1e6).toFixed(3)} MHz`;

const F1 = {
  hsi: 8e6, max: { sysclk: 72e6, pclk1: 36e6, pclk2: 72e6 }, latency: [24e6, 48e6, 72e6],
  regs: { CR: 0x00, CFGR: 0x04, CIR: 0x08, APB2RSTR: 0x0c, APB1RSTR: 0x10, AHBENR: 0x14, APB2ENR: 0x18, APB1ENR: 0x1c, BDCR: 0x20, CSR: 0x24 },
  reset: { CR: 0x83, AHBENR: 0x14, CSR: 0x0c000000 },
  rst: { APB2RSTR: 'APB2ENR', APB1RSTR: 'APB1ENR' },
  acrReset: 0x30,
};
const F4 = {
  hsi: 16e6, max: { sysclk: 84e6, pclk1: 42e6, pclk2: 84e6 }, latency: [30e6, 60e6, 84e6], vco: [192e6, 432e6], manual: 'RM0368', vosReset: 0x8000,
  regs: { CR: 0x00, PLLCFGR: 0x04, CFGR: 0x08, CIR: 0x0c, AHB1RSTR: 0x10, AHB2RSTR: 0x14, APB1RSTR: 0x20, APB2RSTR: 0x24,
    AHB1ENR: 0x30, AHB2ENR: 0x34, APB1ENR: 0x40, APB2ENR: 0x44, AHB1LPENR: 0x50, AHB2LPENR: 0x54, APB1LPENR: 0x60, APB2LPENR: 0x64,
    BDCR: 0x70, CSR: 0x74, SSCGR: 0x80, PLLI2SCFGR: 0x84, DCKCFGR: 0x8c },
  reset: { CR: 0x83, PLLCFGR: 0x24003010, AHB1LPENR: 0x0061900f, APB1LPENR: 0x10e2c80f, APB2LPENR: 0x00077930, CSR: 0x0e000000, PLLI2SCFGR: 0x24003000 },
  rst: { AHB1RSTR: 'AHB1ENR', APB1RSTR: 'APB1ENR', APB2RSTR: 'APB2ENR' },
  acrReset: 0,
};
// (the STM32F411's: RM0383 6.2, 6.3.2 and its table 5, at 2.7 V to 3.6 V; its registers the F401's, their reset values too)
const F411 = { ...F4, max: { sysclk: 100e6, pclk1: 50e6, pclk2: 100e6 }, latency: [30e6, 64e6, 90e6, 100e6], vco: [100e6, 432e6], manual: 'RM0383', scale: [[64e6, 84e6, 100e6]] };
// (the STM32F446's: RM0390 6.2, 6.3 and its table 5, at 2.7 V to 3.6 V; its other registers; the system clock from the PLL's R
// output too; past 168 MHz the over-drive, 3.4.1; the PLLI2S and the PLLSAI, their outputs, not modelled)
const F446 = {
  ...F4, max: { sysclk: 180e6, pclk1: 45e6, pclk2: 90e6 }, latency: [30e6, 60e6, 90e6, 120e6, 150e6, 180e6], vco: [100e6, 432e6], manual: 'RM0390',
  vosReset: 0xc000, overDrive: true, scale: [[120e6, 144e6, 168e6], [120e6, 168e6, 180e6]], pllR: true,
  regs: { ...F4.regs, AHB3RSTR: 0x18, AHB3ENR: 0x38, AHB3LPENR: 0x58, PLLSAICFGR: 0x88, CKGATENR: 0x90, DCKCFGR2: 0x94 },
  reset: { ...F4.reset, AHB1LPENR: 0x606790ff, AHB2LPENR: 0x81, AHB3LPENR: 3, APB1LPENR: 0x3fffc9ff, APB2LPENR: 0x00c77f33, PLLI2SCFGR: 0x24003010, PLLSAICFGR: 0x04003010 },
};
const F4_PARTS = { stm32f411ce: F411, stm32f446re: F446 };

/** CSR's flags of a reset from the NRST pin (an internal reset is output on it, so sets it too) and by software. */
export const PINRSTF = 1 << 26, SFTRSTF = 1 << 28;
const FLAGS = 0xfe000000;

export class Rcc extends Peripheral {
  /** hse: the board's external clock { hz, bypassOnly } (bypassOnly: a clock from outside, no crystal: HSEBYP needed),
   *  or null. */
  constructor(soc, { hse = null } = {}) {
    super(soc, { name: 'RCC', base: soc.family === 'f1' ? 0x40021000 : 0x40023800, enable: null, irq: null });
    this.f = soc.family === 'f1' ? F1 : F4_PARTS[soc.partId] ?? F4;
    this.hse = hse;
    this.byOff = Object.fromEntries(Object.entries(this.f.regs).map(([n, o]) => [o, n]));
    this.reset();
    this.flash = new FlashInterface(soc, this);   // (its ACR is read here: stm32-flash.js)
  }

  reset() {
    this.r = Object.fromEntries(Object.keys(this.f.regs).map((n) => [n, this.f.reset[n] ?? 0]));
    this.acr = this.f.acrReset;
    this.flash?.reset();
    this.source = 'HSI';
    this.update();
  }

  /** A system reset: CSR's flags kept, with those of its cause (`flags`), and the Backup domain's BDCR. */
  systemReset(flags) {
    const { CSR, BDCR } = this.r;
    this.reset();
    this.r.CSR = ((CSR & FLAGS) | flags) >>> 0;
    this.r.BDCR = BDCR;
  }

  /** Whether a peripheral's enable bit is set. */
  enabled({ reg, bit }) { return ((this.r[reg] >>> bit) & 1) === 1; }

  /** An enable bit's name, as the header has it (IOPCEN, GPIOAEN, USART2EN…). */
  bitName({ reg, bit }) {
    const p = this.soc.map.peripherals.find((x) => x.enable?.reg === reg && x.enable.bit === bit);
    if (!p) return `bit ${bit}`;
    if (this.soc.family === 'f1' && p.kind === 'gpio') return `IOP${p.name.slice(4)}EN`;
    return `${p.name}EN`;
  }

  get hsiOn() { return (this.r.CR & 1) !== 0; }
  get hseOn() {
    if (!(this.r.CR & (1 << 16)) || !this.hse) return false;
    if (this.hse.bypassOnly && !(this.r.CR & (1 << 18))) {
      this.soc.say(`HSE turned on without HSEBYP: the board has no crystal (its 8 MHz comes from outside), so HSERDY never rises`, 'hse-bypass');
      return false;
    }
    return true;
  }
  get pllOn() { return (this.r.CR & (1 << 24)) !== 0; }

  /** The PLL's output (Hz), or 0 when its input is not running; `r`: its R output (the F446's), else its P. */
  pllHz(r = false) {
    if (this.soc.family === 'f1') {
      const cfgr = this.r.CFGR, mul = Math.min(16, ((cfgr >>> 18) & 15) + 2);
      const input = (cfgr & (1 << 16)) ? (this.hseOn ? this.hse.hz / ((cfgr & (1 << 17)) ? 2 : 1) : 0) : (this.hsiOn ? this.f.hsi / 2 : 0);
      return input * mul;
    }
    const p = this.r.PLLCFGR, m = p & 0x3f, n = (p >>> 6) & 0x1ff, div = r ? (p >>> 28) & 7 : 2 * (((p >>> 16) & 3) + 1);
    const input = (p & (1 << 22)) ? (this.hseOn ? this.hse.hz : 0) : (this.hsiOn ? this.f.hsi : 0);
    if (!m || !input || (r && div < 2)) return 0;
    const vco = (input / m) * n;
    if (input / m < 0.95e6 || input / m > 2.1e6) this.soc.say(`the PLL's input ${MHZ(input / m)} (its source / PLLM) is out of its range, 1 to 2 MHz`, `pll-in-${input / m}`);
    if (vco < this.f.vco[0] || vco > this.f.vco[1]) this.soc.say(`the PLL's VCO at ${MHZ(vco)} (× PLLN) is out of its range, ${this.f.vco[0] / 1e6} to 432 MHz`, `pll-vco-${vco}`);
    return vco / div;
  }

  ready(source) {
    if (source === 'HSI') return this.hsiOn;
    if (source === 'HSE') return this.hseOn;
    return this.pllOn && this.pllHz(source === 'PLL_R') > 0;
  }

  /** The clocks recomputed after a change, told to the part. */
  update() {
    const cfgr = this.r.CFGR;
    const want = ['HSI', 'HSE', 'PLL', this.f.pllR ? 'PLL_R' : 'HSI'][cfgr & 3];
    if (want !== this.source && this.ready(want)) this.source = want;
    const sysclk = this.source === 'HSI' ? this.f.hsi : this.source === 'HSE' ? this.hse.hz : this.pllHz(this.source === 'PLL_R');
    const f1 = this.soc.family === 'f1';
    const hclk = sysclk / AHB_DIV[(cfgr >>> 4) & 15];
    const p1 = APB_DIV[(cfgr >>> (f1 ? 8 : 10)) & 7], p2 = APB_DIV[(cfgr >>> (f1 ? 11 : 13)) & 7];
    const c = { sysclk, hclk, pclk1: hclk / p1, pclk2: hclk / p2, tim1: (hclk / p1) * (p1 > 1 ? 2 : 1), tim2: (hclk / p2) * (p2 > 1 ? 2 : 1) };
    if (f1) c.adc = c.pclk2 / (2 * (((cfgr >>> 14) & 3) + 1));
    const was = this.clocks;
    this.clocks = c;
    const max = this.f.max;
    for (const k of ['sysclk', 'pclk1', 'pclk2']) {
      if (max[k] && c[k] > max[k] * 1.0001) this.soc.say(`${k.toUpperCase()} at ${MHZ(c[k])}, past the ${this.soc.part.name}'s ${MHZ(max[k])}`, `max-${k}-${c[k]}`);
    }
    this.checkRegulator();
    this.checkLatency();
    if (was && (was.hclk !== c.hclk || was.pclk1 !== c.pclk1 || was.pclk2 !== c.pclk2)) this.soc.clocksChanged();
  }

  /** HCLK within what the regulator's voltage scale gives (PWR->CR's VOS; the F446's with its over-drive, CSR's ODSWRDY). */
  checkRegulator() {
    const { scale } = this.f, pwr = this.soc.byName?.get('PWR');
    if (!scale || !pwr) return;
    const vos = Math.max(1, (pwr.read(0) >>> 14) & 3), on = (pwr.read(4) >>> 17) & 1, { hclk } = this.clocks;
    if (hclk <= scale[on][vos - 1] * 1.0001) return;
    const what = vos === 3 && scale.length > 1 && !on ? 'without the over-drive (PWR->CR\'s ODEN, then ODSWEN)' : `with the regulator's scale ${4 - vos} (PWR->CR's VOS)${on ? ' and the over-drive' : ''}`;
    this.soc.say(`HCLK at ${MHZ(hclk)} ${what}: past the ${MHZ(scale[on][vos - 1])} it gives (${this.f.manual})`, `regulator-${vos}-${on}`);
  }

  checkLatency() {
    const needed = this.f.latency.findIndex((hz) => this.clocks.hclk <= hz * 1.0001);
    const latency = this.acr & 7;
    if (needed > latency) {
      this.soc.say(`HCLK at ${MHZ(this.clocks.hclk)} needs ${needed} flash wait state${needed > 1 ? 's' : ''} (FLASH->ACR's LATENCY), `
        + `it has ${latency}: the part would fetch wrong instructions`, `latency-${needed}-${latency}`);
    }
  }

  read(off) {
    const name = this.byOff[off];
    if (!name) return 0;
    let v = this.r[name];
    if (name === 'CR') {
      v &= ~((1 << 1) | (1 << 17) | (1 << 25));
      if (this.hsiOn) v |= 1 << 1;
      if (this.hseOn) v |= 1 << 17;
      if (this.ready('PLL')) v |= 1 << 25;
    }
    if (name === 'CFGR') v = (v & ~0xc) | (['HSI', 'HSE', 'PLL', 'PLL_R'].indexOf(this.source) << 2);
    return v >>> 0;
  }

  write(off, value) {
    const name = this.byOff[off];
    if (!name) return;
    const f1 = this.soc.family === 'f1';
    if (name === 'CR') {
      let v = value & (f1 ? 0x010d00f9 : this.f.regs.PLLSAICFGR ? 0x150d00f9 : 0x050d00f9);
      // (the clock in use is not turned off; the PLL's not while it is SYSCLK's)
      if (this.source === 'HSI') v |= 1;
      if (this.source === 'HSE') v |= 1 << 16;
      if (this.source.startsWith('PLL')) v |= 1 << 24;
      this.r.CR = v;
    } else if (name === 'CFGR') {
      const pllBits = f1 ? 0x3f0000 : 0;
      let v = value & (f1 ? 0x077ffff3 : 0xfffffcf3);
      if (this.pllOn && ((v ^ this.r.CFGR) & pllBits)) {
        this.soc.say('the PLL\'s settings (CFGR\'s PLLSRC, PLLXTPRE, PLLMUL) changed while it is on: kept as they were (RM0008: written only with the PLL off)', 'pll-cfgr');
        v = (v & ~pllBits) | (this.r.CFGR & pllBits);
      }
      this.r.CFGR = v;
    } else if (name === 'PLLCFGR') {
      if (this.pllOn) { this.soc.say(`PLLCFGR written while the PLL is on: kept as it was (${this.f.manual}: written only with the PLL off)`, 'pll-cfgr'); return; }
      this.r.PLLCFGR = value & (this.f.pllR ? 0x7f437fff : 0x0f437fff);
    } else if (this.f.rst[name]) {
      const set = value & ~this.r[name];
      this.r[name] = value;
      for (const p of this.soc.peripherals) if (p.enable?.reg === this.f.rst[name] && (set >>> p.enable.bit) & 1) p.reset();
    } else if (name === 'CSR') {
      this.r.CSR = (value & (1 << 24)) ? (value & 0xffff) : (this.r.CSR & 0xff000000) | (value & 0xffff);   // RMVF clears the flags
    } else this.r[name] = value >>> 0;
    this.update();
  }

  /** FLASH->ACR written. */
  writeAcr(value) {
    this.acr = value & (this.soc.family === 'f1' ? 0x1f : 0x1f0f);
    if (this.soc.family === 'f1') this.acr = (this.acr & ~0x20) | ((this.acr & 0x10) << 1);   // PRFTBS follows PRFTBE
    this.checkLatency();
  }
}
