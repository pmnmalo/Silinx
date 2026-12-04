// silinx-cortexm - a USB host with a CDC serial port on the RP2350's USB (#7038, phase 3; USB 2.0's chapter 9, the CDC
// ACM class; as rp2040js's USBCDC, MIT, Wokwi's, opens the Pico's): what a computer does when the device attaches. The
// bus reset, SET_ADDRESS, the configuration descriptor (its first 9 bytes, then all of it: the CDC data interface's
// bulk IN and OUT endpoints), SET_CONFIGURATION, SET_CONTROL_LINE_STATE (DTR and RTS: the port opened, as a terminal
// does); each control transfer with its data and status stages. Then the serial port: the device's IN data read
// (onData), the bytes written (write) sent to its OUT endpoint as it arms it, 64 at a time.
import { TRANSFER_PS } from './rp2350-usb.js';

const GET_DESCRIPTOR = 6, SET_ADDRESS = 5, SET_CONFIGURATION = 9, SET_CONTROL_LINE_STATE = 0x22;
const CONFIGURATION = 2, INTERFACE = 4, ENDPOINT = 5, CDC_COMM = 2, CDC_DATA = 10, BULK = 2;

/** A SETUP packet's 8 bytes. */
function setupPacket(requestType, request, value, index, length) {
  return new Uint8Array([requestType, request, value & 0xff, value >>> 8, index & 0xff, index >>> 8, length & 0xff, length >>> 8]);
}

/** The CDC interfaces of a configuration descriptor: { comm, in, out } (the endpoints' numbers; -1 when none). */
export function cdcEndpoints(d) {
  const r = { comm: -1, in: -1, out: -1 };
  let data = false;
  for (let i = 0; i + 1 < d.length && d[i] >= 2; i += d[i]) {
    if (d[i + 1] === INTERFACE) {
      if (d[i + 5] === CDC_COMM && r.comm < 0) r.comm = d[i + 2];
      data = d[i + 5] === CDC_DATA && r.in < 0;
    } else if (d[i + 1] === ENDPOINT && data && (d[i + 3] & 3) === BULK) {
      if (d[i + 2] & 0x80) r.in = d[i + 2] & 15; else r.out = d[i + 2] & 15;
    }
  }
  return r;
}

export class UsbCdcHost {
  /** usb: the part's controller (rp2350-usb.js). */
  constructor(usb) {
    this.usb = usb;
    usb.host = this;
    this.dataListeners = [];
    this.connectListeners = [];
    this.reset();
  }

  reset() {
    this.state = 'detached';
    this.ctl = null;          // the control transfer: { setup, in, length, got, out, stage, then }
    this.arms = new Map();    // endpoint -> { len, fill }: OUT buffers the device armed
    this.txq = [];
    this.ports = null;
  }

  /** The device's IN data on the serial port: fn(bytes, t). */
  onData(fn) { this.dataListeners.push(fn); }
  /** The port opened (its configuration set, DTR): fn(t). */
  onConnect(fn) { this.connectListeners.push(fn); }

  get ready() { return this.state === 'ready'; }

  /** Bytes to the device's serial port: sent as its OUT endpoint is armed. */
  write(bytes) {
    for (const b of bytes) this.txq.push(b & 0xff);
    this.send();
  }

  // the device's side (rp2350-usb.js)

  attach() { this.state = 'reset'; this.usb.later(1e9, () => this.usb.busReset()); }
  detach() { this.reset(); }

  /** The device saw the bus reset (its BUS_RESET cleared): its address set after the reset and its recovery time
   *  (USB 2.0's reset signalling and reset recovery: 10 ms each). */
  resetDone() {
    if (this.state !== 'reset') return;
    this.state = 'enumerating';
    this.usb.later(20e9, () => this.control(setupPacket(0x00, SET_ADDRESS, 1, 0, 0), null, () => this.getConfiguration()));
  }

  /** An IN buffer's data from the device's endpoint `ep`. */
  received(ep, data) {
    const c = this.ctl;
    if (ep === 0 && c) {
      if (c.in && c.stage === 'data') {
        c.got.push(...data);
        if (data.length < 64 || c.got.length >= c.length) { c.stage = 'status'; this.status(); }
      } else if (!c.in && c.stage === 'status') this.finish();
      return;
    }
    if (this.ports && ep === this.ports.in) for (const fn of this.dataListeners) fn(data, this.usb.soc.time);
  }

  /** The device armed an OUT buffer of endpoint `ep` (`len` bytes): filled when there is something to send. */
  armed(ep, len, fill) {
    this.arms.set(ep, { len, fill });
    if (ep === 0) this.status();
    else this.send();
  }

  // the control transfers

  control(setup, out, then) {
    const length = setup[6] | (setup[7] << 8), isIn = (setup[0] & 0x80) !== 0;
    this.ctl = { setup, in: isIn, length, got: [], out, stage: length ? 'data' : 'status', then };
    this.arms.delete(0);
    this.usb.setup(setup);
  }

  /** EP0's OUT stage: an IN transfer's status (an empty packet), or an OUT transfer's data. */
  status() {
    const c = this.ctl, arm = this.arms.get(0);
    if (!c || !arm) return;
    if (c.in && c.stage === 'status') {
      this.arms.delete(0);
      this.usb.later(TRANSFER_PS, () => { arm.fill(new Uint8Array(0)); this.finish(); });
    } else if (!c.in && c.stage === 'data') {
      this.arms.delete(0);
      c.stage = 'status';
      this.usb.later(TRANSFER_PS, () => arm.fill(c.out));
    }
  }

  finish() {
    const c = this.ctl;
    this.ctl = null;
    c?.then?.(Uint8Array.from(c.got));
  }

  getConfiguration() {
    this.control(setupPacket(0x80, GET_DESCRIPTOR, CONFIGURATION << 8, 0, 9), null, (head) => {
      const total = head[2] | (head[3] << 8);
      this.control(setupPacket(0x80, GET_DESCRIPTOR, CONFIGURATION << 8, 0, total), null, (all) => {
        this.ports = cdcEndpoints(all);
        if (this.ports.in < 0 || this.ports.out < 0) { this.usb.soc.say('the USB device has no CDC serial port (no CDC data interface with bulk endpoints)', 'usb-no-cdc'); return; }
        this.control(setupPacket(0x00, SET_CONFIGURATION, 1, 0, 0), null, () => {
          this.control(setupPacket(0x21, SET_CONTROL_LINE_STATE, 3, Math.max(0, this.ports.comm), 0), null, () => {
            this.state = 'ready';
            for (const fn of this.connectListeners) fn(this.usb.soc.time);
            this.send();
          });
        });
      });
    });
  }

  // the serial port's OUT data

  send() {
    if (!this.ready || !this.txq.length) return;
    const arm = this.arms.get(this.ports.out);
    if (!arm) return;
    this.arms.delete(this.ports.out);
    const chunk = Uint8Array.from(this.txq.splice(0, Math.min(arm.len, 64)));
    this.usb.later(TRANSFER_PS, () => { arm.fill(chunk); this.send(); });
  }
}
