// The dsPIC33 instructions of silinx-pic24's assembler (#5506, packages/silinx-pic24/src/dspic/asm.js) against xc16-as's own words
// (XC16 2.10's, for the dsPIC33EP512MU810, recorded here: the words alone, nothing of Microchip's): one of each form,
// and the SHA-256 of 5,898 lines' words, every pair of prefetches with every write-back among them; DO and BRA as
// xc16-ld links them; what xc16-as refuses, refused; the PIC24's assembler with none of it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { dspAssemble } from '../packages/silinx-pic24/src/dspic/index.js';
import { pic24Assemble } from '../packages/silinx-pic24/src/index.js';

const word = (line) => dspAssemble([line]).words[0].toString(16).toUpperCase().padStart(6, '0');

test('#5506 one of each form: xc16-as\'s words', () => {
  const FORMS = {
    'mac w4*w5, a, [w8]+=2, w4, [w10]-=2, w5, w13': 'C0045C', 'mac w4*w4, b, [w8]+=6, w6, [w11+w12], w7': 'F0ACF0',
    'mpy w4*w5, a': 'C00113', 'mpy.n w4*w5, a': 'C04113', 'msc w6*w7, b, [w9+w12], w4, [w11], w5, [w13]+=2': 'C6C721',
    'mpy w7*w7, b': 'F38111', 'ed w4*w4, a, [w8]+=2, [w10]+=2, w4': 'F04047', 'edac w5*w5, b, [w8], [w10], w5': 'F1D002',
    'clr a': 'C30112', 'clr a, [w8]+=2, w4, [w10]+=2, w5, w13': 'C30444', 'movsac b, [w9], w6, [w11]+=4, w7, [w13]+=2': 'C7AE29',
    'lac [w3++], #-3, b': 'CA86B3', 'lac [w3+w5], a': 'CA2863', 'sac a, #2, [w3]': 'CC0113', 'sac.r b, #-8, w5': 'CD8405',
    'sftac a, w3': 'C80003', 'sftac b, #-16': 'C88070', 'add a': 'CB0000', 'sub b': 'CBB000', 'neg a': 'CB1000', 'add w4, #3, b': 'C98184',
    'divf w4, w5': 'D92005',
  };
  assert.deepEqual(Object.fromEntries(Object.keys(FORMS).map((l) => [l, word(l)])), FORMS);
});

// the lines xc16-as assembled: every pair of prefetches (their registers in turn) with each write-back, every product, the
// accumulators' instructions in each mode with each shift, DIVF
function lines() {
  const steps = ['', '+=2', '+=4', '+=6', '-=2', '-=4', '-=6'], L = [], W = ['w4', 'w5', 'w6', 'w7'];
  const xs = ['', ...['w8', 'w9'].flatMap((w) => steps.map((s) => `[${w}]${s}`)), '[w9+w12]'];
  const ys = xs.map((s) => s.replace('w8', 'w10').replace('w9', 'w11'));
  let i = 0;
  for (const x of xs) for (const y of ys) for (const b of ['', ', w13', ', [w13]+=2']) {
    const xd = W[i % 4], yd = W[(i + 1 + (i >> 2) % 3) % 4], ac = 'ab'[i % 2], sq = `${xd}*${xd}`;
    const t = (x ? `, ${x}, ${xd}` : '') + (y ? `, ${y}, ${yd}` : '');
    L.push(`clr ${ac}${t}${b}`, `movsac ${ac}${t}${b}`, `mac w4*w7, ${ac}${t}${b}`, `msc w5*w6, ${ac}${t}${b}`);
    if (!b) L.push(`mpy w6*w7, ${ac}${t}`, `mpy.n w4*w6, ${ac}${t}`, `mac ${sq}, ${ac}${t}`, `mpy ${sq}, ${ac}${t}`);
    if (!b && x && y) L.push(`ed w5*w5, ${ac}, ${x}, ${y}, ${xd}`, `edac w7*w7, ${ac}, ${x}, ${y}, ${xd}`);
    i++;
  }
  for (const p of ['w4*w5', 'w4*w6', 'w4*w7', 'w5*w6', 'w5*w7', 'w6*w7']) for (const m of ['mac', 'mpy', 'mpy.n', 'msc']) L.push(`${m} ${p}, a`, `${m} ${p}, b`);
  for (const m of ['w3', '[w3]', '[w3++]', '[w3--]', '[++w3]', '[--w3]', '[w3+w5]', 'w14', '[w0+w14]']) for (let s = -8; s < 8; s++) for (const ac of 'ab')
    L.push(`add ${m}, #${s}, ${ac}`, `lac ${m}, #${s}, ${ac}`, `sac ${ac}, #${s}, ${m}`, `sac.r ${ac}, #${s}, ${m}`);
  for (let s = -16; s <= 16; s++) L.push(`sftac a, #${s}`, `sftac b, #${s}`);
  for (const ac of 'ab') L.push(`sftac ${ac}, w9`, `add ${ac}`, `sub ${ac}`, `neg ${ac}`, `lac w1, ${ac}`, `sac ${ac}, w2`, `sac.r ${ac}, [w2]`, `add w4, ${ac}`);
  for (const k of ['uu', 'us', 'su', 'ss']) for (const ac of 'ab') for (const m of ['w3', '[w3]', '[w3++]', '[w3--]', '[++w3]', '[--w3]', '#0', '#31']) if (m[0] !== '#' || k[1] === 'u') L.push(`mul.${k} w9, ${m}, ${ac}`);
  for (let m = 0; m < 16; m++) if ((m * 7 + 3) % 16 > 1) L.push(`divf w${m}, w${(m * 7 + 3) % 16}`);
  return L;
}

