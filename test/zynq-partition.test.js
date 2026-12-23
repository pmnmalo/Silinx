// A function of a Zynq's PS program moved into the PL and back (#9246, step 1: core/zynq-partition.js). Each program is run
// on the PS's model (core/zynq-ps-sim.js) as written, with the function in the PL, and moved back: the same exit code and
// the same UART bytes. In the PL, the driver's accesses are AXI4-Lite handshakes on the generated HDL, compiled,
// elaborated and simulated in VHDL and in Verilog; the expected values are also computed here, in JavaScript. The exact
// warnings, and each refusal's message and line.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moveToPl, moveToPs, unfinished } from '../core/zynq-partition.js';
import { runPs, GP0_BASE } from '../core/zynq-ps-sim.js';
import { psOfBoard } from '../core/zynq-ps.js';
import { compile, elaborate } from '../core/compile.js';
import { EventNode } from '../core/bench-sim-event.js';

const PS = psOfBoard('zybo-z7', '20');
const LANGS = ['vhdl', 'verilog'];
const FCLK = 20000;   // (FCLK_CLK0 at 50 MHz, in ps)

/** The generated module behind M_AXI_GP0: each access of the program's a handshake on its s_axi_control ports. */
function slave(r, lang) {
  const lib = compile([{ path: `f.${lang === 'vhdl' ? 'vhd' : 'v'}`, text: r.gen.hdl, lang }]), design = elaborate(lib, r.gen.top);
  assert.deepEqual([...lib.errors, ...design.diags].map((d) => `${d.severity}: ${d.message}`), [], lang);
  const n = new EventNode({ design, clocks: [{ port: 'ap_clk', period: FCLK }], pins: ['interrupt'] });
  const P = (s) => design.top.ports.find((p) => p.name.toLowerCase() === `s_axi_control_${s}`.toLowerCase()).name;   // (VHDL's in lower case)
  const log = [];
  let k = 0;
  // (the inputs changed at the clock's falling edge, the outputs read just before the next one)
  const tick = () => n.advanceTo(++k * FCLK);
  const until = (s) => { for (let i = 0; i < 10; i++) { if (n.value(P(s)) === 1) return; tick(); } assert.fail(`${s} never 1`); };
  for (const s of ['AWVALID', 'WVALID', 'BREADY', 'ARVALID', 'RREADY', 'AWADDR', 'ARADDR', 'WDATA', 'WSTRB']) n.setPin(P(s), 0);
  n.setPin('ap_rst_n', 0); tick(); tick(); n.setPin('ap_rst_n', 1); tick();
  const at = (off) => { const a = off + GP0_BASE - r.base; assert.ok(a >= 0 && a < 0x1000, `an access at ${off.toString(16)}`); return a; };
  return { log,
    write(off, v) {
      const a = at(off);
      log.push(['w', a, Number(v)]);
      n.setPin(P('AWADDR'), a); n.setPin(P('AWVALID'), 1); until('AWREADY'); tick(); n.setPin(P('AWVALID'), 0);
      n.setPin(P('WDATA'), Number(v)); n.setPin(P('WSTRB'), 15); n.setPin(P('WVALID'), 1); until('WREADY'); tick(); n.setPin(P('WVALID'), 0);
      n.setPin(P('BREADY'), 1); until('BVALID'); assert.equal(n.value(P('BRESP')), 0); tick(); n.setPin(P('BREADY'), 0);
    },
    read(off) {
      const a = at(off);
      n.setPin(P('ARADDR'), a); n.setPin(P('ARVALID'), 1); until('ARREADY'); tick(); n.setPin(P('ARVALID'), 0);
      until('RVALID');
      const v = n.value(P('RDATA'));
      assert.equal(n.value(P('RRESP')), 0);
      n.setPin(P('RREADY'), 1); tick(); n.setPin(P('RREADY'), 0);
      log.push(['r', a, v]);
      return v;
    } };
}

const run = (src, pl = null) => {
  const r = runPs(src, { ps: PS, untilNs: 1e6, pl });
  assert.deepEqual([r.ok, r.error, r.diagnostics], [true, null, []]);
  assert.ok(r.time < 1e9, 'the program returned');
  return r;
};

