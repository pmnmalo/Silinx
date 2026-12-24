// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// An ATmega32U4's USB controller (#10121), which avr8js leaves out: the Arduino Leonardo's Serial. As its data sheet has it
// (Atmel-7766J, chapters 21 and 22; its pages here): the pad, the VBUS and the clock it needs before it attaches (p. 266),
// its endpoints of one or two banks in 832 bytes (p. 270), the flags of UEINTX, cleared by writing them 0 (p. 289), a SETUP
// that stops what the control endpoint was doing (p. 273), a frame every millisecond. The computer at the other end is
// silinx-cortexm's (UsbCdcHost, the Pico 2's): it resets the bus, reads the configuration, opens the serial port and
// keeps it open. Left out: the suspend and the resume, isochronous endpoints, the data toggle.
// Isomorphic module, no DOM.
import { UsbCdcHost } from '../packages/silinx-cortexm/src/rp2350-usb-host.js';

// its registers' data addresses (avr-libc's iom32u4.h)
const UHWCON = 0xd7, USBCON = 0xd8, USBSTA = 0xd9, USBINT = 0xda, UDCON = 0xe0, UDINT = 0xe1, UDIEN = 0xe2, UDADDR = 0xe3, UDFNUML = 0xe4, UDFNUMH = 0xe5,
  UEINTX = 0xe8, UENUM = 0xe9, UERST = 0xea, UECONX = 0xeb, UECFG0X = 0xec, UECFG1X = 0xed, UESTA0X = 0xee, UEIENX = 0xf0, UEDATX = 0xf1, UEBCLX = 0xf2, UEBCHX = 0xf3, UEINT = 0xf4;
const USBE = 0x80, FRZCLK = 0x20, OTGPADE = 0x10, DETACH = 0x01;
const EORSTI = 0x08, SOFI = 0x04, UDINT_MASK = 0x7d;
const FIFOCON = 0x80, RWAL = 0x20, RXSTPI = 0x08, RXOUTI = 0x04, STALLEDI = 0x02, TXINI = 0x01;   // (UEINTX's)
const STALLRQ = 0x20, STALLRQC = 0x10, EPEN = 0x01;
const PLLUSB = 0x40;
const ENDPOINTS = 7, DPRAM = 832;
const MS = 1e9, SETUP_PS = 50e6;                                  // (a SETUP's time after what comes before it, the host's own)
const packetPs = (n) => ((n + 13) * 8 * 1e6) / 12;                // (a full-speed packet of n bytes, its token and handshake)

const endpoint = () => ({ enabled: false, cfg0: 0, cfg1: 0, ok: false, size: 0, banks: 1, flags: 0, ien: 0, stall: false, gen: 0 });

export class AvrUsb {
  /** `pll`: its AvrPll; `config`: { general, endpoint } (its two vectors), PLLFRQ; `host`: the computer's side, the node's across a reset. */
  constructor(node, { pll, config, host, cyclePs }) {
    Object.assign(this, { node, cpu: node.cpu, pll, config, cyclePs, frame: 0, attached: false });
    this.soc = { get time() { return node.time; }, say: (text, key) => this.say(text, key) };
    this.host = host ?? new UsbCdcHost(this);
    this.host.usb = this;
    this.host.detach();
    const line = (address) => ({ address, constant: true, flagRegister: 0, flagMask: 0, enableRegister: 0, enableMask: 0 });
    this.lines = { general: line(config.general), endpoint: line(config.endpoint) };
    this.sof = () => { if (!this.attached) return; this.frame = (this.frame + 1) & 0x7ff; if (this.clocked) this.event(SOFI); this.later(MS, this.sof); };
    this.cpu.data[USBCON] = FRZCLK;
    this.cpu.data[USBSTA] = 0x02;
    this.clear();
    this.registers();
    pll.on(() => this.power());
  }

  // the controller as after its reset (USBE 0)
  clear() {
    const { data } = this.cpu;
    data[UDCON] = DETACH;
    for (const r of [UDINT, UDIEN, UDADDR]) data[r] = 0;
    this.eps = Array.from({ length: ENDPOINTS }, endpoint);
    for (const ep of this.eps) this.empty(ep);
    this.interrupts();
  }

