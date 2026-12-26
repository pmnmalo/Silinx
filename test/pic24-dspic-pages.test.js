// A pointer that leaves its page (#10958, packages/silinx-pic24/src/dspic/cpu.js): the page registers turned or not, line by
// line of DS70616G's table 4-73 (section 4.4, the paged memory), by the pre- and post-modified modes; the modes that wrap in
// the page; what is no access to the data memory's pages.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DspCPU, MU810, dspAssemble } from '../packages/silinx-pic24/src/dspic/index.js';

const R = 0x32 >> 1, W = 0x34 >> 1;
/** One instruction run with W1 and the two pages: [DSRPAG, DSWPAG, W1] after it, and its CPU. */
function run(line, w1, { r = 1, w = 1, regs = {}, program = {} } = {}) {
  const { words } = dspAssemble([line, 'nop'], { org: 0x200 }), prog = new Array(0x100).fill(0);
  words.forEach((v, i) => { prog[0x100 + i] = v; });
  for (const [a, v] of Object.entries(program)) prog[a >> 1] = v;
  const cpu = new DspCPU(prog, { chip: MU810 });
  cpu.pc = 0x200; cpu.winit = 0xffff;
  for (const [a, v] of Object.entries(regs)) cpu.wr(+a, v, 0);
  Object.assign(cpu.mem, { 0: 0x5a5a, 1: w1, 2: 4, [R]: r, [W]: w });
  cpu.step();
  return { cpu, after: [cpu.mem[R], cpu.mem[W], cpu.mem[1]] };
}
const hex = (v) => v.map((x) => x.toString(16)).join(' ');
const is = (line, w1, opts, want) => assert.equal(hex(run(line, w1, opts).after), hex(want), `${line}, W1 0x${w1.toString(16)}, ${JSON.stringify(opts)}`);

// the table: the page before, the page after, W1's bit 15 after
const OVER_READ = [[1, 2, 1], [2, 3, 1], [0x1fe, 0x1ff, 1], [0x1ff, 0x1ff, 0], [0x200, 0x201, 1], [0x2fe, 0x2ff, 1], [0x2ff, 0x300, 1], [0x300, 0x301, 1], [0x3ff, 0x3ff, 0]];
const UNDER_READ = [[1, 1, 0], [2, 1, 1], [0x1ff, 0x1fe, 1], [0x200, 0x200, 0], [0x201, 0x200, 1], [0x2ff, 0x2fe, 1], [0x300, 0x2ff, 1], [0x3ff, 0x3fe, 1]];
const OVER_WRITE = [[1, 2, 1], [2, 3, 1], [0x1fe, 0x1ff, 1], [0x1ff, 0x1ff, 0]];
const UNDER_WRITE = [[1, 1, 0], [2, 1, 1], [0x1ff, 0x1fe, 1]];

test('#10958 a read past its page\'s end or below its start (table 4-73): DSRPAG turned by one, W1 at the next page\'s other end; at 0x1FF, 0x3FF, 1 and 0x200 the page kept, W1 in the base data space', () => {
  for (const [r, to, up] of OVER_READ) {
    for (const line of ['mov [w1++], w3', 'mov [++w1], w3']) is(line, 0xfffe, { r }, [to, 1, up << 15]);
    for (const line of ['mov.b [w1++], w3', 'mov.b [++w1], w3']) is(line, 0xffff, { r }, [to, 1, up << 15]);
  }
  for (const [r, to, up] of UNDER_READ) {
    for (const line of ['mov [w1--], w3', 'mov [--w1], w3']) is(line, 0x8000, { r }, [to, 1, up ? 0xfffe : 0x7ffe]);
    for (const line of ['mov.b [w1--], w3', 'mov.b [--w1], w3']) is(line, 0x8000, { r }, [to, 1, up ? 0xffff : 0x7fff]);
  }
});

test('#10958 a write turns DSWPAG, never DSRPAG: past 0x1FF, and below page 1, the page kept (table 4-73)', () => {
  for (const [w, to, up] of OVER_WRITE) for (const line of ['mov w0, [w1++]', 'mov w0, [++w1]']) is(line, 0xfffe, { r: 5, w }, [5, to, up << 15]);
  for (const [w, to, up] of UNDER_WRITE) for (const line of ['mov w0, [w1--]', 'mov w0, [--w1]']) is(line, 0x8000, { r: 5, w }, [5, to, up ? 0xfffe : 0x7ffe]);
});

