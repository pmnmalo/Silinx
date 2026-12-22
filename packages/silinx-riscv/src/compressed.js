// silinx-riscv - the C extension (#9232): a 16-bit instruction expanded into the 32-bit one it stands for, as the
// Unprivileged Architecture's chapter on "C" gives each (its RV32 forms; the registers' x8-x15 fields, the scattered
// immediates). A reserved encoding, one of RV64's or of the floating-point extensions', gives 0, which is no
// instruction: the core raises an illegal instruction. A hint (c.li to x0, c.addi with no immediate…) expands into an
// instruction that changes nothing, as the standard says.

// the 32-bit formats
const I = (op, f3, rd, rs1, imm) => ((imm & 0xfff) << 20) | (rs1 << 15) | (f3 << 12) | (rd << 7) | op;
const R = (f7, f3, rd, rs1, rs2) => (f7 << 25) | (rs2 << 20) | (rs1 << 15) | (f3 << 12) | (rd << 7) | 0x33;
const S = (f3, rs1, rs2, imm) => (((imm >> 5) & 0x7f) << 25) | (rs2 << 20) | (rs1 << 15) | (f3 << 12) | ((imm & 31) << 7) | 0x23;
const B = (f3, rs1, imm) => (((imm >> 12) & 1) << 31) | (((imm >> 5) & 0x3f) << 25) | (rs1 << 15) | (f3 << 12)
  | (((imm >> 1) & 15) << 8) | (((imm >> 11) & 1) << 7) | 0x63;
const J = (rd, imm) => (((imm >> 20) & 1) << 31) | (((imm >> 1) & 0x3ff) << 21) | (((imm >> 11) & 1) << 20)
  | (((imm >> 12) & 0xff) << 12) | (rd << 7) | 0x6f;

const OP_IMM = 0x13, LOAD = 0x03, JALR = 0x67, LUI = 0x37, EBREAK = 0x00100073;

/** The 32-bit instruction (unsigned) a 16-bit one stands for, 0 when it is none. */
export function expand(h) {
  const f3 = h >>> 13, rd = (h >>> 7) & 31, rs2 = (h >>> 2) & 31;
  const p1 = 8 + ((h >>> 7) & 7), p2 = 8 + ((h >>> 2) & 7);   // rd' or rs1' in bits 9:7, rd' or rs2' in 4:2
  const imm6 = ((h << 19) >> 31 << 5) | rs2;                   // bit 12 the sign, bits 6:2
  switch (((h & 3) << 3) | f3) {
    // quadrant 0
    case 0b00000: {   // c.addi4spn: addi rd', sp, nzuimm
      const u = ((h >>> 7) & 0x30) | ((h >>> 1) & 0x3c0) | ((h >>> 4) & 4) | ((h >>> 2) & 8);
      return u ? I(OP_IMM, 0, p2, 2, u) >>> 0 : 0;
    }
    case 0b00010: return I(LOAD, 2, p2, p1, wordOffset(h)) >>> 0;   // c.lw
    case 0b00110: return S(2, p1, p2, wordOffset(h)) >>> 0;         // c.sw
    // quadrant 1
    case 0b01000: return I(OP_IMM, 0, rd, rd, imm6) >>> 0;   // c.addi, c.nop
    case 0b01001: return J(1, jump(h)) >>> 0;                // c.jal
    case 0b01010: return I(OP_IMM, 0, rd, 0, imm6) >>> 0;    // c.li
    case 0b01011: {   // c.addi16sp, c.lui: an immediate of 0 is reserved
      if (rd === 2) {
        const s = ((h << 19) >> 31 << 9) | ((h >>> 2) & 0x10) | ((h << 1) & 0x40) | ((h << 4) & 0x180) | ((h << 3) & 0x20);
        return s ? I(OP_IMM, 0, 2, 2, s) >>> 0 : 0;
      }
      return imm6 ? ((imm6 << 12) | (rd << 7) | LUI) >>> 0 : 0;
    }
    case 0b01100: return arithmetic(h, p1, p2, imm6);
    case 0b01101: return J(0, jump(h)) >>> 0;                // c.j
    case 0b01110: return B(0, p1, branch(h)) >>> 0;          // c.beqz
    case 0b01111: return B(1, p1, branch(h)) >>> 0;          // c.bnez
    // quadrant 2
    case 0b10000: return h & 0x1000 ? 0 : I(OP_IMM, 1, rd, rd, rs2) >>> 0;   // c.slli (a shift of 32 or more: none on RV32)
    case 0b10010:   // c.lwsp (to x0: reserved)
      return rd ? I(LOAD, 2, rd, 2, ((h >>> 7) & 0x20) | ((h >>> 2) & 0x1c) | ((h << 4) & 0xc0)) >>> 0 : 0;
    case 0b10100:
      if (!(h & 0x1000)) {
        if (rs2) return R(0, 0, rd, 0, rs2) >>> 0;            // c.mv
        return rd ? I(JALR, 0, 0, rd, 0) >>> 0 : 0;          // c.jr
      }
      if (rs2) return R(0, 0, rd, rd, rs2) >>> 0;             // c.add
      return rd ? I(JALR, 0, 1, rd, 0) >>> 0 : EBREAK;       // c.jalr, c.ebreak
    case 0b10110: return S(2, 2, rs2, ((h >>> 7) & 0x3c) | ((h >>> 1) & 0xc0)) >>> 0;   // c.swsp
    default: return 0;   // the floating-point loads and stores, a reserved quadrant 0
  }
}

/** c.srli, c.srai, c.andi, c.sub, c.xor, c.or, c.and. */
function arithmetic(h, rd, rs2, imm6) {
  switch ((h >>> 10) & 3) {
    case 0: return h & 0x1000 ? 0 : I(OP_IMM, 5, rd, rd, imm6 & 31) >>> 0;
    case 1: return h & 0x1000 ? 0 : I(OP_IMM, 5, rd, rd, 0x400 | (imm6 & 31)) >>> 0;
    case 2: return I(OP_IMM, 7, rd, rd, imm6) >>> 0;
    default:
      if (h & 0x1000) return 0;   // c.subw, c.addw: RV64's
      switch ((h >>> 5) & 3) {
        case 0: return R(0x20, 0, rd, rd, rs2) >>> 0;
        case 1: return R(0, 4, rd, rd, rs2) >>> 0;
        case 2: return R(0, 6, rd, rd, rs2) >>> 0;
        default: return R(0, 7, rd, rd, rs2) >>> 0;
      }
  }
}

/** c.lw's and c.sw's offset: uimm[5:3] in bits 12:10, uimm[2] in 6, uimm[6] in 5. */
const wordOffset = (h) => ((h >>> 7) & 0x38) | ((h >>> 4) & 4) | ((h << 1) & 0x40);

/** c.j's and c.jal's offset: imm[11|4|9:8|10|6|7|3:1|5] in bits 12:2. */
const jump = (h) => ((h << 19) >> 31 << 11) | ((h >>> 7) & 0x10) | ((h >>> 1) & 0x300) | ((h << 2) & 0x400)
  | ((h >>> 1) & 0x40) | ((h << 1) & 0x80) | ((h >>> 2) & 0xe) | ((h << 3) & 0x20);

/** c.beqz's and c.bnez's offset: imm[8|4:3] in bits 12:10, imm[7:6|2:1|5] in 6:2. */
const branch = (h) => ((h << 19) >> 31 << 8) | ((h >>> 7) & 0x18) | ((h << 1) & 0xc0) | ((h >>> 2) & 6) | ((h << 3) & 0x20);