/** `fn` moved in both languages, run, moved back; `expected` the 32-bit words its main puts, computed by the caller. */
function same(src, fn, expected, warnings = []) {
  const words = (r) => { const b = r.uart.bytes.map((x) => x.byte); return Array.from({ length: b.length / 4 }, (_, i) => (b[4 * i] + b[4 * i + 1] * 256 + b[4 * i + 2] * 65536 + b[4 * i + 3] * 16777216)); };
  assert.deepEqual(words(run(src)), expected, 'as written');
  const logs = [];
  let r;
  for (const lang of LANGS) {
    r = moveToPl(src, fn, { lang });
    assert.deepEqual(r.errors, []);
    assert.deepEqual(r.warnings.map((w) => `${w.line}: ${w.message}`), warnings, lang);
    const pl = slave(r, lang);
    assert.deepEqual(words(run(r.program, pl)), expected, `in the PL, ${lang}`);
    logs.push(pl.log);
  }
  assert.deepEqual(logs[0], logs[1], 'the same accesses in VHDL and in Verilog');
  const back = moveToPs(r.program, r.hls, fn);
  assert.deepEqual(back, { errors: [], program: src });   // (the same text: the same program)
  return { r, log: logs[0] };
}

// a program that sends each result's 32-bit words on its UART
const PUT = `#include <stdint.h>
#define REG(a) (*(volatile uint32_t *)(a))
static void put(uint32_t v) { for (int i = 0; i < 4; i++) { while (REG(0xE000102C) & 0x10u) { } REG(0xE0001030) = (v >> (8 * i)) & 0xffu; } }
static void uart(void) { REG(0xE0001018) = 1; REG(0xE0001034) = 4; REG(0xE0001000) = 0x14; }
`;
const u32 = (x) => Number(BigInt.asUintN(32, BigInt(x)));

test('#9246 gcd in the PL and back: the program\'s results the same, in VHDL and in Verilog; its driver, its HLS source, its registers', () => {
  const pairs = [[48, 36], [17, 5], [0, 9], [9, 0], [4294967295, 65535]];
  const src = `${PUT}/* the greatest common divisor */
static uint32_t gcd(uint32_t a, uint32_t b) {
  while (b) { uint32_t t = a % b; a = b; b = t; }
  return a;
}
int main(void) { uart(); ${pairs.map(([a, b]) => `put(gcd(${a}u, ${b}u));`).join(' ')} return 0; }
`;
  const gcd = (a, b) => (b ? gcd(b, a % b) : a);
  const { r, log } = same(src, 'gcd', pairs.map(([a, b]) => gcd(a, b)), [
    '7: the number of iterations of this loop is not known: its latency is unknown (#pragma HLS LOOP_TRIPCOUNT max=N in it gives the report a bound)',
    '7: this loop is pipelined automatically, as Vitis HLS does (II=1): II=16 made (a dependence at this clock: the next iteration reads \'b_reg\' before this one has written it); #pragma HLS PIPELINE off in it turns that off']);
  assert.equal(r.hls, `// gcd: a function of main.c, in the PL by Silinx HLS (its registers on AXI4-Lite)
#include <stdint.h>

static uint32_t gcd(uint32_t a, uint32_t b) {
#pragma HLS INTERFACE s_axilite port=a
#pragma HLS INTERFACE s_axilite port=b
#pragma HLS INTERFACE s_axilite port=return

  while (b) { uint32_t t = a % b; a = b; b = t; }
  return a;
}
`);
  assert.ok(r.program.includes(`/* the greatest common divisor */
/* silinx:pl gcd: runs in the PL (Silinx HLS); this driver is generated, its C is the HLS source's */
static uint32_t gcd(uint32_t a, uint32_t b) {
  *(volatile unsigned int *)0x43C10018u = (unsigned int)a;
  *(volatile unsigned int *)0x43C10020u = (unsigned int)b;
  *(volatile unsigned int *)0x43C10000u = 1u;                      /* ap_start */
  while (!(*(volatile unsigned int *)0x43C10000u & 2u)) { }        /* ap_done */
  return (uint32_t)*(volatile unsigned int *)0x43C10010u;
}
/* silinx:pl gcd end */
int main(void)`), r.program);
  assert.deepEqual(log.slice(0, 3), [['w', 0x18, 48], ['w', 0x20, 36], ['w', 0, 1]]);
  assert.deepEqual(log.filter(([op, a]) => op === 'r' && a === 0x10).map(([, , v]) => v), pairs.map(([a, b]) => gcd(a, b)));
});

