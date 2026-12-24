// silinx-pic24 - the PIC16F62XA's data EEPROM (#10068, DS40044G section 13): EEADR and EEDATA, a read at once (RD), a write
// (WR) only right after 55h and AAh written to EECON2 in the data sheet's own sequence, with WREN, done 4 ms later (parameter
// D122's typical value, 8 at most) with EEIF; it goes on in Sleep. A reset in it: WRERR, and the byte as it was.
//
// Where the data sheet is silent: an address past the memory (the 628A's EEADR bit 7) reads as 0 and is not written; the
// address and the data are taken when the write starts.
//
// Not modelled: the write protection by the configuration word's CPD (a programmer's only), the memory's wear.

const RD = 0x01, WR = 0x02, WREN = 0x04, WRERR = 0x08, EEIF = 0x80;
const WRITE_TIME = 4e9;   // (ps)

export class DataEeprom {
  /** bytes: its contents (a .hex's; erased, 0xFF, past them). */
  constructor(mcu, bytes = []) {
    this.mcu = mcu;
    this.bytes = new Uint8Array(mcu.device.eepromBytes).fill(0xff);
    this.bytes.set(Array.from(bytes).slice(0, this.bytes.length));
    this.writing = null;   // the write under way: { address, value, event }
    this.key = null;       // the sequence so far: { value (55h or AAh), at (its cycle) }
    mcu.register('EECON1', { written: (v, old) => this.control(v, old) });
    mcu.register('EECON2', { written: () => {} });
    const a = mcu.regs.EECON2, own = mcu.cpu.writeHooks[a];
    mcu.cpu.writeHooks[a] = (v, old) => { this.unlock(v); return own(v, old); };
  }

  say(text, once) { this.mcu.cpu.say('warning', text, once); }

  // (example 13-2: a literal moved in and out, two cycles from one to the other)
  unlock(v) {
    const at = this.mcu.cpu.now, first = this.key;
    this.key = v === 0x55 || (v === 0xaa && first?.value === 0x55 && at - first.at === 2) ? { value: v, at } : null;
  }

  control(v, old) {
    const { cpu, regs } = this.mcu, key = this.key;
    this.key = null;
    // RD and WR are set by the program, cleared by the device alone
    cpu.mem[regs.EECON1] = (v & (WRERR | WREN)) | (this.writing ? WR : 0);
    if (v & RD) this.read();
    if (!(v & WR) || this.writing) return;
    if (!(old & WREN)) this.say('EECON1\'s WR set with WREN 0: the EEPROM is not written', 'eeprom-wren');
    else if (key?.value !== 0xaa || cpu.now - key.at !== 1) this.say('EECON1\'s WR set without 55h and AAh written to EECON2 right before it, with no interrupt between: the EEPROM is not written', 'eeprom-key');
    else this.write();
  }

  // the address in EEADR, or null
  address() {
    const a = this.mcu.get('EEADR');
    if (a < this.bytes.length) return a;
    this.say(`EEADR 0x${a.toString(16).toUpperCase()} is past the ${this.mcu.device.name}'s ${this.bytes.length} bytes of EEPROM: it reads as 0 and is not written`, 'eeprom-address');
    return null;
  }
  read() { const a = this.address(); this.mcu.cpu.mem[this.mcu.regs.EEDATA] = a === null ? 0 : this.bytes[a]; }

  write() {
    const { mcu } = this, address = this.address();
    if (address === null) return;
    mcu.cpu.mem[mcu.regs.EECON1] |= WR;
    this.writing = { address, value: mcu.get('EEDATA'), event: mcu.scheduleTime(mcu.eventTime + WRITE_TIME, () => this.done()) };
  }
  done() {
    const { cpu, regs } = this.mcu;
    this.bytes[this.writing.address] = this.writing.value;
    this.writing = null;
    cpu.mem[regs.EECON1] &= ~WR;
    cpu.setFlag(regs.PIR1, EEIF);
  }

  reset() {
    this.key = null;
    if (!this.writing) return;
    this.mcu.cancel(this.writing.event);
    this.writing = null;
    this.mcu.cpu.mem[this.mcu.regs.EECON1] |= WRERR;
  }
}