  say(text, key) {
    const { node } = this, said = node.omitsSaid ??= new Set();
    if (said.has(key)) return;
    said.add(key);
    node.log.push({ kind: 'warning', time: node.time, text });
  }

  /** The host's: `fn` in `ps`. */
  later(ps, fn) { this.cpu.addClockEvent(fn, Math.ceil(ps / this.cyclePs)); }

  // ---- its power: what it needs to attach, and its clock

  get clocked() {
    const { data } = this.cpu, { mhz } = this.pll;
    return !(data[USBCON] & FRZCLK) && mhz / (data[this.config.PLLFRQ] & PLLUSB ? 2 : 1) === 48;
  }

  power() {
    const { data } = this.cpu, { mhz } = this.pll;
    const on = !!(data[USBCON] & USBE && data[USBCON] & OTGPADE && data[UHWCON] & 1 && !(data[UDCON] & DETACH));
    if (on && mhz && !(data[USBCON] & FRZCLK) && !this.clocked) this.say('the USB\'s clock is not 48 MHz (PLLFRQ, PLLCSR\'s PINDIV): the computer does not see the board', 'usb-clock');
    if (on === this.attached) return;
    this.attached = on;
    if (on) { this.host.attach(); return; }
    this.cpu.clearClockEvent(this.sof);
    this.host.detach();
  }

  /** The host's reset of the bus: the endpoints disabled but the control one, its address 0. */
  busReset() {
    if (!this.attached) return;
    if (!this.clocked) { this.later(MS, () => this.busReset()); return; }
    this.eps.forEach((ep, i) => { if (i) ep.enabled = false; this.empty(ep); });
    this.cpu.data[UDADDR] = 0;
    this.cpu.clearClockEvent(this.sof);
    this.later(MS, this.sof);
    this.event(EORSTI);
    // (the computer goes on once the program has seen it, at the latest after a device's recovery time)
    const reset = this.reset = {};
    this.later(10 * MS, () => this.recovered(reset));
  }

  recovered(reset) { if (!reset || this.reset !== reset) return; this.reset = null; if (this.attached) this.host.resetDone(); }

  event(flag) { this.cpu.data[UDINT] |= flag; this.interrupts(); }

  // its two interrupts, at their flags' level
  interrupts() {
    const { cpu, lines } = this, { data } = cpu;
    const set = (line, on) => { if (on) cpu.queueInterrupt(line); else cpu.clearInterrupt(line, false); };
    set(lines.general, data[UDINT] & data[UDIEN] & UDINT_MASK || data[USBINT] & data[USBCON] & 1);
    let ints = 0;
    this.eps.forEach((ep, i) => { if (ep.flags & ep.ien & 0x5f) ints |= 1 << i; });
    data[UEINT] = ints;
    set(lines.endpoint, ints);
  }

  // ---- its endpoints: { queue: the packets of its busy banks, bank: the bytes of the one the program fills or reads }

  isControl(ep) { return ep.cfg0 >> 6 === 0; }
  isIn(ep) { return !this.isControl(ep) && !!(ep.cfg0 & 1); }
  works(ep) { return ep.enabled && ep.ok; }

  // an endpoint's banks emptied; what was on the bus for it, dropped
  empty(ep) {
    Object.assign(ep, { queue: [], bank: [], sending: false, offered: false, gen: ep.gen + 1 });
    ep.flags = this.works(ep) ? (this.isIn(ep) ? TXINI | FIFOCON : this.isControl(ep) ? TXINI : 0) : 0;
    this.offer(ep);
  }

  // its size, its banks and whether they fit, once allocated
  allocate(ep, i) {
    ep.size = 8 << ((ep.cfg1 >> 4) & 7);
    ep.banks = ep.cfg1 & 0x04 ? 2 : 1;
    ep.ok = false;
    if (!(ep.cfg1 & 0x02)) return;
    const used = this.eps.reduce((n, e) => n + (e.ok ? e.size * e.banks : 0), 0);
    ep.ok = ep.size <= (i === 1 ? 256 : 64) && !(ep.cfg1 & 0x08) && used + ep.size * ep.banks <= DPRAM;
  }

