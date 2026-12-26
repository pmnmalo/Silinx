// silinx-pic24 - the dsPIC33's core (#5506): the PIC24's (cpu.js) with the DSP engine's instructions (exec.js), the
// dsPIC33E's own ones and its cycles (flow.js), the DO loop in hardware, the X and Y data spaces and their modulo and bit-reversed addressing (agu.js), and the CPU's
// registers they add. A PIC24 loads the same cpu.js and none of this.
//
//   const cpu = new DspCPU(program, { chip: MU810 });
//
// chip: its memory map (mu810-map.js; none: the PIC24FJ1024GB610's). ySpace: the Y data space's first and last byte
// addresses (the chip's; none: no check): there an X prefetch reads 0, and outside it a Y one.

import { CPU } from '../cpu.js';
import { OPS } from '../decode.js';
import { dspOps } from './exec.js';
import { SFA, dspFlowOps, takeSfa } from './flow.js';
import { aguOf } from './agu.js';
import { OA, OB, SA, SB, OAB, SAB, DA, EDT, DL_MASK, DL_SHIFT, SATDW, DIV0ERR, combined } from './acc.js';
import { SFR, RA, IPL_MASK, IPL3, NSTDIS, TRAP } from '../device.js';

/** The registers a dsPIC's CPU has and a PIC24's has not (the dsPIC33E's data sheet's register map). */
export const DSP_SFR = {
  ACCAL: 0x22, ACCAH: 0x24, ACCAU: 0x26, ACCBL: 0x28, ACCBH: 0x2a, ACCBU: 0x2c,
  DCOUNT: 0x38, DOSTARTL: 0x3a, DOSTARTH: 0x3c, DOENDL: 0x3e, DOENDH: 0x40,
  MODCON: 0x46, XMODSRT: 0x48, XMODEND: 0x4a, YMODSRT: 0x4c, YMODEND: 0x4e, XBREV: 0x50,
};
const SRW = SFR.SR >> 1, CORW = SFR.CORCON >> 1, DCW = DSP_SFR.DCOUNT >> 1, DSW = DSP_SFR.DOSTARTL >> 1, DEW = DSP_SFR.DOENDL >> 1;
const DSRPAG = SFR.DSRPAG >> 1, DSWPAG = SFR.DSWPAG >> 1;
const DO_LEVELS = 4, DOOVR = 0x0010, VAR = 0x8000;
const CPU_SFR_END = 0x59;   // (the CPU's own registers: read in one cycle, any other SFR in two)
const s16 = (v) => (v << 16) >> 16, hex = (v, n = 4) => v.toString(16).toUpperCase().padStart(n, '0');

// DO #lit15, end (0x08, op<15> 0) and DO Wn, end (0x088000): two words, the second the end's offset; the loop's
// instructions count + 1 times
function doLoop(cpu, op) {
  if (op & 0x8000 && op & 0x7ff0) return cpu.illegal(op);
  const start = (cpu.npc + 2) & 0x7ffffe, end = (start + 2 * s16(cpu.progWord(cpu.npc))) & 0x7ffffe;
  cpu.enterDo(op & 0x8000 ? cpu.mem[op & 15] : op & 0x7fff, start, end);
  cpu.npc = start;
  cpu.cyc = 2;
}

const DSP_OPS = [...OPS];
dspOps(DSP_OPS);
dspFlowOps(DSP_OPS);
DSP_OPS[0x08] = doLoop;

export class DspCPU extends CPU {
  constructor(program = [], { ySpace, ...opts } = {}) {
    super(program, opts);
    const { flashEnd, sfrEnd, ramStart, dataBytes, ints } = this.chip;
    Object.assign(this, { flashEnd, sfrEnd, ramStart, dataBytes, intsLo: Math.min(ints.IFS0, ints.INTCON1), intsHi: ints.INTTREG });
    this.ops = DSP_OPS;
    this.raBeforeLast = true;   // (RA 0 in a REPEAT's last turn: DS70359 figure 2-19)
    this.ySpace = ySpace ?? this.chip.ySpace ?? null;
  }

