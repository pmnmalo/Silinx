// silinx-pic24 - the PIC16F62XA's two comparators and their voltage reference (#10068, DS40044G sections 10 and 11), and the
// PIC16F88's, the same (DS30487D sections 13 and 14: CVRCON, CMIF in PIR2, RA4 no open drain): the
// eight modes (figure 10-1) that CMCON chooses, their outputs' inversion, in CMCON, and on RA3 and RA4 (an open drain) in the
// mode that has them; CMIF at a change since CMCON was last read; VRCON's 16 steps of its two ranges, on a comparator's input
// or on RA2 (VROE).
//
// Where the data sheet is silent or does not agree with itself: an input equal to the other is not above it; the outputs are
// on the pins in mode 110 alone, as figures 5-3, 5-4 and 10-1 have them (section 10.5 names 001 too; the
// PIC16F88's figure 5-4 has C2OUT on RA4 in 011 and 101 too, its figure 13-1 in 110 alone).
//
// Not modelled: the response time (300 ns, up to 10 us after a change of mode or of reference), the inputs' offset and
// common-mode range; the reference's voltage on RA2 for who is outside (said when a program puts it there).

const CIS = 0x08, C1INV = 0x10, C2INV = 0x20, C1OUT = 0x40, C2OUT = 0x80;
const VREN = 0x80, VROE = 0x40, VRR = 0x20;
// by CM2:CM0, each comparator's [VIN+, VIN-] (null: off, its output 0); a pair is CIS's 0 and 1
const MODES = [
  [null, null],
  [['RA2', ['RA0', 'RA3']], ['RA2', 'RA1']],
  [['VREF', ['RA0', 'RA3']], ['VREF', ['RA1', 'RA2']]],
  [['RA2', 'RA0'], ['RA2', 'RA1']],
  [['RA3', 'RA0'], ['RA2', 'RA1']],
  [null, ['RA2', 'RA1']],
  [['RA2', 'RA0'], ['RA2', 'RA1']],
  [null, null],
];
const WITH_OUTPUTS = 6, OUTPUTS = ['RA3', 'RA4'];

export class Comparators {
  constructor(mcu) {
    this.mcu = mcu;
    const { flag, reference, output } = mcu.device.comparators;
    Object.assign(this, { flag, vrcon: reference });   // (CMIF's register and bit, the reference's register)
    this.last = 0;   // C2OUT and C1OUT as CMCON was last read (or written)
    mcu.register('CMCON', { read: () => { this.last = this.outputs; return undefined; }, written: () => this.control() });
    mcu.register(reference, { written: (v) => {
      if ((v & (VREN | VROE)) === (VREN | VROE)) mcu.cpu.say('warning', `the voltage reference on RA2 (${reference}'s ${output}) is not shown outside the device: RA2 has no output`, 'vref-pin');
      this.compare();
    } });
  }

  get mode() { return this.mcu.get('CMCON') & 7; }
  get outputs() { return this.mcu.get('CMCON') & (C1OUT | C2OUT); }

  /** The reference's voltage (0 with it off). */
  get reference() {
    const v = this.mcu.get(this.vrcon), step = v & 15;
    return v & VREN ? (v & VRR ? step / 24 : 1 / 4 + step / 32) * this.mcu.vdd : 0;
  }

  voltage(input) {
    if (input === 'VREF') return this.reference;
    // (RA2 with the reference on it: an input's own source aside)
    if (input === 'RA2' && this.mcu.ports.driven.get('RA2') == null && (this.mcu.get(this.vrcon) & (VREN | VROE)) === (VREN | VROE)) return this.reference;
    return this.mcu.ports.voltage(input);
  }

  // CMCON written: a write ends the mismatch as a read does (section 10.6)
  control() {
    const { ports } = this.mcu, on = this.mode === WITH_OUTPUTS;
    this.last = this.outputs;
    this.comparing = true;
    for (const pin of OUTPUTS) if (!on && ports.latches.has(pin)) ports.latch(pin, undefined);
    this.comparing = false;
    ports.update();
  }

  /** The outputs as the inputs are now. */
  compare() {
    if (this.comparing) return;
    const { cpu, ports, regs } = this.mcu, c = this.mcu.get('CMCON'), cis = c & CIS ? 1 : 0;
    const out = MODES[c & 7].map((inputs, i) => {
      if (!inputs) return 0;
      const [plus, minus] = inputs, above = this.voltage(plus) > this.voltage(Array.isArray(minus) ? minus[cis] : minus);
      return above !== ((c & [C1INV, C2INV][i]) !== 0) ? 1 : 0;
    });
    cpu.mem[regs.CMCON] = (c & ~(C1OUT | C2OUT)) | (out[0] ? C1OUT : 0) | (out[1] ? C2OUT : 0);
    this.changed();
    if ((c & 7) !== WITH_OUTPUTS) return;
    this.comparing = true;   // (a latch changes its pin, which would compare again: neither is an input in this mode)
    OUTPUTS.forEach((pin, i) => { if (ports.latches.get(pin) !== out[i]) ports.latch(pin, out[i]); });
    this.comparing = false;
  }

  /** CMIF, set again as long as the outputs are not those last read. */
  changed() { if (this.outputs !== this.last) this.mcu.cpu.setFlag(this.mcu.regs[this.flag[0]], this.flag[1]); }

  reset() { this.last = 0; }
}