test('#9246 64 bits, signs, narrow types, bool; a combinational function; the macros, typedefs and enums it uses brought to its HLS source', () => {
  const mac = [[-5n, 7, -3], [0x123456789n, -128, 32767], [-(2n ** 62n), 2, -32768]];
  const src = `${PUT}#define TWICE(x) (2 * (x))
#define UNUSED 9
typedef int64_t wide_t;
enum mode { ADD = 1, SUB };
wide_t mac(wide_t in, int8_t k, int16_t c) { wide_t s = ADD; for (int i = 0; i < 4; i++) s += TWICE(in) * k + c; return s; }
int8_t neg(int8_t x) { return (int8_t)-x; }
_Bool odd(uint16_t x) { return x & 1; }
int main(void) {
  uart();
${mac.map(([a, k, c]) => `  { wide_t r = mac(${a}LL, ${k}, ${c}); put((uint32_t)r); put((uint32_t)(r >> 32)); }`).join('\n')}
  put((uint32_t)neg(5)); put((uint32_t)neg(-128)); put(odd(7)); put(odd(8));
  return 0;
}
`;
  const macOf = ([a, k, c]) => { const v = BigInt.asIntN(64, 1n + 4n * (2n * a * BigInt(k) + BigInt(c))); return [u32(v), u32(v >> 32n)]; };
  const expected = [...mac.flatMap(macOf), u32(-5), u32(-128), 1, 0];
  const { r } = same(src, 'mac', expected, ['9: \'in\' is a reserved word of VHDL or Verilog: it is named in_r in the module']);
  assert.match(r.hls, /^\/\/ mac: .*\n#include <stdint.h>\n#define TWICE\(x\) \(2 \* \(x\)\)\ntypedef int64_t wide_t;\nenum mode \{ ADD = 1, SUB \};\n\nwide_t mac\(/);
  assert.ok(!/UNUSED|REG/.test(r.hls));
  same(src, 'neg', expected);
  same(src, 'odd', expected);
});

test('#9246 what C leaves to the machine and both sides give alike: a negative number shifted right, divided, cut to 8 bits, an overflow, INT_MIN / -1', () => {
  // (>> of a negative number: arithmetic, as clang and gcc have it; / and % towards 0; the overflows wrap on both, C promising nothing)
  const cases = [['a >> b', -7, 1], ['a >> b', -1, 31], ['a / b', -7, 2], ['a % b', -7, 2], ['a / b', 7, -2], ['a % b', 7, -2], ['(int8_t)(a + b)', 100, 100], ['a * b', 2147483647, 3], ['a / b', -2147483648, -1]];
  const js = [(a, b) => a >> b, (a, b) => a >> b, (a, b) => Math.trunc(a / b), (a, b) => a % b, (a, b) => Math.trunc(a / b), (a, b) => a % b, (a, b) => ((a + b) << 24) >> 24, (a, b) => Math.imul(a, b), () => -2147483648];
  cases.forEach(([e, a, b], i) => {
    const lit = a === -2147483648 ? '(-2147483647 - 1)' : a;
    same(`${PUT}int f(int a, int b) { return ${e}; }\nint main(void) { uart(); put((uint32_t)f(${lit}, ${b})); return 0; }\n`, 'f', [u32(js[i](a, b))]);
  });
});

test('#9246 what C does not define: a division by zero and a shift by the width stop the program in the PS, said; in the PL the function answers and the program goes on', () => {
  for (const [e, b, why] of [['a / b', 0, 'division by zero'], ['a << b', 32, 'a shift by 32 of a 32-bit value is undefined in C']]) {
    const src = `int f(int a, int b) { return ${e}; }\nint main(void) { f(7, ${b}); return 0; }\n`;
    const ps = runPs(src, { ps: PS });
    assert.deepEqual([ps.ok, ps.error.message], [false, why]);
    for (const lang of LANGS) { const r = moveToPl(src, 'f', { lang }); assert.deepEqual(r.errors, []); run(r.program, slave(r, lang)); }
  }
});

test('#9246 arrays of the function\'s own: one with initial values, given again at each call; one read where it was not written, 0 on both simulated sides, after a call that wrote there too', () => {
  const src = `${PUT}int f(int i, int v) { int t[4] = { 10, 20, 30, 40 }; t[i & 3] += v; return t[0] + t[1] + t[2] + t[3]; }
int g(int i, int v) { int t[4]; t[i & 3] = v; return t[1]; }
int main(void) { uart(); put(f(0, 1)); put(f(0, 1)); put(f(3, -5)); put(g(0, 7)); put(g(1, 8)); put(g(0, 7)); return 0; }
`;
  const expected = [101, 101, 95, 0, 8, 0];
  same(src, 'f', expected);
  same(src, 'g', expected);
});

test('#9246 a function that never ends in the PL: the run ends at its time and says it is still waited for', () => {
  const src = 'int f(int a) { while (a != 0) { a = a | 1; } return a; }\nint main(void) { return f(2) + f(0); }\n';
  for (const lang of LANGS) {
    const r = moveToPl(src, 'f', { lang });
    assert.deepEqual(r.errors, []);
    const ran = runPs(r.program, { ps: PS, untilNs: 2000, pl: slave(r, lang) });
    assert.match(unfinished(ran.pl, { name: 'f', base: r.base }), /^f, in the PL, had not finished when the run ended: started at 0\.\d+ µs, its ap_done still 0 at (1\.9\d*|2(\.\d+)?) µs \(a function that never ends, or a run too short\)$/);
    // (one that ends: nothing to say)
    const done = runPs(moveToPl(src.replace('f(2) + ', ''), 'f', { lang }).program, { ps: PS, pl: slave(r, lang) });
    assert.deepEqual([done.ok, unfinished(done.pl, { name: 'f' }), unfinished([], { name: 'f' })], [true, null, null]);
  }
});

test('#9246 moved and moved back with no edit: main.c byte for byte, its comments, tabs, blank ends and line ends; the driver and the HLS source in the file\'s line ends', () => {
  const lines = ['/* main.c \u2014 a Zynq\'s program */', '#include <stdint.h>', '#define N 3 \\', '  + 1   // four', '', '// f: { not a body', 'static inline int32_t', '\tf(int32_t a /* the first; */, int32_t b)   ', '{   // starts }',
    '\tint32_t s = 0;\t', '', '\t/* a \'quote\' and a { */', '\tfor (int i = 0; i < N; i++) s += a * b;', '\treturn s;  ', '}   /* f */', '', 'int main(void) { return f(2, 3); }'];
  for (const eol of ['\n', '\r\n']) for (const end of ['', eol, `${eol}${eol}  `]) {
    const src = lines.join(eol) + end;
    const r = moveToPl(src, 'f');
    assert.deepEqual(r.errors, []);
    if (eol === '\r\n') for (const t of [r.program, r.hls]) assert.ok(!/(^|[^\r])\n/.test(t));
    assert.deepEqual(moveToPs(r.program, r.hls, 'f'), { errors: [], program: src });
  }
});

test('#9246 two functions in the PL, each in its window; moved back in either order', () => {
  const src = `${PUT}int add(int a, int b) { return a + b; }\nint twice(int a) { return 2 * a; }\nint main(void) { return add(twice(3), 1); }\n`;
  const a = moveToPl(src, 'add'), b = moveToPl(a.program, 'twice', { base: 0x43C20000 });
  assert.deepEqual([a.errors, b.errors], [[], []]);
  assert.ok(b.program.includes('0x43C10018u') && b.program.includes('0x43C20018u'));
  assert.deepEqual(moveToPs(moveToPs(b.program, a.hls, 'add').program, b.hls, 'twice'), { errors: [], program: src });
});

test('#9246 what stays in the PS, each refusal with its line', () => {
  const why = (text, fn = 'f') => moveToPl(`#include <stdint.h>\n${text}\nint main(void) { return 0; }\n`, fn).errors.map((e) => `${e.line}: ${e.message}`);
  const by = ' only integers of 8 to 64 bits by value are moved';
  assert.deepEqual(why('int f(int a) { return a; }', 'main'), ['3: main is the program itself: it stays in the PS']);
  assert.deepEqual(why('int f(int a) { return a; }', 'g'), ['1: no function g is defined in main.c']);
  assert.deepEqual(why('int f(int *p) { return 1; }'), [`2: f takes 'p', a pointer:${by}`]);
  assert.deepEqual(why('int f(int p[4]) { return 1; }'), [`2: f takes 'p', an array:${by}`]);
  assert.deepEqual(why('int f(float x) { return 1; }'), [`2: f takes 'x', a float:${by}`]);
  assert.deepEqual(why('int g;\nint f(int a) { return a + g; }'), ['3: f uses the global variable \'g\', in the program\'s memory']);
  assert.deepEqual(why('int f(int a) {\n static int n = 0; n += a; return n; }'), ['3: f has a static variable, \'n\': its value would stay in the PL']);
  assert.deepEqual(why('int g(int a) { return a; }\nint f(int a) { return g(a); }'), ['3: f calls g: a function moved to the PL calls no other']);
  assert.deepEqual(why('#define LED (*(volatile uint32_t *)0xE000A040)\nvoid f(int a) { LED = a; }'), ['3: f uses a pointer: the PL does not reach the program\'s memory', '3: f reads or writes an address (a pointer, a memory-mapped register), which the PL does not reach']);
  const long = '3: f uses long, 32 bits on the Cortex-A9 and 64 in Silinx HLS: write int32_t or int64_t (a constant\'s L: LL)';
  assert.deepEqual(why('typedef unsigned long word;\nint f(word a) { return 1; }'), [long]);
  assert.deepEqual(why('\nint f(int a) { return a >> 1L; }'), [long]);
  assert.deepEqual(why('int f(char a) { return a; }'), ['2: f uses plain char, unsigned on the Cortex-A9 and signed in Silinx HLS: write int8_t or uint8_t']);
  assert.deepEqual(why('int f(int a) { return a + sizeof(int); }'), ['2: f uses size_t, sizeof or a type as wide as an address, not the same on the Cortex-A9 and in Silinx HLS']);
  // (an enum's type, by its tag, its typedef or a macro, as an argument, a result, a variable or a cast; its constants alone are allowed)
  const en = 'f uses an enum type, whose size is the compiler\'s choice on the Cortex-A9 and 32 bits in Silinx HLS: write int32_t (the enum\'s constants may be used)';
  for (const [def, f] of [['enum m { A, B };', 'int f(enum m a) { return a; }'], ['enum m { A, B };', 'enum m f(int a) { return a ? A : B; }'], ['typedef enum { A, B } m_t;', 'int f(int a) { m_t s = A; return a + s; }'],
    ['typedef enum m { A, B } m_t; typedef m_t n_t;', 'int f(int a) { return (n_t)a; }'], ['enum m { A, B };\n#define M enum m', 'int f(int a) { M s = B; return a + s; }'], ['', 'int f(int a) { enum { A, B } s = B; return a + s; }']]) {
    assert.deepEqual(why(`${def}\n${f}`), [`${def.split('\n').length + 2}: ${en}`], f);
  }
  assert.deepEqual(why('typedef enum m { A, B } m_t; typedef enum m n_t;\nint f(int a) { return a ? A : B; }'), []);
  assert.deepEqual(why('#if 1\nint f(int a) { return a; }\n#endif'), ['3: f is defined inside an #if: write it outside to move it']);
  assert.deepEqual(why('#ifndef N\n#define N 1\n#endif\nint f(int a) { return a + N; }'), ['3: \'N\' is defined inside an #if: write it outside to move the function that uses it']);
  assert.deepEqual(why('int f(int a) {\n#define N 1\n return a + N; }'), ['2: f defines a macro in its body: write it before the function to move it']);
  assert.deepEqual(why('int f(int a) { return a }'), ['2: \';\' expected after \'return\', not \'}\'']);
  assert.deepEqual(why('#define N 1\n#undef N\n#define N 2\nint f(int a) { return a + N; }'), [2, 3, 4].map((l) => `${l}: the macro 'N' is defined more than once: the function that uses it cannot be moved`));
  // (allowed: long long, signed char, a char or a long in a comment or a string's place, a local array)
  assert.deepEqual(why('/* long char */\nunsigned long long f(signed char a, long long int b) { int t[2] = { 1, 2 }; return a + b + t[a & 1] + 0x1FULL; }'), []);
});

test('#9246 moved back: the HLS source\'s edits and pragmas kept; refused when the program would no longer mean the same', () => {
  const src = `#include <stdint.h>\n#define N 4\nint f(int a) {\n  int s = 0;\n  for (int i = 0; i < N; i++) s += a;\n  return s;\n}\nint main(void) { return f(3); }\n`;
  const r = moveToPl(src, 'f');
  assert.deepEqual(moveToPl(r.program, 'f').errors, [{ line: 4, message: 'f is in the PL already' }]);
  const edited = moveToPs(r.program, r.hls.replace('i++) s', 'i++)\n#pragma HLS UNROLL\n s').replace('return s;', 'return s + 1;'), 'f');
  assert.deepEqual(edited.errors, []);
  assert.ok(edited.program.includes('#pragma HLS UNROLL') && edited.program.includes('return s + 1;') && !edited.program.includes('s_axilite') && !edited.program.includes('silinx:pl'));
  const why = (p, h) => moveToPs(p, h, 'f').errors.map((e) => e.message);
  assert.deepEqual(why(r.program, r.hls.replace('#define N 4', '#define N 5')), ['the macros or types f uses are not the same in its HLS source and in main.c: write them the same in both']);
  assert.deepEqual(why(r.program, r.hls.replace('int f(int a)', 'int f(short a)')), ['f\'s arguments or result were changed in its HLS source: the program calls it as it was']);
  assert.deepEqual(why(src, r.hls), ['main.c has no driver of f: it is not in the PL, or its silinx:pl comments were changed']);
  assert.deepEqual(why(r.program, 'int g(int a) { return a; }\n'), ['the HLS source defines no function f']);
});
