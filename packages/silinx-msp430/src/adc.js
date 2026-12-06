// silinx-msp430 - the analog-to-digital converters (#6648): the G2553's ADC10 (SLAU144 chapter 22: ADC10CTL0, ADC10CTL1,
// ADC10MEM, ADC10AE0) and the FR2433's ADC (SLAU445 chapter 21: ADCCTL0..2, ADCMCTL0, ADCMEM0, ADCIE, ADCIFG, ADCIV),
// 10 bits (the FR2433's 8 with ADCRES 0). A conversion started by ENC and SC (the software trigger), done after its
// sample time and 13 clocks (ADC10OSC or MODOSC, about 5 MHz, or ACLK, MCLK, SMCLK), its result
// round(1023 × Vin / Vref) in the memory register (right justified, or left with ADC10DF / ADCDF), its flag and
// interrupt; CONSEQ 2 (repeat the channel) converts again while ENC stays set and MSC is set. The inputs: a pin's
// voltage from outside (setInput), the temperature sensor (the data sheets' typical line, at temperature), the
// G2553's (VCC - VSS) / 2. The references: VCC (3.3 V, the LaunchPads') or the internal 1.5 V (the G2553's 2.5 V with
// REF2_5V).
//
//   cpu.adc.setInput('P1.4', 1.65)    cpu.adc.temperature = 25
//
// Not modelled: the sequence modes (CONSEQ 1 and 3, said once), the G2553's data transfer controller, the timers'
// triggers (SHS), the converter's error, the reference's settling, external references (VREF+ pins).

const G2553 = {
  name: 'ADC10', bits: 10, osc: 5e6,
  temp: { channel: 10, v0: 0.986, mvPerC: 3.55 },
  // ADC10CTL0: SREF 15:13, SHT 12:11, MSC 7, REF2_5V 6, REFON 5, ON 4, IE 3, IFG 2, ENC 1, SC 0; ADC10CTL1: INCH 15:12,
  // SHS 11:10, DF 9, DIV 7:5, SSEL 4:3, CONSEQ 2:1, BUSY 0
};
const FR2433 = { name: 'ADC', bits: 10, osc: 4.8e6, temp: { channel: 12, v0: 0.913, mvPerC: 3.35 } };
const VCC = 3.3;
const SHT = [4, 8, 16, 64];

