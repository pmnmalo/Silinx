// silinx-msp430 - I²C (#7360): the USCI_B's and the eUSCI_B's I²C mode (UCMODEx 11, UCSYNC 1) as the bus's master
// (UCMST 1): SLAU144 chapter 17 (the G2553's USCI_B0) and SLAU445 chapter 24 (the FR2433's eUSCI_B0), their control bits
// the same in both (the USCI's UCBxCTL0 the high byte, UCBxCTL1 the low one, as the eUSCI's UCBxCTLW0): UCSLA10, UCMST,
// UCSSELx, UCTR, UCTXNACK, UCTXSTP, UCTXSTT, UCSWRST. SCL's rate is UCBRx's division of BRCLK.
//
// UCTXSTT sends a START (a repeated START while the bus is the master's) and the slave's address (UCBxI2CSA, 7 bits),
// with UCTR's direction; UCTXSTT is cleared once the address is acknowledged. A transmitter: the transmit flag set with the
// START (TXBUF waits for its first byte), each byte moved from TXBUF to the shift register setting it again; with no byte
// in TXBUF at an acknowledge, the master holds SCL low (UCSCLLOW) until one is written or UCTXSTP or UCTXSTT is set.
// UCTXSTP sends a STOP after the next acknowledge (and is cleared). A receiver: each byte received is RXBUF's, the
// receive flag set; the master acknowledges it, or does not with UCTXSTP or UCTXSTT set (the last byte), then sends the
// STOP or the repeated START; a byte whose RXBUF was not read holds the bus until it is. A NACK of the address or of a
// byte: UCNACKIFG, the master holding the bus until the program sets UCTXSTP or UCTXSTT. The eUSCI's byte counter
// (UCBxTBCNT, UCASTPx): UCBCNTIFG when it is reached (UCASTPx 01 or 10), the STOP sent then with UCSTPIFG (10).
//
// The bus: a START and a STOP (SDA changing while SCL is high), each bit set on SDA while SCL is low, SCL high its
// second half, SDA read three quarters into it; open drain, each line pulled low or released (its pull-up's 1: a
// floating line is read as 1). The slaves answer by their 7-bit address: attach(address, { start(read), write(byte) ->
// acknowledged, read() -> byte, ack(acked), stop() }); with none at an address, SDA's pin answers (the System's link's
// peripheral): its acknowledges, the bytes it sends.
//
// Not modelled: the slave mode (UCMST 0, said), the 10-bit addresses (UCSLA10, said), the multi-master mode's
// arbitration (UCALIFG never set), the clock stretching of a slave, the glitch filter and the clock low timeout.

const SLA10 = 0x4000, MST = 0x0800, TR = 0x0010, TXSTP = 0x0004, TXSTT = 0x0002, SWRST = 0x0001;

/**
 * The I²C master of a USCI_B or an eUSCI_B: m { name, s (its registers' state: ctl as CTLW0's bits, br, rx), pins
 * { scl, sda }, fns { scl, sda } (their functions' names, ports.js), labels, sa() (the slave's address), flags(rx, tx),
 * rxFlag(), state(flag, on) ('nack', 'stp', 'bcnt'), counter() (the eUSCI's { astp, tbcnt }, else null) }. Returns
 * { control(), write(byte), read(), attach(address, slave), reset(), busy, sclLow, count, rate }.
 */