  // an OUT endpoint's free bank for the host to fill
  offer(ep) {
    const i = this.eps?.indexOf(ep) ?? -1;
    if (i < 1 || !this.works(ep) || this.isIn(ep) || this.isControl(ep) || ep.offered || ep.queue.length >= ep.banks) return;
    const { gen } = ep;
    ep.offered = true;
    this.host.armed(i, ep.size, (bytes) => {
      if (ep.gen !== gen) return;
      ep.offered = false;
      ep.queue.push([...bytes]);
      if (ep.queue.length === 1) ep.flags |= RXOUTI | FIFOCON;
      this.interrupts();
      this.offer(ep);
    });
  }

  // the packets that wait for the host's IN: the control endpoint's when the transfer whose
  // SETUP it has comes to it
  pump() {
    const c = this.host.ctl;
    this.eps.forEach((ep, i) => {
      if (ep.sending || !ep.queue.length || !this.works(ep) || !(this.isIn(ep) || i === 0)) return;
      if (i === 0 && !(c && c === this.transfer && c.stage === (c.in ? 'data' : 'status'))) return;
      const { gen } = ep;
      ep.sending = true;
      this.later(packetPs(ep.queue[0].length), () => {
        if (ep.gen !== gen) return;
        ep.sending = false;
        const data = Uint8Array.from(ep.queue.shift());
        if (i === 0) ep.flags |= TXINI; else if (!(ep.flags & FIFOCON)) ep.flags |= TXINI | FIFOCON;
        this.interrupts();
        this.host.received(i, data);
        this.pump();
      });
    });
  }

  /** The host's SETUP packet: the control endpoint's, whatever it was doing (p. 273). */
  setup(packet) {
    this.later(SETUP_PS, () => {
      const ep = this.eps[0];
      if (!this.attached) return;
      if (!this.clocked || !this.works(ep)) { this.setup(packet); return; }
      this.empty(ep);
      ep.stall = false;
      ep.bank = [...packet];
      ep.flags = RXSTPI;
      this.transfer = this.host.ctl;
      this.interrupts();
      const { gen } = ep;
      this.host.armed(0, ep.size, (bytes) => this.controlOut(ep, gen, bytes));
    });
  }

  // the host's OUT on the control endpoint: data, or an IN transfer's status, which drops what was left to send
  controlOut(ep, gen, bytes) {
    if (ep.gen !== gen) return;
    if (this.host.ctl?.in) { ep.queue = []; ep.flags |= TXINI; }
    ep.bank = [...bytes];
    ep.flags |= RXOUTI;
    this.interrupts();
    this.pump();
  }

  // ---- its registers