  reset(cause) {
    this.doStack = [];       // the outer DO loops: { count, start, end, edt }
    this.edt = false;        // EDT set: true, this turn the loop's last; 'next', the one after it
    this.framed = false;     // the address being used is W15's, or W14's while SFA: never paged
    this.paging = true;      // the address being worked out is the data memory's (a table instruction's is not)
    this.crossed = null;     // the instruction's read pointer left its page: { up, post }
    this.turned = null;      // the pages to turn once its access is done: [[DSRPAG or DSWPAG, page], …]
    this.agu = null;         // the modulo and bit-reversed addressing, while on (agu.js)
    super.reset(cause);
    this.mem[CORW] = SATDW;
    this.mem[DSRPAG] = this.mem[DSWPAG] = 1;   // (DS70616G's CPU core map: the PIC24F's are 0)
    this.mem[DSP_SFR.XMODEND >> 1] = this.mem[DSP_SFR.YMODEND >> 1] = 1;   // (their bit 0 always 1)
  }

  // ---- the DO loop: the innermost's in DCOUNT, DOSTART and DOEND, its level in CORCON's DL, DA while one runs
  get doLevel() { return (this.mem[CORW] & DL_MASK) >> DL_SHIFT; }
  setDo(level, { count, start, end }) {
    const m = this.mem;
    m[DCW] = count;
    m[DSW] = start; m[DSW + 1] = start >> 16;
    m[DEW] = end; m[DEW + 1] = end >> 16;
    m[CORW] = (m[CORW] & ~DL_MASK) | (level << DL_SHIFT);
    m[SRW] = level ? m[SRW] | DA : m[SRW] & ~DA;
  }
  get doRegs() {
    const m = this.mem;
    return { count: m[DCW], start: (m[DSW + 1] << 16) | m[DSW], end: (m[DEW + 1] << 16) | m[DEW] };
  }
  enterDo(count, start, end) {
    const level = this.doLevel;
    if (level === DO_LEVELS) { this.doOverflow(); return; }
    if (level) this.doStack.push({ ...this.doRegs, edt: this.edt });
    this.edt = false;
    this.setDo(level + 1, { count, start, end });
  }
  // a fifth loop in four: the loops as they were, the DO stack's overflow a software trap
  doOverflow() {
    this.mem[this.chip.ints.INTCON3 >> 1] |= DOOVR;
    this.trap(TRAP.SOFT, `a DO loop in ${DO_LEVELS} others`);
  }
  // the innermost loop's last instruction done: again from its start, or out of it, back to the outer one's registers
  endOfDo() {
    if (this.mem[DCW] && this.edt !== true) {
      if (this.edt) this.edt = true;
      this.mem[DCW]--;
      this.pc = (this.mem[DSW + 1] << 16) | this.mem[DSW];
      return;
    }
    const level = this.doLevel, outer = level > 1 ? this.doStack.pop() : this.doRegs;
    this.edt = outer.edt ?? false;
    this.setDo(level - 1, outer);
  }

  step() {
    this.framed = false;
    this.npc = -1;           // (an exception's entry, or a cycle asleep, runs no instruction)
    const n = this.mem[SRW] & DA ? this.stepInDo() : super.step();
    if (this.crossed !== null || this.turned !== null) this.endOfTurn();
    return n;
  }
  stepInDo() {
    const end = (this.mem[DEW + 1] << 16) | this.mem[DEW], last = this.pc === end;
    const n = super.step();
    if (last && this.npc === end + 2 && this.pc === end + 2) this.endOfDo();
    return n;
  }

  /** An exception's entry: 13 cycles, or with CORCON's VAR 9 to 13 (DS70000600 3.4.2), the least taken. */
  get entryCycles() { return this.mem[CORW] & VAR ? 9 : 13; }

  // ---- the stack: an exception's entry (no instruction running) pushes SFA with its return address, the first word;
  // a return finds it in the last it pops
  push(v) {
    if (this.npc === -1) { this.npc = -2; v |= takeSfa(this); }
    this.framed = true;
    super.push(v);
    this.framed = false;
  }
  pop() {
    this.framed = true;
    this.popped = super.pop();
    this.framed = false;
    return this.popped;
  }
  stackCheck(ea) {
    if ((this.splimSet && ea > this.mem[SFR.SPLIM >> 1]) || ea < this.ramStart)
      this.trap(TRAP.STKERR, `the stack pointer at 0x${hex(ea)} (SPLIM 0x${hex(this.mem[SFR.SPLIM >> 1])})`);
  }

  // ---- the cycles the memories take: a program memory's word read as data 4 more, an SFR outside the CPU's 1 more
  get psvCost() { return 4; }
  set psvCost(v) {}
  rdSfr(a) {
    if (a > CPU_SFR_END) this.stall++;
    return super.rdSfr(a);
  }