export function i2cEngine(cpu, m) {
  const s = m.s, slaves = new Map();
  let events = [], bus = false, target = null, txBuf = null, hold = null, nacked = false, count = 0, waiting = null;
  const clockOf = () => ['UCLK', 'ACLK', 'SMCLK', 'SMCLK'][(s.ctl >> 6) & 3];
  const rate = () => { const f = cpu.clocks.freq(clockOf()); return f ? f / Math.max(1, s.br) : 0; };
  const say = (key, text) => cpu.bus.say(`${m.name} ${key}`, text);
  const line = (sig, level) => cpu.ports.drive(m.fns[sig], level);
  const sda = () => (cpu.ports.selected(m.pins.sda) === m.fns.sda ? cpu.ports.level(m.pins.sda) ?? 1 : 1);
  // a step on the bus: its actions at their times (in bit times from now), then `then` at `bits`
  const run = (bits, actions, then) => {
    const T = cpu.clocks.freq('MCLK') / rate(), at = (f) => Math.max(0, Math.round(f * T));
    events = actions.map(([f, fn]) => cpu.addClockEvent(fn, at(f)));
    events.push(cpu.addClockEvent(() => { events = []; then(); }, Math.max(1, at(bits))));
  };
  // a byte's clocks: SDA's levels (1 released) and the clocks whose SDA is read, into `got`
  const clocks = (levels, read, got) => levels.flatMap((b, k) => [
    [k + 1 / 8, () => line('sda', b ? null : 0)], [k + 1 / 2, () => line('scl', null)],
    ...(read.includes(k) ? [[k + 3 / 4, () => got.push(sda())]] : []), [k + 1, () => line('scl', 0)]]);
  const bitsOf = (v) => [...Array(8).keys()].map((i) => (v >> (7 - i)) & 1);
  const clear = (bit) => { s.ctl &= ~bit; };
  const counted = () => {
    const c = m.counter?.();
    if (c && c.astp && count === c.tbcnt) { m.state('bcnt', true); return c.astp === 2; }
    return false;
  };

  const start = (again) => {
    if (!rate()) { say('clock', `${m.name} has no bit clock (its clock ${clockOf()} stopped): its START waits`); return; }
    if (s.ctl & SLA10) say('10-bit', `${m.name}'s 10-bit slave addresses (UCSLA10) are not emulated: its address sent as 7 bits`);
    for (const k of ['scl', 'sda']) if (cpu.ports.selected(m.pins[k]) !== m.fns[k]) say(`${k} pin`, `${m.name} drives the I²C bus, but ${m.pins[k]} is not its ${m.labels[k]} (its PxSEL bits): the bus does not see it`);
    target?.slave?.stop?.();
    target = null;
    nacked = false;
    count = 0;
    bus = true;
    const read = !(s.ctl & TR), addr = ((m.sa() & 0x7f) << 1) | (read ? 1 : 0), got = [];
    const cond = again ? [[0, () => line('sda', null)], [1 / 4, () => line('scl', null)], [1 / 2, () => line('sda', 0)], [1, () => line('scl', 0)]]
      : [[1 / 2, () => line('sda', 0)], [1, () => line('scl', 0)]];
    run(1, cond, () => {
      if (!read) m.flags(null, true);
      run(9, clocks([...bitsOf(addr), 1], [8], got), () => {
        const slave = slaves.get(addr >> 1);
        const ack = slave ? slave.start?.(read) !== false : got[0] === 0;
        clear(TXSTT);
        if (!ack) { nacked = true; m.state('nack', true); txBuf = null; return atAck(); }
        target = { slave, read };
        if (read) receive(); else atAck();
      });
    });
  };
  const send = () => {
    const v = txBuf, got = [];
    txBuf = null;
    m.flags(null, true);
    run(9, clocks([...bitsOf(v), 1], [8], got), () => {
      const ack = target?.slave ? !!target.slave.write?.(v) : got[0] === 0;
      count++;
      if (!ack) { nacked = true; m.state('nack', true); txBuf = null; return atAck(); }
      atAck(counted());
    });
  };
  const stop = () => run(1, [[0, () => line('sda', 0)], [1 / 2, () => line('scl', null)], [1, () => line('sda', null)]], () => {
    clear(TXSTP);
    target?.slave?.stop?.();
    target = null;
    bus = false;
    if (m.counter?.()?.astp === 2) m.state('stp', true);
    if (s.ctl & TXSTT) start(false);
  });
  // a transmitter's acknowledge (or a NACK's): a repeated START, a STOP, the next byte, or SCL held low until one
  const atAck = (auto = false) => {
    hold = null;
    if (s.ctl & TXSTT) return start(true);
    if (s.ctl & TXSTP || auto) return stop();
    if (!nacked && txBuf !== null && !target?.read) return send();
    hold = 'ack';
  };
  // a receiver's byte: 8 clocks, SDA released; RXBUF's once it is free
  const receive = () => {
    const got = [];
    run(8, clocks([1, 1, 1, 1, 1, 1, 1, 1], [0, 1, 2, 3, 4, 5, 6, 7], got), () => {
      const v = target?.slave ? (target.slave.read?.() ?? 0xff) & 0xff : got.reduce((x, b) => x * 2 + b, 0);
      if (m.rxFlag()) { waiting = v; hold = 'read'; return; }
      received(v);
    });
  };
  // the byte stored, then its acknowledge: a NACK and the STOP or the repeated START with UCTXSTP or UCTXSTT set (or the
  // counter's automatic STOP), else an ACK and the next byte
  const received = (v) => {
    hold = null;
    s.rx = v;
    m.flags(true, null);
    count++;
    const auto = counted(), last = auto || !!(s.ctl & (TXSTP | TXSTT));
    run(1, clocks([last ? 1 : 0], [], []), () => {
      target?.slave?.ack?.(!last);
      if (!last) return receive();
      if (s.ctl & TXSTT) start(true); else stop();
    });
  };
  const cancel = () => { for (const e of events) cpu.clearClockEvent(e); events = []; };
  return {
    get rate() { return rate(); },
    get busy() { return bus; },
    get sclLow() { return hold !== null; },
    get count() { return count; },
    attach(address, slave) { slaves.set(address & 0x7f, slave); },
    /** UCBxCTL written: a START, a STOP or a repeated START asked; UCSWRST released, the lines the master's. */
    control() {
      if (s.ctl & SWRST) return;
      if (!(s.ctl & MST)) { say('slave', `${m.name} as an I²C slave (UCMST 0) is not emulated: it neither answers nor drives the bus`); return; }
      if (hold === 'ack') atAck();
      else if (!bus && !events.length && s.ctl & TXSTT) start(false);
    },
    /** TXBUF written: the byte the master sends next. */
    write(byte) {
      if (s.ctl & SWRST) return;
      m.flags(null, false);
      txBuf = byte & 0xff;
      if (hold === 'ack') atAck();
    },
    /** RXBUF read: a byte that waited for it received. */
    read() {
      const v = s.rx;
      m.flags(false, null);
      if (hold === 'read') { const w = waiting; waiting = null; received(w); }
      return v;
    },
    /** UCSWRST set (or a PUC): the bus released, nothing under way. */
    reset() {
      cancel();
      bus = false;
      target = null;
      txBuf = null;
      hold = null;
      waiting = null;
      nacked = false;
      count = 0;
      line('scl', null);
      line('sda', null);
    },
  };
}