  registers() {
    const { cpu } = this, { data, writeHooks: w, readHooks: r } = cpu;
    const ep = () => this.eps[data[UENUM] & 7] ?? endpoint();
    const write = (addr, fn) => { w[addr] = (v, old) => { fn(v, old); this.interrupts(); return true; }; };
    write(UHWCON, (v) => { data[UHWCON] = v & 1; this.power(); });
    write(USBCON, (v, old) => {
      data[USBCON] = v & 0xb1;
      if ((v ^ old) & OTGPADE) { data[USBSTA] = v & OTGPADE ? 0x03 : 0x02; data[USBINT] |= 1; }
      if (!(v & USBE) && old & USBE) this.clear();
      this.power();
    });
    write(USBINT, (v) => { data[USBINT] &= v; });
    write(UDCON, (v) => { data[UDCON] = v & 0x0d; this.power(); });
    write(UDINT, (v) => {
      const cleared = data[UDINT] & ~v;
      data[UDINT] &= v;
      if (cleared & EORSTI) this.recovered(this.reset);
    });
    write(UDIEN, (v) => { data[UDIEN] = v & UDINT_MASK; });
    r[UDFNUML] = () => this.frame & 0xff;
    r[UDFNUMH] = () => this.frame >> 8;
    write(UERST, (v, old) => { data[UERST] = v & 0x7f; this.eps.forEach((e, i) => { if ((v & ~old) >> i & 1) this.empty(e); }); });
    write(UECONX, (v) => {
      const e = ep(), on = !!(v & EPEN);
      if (v & STALLRQ) this.stall(e);
      if (v & STALLRQC) e.stall = false;
      if (on !== e.enabled) { e.enabled = on; this.empty(e); }
    });
    r[UECONX] = () => { const e = ep(); return (e.stall ? STALLRQ : 0) | (e.enabled ? EPEN : 0); };
    write(UECFG0X, (v) => { const e = ep(); e.cfg0 = v & 0xc1; this.empty(e); });
    r[UECFG0X] = () => ep().cfg0;
    write(UECFG1X, (v) => { const e = ep(); e.cfg1 = v & 0x7e; this.allocate(e, data[UENUM] & 7); this.empty(e); });
    r[UECFG1X] = () => ep().cfg1;
    r[UESTA0X] = () => { const e = ep(); return (e.ok ? 0x80 : 0) | Math.min(e.queue.length, 2); };
    write(UEIENX, (v) => { ep().ien = v; });
    r[UEIENX] = () => ep().ien;
    r[UEINTX] = () => { const e = ep(); return e.flags | (this.allowed(e) ? RWAL : 0); };
    write(UEINTX, (v) => this.acknowledge(ep(), v));
    r[UEDATX] = () => { const e = ep(); return (this.reads(e) ?? []).shift() ?? 0; };
    write(UEDATX, (v) => { const e = ep(); if ((this.isIn(e) || (this.isControl(e) && !(e.flags & (RXSTPI | RXOUTI)))) && e.bank.length < e.size) e.bank.push(v); });
    const count = () => { const e = ep(); return (this.reads(e) ?? e.bank).length; };
    r[UEBCLX] = () => count() & 0xff;
    r[UEBCHX] = () => count() >> 8;
  }

  // the bytes the program reads of an endpoint: a SETUP's or an OUT's (null: an IN's)
  reads(ep) { return this.isControl(ep) ? (ep.flags & (RXSTPI | RXOUTI) ? ep.bank : null) : this.isIn(ep) ? null : (ep.queue[0] ?? []); }

  // RWAL: a bank with room, or with something to read (a control endpoint's always 0)
  allowed(ep) {
    if (this.isControl(ep) || ep.stall || !this.works(ep)) return false;
    return this.isIn(ep) ? !!(ep.flags & FIFOCON) && ep.bank.length < ep.size : !!ep.queue[0]?.length;
  }

  // UEINTX written: a flag written 0 cleared, and what that does to its bank
  acknowledge(ep, v) {
    const cleared = ep.flags & ~v;
    ep.flags &= v;
    if (this.isControl(ep)) {
      if (cleared & (RXSTPI | RXOUTI)) ep.bank = [];
      if (cleared & RXSTPI) ep.flags |= TXINI;
      if (cleared & TXINI) { ep.queue.push(ep.bank); ep.bank = []; this.pump(); }
    } else if (this.isIn(ep)) {
      // (RXOUTI is an IN endpoint's KILLBK: the last packet not sent yet dropped)
      if (v & RXOUTI && !(cleared & FIFOCON) && !(cleared & TXINI) && ep.queue.length > (ep.sending ? 1 : 0)) { ep.queue.pop(); ep.flags |= TXINI | FIFOCON; }
      if (!(cleared & FIFOCON)) return;
      ep.queue.push(ep.bank);
      ep.bank = [];
      if (ep.queue.length < ep.banks) ep.flags |= TXINI | FIFOCON;
      this.pump();
    } else if (cleared & FIFOCON) {
      ep.queue.shift();
      if (ep.queue.length) ep.flags |= RXOUTI | FIFOCON;
      this.offer(ep);
    }
  }

  // a STALL asked for: the host's request refused
  stall(ep) {
    ep.stall = true;
    if (ep !== this.eps[0] || !this.host.ctl) return;
    ep.flags |= STALLEDI;
    this.say('the program refuses a request of the computer\'s (its USB\'s STALLRQ): its serial port does not open', 'usb-stall');
  }
}
