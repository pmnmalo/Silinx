// silinx-msp430 - the digital I/O ports (#6648, SLAU144 chapter 8, SLAU445 chapter 8): the G2553's P1 and P2 (PxIN,
// PxOUT, PxDIR, PxREN, PxSEL, PxSEL2, and the pin interrupts PxIES, PxIE, PxIFG), the FR2433's P1, P2 and P3 (PxSEL0,
// PxSEL1; P1 and P2 with their interrupts and PxIV) and its PM5CTL0's LOCKLPM5. A pin's level: what the device drives
// (PxOUT when PxDIR makes it an output; a peripheral's output when PxSEL selects one, the data sheets' pin function
// tables: SLAS735J tables 16-22, SLASE59F tables 6-17 to 6-20), else what drives it from outside (setInput), else its
// pull-up or pull-down (PxREN, PxOUT choosing), else floating (read as 0). A pin interrupt's flag is set by the edge
// PxIES selects, its interrupt pending while PxIE enables it (the G2553's flags cleared by the program, the FR2433's
// by reading PxIV too).
//
// The FR2433 starts with LOCKLPM5 set (SLAU445 §1.4.3: the pins keep their state until the program clears it): its pins
// are driven only once the program has cleared it, and a program that drives an output but never clears it is told.
//
//   cpu.ports.setInput('P1.3', 0 | 1 | null)       a pin driven from outside (null: released)
//   cpu.ports.level('P1.0') / driven('P1.0')       its level / what the device drives (0, 1, null)
//   cpu.ports.pulled('P1.3')                       its level its pull-up's or pull-down's alone
//   cpu.ports.onChange(fn(pin, driven))            the device's drive of a pin changed
//   cpu.ports.onLevel(fn(pin, level))              a pin's level changed (a timer's capture input)
//   cpu.ports.drive('TA0.1', v)                    a peripheral's output (its pins follow when PxSEL selects it)
//   cpu.ports.selected('P1.2')                     the function PxSEL selects on a pin (its name, or null)
//
// Not modelled: the pins' electrical levels and currents, the inputs' Schmitt triggers' delay (a read sees a level at
// once), the G2553's capacitive sensing (PxSEL2 alone), a PxIES change setting PxIFG.

const G2553_PORTS = [
  { n: 1, regs: { in: 0x20, out: 0x21, dir: 0x22, ifg: 0x23, ies: 0x24, ie: 0x25, sel: 0x26, sel2: 0x41, ren: 0x27 } },
  { n: 2, regs: { in: 0x28, out: 0x29, dir: 0x2a, ifg: 0x2b, ies: 0x2c, ie: 0x2d, sel: 0x2e, sel2: 0x42, ren: 0x2f }, selReset: 0xc0 },
];
const FR2433_PORTS = [
  { n: 1, regs: { in: 0x200, out: 0x202, dir: 0x204, ren: 0x206, sel: 0x20a, sel2: 0x20c, ies: 0x218, ie: 0x21a, ifg: 0x21c, iv: 0x20e } },
  { n: 2, regs: { in: 0x201, out: 0x203, dir: 0x205, ren: 0x207, sel: 0x20b, sel2: 0x20d, ies: 0x219, ie: 0x21b, ifg: 0x21d, iv: 0x21e } },
  { n: 3, regs: { in: 0x220, out: 0x222, dir: 0x224, ren: 0x226, sel: 0x22a, sel2: 0x22c }, pins: 0x07 },
];
// the pins' functions by their selection (the G2553's PxSEL2:PxSEL, the FR2433's PxSEL1:PxSEL0): out, a peripheral's
// output when PxDIR is 1; in, its input when PxDIR is 0; io, the USCI's own direction
export const G2553_FUNCTIONS = {
  'P1.0': { 1: { out: 'ACLK', in: 'TA0CLK' } },
  'P1.1': { 1: { out: 'TA0.0', in: 'TA0.CCI0A' }, 3: { io: 'UCA0RXD' } },
  'P1.2': { 1: { out: 'TA0.1', in: 'TA0.CCI1A' }, 3: { io: 'UCA0TXD' } },
  'P1.3': { 3: { out: 'CAOUT' } },
  'P1.4': { 1: { out: 'SMCLK' }, 3: { io: 'UCA0CLK/UCB0STE' } },
  'P1.5': { 1: { out: 'TA0.0' }, 3: { io: 'UCB0CLK/UCA0STE' } },
  'P1.6': { 1: { out: 'TA0.1' }, 3: { io: 'UCB0SOMI/UCB0SCL' } },
  'P1.7': { 1: { out: 'CAOUT' }, 3: { io: 'UCB0SIMO/UCB0SDA' } },
  'P2.0': { 1: { out: 'TA1.0', in: 'TA1.CCI0A' } },
  'P2.1': { 1: { out: 'TA1.1', in: 'TA1.CCI1A' } },
  'P2.2': { 1: { out: 'TA1.1', in: 'TA1.CCI1B' } },
  'P2.3': { 1: { out: 'TA1.0', in: 'TA1.CCI0B' } },
  'P2.4': { 1: { out: 'TA1.2', in: 'TA1.CCI2A' } },
  'P2.5': { 1: { out: 'TA1.2', in: 'TA1.CCI2B' } },
};
export const FR2433_FUNCTIONS = {
  'P1.0': { 1: { io: 'UCB0STE' }, 2: { in: 'TA0CLK' } },
  'P1.1': { 1: { io: 'UCB0CLK' }, 2: { out: 'TA0.1', in: 'TA0.CCI1A' } },
  'P1.2': { 1: { io: 'UCB0SIMO/UCB0SDA' }, 2: { out: 'TA0.2', in: 'TA0.CCI2A' } },
  'P1.3': { 1: { io: 'UCB0SOMI/UCB0SCL' }, 2: { out: 'MCLK' } },
  'P1.4': { 1: { io: 'UCA0TXD' }, 2: { out: 'TA1.2', in: 'TA1.CCI2A' } },
  'P1.5': { 1: { io: 'UCA0RXD' }, 2: { out: 'TA1.1', in: 'TA1.CCI1A' } },
  'P1.6': { 1: { io: 'UCA0CLK' }, 2: { in: 'TA1CLK' } },
  'P1.7': { 1: { io: 'UCA0STE' }, 2: { out: 'SMCLK' } },
  'P2.2': { 2: { out: 'ACLK' } },
  'P2.4': { 1: { io: 'UCA1CLK' } },
  'P2.5': { 1: { io: 'UCA1RXD' } },
  'P2.6': { 1: { io: 'UCA1TXD' } },
};
const LOCK_SAY = 0.1;   // (s: a program that drives an output and has not cleared LOCKLPM5 by then is told)

