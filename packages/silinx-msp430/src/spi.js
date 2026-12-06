// silinx-msp430 - SPI (#7360): the USCI's and the eUSCI's synchronous mode (UCSYNC 1, UCMODEx 00) as a master (UCMST 1):
// SLAU144 chapter 16 (the G2553's USCI_A0 and USCI_B0) and SLAU445 chapter 23 (the FR2433's eUSCI_A0, eUSCI_A1 and
// eUSCI_B0). Their control bits are the same in both families when the USCI's UCxCTL0 is the high byte and UCxCTL1 the
// low one (the eUSCI's UCxCTLW0): UCCKPH, UCCKPL, UCMSB, UC7BIT, UCMST, UCMODEx, UCSYNC, UCSSELx, UCSWRST. The bit clock
// is UCBRx's division of BRCLK (UCSSELx: ACLK or SMCLK; UCBRx 0 divides by 1).
//
// A byte written to TXBUF moves to the shift register at once when it is free (the transmit flag set again: TXBUF is
// free), else waits there (the flag clear); its bits leave on SIMO, MSB first with UCMSB (else LSB first), 7 or 8 of them
// (UC7BIT), while UCLK makes a cycle each (at rest UCCKPL's level); UCCKPH 1: each bit on SIMO before UCLK's first edge,
// SOMI captured on it (SPI mode 0 with UCCKPL 0); UCCKPH 0: each bit changed on the first edge, captured on the following
// one. After the last, the byte received is RXBUF's, the receive flag set, UCOE when the last was not read; UCBUSY while
// a byte shifts or waits. UCLISTEN: SOMI is SIMO (the loop back).
//
// A device on the bus: onTransfer(fn(byte, bits) -> its reply, or undefined when it does not hear it) answers each byte;
// with no reply, the byte is SOMI's pin's levels at the capture edges (the System's link's peripheral; floating read as 0,
// as a port's). The pins' levels follow PxSEL: a pin that is not its function's is told once, the byte exchanged inside.
//
// Not modelled: the slave mode (UCMST 0: a byte written is lost, said), the 4-pin modes' STE (UCMODEx 01 and 10: its pin
// neither read nor driven, said), UCFE.

const CKPH = 0x8000, CKPL = 0x4000, MSB = 0x2000, SEVEN = 0x1000, MST = 0x0800, SWRST = 0x0001;
const UCOE = 0x20, UCLISTEN = 0x80;

/**
 * The SPI master of a USCI or an eUSCI: m { name, s (its registers' state: ctl as CTLW0's bits, br, stat, rx), pins
 * { clk, simo, somi } (the device's, P1.5…), fns { clk, simo, somi } (their functions' names, ports.js), labels (their
 * names in a message), flags(rx, tx) (true, false or null: kept), rxFlag() }. Returns { write(byte), busy(), reset(),
 * idle(), onTransfer(fn), rate }.
 */
export function spiEngine(cpu, m) {
  const s = m.s, listeners = [], told = new Set();
  let shifting = false, tx = null, events = [];
  const clockOf = () => ['UCLK', 'ACLK', 'SMCLK', 'SMCLK'][(s.ctl >> 6) & 3];
  const rate = () => { const f = cpu.clocks.freq(clockOf()); return f ? f / Math.max(1, s.br) : 0; };
  const say = (key, text) => cpu.bus.say(`${m.name} ${key}`, text);
  // (a pin that is not its function's: told once; the byte still exchanged inside)
  const check = (k) => {
    if (cpu.ports.selected(m.pins[k]) === m.fns[k] || told.has(k)) return;
    told.add(k);
    say(`${k} pin`, `${m.name} shifts a byte, but ${m.pins[k]} is not its ${m.labels[k]} (its PxSEL bits): the byte is not on the pin`);
  };
  // UCLK at rest (UCCKPL's level) while the module is an enabled master
  const idle = () => {
    if (!(s.ctl & SWRST) && s.ctl & MST) cpu.ports.drive(m.fns.clk, s.ctl & CKPL ? 1 : 0);
  };
  const start = () => {
    const byte = tx;
    tx = null;
    const f = rate();
    if (!f) { say('clock', `${m.name} transmits with no bit clock (its clock ${clockOf()} stopped): the byte waits`); tx = byte; return; }
    shifting = true;
    m.flags(null, true);
    for (const k of ['clk', 'simo', 'somi']) check(k);
    const ctl = s.ctl, n = ctl & SEVEN ? 7 : 8, msb = !!(ctl & MSB), cpol = ctl & CKPL ? 1 : 0, cpha1 = !!(ctl & CKPH);
    const out = [...Array(n).keys()].map((i) => (byte >> (msb ? n - 1 - i : i)) & 1), got = [];
    // (the MCLK cycle of its half bit k: a fraction kept, the edges do not drift)
    // (each edge at its time from the byte's start, the instructions' ends it waits for not added up)
    const half = cpu.clocks.freq('MCLK') / f / 2, t0 = cpu.cycles, at = (k) => t0 + Math.round(k * half);
    const capture = (i) => got.push(s.stat & UCLISTEN ? out[i] : cpu.ports.level(m.pins.somi) ?? 0);
    // half bit k: k odd UCLK's first edge (capture with UCCKPH 1, else the bit out), k even its following edge (capture
    // with UCCKPH 0, else the next bit out)
    const step = (k) => {
      const i = k >> 1;
      if (k & 1) {
        if (cpha1) capture(i); else cpu.ports.drive(m.fns.simo, out[i]);
        cpu.ports.drive(m.fns.clk, 1 - cpol);
      } else {
        if (k > 0) { if (!cpha1) capture(i - 1); cpu.ports.drive(m.fns.clk, cpol); }
        if (cpha1 && i < n) cpu.ports.drive(m.fns.simo, out[i]);
      }
      if (k < 2 * n) { events = [cpu.addClockEvent(() => step(k + 1), Math.max(1, at(k + 1) - cpu.cycles))]; return; }
      events = [];
      done(byte, got);
    };
    step(0);
  };
  const done = (byte, got) => {
    const n = got.length;
    let reply;
    for (const fn of listeners) { const r = fn(byte, n); if (r !== undefined) reply = r; }
    const msb = !!(s.ctl & MSB);
    const fromPins = got.reduce((v, b, i) => v | (b << (msb ? n - 1 - i : i)), 0);
    const word = (reply ?? fromPins) & (n === 7 ? 0x7f : 0xff);
    if (m.rxFlag()) s.stat |= UCOE;
    s.rx = word;
    shifting = false;
    m.flags(true, null);
    if (tx !== null) start();
  };
  return {
    get rate() { return rate(); },
    onTransfer(fn) { listeners.push(fn); },
    /** A byte written to TXBUF: shifted out (a master's), else lost and said. */
    write(byte) {
      if (s.ctl & SWRST) return;
      if (!(s.ctl & MST)) { say('slave', `${m.name} as an SPI slave (UCMST 0) is not emulated: the byte written to its TXBUF is lost`); return; }
      if ((s.ctl >> 9) & 3) say('ste', `${m.name}'s 4-pin SPI (UCMODEx ${(s.ctl >> 9) & 3}): its STE pin is not emulated, the transfer runs as in 3-pin mode`);
      m.flags(null, false);
      tx = byte & 0xff;
      if (!shifting) start();
    },
    busy: () => shifting || tx !== null,
    idle,
    /** UCSWRST set (or a PUC): the byte shifting and the one waiting dropped. */
    reset() {
      for (const e of events) cpu.clearClockEvent(e);
      events = [];
      shifting = false;
      tx = null;
    },
  };
}
