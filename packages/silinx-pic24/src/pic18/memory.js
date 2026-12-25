// silinx-pic24 - the PIC18FXX2's memories written by its program (#5506): the data EEPROM (DS39564C section 6), the mid-range's
// (../pic16/eeprom.js) with EECON1's own bits; and the program memory (section 5), a row of 64 bytes erased (FREE 1) or the
// eight holding registers written (FREE 0) at TBLPTR's address, each by the same sequence, the device halted 2 ms meanwhile,
// its peripherals running. A reset in either: WRERR, and the memory as it was.
//
// Where the data sheet is silent: a write only clears bits, as the erase first says; the holding registers are 0xFF after it;
// FREE is cleared and EEIF set at the end of both; an address past the memory is not written.
//
// Not modelled: the ID locations and the configuration registers written by the program (CFGS 1: said).

import { DataEeprom } from '../pic16/eeprom.js';

const RD = 0x01, WR = 0x02, WREN = 0x04, WRERR = 0x08, FREE = 0x10, CFGS = 0x40, EEPGD = 0x80;
const FLASH_TIME = 2e9;   // (ps: sections 5.4.1 and 5.5.1, parameter D133A)
const ROW = 64, BLOCK = 8;
const hex = (a) => `0x${a.toString(16).toUpperCase().padStart(4, '0')}`;

export class Memories extends DataEeprom {
  constructor(mcu, bytes) {
    super(mcu, bytes);
    this.flash = null;   // the program memory's write under way: its clock event
    // (EECON1, EEADR and EEDATA cannot be changed while the EEPROM is written, section 6.4)
    for (const name of ['EEADR', 'EEDATA']) mcu.register(name, { written: (v, old) => { if (this.writing) { this.busy(name); mcu.cpu.mem[mcu.regs[name]] = old; } } });
  }
  busy(name) { this.say(`${name} written while the EEPROM is being written (EECON1's WR 1): it keeps its value`, 'eeprom-busy'); }

  /** EECON1 written. */
  control(v, old) {
    const { cpu, regs } = this.mcu, { key } = this;
    this.key = null;
    // RD and WR are set by the program, cleared by the device alone; the rest is kept in a write
    cpu.mem[regs.EECON1] = this.writing ? old : v & (EEPGD | CFGS | FREE | WRERR | WREN);
    if (this.writing) { if (v !== old) this.busy('EECON1'); return; }
    const program = v & (EEPGD | CFGS), what = program ? 'program memory' : 'EEPROM';
    if (v & RD && !program) this.read();
    if (!(v & WR)) return;
    if (!(old & WREN)) this.say(`EECON1's WR set with WREN 0: the ${what} is not written`, 'eeprom-wren');
    else if (key?.value !== 0xaa || cpu.now - key.at !== 1) this.say(`EECON1's WR set without 55h and AAh written to EECON2 right before it, with no interrupt between: the ${what} is not written`, 'eeprom-key');
    else if (!program) this.write();
    else if (v & CFGS) this.say('the configuration registers written by the program (EECON1\'s CFGS) are not emulated: nothing is written', 'config-write');
    else this.program(v & FREE);
  }

  // the row erased, or the holding registers written, where TBLPTR points; the device halted till then
  program(erase) {
    const { mcu } = this, { cpu, regs } = mcu, size = erase ? ROW : BLOCK;
    const pointer = (mcu.get('TBLPTRU') << 16) | (mcu.get('TBLPTRH') << 8) | mcu.get('TBLPTRL'), at = pointer & ~(size - 1);
    if (at >= mcu.device.flashBytes) {
      this.say(`a write at ${hex(at)}, past the ${mcu.device.name}'s program memory: nothing is written`, 'flash-address');
      return;
    }
    if (cpu.writeProtected(at)) {
      this.say(`a write at ${hex(at)}, in a block of the program memory that the configuration protects (WRT): nothing is written`, 'flash-protected');
      return;
    }
    cpu.mem[regs.EECON1] |= WR;
    const end = mcu.timeAt(cpu.now) + FLASH_TIME;
    this.flash = mcu.scheduleTime(end, () => {
      for (let i = 0; i < size; i += 2) {
        const w = (at + i) >> 1;
        cpu.prog[w] = erase ? 0xffff : cpu.prog[w] & (cpu.holding[i] | (cpu.holding[i + 1] << 8));
      }
      if (!erase) cpu.holding.fill(0xff);
      this.flash = null;
      cpu.halted = false;
      cpu.mem[regs.EECON1] &= ~(WR | FREE);
      cpu.setFlag(regs[this.flag[0]], this.flag[1]);
    });
    cpu.halted = true;
  }

  reset() {
    super.reset();
    if (!this.flash) return;
    this.mcu.cancel(this.flash);
    this.flash = null;
    this.mcu.cpu.mem[this.mcu.regs.EECON1] |= WRERR;
  }
}
