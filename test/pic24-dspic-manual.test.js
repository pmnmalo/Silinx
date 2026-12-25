// The dsPIC33's core (#5506) against the worked examples of Microchip's 16-bit MCU and DSC Programmer's Reference Manual
// (DS70000157G, section 5): those of the DSP instructions, DO, DIVF and MUL.xx to an accumulator, their registers and
// memory before and after, in test/fixtures/dspic33-manual-examples.json (A and B the accumulators, a hexadecimal number
// a data address; `assume`: a mode the page leaves unsaid). The manual's own mistakes, each checked by hand, are its
// `errata`, with the reason, as the PIC24's (pic24-manual-examples.test.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { dsp, getAcc, show, REG } from './pic24-dspic-lib.mjs';
import { dspAssemble } from '../packages/silinx-pic24/src/dspic/index.js';

const EXAMPLES = JSON.parse(fs.readFileSync(new URL('./fixtures/dspic33-manual-examples.json', import.meta.url), 'utf8'));
const hex = (v) => v.toString(16).toUpperCase().padStart(4, '0');

function run(e) {
  const code = e.errata?.code ?? e.code, before = { ...e.assume, ...e.before, ...e.errata?.before }, org = parseInt(before.PC ?? '200', 16);
  const regs = {};
  for (const [k, v] of Object.entries(before)) if (k !== 'PC') regs[/^[AB]$|^W\d+$/.test(k) || k in REG ? k : `0x${k}`] = /^[AB]$/.test(k) ? BigInt(`0x${v.replace(/ /g, '')}`) : parseInt(v, 16);
  const { cpu } = dsp('nop', regs), { words } = dspAssemble(code, { org });
  words.forEach((w, i) => { cpu.prog[(org >> 1) + i] = w; });
  cpu.pc = org;
  // (DO alone; the others to their end, a REPEAT's target too)
  if (before.PC) cpu.step(); else for (let n = 0; cpu.pc < org + 2 * words.length && n < 100; n++) cpu.step();
  const bad = [];
  for (const [k, v] of Object.entries({ ...e.after, ...e.errata?.after })) {
    const got = k === 'PC' ? hex(cpu.pc) : /^[AB]$/.test(k) ? show(getAcc(cpu, k)) : hex(/^W\d+$/.test(k) ? cpu.W(+k.slice(1)) : cpu.mem[(REG[k] ?? parseInt(k, 16)) >> 1]);
    if (got !== v) bad.push(`${k} ${got}, not ${v}`);
  }
  return [...bad, ...cpu.log.map((l) => `said: ${l.text}`)];
}

test('#5506 the manual\'s worked examples of the DSP instructions: the accumulators, registers, flags and memory after each (its errata as checked)', () => {
  assert.equal(EXAMPLES.length, 51);
  assert.deepEqual(EXAMPLES.map((e) => [e.code.join(' ; '), run(e)]).filter(([, b]) => b.length), []);
});

test('#5506 the manual\'s errata: each differs from the page, with its reason', () => {
  const errata = EXAMPLES.filter((e) => e.errata);
  assert.equal(errata.length, 12);
  for (const { code, before, after, errata: x } of errata) {
    assert.ok(x.why.length > 10, code.join(' ; '));
    if (x.code) assert.notDeepEqual(x.code, code);
    for (const [k, v] of Object.entries(x.before ?? {})) assert.notEqual(v, before[k]);
    for (const [k, v] of Object.entries(x.after ?? {})) assert.notEqual(v, after[k]);
  }
});
