// The PIC16 C compiler against avr-gcc (#10325): random programs from fixed seeds (pic24-pic16-cc-gen.mjs), each compiled by both
// and run, the PIC16's on its emulator and the ATmega328P's on avr8js, and every variable compared at the end. Small ones,
// ones with variables in every bank, ones longer than a page, the PIC16F628A's, and each function's memory its own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { avrValues, ran } from './pic24-pic16-cc-lib.mjs';
import { program } from './pic24-pic16-cc-gen.mjs';

const TOO_BIG = /memory is full|the chip's stack holds/;
/** The seeds' programs compared: how many, and what they took: { compared, words, pages (those past the first), banks }. */
async function compare(seeds, { chip, apart, ...size } = {}) {
  const all = { compared: 0, words: 0, pages: 0, banks: new Set() };
  for (const seed of seeds) {
    const p = program(seed, size), out = Math.min(p.names.length, 30);
    // (more than 30 variables: added up in 30, so that they leave room)
    const sums = p.names.map((n, i) => `  o${i % out} ${i < out ? '=' : '+='} (unsigned int)${n};\n`).join('');
    const src = `${p.source}${Array.from({ length: out }, (_, i) => `unsigned int o${i};\n`).join('')}unsigned char done;\nvoid main(void) {\n  main1();\n${sums}  done = 1;\n  for (;;);\n}\n`;
    let mine;
    try { mine = ran(src, { cycles: 4e7, chip, apart }); } catch (e) { if (TOO_BIG.test(e.message)) continue; throw new Error(`seed ${seed}: ${e.message}`); }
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
