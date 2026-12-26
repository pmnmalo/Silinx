// The dsPIC33E's own CPU instructions and cycles (#5506, packages/silinx-pic24/src/dspic/flow.js): the computed branches and
// the compares with their words, CALL.L, GOTO.L, CPBxx, MOVPAG, MULW, REPEAT's 15 bits; the Stack Frame Active bit through
// calls, returns and an interrupt; the cycles of DS70616G's table 30-2; none of it on a PIC24. The words are xc16-as's and
// xc16-ld's (XC16 2.10's, for the dsPIC33EP512MU810, recorded here).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { dsp, runTo, CORCON } from './pic24-dspic-lib.mjs';
import { dspAssemble } from '../packages/silinx-pic24/src/dspic/index.js';
import { CPU, pic24Assemble } from '../packages/silinx-pic24/src/index.js';

const hex = (v) => v.toString(16).toUpperCase().padStart(6, '0');
const word = (l) => hex(dspAssemble([l]).words[0]);
const sfa = (cpu) => (cpu.mem[CORCON >> 1] >> 2) & 1;
const step = (lines, regs) => { const p = dsp(lines, regs), n = p.cpu.step(); return { ...p, n }; };

test('#5506 the words: 544 lines\' as xc16-as gives them, by their SHA-256; the branches as xc16-ld links them', () => {
  const L = [];
  for (let n = 0; n < 16; n++) L.push(`rcall w${n}`, `goto w${n}`, `bra w${n}`, `call w${n}`, `repeat w${n}`, ...['DSRPAG', 'DSWPAG', 'TBLPAG'].map((p) => `movpag w${n}, ${p}`));
  for (let n = 0; n <= 12; n += 2) L.push(`call.l w${n}`, `goto.l w${n}`);
  for (const m of ['cpseq', 'cpsne', 'cpsgt', 'cpslt']) for (const b of ['', '.b', '.w']) for (let n = 0; n < 16; n++) L.push(`${m}${b} w${n}, w${(n * 7 + 3) % 16}`);
  for (const k of [0, 1, 0x3fff, 0x4000, 0x7fff]) L.push(`repeat #${k}`);
  for (const [p, ks] of [['DSRPAG', [0, 5, 1023]], ['DSWPAG', [0, 5, 511]], ['TBLPAG', [0, 5, 255]]]) for (const k of ks) L.push(`movpag #${k}, ${p}`);
  for (const k of ['uu', 'us', 'su', 'ss']) for (const m of ['w3', '[w3]', '[w3++]', '[w3--]', '[++w3]', '[--w3]', '#0', '#31']) if (m[0] !== '#' || k[1] === 'u')
    for (const d of [0, 2, 4, 6, 8, 10, 12]) L.push(`mulw.${k} w9, ${m}, w${d}`);
  assert.equal(L.length, 544);
  assert.deepEqual(['rcall w3', 'goto w3', 'bra w3', 'cpseq w1, w2', 'call.l w4', 'goto.l w4', 'movpag #5, DSWPAG', 'mulw.uu w1, w2, w4'].map(word),
    ['010203', '010403', '010603', 'E78812', '01A804', '01AC04', 'FEC405', 'B80A82']);
  assert.equal(createHash('sha256').update(L.map(word).join('\n')).digest('hex'), '7c7d00406a686cdcb866e251acf317942b742dd67db779d28bd097c292949c17');
  const src = ['nop', 't0: cpbeq w1, w2, t1', 'cpbne.b w3, w4, t0', 'cpbgt w5, w6, t0', 'nop', 't1: cpblt w1, w2, t2', 'bra t0', 'nop', 't2: rcall t0', 'call t1', 'goto t2', 'nop'];
  assert.deepEqual([...dspAssemble(src, { org: 0x200 }).words],
    [0, 0xe78832, 0xe71fe4, 0xe62bd6, 0, 0xe68822, 0x37fffa, 0, 0x07fff8, 0x02020a, 0, 0x040210, 0, 0]);
});

