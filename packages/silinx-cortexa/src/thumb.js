// silinx-cortexa - the Thumb state's instruction at the PC (#4690; DDI 0406C A6, "Thumb instruction set encoding", and
// A2.5.2, the IT block): one halfword or two fetched, its condition looked at in an IT block, then run by thumb16.js or
// thumb32.js. They decode and check what the Thumb encoding has of its own (its registers' rules, its immediates, the flags
// a 16-bit instruction sets out of an IT block only) and leave the operation to the ARM state's functions.
import { thumb16 } from './thumb16.js';
import { thumb32 } from './thumb32.js';

export function thumb(cpu) {
  const psr = cpu.psr, pc = cpu.pc, it = psr.it;
  cpu.it = it;                        // (put back when the instruction is not run: cpu.js)
  let w = cpu.fetch(pc, 2);
  cpu.word = w;
  const wide = w >= 0xe800;
  if (wide) cpu.word = w = ((w << 16) | cpu.fetch(pc + 2, 2)) >>> 0;
  cpu.next = (pc + (wide ? 4 : 2)) >>> 0;
  cpu.r[15] = pc + 4;
  if (it) {
    // ITAdvance: the block's next condition, or its end
    psr.it = it & 7 ? (it & 0xe0) | ((it << 1) & 31) : 0;
    const cond = it >>> 4;
    if (cond < 14 && !cpu.holds(cond) && !anyway(w)) return;
  }
  if (wide) thumb32(cpu, w, it); else thumb16(cpu, w, it);
}

// what an IT block does not make conditional: BKPT, and what may not be in one (which stops the run), IT, CBZ, CPS, SETEND
// and the conditional branches
const anyway = (w) => (w < 0x10000
  ? (w & 0xff00) === 0xbe00 || ((w & 0xff00) === 0xbf00 && w & 15) || (w & 0xf500) === 0xb100 || (w & 0xffc0) === 0xb640
    || ((w & 0xf000) === 0xd000 && (w & 0x0e00) !== 0x0e00)
  : ((w & 0xf800d000) >>> 0 === 0xf0008000 && (w & 0x03800000) !== 0x03800000) || ((w & 0xffffd000) >>> 0 === 0xf3af8000 && (w & 0x700)));
