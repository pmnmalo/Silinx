// silinx-msp430 - the special function registers' interrupt enables and flags (#6648): the G2553's IE1, IFG1, IE2, IFG2
// (SLAS735J table 11: the watchdog's, the oscillator fault's, the USCI_A0's and USCI_B0's) and the FR2433's SFRIE1 and
// SFRIFG1 (SLAU445 §1.16: the watchdog's, the oscillator fault's). A peripheral sets and reads its bits by name; the
// program reads and writes them as any register.
//
// A power-on sets PORIFG (the G2553's) and clears the rest; a PUC sets OFIFG (the oscillators restart) and keeps the
// others (WDTIFG says the program a watchdog reset happened). The USCI's transmit flags are its own (uart.js).

const G2553 = {
  regs: { IE1: 0x0000, IE2: 0x0001, IFG1: 0x0002, IFG2: 0x0003 },
  bits: {
    WDTIE: ['IE1', 0x01], OFIE: ['IE1', 0x02], NMIIE: ['IE1', 0x10], ACCVIE: ['IE1', 0x20],
    WDTIFG: ['IFG1', 0x01], OFIFG: ['IFG1', 0x02], PORIFG: ['IFG1', 0x04], RSTIFG: ['IFG1', 0x08], NMIIFG: ['IFG1', 0x10],
    UCA0RXIE: ['IE2', 0x01], UCA0TXIE: ['IE2', 0x02], UCB0RXIE: ['IE2', 0x04], UCB0TXIE: ['IE2', 0x08],
    UCA0RXIFG: ['IFG2', 0x01], UCA0TXIFG: ['IFG2', 0x02], UCB0RXIFG: ['IFG2', 0x04], UCB0TXIFG: ['IFG2', 0x08],
  },
  size: 1, powerOn: { IFG1: 0x06 }, puc: { IFG1: 0x02 },
};
const FR2433 = {
  regs: { SFRIE1: 0x0100, SFRIFG1: 0x0102 },
  bits: { WDTIE: ['SFRIE1', 0x01], OFIE: ['SFRIE1', 0x02], NMIIE: ['SFRIE1', 0x10], WDTIFG: ['SFRIFG1', 0x01], OFIFG: ['SFRIFG1', 0x02], NMIIFG: ['SFRIFG1', 0x10] },
  size: 2, powerOn: { SFRIFG1: 0x82 }, puc: { SFRIFG1: 0x02 },
};

export function attachSfr(cpu) {
  const map = cpu.device.x ? FR2433 : G2553;
  const v = Object.fromEntries(Object.keys(map.regs).map((r) => [r, 0]));
  const listeners = Object.fromEntries(Object.keys(map.regs).map((r) => [r, []]));
  for (const [name, addr] of Object.entries(map.regs)) {
    cpu.bus.attach(addr, {
      size: map.size,
      read: () => v[name],
      write: (w, mask) => {
        v[name] = (v[name] & ~mask) | (w & mask);
        for (const fn of listeners[name]) fn();
      },
    });
  }
  const sfr = {
    /** A bit by its name (WDTIFG, UCA0RXIE…): set or not. */
    get(bit) { const [r, m] = map.bits[bit]; return !!(v[r] & m); },
    set(bit, on = true) {
      const [r, m] = map.bits[bit];
      v[r] = on ? v[r] | m : v[r] & ~m;
    },
    /** fn() after the program wrote the register holding bit. */
    onWrite(bit, fn) { listeners[map.bits[bit][0]].push(fn); },
    has: (bit) => bit in map.bits,
    reset(powerOn) {
      if (powerOn) for (const r of Object.keys(v)) v[r] = map.powerOn[r] ?? 0;
      else for (const [r, m] of Object.entries(map.puc)) v[r] |= m;
      // (the enables are cleared by every reset)
      for (const r of Object.keys(v)) if (/IE/.test(r)) v[r] = 0;
    },
  };
  cpu.sfr = sfr;
  return sfr;
}
