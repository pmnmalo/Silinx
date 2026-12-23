// A function moved into the PL and back in Portuguese (#9246): each refusal of core/zynq-partition.js asked of it, its words
// here in English and with a translation; each text of core/zynq-pl-move.js and web/js/zynq-move-ui.js, read from their code,
// with a real example here, so that one added with no translation fails.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import './ui/core-hooks.js';
import { moveToPl, moveToPs } from '../core/zynq-partition.js';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
const { lateDictionaries, t } = await import('../web/js/i18n.js');
await lateDictionaries;
const translated = (m) => { const pt = t(m); assert.notEqual(pt, m, `no Portuguese: ${m}`); assert.doesNotMatch(pt, /\b(the|which|moved|uses|its|write|only)\b/, pt); return pt; };

const F = (body, before = '') => `#include <stdint.h>\n${before}${body}\nint main(void) { return 0; }\n`;
const REFUSED = {
  'an #if': [F('#if 1\nint f(int a) { return a; }\n#endif'), /inside an #if: write it outside to move it$/],
  'a macro in an #if': [F('int f(int a) { return a + K; }', '#if 1\n#define K 1\n#endif\n'), /^'K' is defined inside an #if/],
  'a macro twice': [F('int f(int a) { return a + K; }', '#define K 1\n#undef K\n#define K 2\n'), /^the macro 'K' is defined more than once/],
  'its own macro': [F('int f(int a) {\n#define K 1\n  return a + K; }'), /defines a macro in its body/],
  long: [F('int f(long a) { return a; }'), /uses long/], char: [F('int f(char a) { return a; }'), /uses plain char/],
  sizeof: [F('int f(int a) { return a + (int)sizeof(int); }'), /uses size_t, sizeof/], enum: [F('int f(enum E a) { return a; }', 'enum E { A };\n'), /uses an enum type/],
  struct: [F('int f(struct S a) { return a.x; }', 'struct S { int x; };\n'), /uses a struct or a union/],
  pointer: [F('int f(int *p) { return *p; }'), /takes 'p', a pointer/], result: [F('int *f(int a) { return 0; }'), /returns a pointer/],
  call: [F('int f(int a) { return g(a); }', 'int g(int a) { return a; }\n'), /calls g/], address: [F('int f(int a) { return *(volatile int *)0x40000000u; }'), /reads or writes an address/],
  static: [F('int f(int a) { static int n; n += a; return n; }'), /has a static variable/], global: [F('int f(int a) { return a + n; }', 'int n;\n'), /uses the global variable/],
  none: [F('int g(int a) { return a; }'), /^no function f is defined/],
};
test('#9246 each refusal of the move, in Portuguese, with its file and line', () => {
  for (const [what, [src, re]] of Object.entries(REFUSED)) {
    const { errors } = moveToPl(src, 'f');
    assert.ok(errors.some((e) => re.test(e.message)), `${what}: ${JSON.stringify(errors)}`);
    for (const e of errors) { translated(e.message); assert.match(translated(`zybo/ps/main.c:${e.line}: ${e.message}`), /^zybo\/ps\/main\.c:\d+: /); }
  }
  assert.equal(translated('zybo/ps/main.c:3: f takes \'p\', a pointer: only integers of 8 to 64 bits by value are moved'), 'zybo/ps/main.c:3: f recebe \'p\', um ponteiro: só se movem inteiros de 8 a 64 bits por valor');
  const m = moveToPl(F('int f(int a) { return a + K; }', '#define K 1\n'), 'f'), back = (p, h) => moveToPs(p, h, 'f').errors.map((e) => e.message);
  for (const [p, h, re] of [[F('int f(int a) { return a; }'), m.hls, /has no driver of f/], [m.program, 'int g(int a) { return a; }\n', /defines no function f/],
    [m.program, m.hls.replace('int a', 'short a'), /arguments or result were changed/], [m.program, m.hls.replace('K 1', 'K 2'), /macros or types f uses/]]) {
    const e = back(p, h);
    assert.match(e[0], re);
    e.forEach(translated);
  }
  translated(moveToPl(m.program, 'f').errors[0].message);
  translated(moveToPl(m.program, 'main').errors[0].message);
});

const SAID = [
  'zybo: gcd moved into the PL: its C in zybo/gcd.c, for Silinx HLS; in zybo/ps/main.c, a driver of its registers at 0x43C10000',
  'zybo: gcd moved back into the PS: its C in zybo/ps/main.c, as zybo/gcd.c had it; zybo/gcd.c sent to the trash',
  'the project has no bench (bench.circ.json): no device with a PS program',
  'the project has no device with a processing system (a Zynq board\'s: the Zybo Z7, the Arty Z7, the PYNQ-Z1)',
  'no device \'b2\' with a processing system on the bench (zybo, arty)', 'the bench has 2 devices with a processing system (zybo, arty): name one',
  'zybo/a.vhd is no C file of zybo\'s PS program (zybo/ps/main.c)', 'zybo/ps/main.c: gcd is in the PL already', 'zybo/ps/main.c: gcd is in the PS: nothing to move back',
  'no function gcd in zybo\'s PS program (zybo/ps/main.c, zybo/ps/a.c)', 'the function gcd in the PL makes a module gcd_core, which the project has already (zybo/a.v): rename one of them',
  'zybo: its program\'s function gcd is in the PL (zybo/gcd.c): one function a device, for now; move it back first',
  'zybo/gcd.c is in the project already: the function\'s HLS source would be written there',
  'zybo: no HLS source zybo/gcd.c in the project: gcd\'s C is there, not in zybo/ps/main.c',
  'zybo/ps/main.c:3: no function on this line: choose it on the function',
  'zybo: gcd in the PS and in the PL, the same 1 call of zybo/ps/main.c', 'zybo: gcd in the PS and in the PL, the same 1,000 calls of zybo/ps/main.c (its first ones)',
  'zybo: gcd in the PS and in the PL, the same 12 calls of zybo/ps/main.c (its first ones, 5 s of simulation)',
  '  in the PS: 6 to 2,195 steps a call, 2,240 in all (steps of Silinx\'s C interpreter, not Cortex-A9 cycles)', '  in the PS: 1 step a call, 1 in all (steps of Silinx\'s C interpreter, not Cortex-A9 cycles)',
  '  in the PL: 2 to 201 cycles a call, 208 in all (of FCLK0, 50 MHz, from ap_start to ap_done, without the driver\'s register accesses)',
  '  in the PL: 1 cycle a call, 1 in all (of FCLK0, 33.333 MHz, from ap_start to ap_done, without the driver\'s register accesses)',
  '  its hardware, as Silinx HLS reports it: latency at least 2 cycles, 4 states, 98 register bits, 0 multiplier blocks (its LUTs: once implemented, the Device Utilization Summary)',
  '  its hardware, as Silinx HLS reports it: latency 1 cycle, 1 state, 1 register bit, 1 multiplier block (its LUTs: once implemented, the Device Utilization Summary)',
  '  the program run alone: what it reads of the PL\'s other registers and lines is not the bench\'s', '  the same results in both',
  'call 2, f(1, -3): -7 in the PS, -8 in the PL', 'f: 2 more calls with another result in the PL', 'zybo/ps/main.c: the program stopped after these calls: line 2: division by zero',
  'zybo/ps/main.c: the program stopped before a call of f returned: line 2: division by zero', 'zybo/ps/main.c: f\'s first call had not returned after 20 ms of the program',
  'zybo/ps/main.c: the program did not call f in its first 20 ms: nothing to compare', 'call 3, f(1): in the PL it had not finished after 1,000,000 cycles', 'call 1, f(1): in the PL it had not finished after 81,936 cycles, 5 s of simulation',
];
test('#9246 each text of the project\'s move and of its command has an example here and its Portuguese', () => {
  SAID.forEach(translated);
  assert.equal(t(SAID[3]), 'o projeto não tem nenhum dispositivo com sistema de processamento (de uma placa Zynq: a Zybo Z7, a Arty Z7, a PYNQ-Z1)');
  assert.equal(t(SAID.find((s) => s.includes('ones, 5 s'))), 'zybo: gcd no PS e na PL, as mesmas 12 chamadas de zybo/ps/main.c (as primeiras, 5 s de simulação)');
  const texts = ['core/zynq-pl-move.js', 'core/zynq-pl-compare.js', 'web/js/zynq-move-ui.js'].flatMap((f) => {
    const src = fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8').split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n');
    return [...src.matchAll(/(?:new Error\(|lines: \[|place === 'ps' \? | : (?=`\$\{other\})|return m \? |commandError\(title, |^ {4}(?=`)|began \? |warnings\.push\(|\? \[(?='))(`(?:[^`\\]|\\.)*`|'(?:[^'\\]|\\.)*')/gm)].map((m) => m[1].slice(1, -1));
  });
  assert.ok(texts.length >= 14, String(texts.length));
  for (const text of texts) {
    // (a template's fixed parts, longest first: the example that has them all)
    const parts = text.replace(/\\'/g, '\'').split(/\$\{(?:[^{}]|\{[^{}]*\})*\}/).map((x) => x.trim()).filter((x) => x.length > 3);
    if (parts.length) assert.ok(SAID.some((s) => parts.every((x) => s.includes(x))), `no example of: ${text}`);
  }
});
