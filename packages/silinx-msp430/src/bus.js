// silinx-msp430 - the device's memory as a bus (#6648): its bytes, the regions of its map (devices.js), the registers
// peripherals attach to it, and what a write to non-volatile memory does: the G2553's flash is written by its flash
// controller (flash.js: a CPU's write goes to it), the FR2433's FRAM is written as RAM unless SYSCFG0's PFWP (the program FRAM)
// or DFWP (the information FRAM) protects it.
//
// A word is little-endian at an even address (a word access at an odd address uses the even one, as the CPU does); an
// address word (20 bits, the MSP430X's .A) is two words, its bits 19:16 in the second's bits 3:0 (SLAU445 figure 4-30).
//
//   bus.attach(addr, { size: 1 | 2, read() -> value, write(value, mask), reset() })   a peripheral's register

import { regionOf } from './devices.js';

export class Bus {
  constructor(device, { log } = {}) {
    this.device = device;
    this.size = device.x ? 0x100000 : 0x10000;
    this.mask = this.size - 1;
    this.mem = new Uint8Array(this.size);
    this.regs = new Map();
    this.log = log ?? [];
    this.said = new Set();
    // the FRAM's write protection (SYSCFG0's PFWP and DFWP; system.js keeps them)
    this.protect = { main: true, info: true };
    // the G2553's flash controller (flash.js, #7362): a CPU's write to the flash, and while it is busy which addresses
    // read 0x3FFF
    this.nvmWrite = null;
    this.nvmHold = null;
    this.region = new Array(this.size >> 9);   // the region of each 512-byte page, for speed
    for (let p = 0; p < this.region.length; p++) this.region[p] = regionOf(device, p << 9);
    this.erase();
  }

  /** Every non-volatile byte erased (0xFF), the rest 0. */
  erase() {
    this.mem.fill(0);
    for (const r of this.device.regions) if (r.nvm || r.kind === 'rom') this.mem.fill(0xff, r.start, r.end + 1);
  }

  regionAt(addr) {
    const r = this.region[addr >> 9];
    return r && addr >= r.start && addr <= r.end ? r : regionOf(this.device, addr);
  }

  say(key, text) {
    if (this.said.has(key)) return;
    this.said.add(key);
    this.log.push(text);
  }

  /** A peripheral's register at addr: a byte register (size 1) or a word one (size 2, addr even). */
  attach(addr, reg) {
    const size = reg.size ?? 2;
    if (size === 2 && addr & 1) throw new Error(`a word register at an odd address, 0x${addr.toString(16)}`);
    this.regs.set(addr, { size, ...reg });
  }

  /** Every attached register's reset (a PUC's). */
  resetRegisters() {
    for (const r of this.regs.values()) r.reset?.();
  }

  read8(addr) {
    addr &= this.mask;
    let r = this.regs.get(addr);
    if (r?.size === 1) return r.read() & 0xff;
    r = this.regs.get(addr & ~1);
    if (r?.size === 2) return (r.read() >> ((addr & 1) * 8)) & 0xff;
    if (this.device.vacantRead !== undefined && !this.regionAt(addr)) return (this.device.vacantRead >> ((addr & 1) * 8)) & 0xff;
    if (this.nvmHold?.(addr)) return (0x3fff >> ((addr & 1) * 8)) & 0xff;
    return this.mem[addr];
  }

  read16(addr) {
    addr &= this.mask & ~1;
    const r = this.regs.get(addr);
    if (r?.size === 2) return r.read() & 0xffff;
    if (r || this.regs.has(addr + 1)) return this.read8(addr) | (this.read8(addr + 1) << 8);
    if (this.device.vacantRead !== undefined && !this.regionAt(addr)) return this.device.vacantRead;
    if (this.nvmHold?.(addr)) return 0x3fff;
    return this.mem[addr] | (this.mem[addr + 1] << 8);
  }

  /** An address word: 20 bits from two words. */
  read20(addr) {
    return this.read16(addr) | ((this.read16(addr + 2) & 0xf) << 16);
  }

  write8(addr, value) {
    addr &= this.mask;
    value &= 0xff;
    let r = this.regs.get(addr);
    if (r?.size === 1) { r.write?.(value, 0xff); return; }
    r = this.regs.get(addr & ~1);
    if (r?.size === 2) { const sh = (addr & 1) * 8; r.write?.(value << sh, 0xff << sh); return; }
    if (this.nvmWrite && this.regionAt(addr)?.nvm === 'flash') { this.nvmWrite(addr, value, 1); return; }
    if (this.writable(addr)) this.mem[addr] = value;
  }

  write16(addr, value) {
    addr &= this.mask & ~1;
    value &= 0xffff;
    const r = this.regs.get(addr);
    if (r?.size === 2) { r.write?.(value, 0xffff); return; }
    if (r || this.regs.has(addr + 1)) { this.write8(addr, value); this.write8(addr + 1, value >> 8); return; }
    if (this.nvmWrite && this.regionAt(addr)?.nvm === 'flash') { this.nvmWrite(addr, value, 2); return; }
    if (this.writable(addr)) { this.mem[addr] = value & 0xff; this.mem[addr + 1] = value >> 8; }
  }

  write20(addr, value) {
    this.write16(addr, value & 0xffff);
    this.write16(addr + 2, (value >> 16) & 0xf);
  }

  /** Whether the CPU's write reaches the byte at addr (else it is said once in the log, and lost). */
  writable(addr) {
    const r = this.regionAt(addr);
    const hex = addr.toString(16).toUpperCase().padStart(4, '0');
    if (!r) { this.say(`vacant ${addr >> 4}`, `a write to vacant memory at 0x${hex}, lost`); return false; }
    if (r.kind === 'rom') { this.say(`rom ${addr >> 8}`, `a write to the BSL's ROM at 0x${hex}, lost`); return false; }
    if (r.nvm === 'flash') { this.say('flash', `a write to the flash at 0x${hex} by the CPU, lost (the flash controller writes it)`); return false; }
    if (r.nvm === 'fram' && this.protect[r.kind]) {
      this.say(`fram ${r.kind}`, `a write to the ${r.kind === 'main' ? 'program' : 'information'} FRAM at 0x${hex} while SYSCFG0's ${r.kind === 'main' ? 'PFWP' : 'DFWP'} protects it, lost`);
      return false;
    }
    return true;
  }

  /** A program's bytes loaded as a programmer writes them (non-volatile memory included): [[address, byte], …] or
   *  a Map of them. Throws on a byte outside the device's memory. */
  load(bytes) {
    for (const [a, b] of bytes) {
      const r = this.regionAt(a);
      if (!r || a >= this.size || r.kind === 'rom' || r.kind.startsWith('periph') || r.kind === 'sfr') {
        throw new Error(`the program has a byte at 0x${a.toString(16).toUpperCase()}, outside the ${this.device.name}'s memory`);
      }
      this.mem[a] = b & 0xff;
    }
  }
}