test('#5506 what xc16-as refuses, refused; MOVPAG\'s literals by their register\'s width', () => {
  for (const [line, why] of [['cpseq w1, [w2]', /a register expected: \[w2\]/], ['mulw.us w1, #3, w4', /MUL\.US: no #lit5 form/], ['mulw.uu w1, w2, w14', /not W14/],
    ['mulw.uu w1, w2, w5', /not W5/], ['mulw w1, w2, w4', /MULW\.SS, SU, US or UU/], ['call.l w5', /not W5/], ['goto.l w14', /not W14/], ['repeat #0x8000', /lit15 32768 not in/],
    ['movpag w1, w2', /goes to DSRPAG, DSWPAG or TBLPAG/], ['movpag #1024, DSRPAG', /lit10 1024 not in/], ['movpag #512, DSWPAG', /lit9 512 not in/], ['movpag #256, TBLPAG', /lit8 256 not in/]])
    assert.throws(() => dspAssemble([line]), why, line);
  for (const l of ['cpbeq w1, w2, 0', 'call.l w4', 'rcall w4', 'do #3, 0', 'cpseq w1, w2', 'lnk #4']) for (const k of [3, 0x7000])
    assert.throws(() => dspAssemble([`repeat #${k}`, l]), /cannot follow a REPEAT/, `${l} after ${k}`);
  assert.equal(dspAssemble(['repeat #3', 'mulw.uu w1, w2, w4']).words.length, 2);
});

test('#5506 a change of the PC takes 4 cycles, a branch not taken 1; calls push the address after them', () => {
  for (const [line, regs, pc, ret] of [
    ['bra 0x300', {}, 0x300], ['bra z, 0x300', { SR: 2 }, 0x300], ['bra w1', { W1: 0xfffe }, 0x1fe], ['goto 0x12344', {}, 0x12344], ['goto w1', { W1: 0x401 }, 0x400],
    ['goto.l w4', { W4: 0x2345, W5: 0xff81 }, 0x012344], ['call 0x12344', {}, 0x12344, 0x204], ['call w1', { W1: 0x400 }, 0x400, 0x202], ['rcall 0x300', {}, 0x300, 0x202],
    ['rcall w1', { W1: 4 }, 0x20a, 0x202], ['call.l w4', { W4: 0x2345, W5: 0xff81 }, 0x012344, 0x202]]) {
    const { cpu, n } = step(line, { W15: 0x1800, ...regs });
    assert.deepEqual([n, cpu.pc, cpu.W(15)], [4, pc, ret ? 0x1804 : 0x1800], line);
    if (ret) assert.deepEqual([cpu.mem[0x1800 >> 1], cpu.mem[0x1802 >> 1]], [ret, 0], line);
  }
  assert.equal(step('bra z, 0x300', { SR: 0 }).n, 1);
});

test('#5506 a computed call past 64K words of program: both halves of the return address', () => {
  const { cpu } = dsp('nop', { W15: 0x1800, W4: 0x400, W5: 0 });
  cpu.prog[0x12000 >> 1] = 0x01a804; cpu.pc = 0x12000; cpu.step();
  assert.deepEqual([cpu.pc, cpu.mem[0xc00], cpu.mem[0xc01]], [0x400, 0x2002, 1]);
  cpu.prog[0x400 >> 1] = 0x060000; cpu.step();
  assert.equal(cpu.pc, 0x12002);
});

test('#5506 CPSxx skips (2 cycles, 3 over two words), CPBxx branches either way (5 cycles), 1 when it does not hold; words and bytes, signed, no flag changed', () => {
  const HOLDS = { eq: (a, b) => a === b, ne: (a, b) => a !== b, gt: (a, b) => a > b, lt: (a, b) => a < b };
  for (const [k, f] of Object.entries(HOLDS)) for (const B of ['', '.b']) for (const a of [0, 1, 0x7f, 0x80, 0xff, 0x7fff, 0x8000, 0xffff]) for (const b of [0, 1, 0x80, 0x017f, 0x8000, 0xffff]) {
    const s = (v) => (B ? (v << 24) >> 24 : (v << 16) >> 16), yes = f(s(a), s(b)), regs = { W1: a, W2: b, SR: 0x010f }, what = `${k}${B} ${a} ${b}`;
    const run = (l) => { const { cpu, n } = step(l, regs); assert.equal(cpu.sr, 0x010f, what); return [n, cpu.pc]; };
    assert.deepEqual(run([`cps${k}${B} w1, w2`, 'nop', 'nop']), yes ? [2, 0x204] : [1, 0x202], what);
    assert.deepEqual(run([`cps${k}${B} w1, w2`, 'goto 0x300']), yes ? [3, 0x206] : [1, 0x202], what);
    assert.deepEqual(run(`cpb${k}${B} w1, w2, 0x240`), yes ? [5, 0x240] : [1, 0x202], what);
    assert.deepEqual(run(`cpb${k}${B} w1, w2, 0x1c2`), yes ? [5, 0x1c2] : [1, 0x202], what);
  }
});

test('#5506 returns: 6 cycles, 5 with an exception pending; RETLW\'s literal', () => {
  for (const [line, w] of [['return', 7], ['retlw #0x3ff, w1', 0x3ff], ['retfie', 7]]) for (const pending of [false, true]) {
    const { cpu } = dsp(line, { W15: 0x1804, W1: 7 });
    cpu.mem[0x1800 >> 1] = 0x0400; cpu.mem[0x1802 >> 1] = 0;
    if (pending) { cpu.mem[0x98 >> 1] = 8; cpu.raise(3); cpu.intDirty = false; }
    assert.deepEqual([cpu.step(), cpu.pc, cpu.W(1), cpu.W(15)], [pending ? 5 : 6, 0x400, w, 0x1800], `${line} ${pending}`);
  }
});

test('#5506 SFA: LNK sets it, ULNK clears it; a call saves it in bit 0 of the return address and clears it, each return has it back', () => {
  for (const [callIt, regs] of [['call f', {}], ['rcall f', {}], ['call w1', { W1: 0x20c }], ['rcall w1', { W1: 4 }], ['call.l w4', { W4: 0x20c, W5: 0 }]]) for (const ret of ['return', 'retlw #1, w2']) {
    const two = callIt === 'call f';
    const { cpu, labels } = dsp(['lnk #4', callIt, 'ulnk', ...(two ? [] : ['nop']), 'nop', 'nop', 'f: lnk #2', 'ulnk', ret], { W14: 0x1234, W15: 0x1800, ...regs });
    assert.equal(labels.f, 0x20c);
    cpu.step();
    assert.equal(sfa(cpu), 1, 'LNK');
    const sp = cpu.W(15);
    cpu.step();
    assert.deepEqual([cpu.pc, sfa(cpu), cpu.mem[sp >> 1] & 1], [0x20c, 0, 1], callIt);
    cpu.step(); assert.equal(sfa(cpu), 1); cpu.step(); assert.equal(sfa(cpu), 0);
    cpu.step();
    assert.deepEqual([cpu.pc, sfa(cpu)], [two ? 0x206 : 0x204, 1], `${callIt}, ${ret}`);
    cpu.step();
    assert.deepEqual([sfa(cpu), cpu.W(14), cpu.W(15)], [0, 0x1234, 0x1800]);
  }
});

test('#5506 SFA through an interrupt, at any instruction of a function with a frame: as it was after RETFIE, in a DO loop too', () => {
  for (const wrap of [[], ['do #1, e']]) for (let at = 0; at < 12; at++) {
    const p = dsp([...wrap, 'lnk #4', 'inc w0, w0', 'e: ulnk', 'end: bra end', 'isr: lnk #2', 'inc w2, w2', 'ulnk', 'retfie'], { W0: 0, W2: 0, W14: 0x1234, W15: 0x1800 }), c = p.cpu;
    c.prog[(0x14 + 2 * 3) >> 1] = p.labels.isr;
    c.mem[0x98 >> 1] = 8;
    let before = null, entered = 0;
    for (let i = 0; i < 40; i++) {
      if (i === at) c.raise(3);
      const was = sfa(c), pc = c.pc;
      c.step();
      if (c.pc === p.labels.isr) { before = [was, pc]; entered++; c.raise(3, false); assert.equal(sfa(c), 0); assert.equal(c.mem[(c.W(15) - 4) >> 1], pc | was); }
      else if (before && pc === p.labels.isr + 6) { assert.deepEqual([sfa(c), c.pc], before, `step ${at}`); before = null; }
    }
    assert.deepEqual([c.W(0), c.W(2), c.W(14), c.W(15), sfa(c), entered, c.pc], [wrap.length ? 2 : 1, 1, 0x1234, 0x1800, 0, 1, p.labels.end], `step ${at}`);
  }
});

test('#5506 REPEAT: 15 bits of a literal, all 16 of Wn; 0 a NOP', () => {
  for (const [l, regs, n] of [['repeat #0x7fff', {}, 0x8000], ['repeat w1', { W1: 0xffff }, 0x10000], ['repeat w1', { W1: 0 }, 1], ['repeat #0', {}, 1]]) {
    const { cpu, end } = dsp([l, 'inc w0, w0'], { W0: 0, ...regs });
    runTo(cpu, end);
    assert.deepEqual([cpu.cycles, cpu.W(0), cpu.sr & 0x10], [n + 1, n & 0xffff, 0], l);
  }
});

// DS70359 figure 2-19: REPEAT #2's RCOUNT and RA at the end of each instruction
test('#11050 RA and RCOUNT are 0 in a REPEAT\'s last turn; an interrupt before any turn changes no count', () => {
  const { cpu } = dsp(['repeat #2', 'inc w0, w0', 'nop'], { W0: 0 }), rows = [];
  for (let i = 0; i < 4; i++) { cpu.step(); rows.push([cpu.mem[0x36 >> 1], (cpu.sr >> 4) & 1, cpu.pc]); }
  assert.deepEqual([rows, cpu.W(0)], [[[2, 1, 0x202], [1, 1, 0x202], [0, 0, 0x202], [0, 0, 0x204]], 3]);
  // an interrupt before each step: RA stacked as it stands, the target's three turns whatever
  for (let at = 0; at <= 5; at++) {
    const p = dsp(['repeat #2', 'inc w0, w0', 'end: bra end', 'isr: retfie'], { W0: 0, W15: 0x1800 }), c = p.cpu;
    c.prog[(0x14 + 2 * 3) >> 1] = p.labels.isr;
    c.mem[0x98 >> 1] = 8;
    let stacked = null;
    for (let i = 0; i < 12; i++) {
      if (i === at) c.raise(3);
      c.step();
      if (c.pc === p.labels.isr) { c.raise(3, false); stacked = (c.mem[(c.W(15) - 2) >> 1] >> 12) & 1; }
    }
    assert.deepEqual([stacked, c.W(0), c.pc, c.log], [at === 1 || at === 2 ? 1 : 0, 3, p.labels.end, []], `before step ${at}`);
  }
});

test('#5506 MOVPAG: a literal or Wn, each page register its own bits', () => {
  for (const [p, a, mask] of [['DSRPAG', 0x32, 0x3ff], ['DSWPAG', 0x34, 0x1ff], ['TBLPAG', 0x54, 0xff]]) {
    const lit = step(`movpag #${mask}, ${p}`), w = step(`movpag w3, ${p}`, { W3: 0xfffe });
    assert.deepEqual([lit.n, lit.cpu.mem[a >> 1], w.n, w.cpu.mem[a >> 1]], [1, mask, 1, 0xfffe & mask], p);
  }
});

test('#5506 MULW: the product\'s low word to one register, the next one kept, in every sign; MUL as ever', () => {
  const V = [0, 1, 2, 0x7fff, 0x8000, 0xffff, 0x1234];
  for (const k of ['uu', 'us', 'su', 'ss']) for (const a of V) for (const b of V) {
    const { cpu, n } = step(`mulw.${k} w1, w2, w4`, { W1: a, W2: b, W5: 0xbeef });
    assert.deepEqual([n, cpu.W(4), cpu.W(5)], [1, Number((BigInt(a) * BigInt(b)) & 0xffffn), 0xbeef], `${k} ${a} ${b}`);
  }
  const { cpu } = step('mulw.su w1, #31, w4', { W1: 0xffff, W5: 7 });
  assert.deepEqual([cpu.W(4), cpu.W(5)], [0xffe1, 7]);
  const m = step('mul.su w1, #31, w4', { W1: 0xffff }).cpu;
  assert.deepEqual([m.W(4), m.W(5)], [0xffe1, 0xffff]);
});

test('#5506 the memories\' cycles: an SFR outside the CPU\'s read or changed 2, written 1; the CPU\'s 1; a program word as data 5, a table read 5, a table write 2', () => {
  const at = (l, regs = {}) => step(l, { W15: 0x1800, ...regs }).n;
  assert.deepEqual([at('mov 0x0700, w0'), at('bset 0x0700, #1'), at('mov [w1], w0', { W1: 0x700 }), at('push 0x0700'), at('mov w0, 0x0700'), at('mov w0, [w1]', { W1: 0x700 })], [2, 2, 2, 2, 1, 1]);
  assert.deepEqual([at('mov 0x0042, w0'), at('bset 0x0044, #1'), at('mov 0x0054, w0'), at('mov 0x1000, w0')], [1, 1, 1, 1]);
  assert.deepEqual([at('mov [w1], w0', { W1: 0x8000, 0x32: 0x200 }), at('add w0, [w1], w2', { W1: 0x8000, 0x32: 0x200 })], [5, 5]);
  assert.deepEqual([at('tblrdl [w1], w0', { W1: 0x200 }), at('tblrdh [w1], w0', { W1: 0x200 }), at('tblwtl w0, [w1]', { W1: 0x200 })], [5, 5, 2]);
});

test('#5506 the two families\' words apart: the PIC24\'s computed branches and compares illegal on a dsPIC33E, the dsPIC33E\'s on a PIC24', () => {
  const run = (Cpu, w) => { const p = new Array(0x101).fill(0); p[0x100] = w; const cpu = Cpu(p); cpu.winit = 0xffff; cpu.pc = 0x200; cpu.step(); return cpu.log.map((l) => l.text); };
  const pic = (w) => run((p) => new CPU(p), w);
  const ds = (w) => { const { cpu } = dsp('nop'); cpu.prog[0x100] = w; cpu.step(); return cpu.log.map((l) => l.text); };
  const illegal = (w) => [`PC 0x000200: illegal instruction 0x${hex(w).toLowerCase()}: the device resets`];
  const norm = (l) => l.map((t) => t.replace(/instruction 0x\w+/, (m) => m.toLowerCase()));
  for (const w of [0x012003, 0x014003, 0x016003, 0xfecc05, 0xfed011, 0x01a814, 0x098013]) assert.deepEqual(norm(ds(w)), illegal(w), hex(w));
  for (const w of [0x010203, 0x010403, 0x010603, 0xe78812, 0xe78832, 0x01a804, 0xfec005]) assert.deepEqual(norm(pic(w)), illegal(w), hex(w));
  assert.deepEqual([...pic24Assemble(['rcall w3', 'goto w3', 'bra w3', 'cpseq w1, w2']).words].map(hex), ['012003', '014003', '016003', 'E78802']);
});