  // ---- the data bus on the chip's map: its registers and its RAM; above 0x7FFF the page DSRPAG or DSWPAG names, page 1
  // for W15 and a frame's W14 (DS70616G 4.4); an address with no memory reads 0
  ptr(n, source) {
    this.framed = n === 15 || (n === 14 && (this.mem[CORW] & SFA) !== 0);
    return super.ptr(n, source);
  }
  rd(ea, B) {
    ea &= 0xffff;
    if (!B && ea & 1) { this.trap(TRAP.ADDRERR, `a word read at the odd address 0x${hex(ea)}`); return 0; }
    if (ea & 0x8000 && !this.framed) return this.rdEds(ea, B);
    const v = ea <= this.sfrEnd ? this.rdSfr(ea & 0xfffe) : ea < this.dataBytes ? this.mem[ea >> 1] : 0;
    return B ? (ea & 1 ? v >> 8 : v & 0xff) : v;
  }
  rdEds(ea, B) {
    if (this.mem[SFR.DSRPAG >> 1] !== 1) return super.rdEds(ea, B);
    const v = ea < this.dataBytes ? this.mem[ea >> 1] : 0;
    return B ? (ea & 1 ? v >> 8 : v & 0xff) : v;
  }
  wr(ea, v, B) {
    ea &= 0xffff;
    if (!B && ea & 1) { this.trap(TRAP.ADDRERR, `a word write at the odd address 0x${hex(ea)}`); return; }
    if (ea & 0x8000 && !this.framed && this.mem[SFR.DSWPAG >> 1] !== 1) { this.wrEds(ea, v, B); return; }
    const mask = B ? (ea & 1 ? 0xff00 : 0x00ff) : 0xffff, val = B ? (ea & 1 ? (v & 0xff) << 8 : v & 0xff) : v & 0xffff;
    if (ea <= this.sfrEnd) this.wrSfr(ea & 0xfffe, val, mask);
    else if (ea < this.dataBytes) this.mem[ea >> 1] = (this.mem[ea >> 1] & ~mask) | val;
  }
  wrSfr(a, val, mask) {
    if (a < 0x56) { super.wrSfr(a, val, mask); return; }
    const old = this.mem[a >> 1], nv = (old & ~mask) | val, h = this.writeHooks[a];
    if (h && h(nv, old, a, mask)) return;
    // (IFSx, IECx, IPCx and INTCONx: the controller's addresses, which are the chip's)
    if (a >= this.intsLo && a <= this.intsHi) this.wrInt(a, nv); else this.mem[a >> 1] = nv;
  }

  // ---- the program memory: the flash; past it, 0
  progWord(addr) { return addr <= this.flashEnd ? this.prog[addr >> 1] : this.configSpace.get(addr & 0xfffffe) ?? 0; }
  fetch(pc) {
    if (pc <= this.flashEnd) return this.prog[pc >> 1];
    this.trap(TRAP.ADDRERR, `an instruction fetched at 0x${hex(pc, 6)}, outside the program memory`);
    return 0;
  }

  // ---- the addresses: a pointer's step, or an offset from it, as modulo and bit-reversed addressing have them
  mod(n, v, dest, post) {
    const a = this.mem[n], up = v > a;
    let to = (this.agu === null ? v : this.agu.step(n, a, v - a, dest)) & 0xffff;
    if (a & 0x8000 && !(to & 0x8000) && !this.framed && this.paging) {
      if (this.agu?.owns(n, dest)) to |= 0x8000;
      else {
        if (!dest) this.crossed = { up, post };
        if (this.turn(dest ? DSWPAG : DSRPAG, up, post)) to |= 0x8000;
      }
    }
    return super.mod(n, to, dest);
  }
  /** A pointer given its next address, already worked out (a prefetch's, the write-back's). */
  point(n, v, dest) { super.mod(n, v, dest); }
  offset(n, a, d, reg) {
    const to = this.agu === null ? super.offset(n, a, d) : this.agu.x(n, a, s16(d));
    return reg && a & 0x8000 && !this.framed && this.paging ? to | 0x8000 : to;
  }