export function attachAdc(cpu) {
  const x = cpu.device.x, d = x ? FR2433 : G2553;
  const s = { ctl0: 0, ctl1: 0, ctl2: 0x0010, mctl: 0, mem: 0, ie: 0, ifg: 0, event: null, inputs: new Map() }, listeners = [];
  const vector = Object.keys(cpu.device.interrupts).map(Number).find((v) => cpu.device.interrupts[v] === d.name);
  // the fields, by device
  const f = x ? {
    on: () => s.ctl0 & 0x10, enc: () => s.ctl0 & 0x02, msc: () => s.ctl0 & 0x80, sht: () => [4, 8, 16, 32, 64, 96, 128, 192, 256, 384, 512, 768, 1024, 1024, 1024, 1024][(s.ctl0 >> 8) & 0xf],
    inch: () => s.mctl & 0xf, conseq: () => (s.ctl1 >> 1) & 3, ssel: () => (s.ctl1 >> 3) & 3, div: () => ((s.ctl1 >> 5) & 7) + 1,
    df: () => s.ctl2 & 0x08, bits: () => (s.ctl2 & 0x10 ? 10 : 8), vref: () => (((s.mctl >> 4) & 7) === 1 ? 1.5 : VCC),
    setIfg: () => { s.ifg |= 1; },
  } : {
    on: () => s.ctl0 & 0x10, enc: () => s.ctl0 & 0x02, msc: () => s.ctl0 & 0x80, sht: () => SHT[(s.ctl0 >> 11) & 3],
    inch: () => s.ctl1 >> 12, conseq: () => (s.ctl1 >> 1) & 3, ssel: () => (s.ctl1 >> 3) & 3, div: () => ((s.ctl1 >> 5) & 7) + 1,
    df: () => s.ctl1 & 0x200, bits: () => 10, vref: () => ((s.ctl0 >> 13) === 1 ? (s.ctl0 & 0x40 ? 2.5 : 1.5) : VCC),
    setIfg: () => { s.ctl0 |= 0x04; },
  };
  const clockHz = () => (f.ssel() === 0 ? d.osc : cpu.clocks.freq(['ACLK', 'MCLK', 'SMCLK'][f.ssel() - 1])) / f.div();
  // the voltage on a channel: a pin's (A0..A7 on P1.0..P1.7), the temperature sensor's, the G2553's VCC / 2
  const volts = (ch) => {
    if (ch === d.temp.channel) return d.temp.v0 + (d.temp.mvPerC / 1000) * api.temperature;
    if (!x && ch === 11) return VCC / 2;
    return ch < 8 ? s.inputs.get(`P1.${ch}`) ?? 0 : 0;
  };
  const result = () => {
    const max = (1 << f.bits()) - 1;
    const v = Math.max(0, Math.min(max, Math.round((volts(f.inch()) / f.vref()) * (2 ** f.bits() - 1))));
    return f.df() ? v << (16 - f.bits()) : v;
  };
  const start = () => {
    if (!f.on() || !f.enc() || s.event) return;
    if (f.conseq() % 2) cpu.bus.say('adc conseq', `${d.name}'s sequence modes (CONSEQ ${f.conseq()}) are not modelled: one channel converted`);
    const hz = clockHz();
    if (!hz) return;
    s.event = cpu.addClockEvent(() => {
      s.event = null;
      s.mem = result();
      f.setIfg();
      if (f.conseq() === 2 && f.msc() && f.enc()) start();
    }, Math.max(1, Math.round(((f.sht() + 13) / hz) * cpu.clocks.freq('MCLK'))));
  };
  const busy = () => (s.event ? 1 : 0);
  const merge = (old, v, mask) => (old & ~mask) | (v & mask);
  const reg = (addr, read, write) => cpu.bus.attach(addr, { read, write: (v, mask) => write(v, mask) });
  if (x) {
    reg(0x0700, () => s.ctl0 & ~1, (v, mask) => { s.ctl0 = merge(s.ctl0, v, mask) & 0x0f93; if (v & mask & 1) start(); });
    reg(0x0702, () => s.ctl1 | busy(), (v, mask) => { s.ctl1 = merge(s.ctl1, v, mask) & 0x0ffe; });
    reg(0x0704, () => s.ctl2, (v, mask) => { s.ctl2 = merge(s.ctl2, v, mask) & 0x033c; });
    reg(0x070a, () => s.mctl, (v, mask) => { s.mctl = merge(s.mctl, v, mask) & 0x007f; });
    reg(0x0712, () => { s.ifg &= ~1; return s.mem; }, () => {});
    reg(0x071a, () => s.ie, (v, mask) => { s.ie = merge(s.ie, v, mask) & 0x3f; });
    reg(0x071c, () => s.ifg, (v, mask) => { s.ifg = merge(s.ifg, v, mask) & 0x3f; });
    reg(0x071e, () => { if (s.ifg & s.ie & 1) { s.ifg &= ~1; return 0x0c; } return 0; }, () => {});
    cpu.addInterrupt({ vector, pending: () => !!(s.ifg & s.ie & 1) });
  } else {
    reg(0x01b0, () => s.ctl0 & ~1, (v, mask) => { s.ctl0 = merge(s.ctl0, v, mask) & 0xfffe; if (v & mask & 1) start(); });
    reg(0x01b2, () => s.ctl1 | busy(), (v, mask) => { s.ctl1 = merge(s.ctl1, v, mask) & 0xfffe; });
    reg(0x01b4, () => { s.ctl0 &= ~0x04; return s.mem; }, () => {});
    cpu.bus.attach(0x004a, { size: 1, read: () => s.ae ?? 0, write: (v) => { s.ae = v; } });
    cpu.addInterrupt({ vector, pending: () => (s.ctl0 & 0x0c) === 0x0c, accept: () => { s.ctl0 &= ~0x04; } });
  }
  const api = {
    name: d.name,
    temperature: 25,
    /** A pin's voltage (A0..A7: P1.0..P1.7), from outside. */
    setInput(pin, v) {
      if (!/^P1\.[0-7]$/.test(pin)) throw new Error(`${d.name}'s inputs are P1.0 to P1.7 (A0 to A7), not ${pin}`);
      s.inputs.set(pin, v);
      for (const fn of listeners) fn(pin, v);
    },
    /** A pin's voltage from outside, or undefined (none given): the comparator's too (#7361). */
    voltage(pin) { return s.inputs.get(pin); },
    onInput(fn) { listeners.push(fn); },
    reset() { if (s.event) cpu.clearClockEvent(s.event); Object.assign(s, { ctl0: 0, ctl1: 0, ctl2: 0x0010, mctl: 0, mem: 0, ie: 0, ifg: 0, ae: 0, event: null }); },
  };
  cpu.adc = api;
  return api;
}
