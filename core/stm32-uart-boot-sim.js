// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A simulated STM32 system bootloader on USART1 (#6647, phase 4): the transport core/stm32-uart-boot.js talks to, in
// front of an emulated part's flash (packages/silinx-cortexm). As AN3155 gives the F1's bootloader 2.2 (Erase, 0x43)
// and the F4's 3.1 (Extended Erase, 0x44): 0x7F answered once, each command checked against its complement, the
// addresses and blocks against their checksums, a write into the flash only where it is erased (the F1's halfwords) and
// 4-byte aligned, else NACK; Go resets the part and starts its program. `boot: false` is a board whose BOOT0 is at 0:
// nothing answers.
//
//   const t = new UartBootSim(createStm32('stm32f103c8'));
//   await uartBootUpload(t, image, { part: 'stm32f103c8' });
//
// Isomorphic ES module, no DOM.
import { ACK, NACK, INIT, BOOT, BOOT_PARTS } from './stm32-uart-boot.js';

const FLASH_BASE = 0x08000000;
const xor = bytes => bytes.reduce((a, b) => a ^ b, 0);

export class UartBootSim {
  /** soc: an Stm32 (createStm32); boot: its BOOT0 at 1 (the bootloader runs). */
  constructor(soc, { boot = true } = {}) {
    this.soc = soc;
    this.boot = boot;
    this.spec = BOOT_PARTS[soc.partId ?? Object.keys(BOOT_PARTS).find(k => BOOT_PARTS[k].name === soc.mcu.part.name)];
    this.f1 = !!this.spec.page;
    this.input = [];
    this.output = [];
    this.pending = [];      // the answers not read yet (as a transport)
    this.baud = 115200;
    this.found = false;
    this.started = false;   // Go: the program runs
    this.commands = [];     // the commands received, for the tests
    this.machine = this.run();
    this.want = this.machine.next().value;
  }

  // the transport

  async write(bytes) { this.pending.push(...this.feed(bytes)); }

  /** Bytes received: the bootloader's answers (core/stk500-sim.js simulatedPort's, a fake Web Serial port's). */
  feed(bytes) {
    if (!this.boot || this.started) return [];
    this.input.push(...bytes);
    while (this.input.length >= this.want) this.want = this.machine.next(this.input.splice(0, this.want)).value;
    return this.output.splice(0);
  }

  reset() {}

  async read(n) {
    if (this.pending.length < n) throw new Error('timeout');
    return this.pending.splice(0, n);
  }

  drain() { this.pending.length = 0; }
  async setSignals() {}
  async delay() {}

  // the bootloader

  send(...bytes) { this.output.push(...bytes); }

  /** The protocol, a generator: each `yield n` waits for n bytes and gets them. */
  *run() {
    for (;;) {
      const [b] = yield 1;
      if (!this.found) { if (b === INIT) { this.found = true; this.send(ACK); } continue; }
      if (b === INIT) { this.send(NACK); continue; }   // (found already)
      const [c] = yield 1;
      if ((b ^ 0xff) !== c) { this.send(NACK); continue; }
      this.commands.push(b);
      if (b === BOOT.GET) {
        const cmds = [0x00, 0x01, 0x02, 0x11, 0x21, 0x31, this.f1 ? 0x43 : 0x44, 0x63, 0x73, 0x82, 0x92];
        this.send(ACK, cmds.length, this.f1 ? 0x22 : 0x31, ...cmds, ACK);
      } else if (b === BOOT.GET_ID) this.send(ACK, 1, this.spec.pid >> 8, this.spec.pid & 0xff, ACK);
      else if (b === BOOT.READ) yield* this.readMemory();
      else if (b === BOOT.WRITE) yield* this.writeMemory();
      else if (b === BOOT.ERASE && this.f1) yield* this.erase(false);
      else if (b === BOOT.EXT_ERASE && !this.f1) yield* this.erase(true);
      else if (b === BOOT.GO) yield* this.go();
      else this.send(NACK);
    }
  }

  *address() {
    this.send(ACK);
    const a = yield 5;
    if (xor(a.slice(0, 4)) !== a[4]) { this.send(NACK); return null; }
    return ((a[0] << 24) | (a[1] << 16) | (a[2] << 8) | a[3]) >>> 0;
  }

  /** The flash's offset of [address, address + n), or -1 when it is not all in the flash. */
  offset(address, n) {
    const off = address - FLASH_BASE;
    return off >= 0 && off + n <= this.spec.flash ? off : -1;
  }

  *readMemory() {
    const address = yield* this.address();
    if (address === null) return;
    this.send(ACK);
    const [n1, c] = yield 2;
    const off = this.offset(address, n1 + 1);
    if ((n1 ^ 0xff) !== c || off < 0) { this.send(NACK); return; }
    this.send(ACK, ...this.soc.mcu.flash.bytes.subarray(off, off + n1 + 1));
  }

  *writeMemory() {
    const address = yield* this.address();
    if (address === null) return;
    this.send(ACK);
    const [n1] = yield 1;
    const data = yield n1 + 1, [sum] = yield 1;
    const off = this.offset(address, data.length), bytes = this.soc.mcu.flash.bytes;
    if (xor([n1, ...data]) !== sum || off < 0 || (address & 3) || (data.length & 3)) { this.send(NACK); return; }
    for (let i = 0; i < data.length; i += 2) {
      const old = bytes[off + i] | (bytes[off + i + 1] << 8), v = data[i] | (data[i + 1] << 8);
      if (this.f1 && old !== 0xffff && v !== 0) { this.send(NACK); return; }   // the FPEC's PGERR
    }
    for (let i = 0; i < data.length; i++) bytes[off + i] &= data[i];
    this.send(ACK);
  }

  *erase(extended) {
    this.send(ACK);
    const sizes = this.f1 ? Array.from({ length: this.spec.flash / this.spec.page }, () => this.spec.page) : this.spec.sectors.map(k => k * 1024);
    const starts = sizes.map((_, i) => sizes.slice(0, i).reduce((a, b) => a + b, 0));
    const bytes = this.soc.mcu.flash.bytes;
    let units;
    if (extended) {
      const h = yield 2, n = (h[0] << 8) | h[1];
      if (n >= 0xfff0) { const [s] = yield 1; if (n !== 0xffff || s !== 0) { this.send(NACK); return; } units = sizes.map((_, i) => i); }
      else {
        const body = yield 2 * (n + 1), [s] = yield 1;
        if (xor([...h, ...body]) !== s) { this.send(NACK); return; }
        units = Array.from({ length: n + 1 }, (_, i) => (body[2 * i] << 8) | body[2 * i + 1]);
      }
    } else {
      const [n] = yield 1;
      if (n === 0xff) { const [s] = yield 1; if (s !== 0) { this.send(NACK); return; } units = sizes.map((_, i) => i); }
      else {
        const body = yield n + 1, [s] = yield 1;
        if (xor([n, ...body]) !== s) { this.send(NACK); return; }
        units = body;
      }
    }
    if (units.some(u => u >= sizes.length)) { this.send(NACK); return; }
    for (const u of units) bytes.fill(0xff, starts[u], starts[u] + sizes[u]);
    this.send(ACK);
  }

  /** Go: the part reset, its program started from the vector table at the address. */
  *go() {
    const address = yield* this.address();
    if (address === null) return;
    if (this.offset(address, 8) < 0) { this.send(NACK); return; }
    this.send(ACK);
    this.soc.resetPeripherals();
    this.soc.cpu.reset();
    this.started = true;
  }
}