test('#5506 every form: the 5,898 words xc16-as gives, by their SHA-256', () => {
  const L = lines();
  assert.equal(L.length, 5898);
  assert.equal(createHash('sha256').update(L.map(word).join('\n')).digest('hex'), '5b9ca8ed8e75a1df04d8488d92556e5e5ca3ce335dedd780412ccc643514974d');
});

test('#5506 DO and BRA OA, OB, SA, SB: the words xc16-ld links', () => {
  const src = ['nop', 'do #100, l1', 'nop', 'nop', 'l1: nop', 'do w3, l2', 'bra oa, l1', 'bra ob, l2', 'bra sa, l1', 'bra sb, l1', 'l2: nop'];
  assert.deepEqual([...dspAssemble(src, { org: 0x200 }).words],
    [0, 0x080064, 2, 0, 0, 0, 0x088003, 4, 0x0cfffc, 0x0d0002, 0x0efffa, 0x0ffff9, 0]);
});

test('#5506 what xc16-as refuses, refused; the PIC24\'s instructions of the same name as ever', () => {
  for (const [line, why] of [
    ['msc w4*w4, a', /msc w4\*w4, a: MSC: no square/], ['mpy.n w5*w5, a', /MPY\.N: no square/], ['mac w4*w4, a, w13', /not a prefetch here: w13/],
    ['mpy w4*w5, a, w13', /not a prefetch here: w13/], ['ed w4*w5, a, [w8], [w10], w6', /ED Wm\*Wm: W4 to W7/], ['sftac a, #17', /Slit6 17 not in -16\.\.16/],
    ['lac w1, #8, a', /Slit4 8 not in -8\.\.7/], ['do #32768, 0', /lit15 32768 not in 0\.\.32767/], ['divf w4, w0', /DIVF's divisor, W 0 not in 1\.\.15/],
    ['mac w4*w5, a, [w8]+=3, w4', /no such prefetch: \[w8\]\+=3/], ['mac w4*w5, a, [w8], w3', /a prefetch goes to W4 to W7, not w3/],
    ['mac.b w4*w5, a', /Invalid mnemonic: 'mac\.b'/], ['mul.us w1, #3, a', /MUL\.US: no #lit5 form/], ['mul.uu w1, [w2+w3], a', /MUL\.UU Wb, Ws, Acc: no \[Wn\+Wb\]/], ['mul.b w1, w2, a', /Invalid mnemonic: 'mul\.b'/],
    ['lac w1, c', /an accumulator expected, A or B/],
  ]) assert.throws(() => dspAssemble([line]), why, line);
  for (const line of ['add w1, w2, w3', 'neg w1, w2', 'clr w4', 'clr [w4++]', 'sub w1, #3, w4', 'bra z, 0', 'mov #1, w0', 'mul.uu w1, w2, w4', 'mul.su w1, #3, w4'])
    assert.deepEqual([...dspAssemble([line]).words], [...pic24Assemble([line]).words], line);
  assert.throws(() => pic24Assemble(['mac w4*w5, a']), /no instruction MAC/);
});