  // ---- a pointer pre- or post-modified out of its page (DS70616G 4.4, table 4-73): the next page's or the one before's,
  // its register turned (a post-modified one's after its access), true; at an end of the pages (0x1FF, 0x3FF, 1, 0x200; page 0
  // is none) the page stays and the address is the base data space's, false. A register offset, modulo and bit-reversed addressing
  // wrap in the page. The table has no line for a write below page 1: as a read's.
  turn(reg, up, post) {
    const page = this.mem[reg];
    if (page === 0 || (up ? (page & 0x1ff) === 0x1ff : page === 1 || page === 0x200)) return false;
    const to = up ? page + 1 : page - 1;
    if (post) (this.turned ??= []).push([reg, to]); else this.mem[reg] = to;
    return true;
  }
  /** An operand about to be written back where it was read: DSWPAG turned as DSRPAG was. */
  turnWrite() { if (this.crossed !== null) this.turn(DSWPAG, this.crossed.up, this.crossed.post); }
  endOfTurn() {
    for (const [reg, page] of this.turned ?? []) this.mem[reg] = page;
    this.crossed = this.turned = null;
  }

  // ---- the X and Y data spaces, as the prefetches read them
  inY(ea) { return ea >= this.ySpace[0] && ea <= this.ySpace[1]; }
  readX(ea) {
    if (this.ySpace && this.inY(ea)) { this.say('warning', `an X prefetch at 0x${ea.toString(16)}, in the Y data space: it reads 0`, 'x-in-y'); return 0; }
    return this.rd(ea, 0);
  }
  readY(ea) {
    if (this.ySpace && !this.inY(ea)) { this.say('warning', `a Y prefetch at 0x${ea.toString(16)}, outside the Y data space: it reads 0`, 'y-in-x'); return 0; }
    return this.rd(ea, 0);
  }

  divideByZero() { this.mem[this.chip.ints.INTCON1 >> 1] |= DIV0ERR; super.divideByZero(); }

  // ---- the registers
  get sr() { return this.mem[SRW]; }
  set sr(v) { this.mem[SRW] = combined(v & 0xffff); this.intDirty = true; }

  wrCore(a, v, old) {
    const w = a >> 1, m = this.mem;
    switch (a) {
      case DSP_SFR.ACCAU: case DSP_SFR.ACCBU: m[w] = (v << 24) >> 24; return;
      case DSP_SFR.ACCAL: case DSP_SFR.ACCAH: case DSP_SFR.ACCBL: case DSP_SFR.ACCBH: case DSP_SFR.DCOUNT: case SFR.RCOUNT: m[w] = v; return;
      // (DOSTART is read-only: the default's)
      case DSP_SFR.DOENDL: m[w] = v & 0xfffe; return;
      case DSP_SFR.DOENDH: m[w] = v & 0x3f; return;
      case DSP_SFR.MODCON: m[w] = v & 0xcfff; break;
      case DSP_SFR.XMODSRT: case DSP_SFR.YMODSRT: m[w] = v & 0xfffe; break;
      case DSP_SFR.XMODEND: case DSP_SFR.YMODEND: m[w] = v | 1; break;
      case DSP_SFR.XBREV: m[w] = v; break;
      case SFR.SR: {
        const keep = RA | DA | (m[this.chip.ints.INTCON1 >> 1] & NSTDIS ? IPL_MASK : 0);
        let nv = (v & ~keep) | (old & keep);
        if (old & SAB && !(v & SAB)) nv &= ~(SA | SB);
        if (old & OAB && !(v & OAB)) nv &= ~(OA | OB);
        m[w] = combined(nv);
        this.intDirty = true;
        return;
      }
      case SFR.CORCON:
        // (from the loop's last two instructions, the turn after this one its last: DS70359 2.9.2, Early Termination)
        if (v & EDT && this.edt !== true) this.edt = this.pc === this.doRegs.end || this.pc === this.doRegs.end - 2 ? 'next' : true;
        m[w] = (v & 0xb0f3) | (old & (DL_MASK | SFA | (v & IPL3)));
        this.intDirty = true;
        return;
      default: super.wrCore(a, v, old); return;
    }
    this.agu = aguOf(this);
  }

  pageHelp(reg) { return `. Set ${reg} to the variable's page first (1 for the RAM above 0x7FFF)`; }

  save() { return { ...super.save(), doStack: this.doStack.map((l) => ({ ...l })), edt: this.edt }; }
  restore(s) {
    super.restore(s);
    this.doStack = s.doStack.map((l) => ({ ...l }));
    this.edt = s.edt;
    this.agu = aguOf(this);
  }
}
