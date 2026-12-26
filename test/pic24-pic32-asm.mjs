// Test helper (not a test file): a small assembler for the PIC32's trace programs (#10976), over test/pic24-pic32-lib.mjs's
// tables of the instructions' bit fields.
//
//   label: ADDIU t0, zero, -5       MIPS32, a register by its name, a peripheral's register as an address by its own
//   LW t1, 4(s0)      BEQ t0, t1, label      EXT t0, t1, 4, 8 (position, size)      MFC0 t0, EPC
//   .org 0x9D000180    .word 0x1234    .mips16 (then x, y by their names, e.g. ADDU3's v0, v1, a0)    .mips32
//   li t0, 0x12345678 (LUI, ORI always)    put LATA, 0x55 (k1 the address, k0 the value: 4 instructions)    get t0, PORTA (3)
//   watch TRISA LATA                the peripheral registers its trace has too
import { Pic32Mcu, writeHex } from '../packages/silinx-pic24/src/pic32/index.js';
import { M32, M16, m32, m16, x3, bytes32, bytes16, wide16, jal16, chip, CONFIG } from './pic24-pic32-lib.mjs';

export const REGS = 'zero at v0 v1 a0 a1 a2 a3 t0 t1 t2 t3 t4 t5 t6 t7 s0 s1 s2 s3 s4 s5 s6 s7 t8 t9 k0 k1 gp sp fp ra'.split(' ');
/** Coprocessor 0's registers by the names MDB prints them by: [number, select, the core's field]. */
export const CP0 = { HWREna: [7, 0], BadVAddr: [8, 0], Count: [9, 0], Compare: [11, 0], Status: [12, 0], IntCtl: [12, 1], SRSCtl: [12, 2], SRSMap: [12, 3], Cause: [13, 0], EPC: [14, 0],
  PRId: [15, 0], EBase: [15, 1], Config: [16, 0], Config1: [16, 1], Config2: [16, 2], Config3: [16, 3], Debug: [23, 0], DEPC: [24, 0], ErrorEPC: [30, 0], DeSave: [31, 0] };
const names = chip();
export const sfrAddress = (n) => (0xbf800000 + names.sfrs.offsetOf(n)) >>> 0;
const isSfr = (n) => { try { return names.sfrs.offsetOf(n) != null; } catch { return false; } };

const FORMS = [
  ['d s t', 'ADD ADDU SUB SUBU AND OR XOR NOR SLT SLTU MOVZ MOVN MUL'], ['d t a', 'SLL SRL SRA ROTR'], ['d t s', 'SLLV SRLV SRAV ROTRV'],
  ['t s i', 'ADDI ADDIU SLTI SLTIU ANDI ORI XORI'], ['t i', 'LUI'], ['t m', 'LB LH LWL LW LBU LHU LWR SB SH SWL SW SWR LL SC'],
  ['s t b', 'BEQ BNE BEQL BNEL'], ['s b', 'BLEZ BGTZ BLEZL BGTZL BLTZ BGEZ BLTZL BGEZL BLTZAL BGEZAL BLTZALL BGEZALL'],
  ['s t', 'MULT MULTU DIV DIVU MADD MADDU MSUB MSUBU TGE TGEU TLT TLTU TEQ TNE'], ['s i', 'TGEI TGEIU TLTI TLTIU TEQI TNEI'], ['j', 'J JAL JALX'],
  ['s', 'JR MTHI MTLO'], ['d s', 'JALR'], ['d', 'MFHI MFLO'], ['d s=t', 'CLZ CLO'], ['d t', 'SEB SEH WSBH RDPGPR WRPGPR'], ['t c', 'MFC0 MTC0'], ['t', 'DI EI'], ['t s e', 'EXT INS'],
  ['', 'SYSCALL BREAK SYNC ERET DERET WAIT SDBBP'], ['t h', 'RDHWR'],
];
const FORM = Object.fromEntries(FORMS.flatMap(([f, l]) => l.split(' ').map((n) => [n, f])));
const FORM16 = Object.fromEntries([
  ['x i', 'ADDIU LI SLTI SLTIU CMPI'], ['x b', 'BEQZ BNEZ'], ['b', 'B BTEQZ BTNEZ'], ['x y a', 'SLL SRL SRA'], ['x y i', 'ADDIU3'], ['i8', 'ADJSP'],
  ['y m', 'LB LH LW LBU LHU SB SH SW'], ['x sp', 'LWSP SWSP'], ['z x y', 'ADDU SUBU'], ['x y', 'SLT SLTU SLLV SRLV SRAV CMP NEG AND OR XOR NOT MULT MULTU DIV DIVU'],
  ['x', 'JR JALR JRC JALRC MFHI MFLO ZEB ZEH SEB SEH'], ['', 'JRRA JRCRA BREAK'], ['j', 'JAL JALX'],
].flatMap(([f, l]) => l.split(' ').map((n) => [n, f])));
const SCALE = { LH: 2, LHU: 2, SH: 2, LW: 4, SW: 4 };

