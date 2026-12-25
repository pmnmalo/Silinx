// silinx-pic24/dspic - the dsPIC33EP512MU810's oscillator (#5506, DS70616G section 9): the PIC24's (osc.js: OSCCON's unlock
// sequences, the clock switch as FCKSM allows it, DOZE) with its own sources: the FRC at 7.37 MHz and OSCTUN's steps of 0.375 %, over
// FRCDIV or 16, the PLL of CLKDIV's PLLPRE and PLLPOST and PLLFBD's PLLDIV. OSCCON, CLKDIV, PLLFBD and OSCTUN are reset by a power-on only.
//
// Not modelled: the oscillators' start-up and the PLL's lock times (LOCK set at once), the Fail-Safe Clock Monitor and CF, two-speed
// start-up (IESO), ROI, CLKLOCK's hold on CLKDIV and PLLFBD, the auxiliary PLL (the USB's) and the reference clock output.

import { Oscillator } from '../osc.js';
import { FRC_HZ, LPRC_HZ, SOSC_HZ, SOURCES, pllHz } from './config.js';

const OSCCON = 0x0742, CLKDIV = 0x0744, PLLFBD = 0x0746, OSCTUN = 0x0748, DOZEN = 0x0800, DOZE = 0x7000;
const FRCDIV = [1, 2, 4, 8, 16, 32, 64, 256];
const MHZ = (hz) => +(hz / 1e6).toFixed(3);

export class DspOscillator extends Oscillator {
  setUp(mcu) {
    Object.assign(this, { at: { OSCCON, CLKDIV }, sources: SOURCES, freeBits: 0x03, maxFosc: 140e6 });
    const write = () => this.update();
    mcu.register(OSCCON, { reset: 0, mask: 0, write: (v, old, bytes, written) => this.writeOsccon(written, old, bytes) });
    mcu.register(CLKDIV, { reset: 0x3040, mask: 0xffdf, write: (v, old) => this.writeClkdiv(v, old) });
    mcu.register(PLLFBD, { reset: 0x0030, mask: 0x01ff, write });
    mcu.register(OSCTUN, { reset: 0, mask: 0x003f, write });
  }

  // the registers as they are, for a reset: it has put the SFRs back to their reset values by the time it says so
  note() { this.was = [OSCCON, CLKDIV, PLLFBD, OSCTUN].map((a) => [a, this.mcu.get(a)]); }

  reset(cause) {
    if (cause === 'power-on' || !this.was) { super.reset(); return; }
    this.unlock = { hi: 0, lo: 0 };
    for (const [a, v] of this.was) this.mcu.set(a, a === OSCCON ? v & ~1 : v);
    this.update();
  }

  writeOsccon(v, old, mask) { super.writeOsccon(v, old, mask); this.note(); }

  // DOZE unchanged while DOZEN is set, DOZEN not set while DOZE is 0 (register 9-2's notes)
  writeClkdiv(v, old) {
    if (old & DOZEN) v = (v & ~DOZE) | (old & DOZE);
    if (!(v & DOZE)) v &= ~DOZEN;
    this.mcu.set(CLKDIV, v);
    this.update();
  }

  // Timer1's (and the clock's) secondary oscillator on: LPOSCEN, or the clock's source
  get soscOn() { return (this.mcu.get(OSCCON) & 2) !== 0 || this.source === 'SOSC'; }

  hz(name) {
    const clkdiv = this.mcu.get(CLKDIV), tun = (this.mcu.get(OSCTUN) << 26) >> 26, frc = FRC_HZ * (1 + tun * 0.00375);
    const frcDiv = frc / FRCDIV[(clkdiv >> 8) & 7], primary = (this.words.FOSC & 3) === 3 ? null : this.mcu.primaryHz ?? 8e6;
    switch (name) {
      case 'FRC': return frc;
      case 'FRCPLL': return this.pll(frcDiv);
      case 'PRI': return primary;
      case 'PRIPLL': return this.pll(primary);
      case 'SOSC': return SOSC_HZ;
      case 'LPRC': return LPRC_HZ;
      case 'FRCDIV16': return frc / 16;
      default: return frcDiv;
    }
  }

  // the PLL's output, said when its input's or its VCO's frequency is out of the data sheet's range (figure 9-2)
  pll(input) {
    if (input == null) return null;
    const { ref, vco, out } = pllHz(input, this.mcu.get(CLKDIV), this.mcu.get(PLLFBD)), say = (text) => this.mcu.cpu.say('warning', text, text);
    if (((this.mcu.get(CLKDIV) >> 6) & 3) === 2) say('CLKDIV\'s PLLPOST is 10, a reserved value');
    if (ref < 0.8e6 || ref > 8e6) say(`the PLL\'s input after PLLPRE is ${MHZ(ref)} MHz: the data sheet's range is 0.8 to 8 MHz`);
    if (vco < 120e6 || vco > 340e6) say(`the PLL\'s VCO is at ${MHZ(vco)} MHz: the data sheet's range is 120 to 340 MHz`);
    return out;
  }

  update() { super.update(); this.note(); }

  // no direct switch between the two PLL sources (register 9-1's note 2): said, and not done
  switchClock() {
    const o = this.mcu.get(OSCCON), nosc = (o >> 8) & 7;
    if (this.canSwitch && this.isPll(nosc) && this.isPll(this.cosc) && nosc !== this.cosc) {
      this.mcu.cpu.say('warning', 'OSWEN: no direct switch between FRCPLL and PRIPLL, through the FRC first: the clock unchanged', 'pll-to-pll');
      this.mcu.set(OSCCON, o & ~1);
      return;
    }
    super.switchClock();
  }
}
