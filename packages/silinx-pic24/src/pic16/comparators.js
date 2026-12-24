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
// The PIC12F629's and PIC12F675's one comparator (DS41190G section 6): the eight modes of figure 6-2, its output on GP2 in three
// of them, its reference on no pin, CMIF in PIR1; the PIC16F630's and PIC16F676's the same on RA0 to RA2 (DS40039F section 6).
//
// The PIC16F684's two (DS41202F section 8), on RA0, RA1, RC0 and RC1, by CMCON0: the modes of its figure 8-5, C1OUT on RA2 and C2OUT on RC4 in
// one of them, a flag each; one that is off reads as its inversion bit. C2's output gates Timer1 by CMCON1's T1GSS (timers.js).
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
// each kind's modes, those with the outputs on their pins, those pins, and (by mode) the inputs that are analog, a bit each from
// RA0 or GP0. The PIC12F629's and PIC12F675's one comparator (DS41190G figure 6-2) has C1's bits: CINV is C1INV's, COUT C1OUT's
const TWO = { modes: MODES, withOutputs: [6], outputs: ['RA3', 'RA4'], analog: [0xf, 0xf, 0xf, 0x7, 0xf, 0x6, 0x7, 0] };
function one(plus, minus, output) {
  const pair = [plus, minus], own = ['VREF', minus], either = ['VREF', [minus, plus]];
  return { modes: [null, pair, pair, own, own, either, either, null].map((m) => [m]), withOutputs: [1, 3, 5], outputs: [output], analog: [3, 3, 3, 2, 2, 3, 3, 0] };
}
const ON_GPIO = one('GP0', 'GP1', 'GP2'), ON_PORTA = one('RA0', 'RA1', 'RA2');
const F684 = {
  modes: [[null, null], [['RC0', ['RA1', 'RA0']], ['RC0', 'RC1']], [['VREF', ['RA1', 'RA0']], ['VREF', ['RC1', 'RC0']]], [['RC0', 'RA1'], ['RC0', 'RC1']],
    [['RA0', 'RA1'], ['RC0', 'RC1']], [null, ['RC0', 'RC1']], [['RC0', 'RA1'], ['RC0', 'RC1']], [null, null]],
  withOutputs: [6], outputs: ['RA2', 'RC4'], analog: [0x33, 0x33, 0x33, 0x32, 0x33, 0x30, 0x32, 0], offInverts: true,
};
const controlOf = ({ comparators }) => comparators?.control ?? 'CMCON';
const kindOf = ({ comparators, ports }) => (comparators?.control ? F684 : !comparators?.single ? TWO : ports.GPIO ? ON_GPIO : ON_PORTA);

/** The analog inputs of the comparators' mode, as CMCON has it now: a bit each, from the first of the analog pins. */
export const analogInputs = (mcu) => kindOf(mcu.device).analog[mcu.get(controlOf(mcu.device)) & 7];

export class Comparators {
  constructor(mcu) {
    this.mcu = mcu;
    const { flag, reference, output } = mcu.device.comparators;
    Object.assign(this, { flag, con: controlOf(mcu.device), vrcon: reference, kind: kindOf(mcu.device), pin: output ? VROE : 0 });   // (CMIF's register and bit, the reference's register)
    this.last = 0;   // C2OUT and C1OUT as CMCON was last read (or written)
    mcu.register(this.con, { read: () => { this.last = this.outputs; return undefined; }, written: () => this.control() });
    mcu.register(reference, { written: (v) => {
      if (this.pin && (v & (VREN | VROE)) === (VREN | VROE)) mcu.cpu.say('warning', `the voltage reference on RA2 (${reference}'s ${output}) is not shown outside the device: RA2 has no output`, 'vref-pin');
      this.compare();
    } });
  }

  get mode() { return this.mcu.get(this.con) & 7; }
  get outputs() { return this.mcu.get(this.con) & (C1OUT | C2OUT); }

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
    const { ports } = this.mcu, on = this.kind.withOutputs.includes(this.mode);
    this.last = this.outputs;
    this.comparing = true;
    for (const pin of this.kind.outputs) if (!on && ports.latches.has(pin)) ports.latch(pin, undefined);
    this.comparing = false;
    ports.update();
  }

  /** The outputs as the inputs are now. */
  compare() {
    if (this.comparing) return;
    const { cpu, ports, regs } = this.mcu, c = this.mcu.get(this.con), cis = c & CIS ? 1 : 0;
    const out = this.kind.modes[c & 7].map((inputs, i) => {
      if (!inputs) return this.kind.offInverts && c & [C1INV, C2INV][i] ? 1 : 0;
      const [plus, minus] = inputs, above = this.voltage(plus) > this.voltage(Array.isArray(minus) ? minus[cis] : minus);
      return above !== ((c & [C1INV, C2INV][i]) !== 0) ? 1 : 0;
    });
    cpu.mem[regs[this.con]] = (c & ~(C1OUT | C2OUT)) | (out[0] ? C1OUT : 0) | (out[1] ? C2OUT : 0);
    if ((this.outputs ^ c) & C2OUT) this.mcu.timer1.gated();
    this.changed();
    if (!this.kind.withOutputs.includes(c & 7)) return;
    this.comparing = true;   // (a latch changes its pin, which would compare again: neither is an input in this mode)
    this.kind.outputs.forEach((pin, i) => { if (ports.latches.get(pin) !== out[i]) ports.latch(pin, out[i]); });
    this.comparing = false;
  }

  /** CMIF, or C1IF and C2IF, set again as long as the outputs are not those last read. */
  changed() {
    const { cpu, regs } = this.mcu, [reg, first, second = first] = this.flag, others = this.outputs ^ this.last;
    if (others & C1OUT) cpu.setFlag(regs[reg], first);
    if (others & C2OUT) cpu.setFlag(regs[reg], second);
  }

  reset() { this.last = 0; }
}