/** A source assembled: { hex, labels, watch }. */
export function assemble(source, file = 'program') {
  const labels = {}, items = [], watch = [], config = { ...CONFIG };
  let at = 0xbfc00000, mips16 = false;
  const lines = source.split(/\r?\n/);
  const need = (n, f) => { items.push({ at, n, mips16, f }); at += n; };
  lines.forEach((raw, k) => {
    const fail = (why) => { throw new Error(`${file}:${k + 1}: ${why}: ${raw.trim()}`); };
    let s = raw.replace(/;.*/, '').trim();
    for (let m; (m = /^(\w+):\s*/.exec(s)); s = s.slice(m[0].length)) labels[m[1]] = at + (mips16 ? 1 : 0);
    if (!s) return;
    const [, op, rest] = /^(\S+)\s*(.*)$/.exec(s), a = rest ? rest.split(/\s*,\s*/) : [];
    const reg = (n) => { const i = REGS.indexOf(n); return i < 0 ? fail(`no register ${n}`) : i; };
    const reg3 = (n) => { const r = reg(n); return (r >= 2 && r <= 7) || r === 16 || r === 17 ? x3(r) : fail(`${n} is none of MIPS16e's eight`); };
    const val = (e) => { const m = /^([-+]?)(\w+)(?:\s*([-+])\s*(\w+))?$/.exec(e) ?? fail(`value ${e}`); const one = (x) => (/^\d/.test(x) ? Number(x) : x in labels ? labels[x] : isSfr(x) ? sfrAddress(x) : fail(`no ${x}`)); return (m[1] === '-' ? -1 : 1) * one(m[2]) + (m[3] ? (m[3] === '-' ? -1 : 1) * one(m[4]) : 0); };
    const mem = (e) => { const m = /^(.*)\((\w+)\)$/.exec(e) ?? fail(`address ${e}`); return [val(m[1] || '0'), m[2]]; };
    const put = (words) => words.forEach((w) => need(4, () => bytes32([w()])));
    if (op === 'watch') { watch.push(...rest.split(/\s+/)); return; }
    if (op === '.org') { at = val(a[0]); return; }
    if (op === '.config') { config[a[0]] = val(a[1]) >>> 0; return; }
    if (op === '.word') { put(a.map((x) => () => val(x))); return; }
    if (op === '.half') { a.forEach((x) => need(2, () => bytes16([val(x) & 0xffff]))); return; }
    if (op === '.mips16') { mips16 = true; return; }
    if (op === '.mips32') { mips16 = false; at = (at + 3) & ~3; at >>>= 0; return; }
    if (mips16) { half(op, a, { reg3, val, mem, fail }); return; }
    const load = (t, v) => [() => m32('LUI', { t, i: (v() >>> 16) & 0xffff }), () => m32('ORI', { t, s: t, i: v() & 0xffff })];
    const lower = (v) => (v << 16) >> 16, upper = (v) => ((v - lower(v)) >>> 16) & 0xffff;
    if (op === 'li') { put(load(reg(a[0]), () => val(a[1]))); return; }
    if (op === 'NOP') { put([() => 0]); return; }
    if (op === 'put') { put([...load(26, () => val(a[1])), () => m32('LUI', { t: 27, i: upper(val(a[0])) }), () => m32('SW', { t: 26, s: 27, i: lower(val(a[0])) & 0xffff })]); return; }
    if (op === 'get') { put([() => m32('LUI', { t: 27, i: upper(val(a[1])) }), () => m32('LW', { t: reg(a[0]), s: 27, i: lower(val(a[1])) & 0xffff })]); return; }
    if (!(op in FORM)) fail(`no instruction ${op}`);
    const form = FORM[op] ? FORM[op].split(' ') : [], here = at;
    if (a.length !== form.length + (form.includes('e') ? 1 : 0)) fail('operands');
    put([() => {
      const f = {};
      form.forEach((k2, i) => {
        if (k2 === 'i') f.i = val(a[i]) & 0xffff;
        else if (k2 === 'a') f.a = val(a[i]);
        else if (k2 === 'b') f.i = ((val(a[i]) - here - 4) >> 2) & 0xffff;
        else if (k2 === 'j') f.j = (val(a[i]) >>> 2) & 0x3ffffff;
        else if (k2 === 'm') { const [o, b] = mem(a[i]); f.i = o & 0xffff; f.s = reg(b); }
        else if (k2 === 'c') { const c = CP0[a[i]] ?? fail(`no register ${a[i]}`); f.d = c[0]; f.l = c[1]; }
        else if (k2 === 'h') f.d = val(a[i]);
        else if (k2 === 'e') { const p = val(a[i]), n = val(a[i + 1]); f.a = p; f.m = op === 'EXT' ? n - 1 : p + n - 1; }
        else if (k2 === 's=t') { f.s = reg(a[i]); f.t = f.d; }
        else f[k2] = reg(a[i]);
      });
      return m32(op, f);
    }]);
  });
  function half(op, a, { reg3, val, mem, fail }) {
    const here = at;
    if (op === 'NOP') { need(2, () => bytes16([0x6500])); return; }
    if (op === 'JAL' || op === 'JALX') { need(4, () => bytes16(jal16(val(a[0]) & ~1, op === 'JALX' ? 1 : 0))); return; }
    const wide = op.startsWith('X:'), name = wide ? op.slice(2) : op;
    if (!(name in FORM16)) fail(`no MIPS16e instruction ${name}`);
    if (name === 'ADDIU' && wide) { need(4, () => bytes16(wide16('ADDIU', { x: reg3(a[0]) }, val(a[1]) & 0xffff))); return; }
    if (name === 'LI' && wide) { need(4, () => bytes16(wide16('LI', { x: reg3(a[0]) }, val(a[1]) & 0xffff))); return; }
    if (wide) fail('no extended form here');
    need(2, () => {
      const f = {};
      (FORM16[name] ? FORM16[name].split(' ') : []).forEach((k, i) => {
        if (k === 'i' || k === 'i8') f.i = val(a[i]) & (name === 'ADDIU3' ? 15 : 255);
        else if (k === 'a') f.a = val(a[i]) & 7;
        else if (k === 'b') f.i = (((val(a[i]) & ~1) - here - 2) >> 1) & (name === 'B' ? 0x7ff : 0xff);
        else if (k === 'sp') f.i = val(a[i]) >> 2;
        else if (k === 'm') { const [o, b] = mem(a[i]); f.i = o / (SCALE[name] ?? 1); f.x = reg3(b); }
        else f[k] = reg3(a[i]);
      });
      return bytes16([m16(name, f)]);
    });
  }
  const blocks = {};
  const taken = new Set();
  for (const { at: p, f } of items) {
    const b = f();
    b.forEach((_, i) => { if (taken.has(p + i)) throw new Error(`${file}: two things at 0x${p.toString(16)}`); taken.add(p + i); });
    blocks[(p & 0x1fffffff) >>> 0] = b;
  }
  blocks[0x1fc02ff0] = bytes32([config.DEVCFG3, config.DEVCFG2, config.DEVCFG1, config.DEVCFG0]);
  for (const n of watch) if (!(n in CP0)) sfrAddress(n);
  return { hex: writeHex(blocks), labels, watch };
}
export { Pic32Mcu, M32, M16 };