export function attachPorts(cpu) {
  const x = cpu.device.x, bus = cpu.bus;
  const PORTS = x ? FR2433_PORTS : G2553_PORTS, FUNCTIONS = x ? FR2433_FUNCTIONS : G2553_FUNCTIONS;
  const vectorOf = (n) => Object.keys(cpu.device.interrupts).map(Number).find((v) => cpu.device.interrupts[v] === `port P${n}`);
  const ports = PORTS.map((p) => ({ ...p, mask: p.pins ?? 0xff, v: {}, inputs: new Array(8).fill(null) }));
  const fnOut = new Map(), driven = new Map(), levels = new Map(), changeFns = [], levelFns = [];
  let locked = x, lockEvent = null, pulls = 0;
  const pulledNow = new Set();
  const names = ports.flatMap((p) => [...Array(8).keys()].filter((b) => (p.mask >> b) & 1).map((b) => `P${p.n}.${b}`));
  const parsed = new Map();   // (each pin's name read once: asked at every window of a bench, #10653)
  const parse = (pin) => {
    const known = parsed.get(pin);
    if (known) return known;
    const m = /^P(\d)\.(\d)$/.exec(String(pin).toUpperCase());
    const p = m && ports.find((q) => q.n === +m[1]);
    if (!p || !((p.mask >> +m[2]) & 1)) throw new Error(`the ${cpu.device.name} has no pin ${pin}`);
    const at = [p, +m[2]];
    parsed.set(pin, at);
    return at;
  };
  const bit = (p, r, b) => ((p.v[r] ?? 0) >> b) & 1;
  const code = (p, b) => bit(p, 'sel', b) | (bit(p, 'sel2', b) << 1);
  const selectedFn = (p, b) => {
    // (the G2553's P2.6 and P2.7: XIN and XOUT while both P2SEL bits are set; P2.6 alone TA0.1, SLAS735J table 21)
    if (!x && p.n === 2 && b >= 6) return bit(p, 'sel', 6) && bit(p, 'sel', 7) ? { io: b === 6 ? 'XIN' : 'XOUT' } : b === 6 && code(p, 6) === 1 ? { out: 'TA0.1' } : null;
    const c = code(p, b);
    return c ? FUNCTIONS[`P${p.n}.${b}`]?.[c] ?? { io: `function ${c}` } : null;
  };
  const drive = (p, b) => {
    if (locked) return null;
    const f = selectedFn(p, b), dir = bit(p, 'dir', b);
    if (!f) return dir ? bit(p, 'out', b) : null;
    if (f.io) return fnOut.get(f.io) ?? null;
    return dir && f.out ? fnOut.get(f.out) ?? 0 : null;
  };
  const levelOf = (p, b) => {
    const d = drive(p, b);
    if (d !== null) return d;
    if (p.inputs[b] !== null) return p.inputs[b];
    return bit(p, 'ren', b) && !bit(p, 'dir', b) ? bit(p, 'out', b) : null;
  };
  const isPulled = (p, b) => p.inputs[b] === null && !!bit(p, 'ren', b) && !bit(p, 'dir', b);
  // every pin's drive and level again: the changes told, the edges' flags set
  const update = () => {
    for (const p of ports) for (let b = 0; b < 8; b++) {
      if (!((p.mask >> b) & 1)) continue;
      const pin = `P${p.n}.${b}`, d = drive(p, b), l = levelOf(p, b), was = levels.get(pin) ?? null;
      const w = d === null && isPulled(p, b);
      if (w !== pulledNow.has(pin)) { pulls++; if (w) pulledNow.add(pin); else pulledNow.delete(pin); }
      if (d !== (driven.get(pin) ?? null)) { driven.set(pin, d); for (const fn of changeFns) fn(pin, d); }
      if (l !== was) {
        levels.set(pin, l);
        if (p.regs.ifg !== undefined && was !== null && l !== null && (bit(p, 'ies', b) ? l === 0 : l === 1)) p.v.ifg = (p.v.ifg ?? 0) | (1 << b);
        for (const fn of levelFns) fn(pin, l);
      }
    }
  };
  const sayLocked = () => {
    lockEvent = null;
    if (locked) bus.say('lockLPM5', 'the pins are not driven: PM5CTL0\'s LOCKLPM5 is still set (the program clears it after configuring them, PM5CTL0 &= ~LOCKLPM5)');
  };
  for (const p of ports) {
    for (const [r, addr] of Object.entries(p.regs)) {
      if (r === 'iv') continue;
      bus.attach(addr, {
        size: 1,
        read: () => (r === 'in' ? [...Array(8).keys()].reduce((v, b) => v | ((levelOf(p, b) ?? 0) << b), 0) & p.mask : (p.v[r] ?? 0) & p.mask),
        write: (v) => {
          if (r === 'in') return;
          p.v[r] = v & p.mask;
          update();
          if (locked && (r === 'out' || r === 'dir') && !lockEvent) lockEvent = cpu.addClockEvent(sayLocked, Math.round(LOCK_SAY * cpu.clocks.freq('MCLK')));
        },
        reset: () => { pulls++; p.v[r] = r === 'sel' ? p.selReset ?? 0 : 0; },
      });
    }
    if (p.regs.iv !== undefined) {
      // (PxIV: 2 × (the lowest flag's bit + 1), that flag cleared by the read)
      bus.attach(p.regs.iv, {
        read: () => {
          const f = (p.v.ifg ?? 0) & 0xff;
          if (!f) return 0;
          const b = 31 - Math.clz32(f & -f);
          p.v.ifg &= ~(1 << b);
          return 2 * (b + 1);
        },
        write: () => { p.v.ifg = 0; },
      });
    }
    const vector = vectorOf(p.n);
    if (vector) cpu.addInterrupt({ vector, pending: () => !!((p.v.ifg ?? 0) & (p.v.ie ?? 0)) });
  }
  if (x) {
    bus.attach(0x0130, {
      read: () => (locked ? 1 : 0),
      write: (v, mask) => { if (mask & 1) { locked = !!(v & 1); update(); } },
    });
  }
  const api = {
    names,
    setInput(pin, level) {
      const [p, b] = parse(pin);
      p.inputs[b] = level === null || level === undefined ? null : level ? 1 : 0;
      update();
    },
    level(pin) { const [p, b] = parse(pin); return levelOf(p, b); },
    driven(pin) { const [p, b] = parse(pin); return drive(p, b); },
    /** Whether a pin is pulled, not driven: its resistor (PxREN) sets its level, nothing drives it from outside. */
    pulled(pin) { const [p, b] = parse(pin); return !!bit(p, 'ren', b) && !bit(p, 'dir', b) && p.inputs[b] === null && drive(p, b) === null; },
    /** How many times a pin began or ceased to be only pulled: the same, none has. */
    get pulls() { return pulls; },
    selected(pin) { const [p, b] = parse(pin); const f = selectedFn(p, b); return f ? f.io ?? (bit(p, 'dir', b) ? f.out : f.in) ?? null : null; },
    onChange(fn) { changeFns.push(fn); },
    onLevel(fn) { levelFns.push(fn); },
    drive(name, v) {
      if (fnOut.get(name) === v) return;
      fnOut.set(name, v);
      update();
    },
    /** A power-on's (LOCKLPM5 set again) or a PUC's: the registers are the bus's to reset; the pins' state again. */
    reset(powerOn) {
      if (powerOn && x) locked = true;
      if (lockEvent) { cpu.clearClockEvent(lockEvent); lockEvent = null; }
      update();
    },
  };
  // the clocks' outputs (ACLK, SMCLK, MCLK on a pin): their level not followed (a clock, not a logic level), driven 1
  for (const c of ['ACLK', 'SMCLK', 'MCLK']) fnOut.set(c, 1);
  cpu.ports = api;
  return api;
}