test('#10958 a post-modified pointer\'s access is still in the old page, a pre-modified one\'s in the new', () => {
  // (0x200's last word is the program's at 0x7FFE, 0x201's first the one at 0x8000)
  const program = { 0x7ffe: 0x111357, 0x8000: 0x222468 };
  assert.equal(run('mov [w1++], w3', 0xfffe, { r: 0x200, program }).cpu.mem[3], 0x1357);
  assert.equal(run('mov [++w1], w3', 0xfffe, { r: 0x200, program }).cpu.mem[3], 0x2468);
  assert.equal(run('mov [w1--], w3', 0x8000, { r: 0x201, program }).cpu.mem[3], 0x2468);
  assert.equal(run('mov [--w1], w3', 0x8000, { r: 0x201, program }).cpu.mem[3], 0x1357);
  // a loop's walk through the two pages
  const { cpu } = run('repeat #3', 0xfffc, { r: 0x200, program: { ...program, 0x202: dspAssemble(['mov [w1++], w3'], {}).words[0] } });
  const seen = [];
  for (let i = 0; i < 4; i++) { cpu.step(); seen.push(cpu.mem[3]); }
  assert.deepEqual([seen, cpu.mem[R], cpu.mem[1]], [[0, 0x1357, 0x2468, 0xffff], 0x201, 0x8004]);   // (the last erased)
  // the base data space's own addresses, crossed into the pages: no page to leave
  is('mov [w1++], w3', 0x7ffe, { r: 0x201 }, [0x201, 1, 0x8000]);
  is('mov [w1--], w3', 0, { r: 0x201 }, [0x201, 1, 0xfffe]);
});

test('#10958 an instruction that reads and writes at one pointer turns both pages; one that only reads there, DSRPAG', () => {
  is('bset [w1++], #1', 0xfffe, { r: 2, w: 2 }, [3, 3, 0x8000]);
  is('btg [--w1], #1', 0x8000, { r: 3, w: 3 }, [2, 2, 0xfffe]);
  is('btst [w1++], #1', 0xfffe, { r: 2, w: 2 }, [3, 2, 0x8000]);
  is('mov [w1++], [w2]', 0xfffe, { r: 2, w: 2 }, [3, 2, 0x8000]);
});

test('#10958 register offset, modulo and bit-reversed addressing wrap in the page: the address\'s bit 15 kept 1, no page turned (section 4.4)', () => {
  const program = { 0x0002: 0x333579 };
  const { cpu, after } = run('mov [w1+w2], w3', 0xfffe, { r: 0x200, program });
  assert.equal(cpu.mem[3], 0x3579, 'the program word at 0x0002, not W1');
  assert.deepEqual(after, [0x200, 1, 0xfffe]);
  is('mov [w1++], w3', 0xfffe, { r: 2, regs: { 0x48: 0x9000, 0x4a: 0xffff, 0x46: 0x8ff1 } }, [2, 1, 0x9000]);
  is('mov [w1++], w3', 0xfffe, { r: 2, regs: { 0x48: 0x1000, 0x4a: 0x10ff, 0x46: 0x8ff3 } }, [3, 1, 0x8000]);
  is('mov w0, [w1++]', 0xfffe, { w: 2, regs: { 0x46: 0x01ff, 0x50: 0xc000 } }, [1, 2, 0x8000]);   // (every bit 1: the carry goes out)
});

test('#10958 no page is turned by the stack, by a frame\'s W14, by a table instruction\'s program address, nor in page 0', () => {
  const { cpu } = run('mov w0, [w15++]', 0, { r: 2, w: 2, regs: { 0x1e: 0xfffe } });
  assert.deepEqual([cpu.mem[R], cpu.mem[W], cpu.mem[15]], [2, 2, 0]);
  is('tblrdl [w1++], w3', 0xfffe, { r: 0x201 }, [0x201, 1, 0]);
  is('tblwtl w0, [w1++]', 0xfffe, { w: 2 }, [1, 2, 0]);
  const zero = run('mov [w1++], w3', 0xfffe, { r: 0 });
  assert.deepEqual([zero.after, zero.cpu.log.map((l) => l.text)], [[0, 1, 0], ["PC 0x000200: a read at 0xFFFE, above 0x7FFF, with DSRPAG 0: address error trap. Set DSRPAG to the variable's page first (1 for the RAM above 0x7FFF)"]]);
});
