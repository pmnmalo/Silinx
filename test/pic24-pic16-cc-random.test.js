// The PIC16 C compiler against avr-gcc (#10325): random programs from fixed seeds (pic24-pic16-cc-gen.mjs), each compiled by both
// and run, the PIC16's on its emulator and the ATmega328P's on avr8js, and every variable compared at the end. Small ones,
// ones with variables in every bank, ones longer than a page, the PIC16F628A's, and each function's memory its own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { avrValues, ran } from './pic24-pic16-cc-lib.mjs';
import { program, rich } from './pic24-pic16-cc-gen.mjs';

const TOO_BIG = /memory is full|the chip's stack holds/;
/** The seeds' programs compared: how many, and what they took: { compared, words, pages (those past the first), banks }. */
async function compare(seeds, { chip, apart, make = program, ...size } = {}) {
  const all = { compared: 0, words: 0, pages: 0, banks: new Set() };
  for (const seed of seeds) {
    const p = make(seed, size), out = Math.min(p.names.length, make === rich ? 12 : 30);
    // (more than 30 variables: added up in 30, so that they leave room)
    const every = Math.ceil(p.names.length / out), line = (n, i) => `  o${i % out} ${i < out ? '=' : '+='} (unsigned int)${n};\n`;
    const sums = Array.from({ length: every }, (_, j) => `static void sum${j}(void) {\n${p.names.map(line).slice(j * out, (j + 1) * out).join('')}}\n`).join('');
    const src = `${p.source}${Array.from({ length: out }, (_, i) => `unsigned int o${i};\n`).join('')}unsigned char done;\n${sums}void main(void) {\n  main1();\n${Array.from({ length: every }, (_, j) => `  sum${j}();\n`).join('')}  done = 1;\n  for (;;);\n}\n`;
    let mine;
    try { mine = ran(src, { cycles: 4e7, chip, apart, quiet: true }); } catch (e) { if (TOO_BIG.test(e.message)) continue; throw new Error(`seed ${seed}: ${e.message}`); }
    const want = new Array(out).fill(0);
    (await avrValues(p.source, p.names)).forEach((v, i) => { want[i % out] = (want[i % out] + v) & 0xffff; });
    assert.deepEqual(want.map((_, i) => mine.get(`o${i}`)), want, `seed ${seed}, ${JSON.stringify(size)}`);
    assert.deepEqual(mine.log, [], `seed ${seed}: the emulator says nothing`);
    all.compared++;
    all.words += mine.r.words;
    if (mine.r.code.some((i) => i.addr >= 0x800)) all.pages++;
    for (const v of Object.values(mine.r.variables)) all.banks.add(v.addr >> 7);
  }
  return all;
}
const seeds = (from, n) => Array.from({ length: n }, (_, i) => from + i);

test('#10325 sixty random programs of 8 and 16 bits give avr-gcc\'s values', async () => {
  assert.equal((await compare(seeds(1, 60))).compared, 60);
});
test('#10325 ... with variables in all four banks', async () => {
  const r = await compare(seeds(1000, 12), { wide: true });
  assert.deepEqual([r.compared, [...r.banks].sort()], [12, [0, 1, 2, 3]]);
});
test('#10325 ... with functions in more than one page', async () => {
  const r = await compare(seeds(2000, 12), { long: true });
  assert.ok(r.compared >= 10 && r.pages >= 4, JSON.stringify({ ...r, banks: [...r.banks] }));
});
test('#10325 ... on the PIC16F628A, and with no memory shared between functions', async () => {
  assert.ok((await compare(seeds(3000, 12), { chip: 'PIC16F628A' })).compared >= 11);
  assert.equal((await compare(seeds(4000, 12), { apart: true })).compared, 12);
});
test('#10325 ... with 32 bits, * / %, switch, arrays in both memories, strings, pointers and structs', async () => {
  const r = await compare(seeds(100, 40), { make: rich, size: 5 });
  assert.ok(r.compared >= 38 && r.pages >= 20 && r.banks.size === 4, JSON.stringify({ ...r, banks: [...r.banks] }));
});
test('#10325 ... the same on the PIC16F648A and the PIC16F88, and with no memory shared between functions', async () => {
  assert.ok((await compare(seeds(400, 12), { make: rich, size: 2, chip: 'PIC16F88' })).compared >= 6);
  assert.ok((await compare(seeds(200, 12), { make: rich, size: 2, chip: 'PIC16F648A' })).compared >= 6);
  assert.ok((await compare(seeds(700, 60), { chip: 'PIC12F675', size: 1 })).compared >= 10);   // (64 bytes of RAM: many do not fit)
  assert.ok((await compare(seeds(1000, 40), { chip: 'PIC16F684', size: 1 })).compared >= 5);
  assert.ok((await compare(seeds(900, 40), { chip: 'PIC16F818', size: 1 })).compared >= 5);
  assert.ok((await compare(seeds(800, 40), { chip: 'PIC16F676', size: 1 })).compared >= 5);
  assert.ok((await compare(seeds(300, 12), { make: rich, size: 5, apart: true })).compared >= 8);
});
