// The Test Bench Wizard's handshake (#8696, core/testbench-handshake.js, core/testbench.js's `handshake`): each vector a
// transaction (its inputs set and the start raised, the done waited for, the outputs read then, an output with a valid
// port of its own when that port says so); the benches compiled, elaborated and simulated in VHDL and in Verilog with no
// warnings and their messages exact: on a design of its own (its outputs valid a cycle before the done, a value of the
// input that never ends) and on isqrt-fpga's C function made into hardware by Silinx HLS, its expected values from that
// C function as the reference model; a mismatch's cycle checked against the simulation's time; the refusals.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { guessHandshake, handshakeOf, HS_TIMEOUT, HS_MAX_TIMEOUT } from '../core/testbench-handshake.js';
import { generateTestbench, tbPorts } from '../core/testbench.js';
import { randomVectors } from '../core/testbench-random.js';
import { modelExpected } from '../core/refmodel.js';
import { cToHdl } from '../core/c-hdl.js';
import { compile, elaborate } from '../core/compile.js';
import { Simulator } from '../core/simulator.js';

// a module behind the block-level handshake: 3 cycles a call; y valid (y_ap_vld) on the second only (all ones
// otherwise, at the done too); ap_return = x xor 0x55 at the done; x = 255 never done
const INC = {
  vhdl: `library ieee;
use ieee.std_logic_1164.all;
use ieee.numeric_std.all;

entity inc is
  port (ap_clk, ap_rst, ap_start : in std_logic;
        ap_done, ap_idle, ap_ready : out std_logic;
        x : in unsigned(7 downto 0);
        y : out unsigned(7 downto 0);
        y_ap_vld : out std_logic;
        ap_return : out unsigned(7 downto 0));
end inc;

architecture rtl of inc is
  signal busy : std_logic := '0';
  signal step : integer range 0 to 2 := 0;
  signal done : std_logic;
begin
  process (ap_clk)
  begin
    if rising_edge(ap_clk) then
      if ap_rst = '1' then
        busy <= '0';
        step <= 0;
      elsif busy = '0' then
        if ap_start = '1' then
          busy <= '1';
          step <= 0;
        end if;
      elsif step = 2 then
        if x /= 255 then
          busy <= '0';
        end if;
      else
        step <= step + 1;
      end if;
    end if;
  end process;
  done <= '1' when busy = '1' and step = 2 and x /= 255 else '0';
  ap_done <= done;
  ap_idle <= not busy;
  ap_ready <= done;
  y_ap_vld <= '1' when busy = '1' and step = 1 else '0';
  y <= x + 1 when busy = '1' and step = 1 else (others => '1');
  ap_return <= x xor "01010101" when done = '1' else (others => '0');
end rtl;
`,
  verilog: `module inc (input ap_clk, input ap_rst, input ap_start, output ap_done, output ap_idle, output ap_ready,
            input [7:0] x, output [7:0] y, output y_ap_vld, output [7:0] ap_return);
  reg busy = 0;
  reg [1:0] step = 0;
  always @(posedge ap_clk)
    if (ap_rst) begin
      busy <= 0;
      step <= 0;
    end else if (!busy) begin
      if (ap_start) begin
        busy <= 1;
        step <= 0;
      end
    end else if (step == 2) begin
      if (x != 255) busy <= 0;
    end else step <= step + 1;
  assign ap_done = busy && step == 2 && x != 255;
  assign ap_idle = !busy;
  assign ap_ready = ap_done;
  assign y_ap_vld = busy && step == 1;
  assign y = busy && step == 1 ? x + 8'd1 : 8'hff;
  assign ap_return = ap_done ? x ^ 8'h55 : 8'h00;
endmodule
`,
};
const ext = lang => (lang === 'vhdl' ? 'vhd' : 'v');
const bin = (v, w) => v.toString(2).padStart(w, '0');
const CLOCK = { port: 'ap_clk', periodNs: 20 }, RESET = { port: 'ap_rst', active: '1', cycles: 2 };

function portsOf(dut, top) {
  const lib = compile([dut]);
  return tbPorts(elaborate(lib, top));
}

function run(dut, opts) {
  const text = generateTestbench({ name: 'tb_hs', clock: CLOCK, reset: RESET, ...opts });
  const files = [dut, { path: `tb_hs.${ext(opts.lang)}`, lang: opts.lang, text }];
  const lib = compile(files), design = elaborate(lib, 'tb_hs');
  assert.deepEqual([...lib.errors, ...design.diags].map(d => `${d.severity}: ${d.message}`), []);   // (no errors, no warnings)
  const sim = new Simulator(design, {});
  sim.run();
  const log = sim.log.filter(l => l.kind !== 'note' || !/^simulation finished/.test(l.text));
  return { text, log: log.map(l => `${l.kind}: ${l.text}`), at: log.map(l => l.time / 1000) };
}

const tail = lang => (lang === 'vhdl' ? 'note' : 'print');
const fail = lang => (lang === 'vhdl' ? 'error' : 'print');

test('#8696 the handshake a module\'s ports suggest: Silinx HLS\'s block protocol, each output\'s valid; none without it', () => {
  for (const lang of ['vhdl', 'verilog']) {
    const ports = portsOf({ path: `inc.${ext(lang)}`, lang, text: INC[lang] }, 'inc');
    assert.deepEqual(guessHandshake(ports), { start: 'ap_start', done: 'ap_done', valid: { y: 'y_ap_vld' }, ignore: ['ap_idle', 'ap_ready'], timeoutCycles: HS_TIMEOUT }, lang);
    // (no ap_done, or an ap_start that is no input: none)
    assert.equal(guessHandshake(ports.filter(p => p.name !== 'ap_done')), null);
    assert.equal(guessHandshake(ports.map(p => (p.name === 'ap_start' ? { ...p, dir: 'out' } : p))), null);
  }
});

test('#8696 a handshake\'s transactions: the outputs read at the done, y when its valid says so; the start dropped at the end; VHDL and Verilog', () => {
  for (const lang of ['vhdl', 'verilog']) {
    const dut = { path: `inc.${ext(lang)}`, lang, text: INC[lang] };
    const ports = portsOf(dut, 'inc');
    const xs = [0, 7, 200, 100, 1];
    const vectors = xs.map(x => ({ in: { x: bin(x, 8) }, exp: { y: bin((x + 1) & 255, 8), ap_return: bin(x ^ 0x55, 8) } }));
    const hs = guessHandshake(ports);
    const r = run(dut, { lang, uut: { name: 'inc', params: [] }, ports, vectors, handshake: hs });
    assert.deepEqual(r.log, [`${tail(lang)}: TEST PASSED: 5 vector(s)`], lang);
    // (the bench's header, its driver and its monitor; ap_done, its valid, ap_idle and ap_ready not in its tables)
    assert.match(r.text, /Handshake: each vector a transaction: its inputs set and ap_start raised, then ap_done waited for \(at most 1000 cycle\(s\)\),/);
    assert.match(r.text, /the outputs read at the falling edge ap_done is high \(y when y_ap_vld is\); ap_idle, ap_ready not checked\./);
    assert.match(r.text, /5 transaction\(s\), clock ap_clk \(20 ns\)\./);
    assert.match(r.text, lang === 'vhdl' ? /expected outputs: y\(8\) & ap_return\(8\)/ : /expected outputs: \{y, ap_return\}/);
    assert.match(r.text, lang === 'vhdl' ? /\n {4}ap_start <= '0';\n/ : /\n {4}ap_start = 0;\n/);
    // (y read at the done, its valid not given: all ones, every vector wrong)
    const plain = run(dut, { lang, uut: { name: 'inc', params: [] }, ports, vectors, handshake: { ...hs, valid: {}, ignore: [...hs.ignore, 'y_ap_vld'] } });
    assert.equal(plain.log.at(-1), `${fail(lang)}: TEST FAILED: 5 of 5 vector(s) wrong`, lang);
    assert.equal(plain.log[0], lang === 'vhdl' ? 'error: vector 0: x=00000000 -> expected 0000000101010101, got 1111111101010101'
      : 'print: vector 0: x=00000000 -> expected 0000000101010101, got 1111111101010101');
  }
});

test('#8696 a transaction that never ends: its timeout, the test failed there; a random bench\'s first mismatch at the clock cycle of its done', () => {
  for (const lang of ['vhdl', 'verilog']) {
    const dut = { path: `inc.${ext(lang)}`, lang, text: INC[lang] };
    const ports = portsOf(dut, 'inc');
    const hs = { ...guessHandshake(ports), timeoutCycles: 5 };
    const vectors = [3, 255, 4].map(x => ({ in: { x: bin(x, 8) }, exp: { y: bin((x + 1) & 255, 8), ap_return: bin(x ^ 0x55, 8) } }));
    const r = run(dut, { lang, uut: { name: 'inc', params: [] }, ports, vectors, handshake: hs });
    assert.deepEqual(r.log, [`${fail(lang)}: vector 1: no ap_done within 5 cycle(s)`, `${fail(lang)}: TEST FAILED: 1 of 3 vector(s) wrong`], lang);
    // (3 cycles a transaction: vector 0 done at the 3rd falling edge after the reset's 2: cycle 5; vector 1's 5 cycles
    // waited: cycle 10, 200 ns)
    assert.deepEqual(r.at, [200, 200], lang);
    // a constrained-random bench, one expected value wrong: its first mismatch reported with its cycle and the seed, the
    // cycle the falling edge's time it was reported at (20 ns a cycle)
    const ins = ports.filter(p => p.name === 'x');
    const { vectors: drawn, random } = randomVectors(ins, { seed: 5, count: 6, constraints: 'x < 200;' }, lang);
    const exp = drawn.map((v, k) => { const x = parseInt(v.in.x, 2); return { y: bin((x + 1 + (k === 3 ? 1 : 0)) & 255, 8), ap_return: bin(x ^ 0x55, 8) }; });
    const w = run(dut, { lang, uut: { name: 'inc', params: [] }, ports, vectors: drawn.map((v, k) => ({ ...v, exp: exp[k] })), handshake: guessHandshake(ports), random });
    const x3 = drawn[3].in.x, got = bin((parseInt(x3, 2) + 1) & 255, 8);
    const m = /^(?:error|print): first mismatch: vector 3 \(cycle (\d+), seed 5\): x=(\d{8}) -> expected (\d{16}), got (\d{16})$/.exec(w.log[0]);
    assert.ok(m, `${lang}: ${w.log[0]}`);
    assert.deepEqual([m[2], m[3], m[4]], [x3, exp[3].y + exp[3].ap_return, got + exp[3].ap_return], lang);
    assert.equal(w.at[0], 20 * Number(m[1]), lang);
    // (the first transaction done at cycle 5, as above; then 4 cycles each: the idle cycle between two calls, then 3)
    assert.equal(Number(m[1]), 5 + 3 * 4, lang);
    assert.equal(w.log.at(-1), `${fail(lang)}: TEST FAILED: 1 of 6 vector(s) wrong (seed 5)`, lang);
  }
});

test('#8696 isqrt-fpga\'s C function made into hardware: a constrained-random bench through its handshake, its expected values from the C function itself', async () => {
  const src = fs.readFileSync(new URL('../examples/isqrt-fpga/src/isqrt.c', import.meta.url), 'utf8');
  for (const lang of ['vhdl', 'verilog']) {
    const h = cToHdl(src, { file: 'isqrt.c', lang, top: 'isqrt' });
    assert.ok(h.ok, lang);
    const dut = { path: `isqrt.${ext(lang)}`, lang, text: h.hdl };
    const ports = portsOf(dut, 'isqrt');
    const hs = guessHandshake(ports);
    assert.deepEqual(hs, { start: 'ap_start', done: 'ap_done', valid: { remainder: 'remainder_ap_vld' }, ignore: ['ap_idle', 'ap_ready'], timeoutCycles: HS_TIMEOUT }, lang);
    const ins = ports.filter(p => p.name === 'n'), outs = ports.filter(p => ['remainder', 'ap_return'].includes(p.name));
    const { vectors, random } = randomVectors(ins, { seed: 7, count: 24, constraints: 'n inside {[0:15], [200:255]};' }, lang);
    // (the C model: ap_uint<4> isqrt(ap_uint<8> n, ap_uint<5> *remainder); its results checked here against the root's
    // definition, independently)
    const exp = await modelExpected({ language: 'c', source: src, fn: 'isqrt', file: 'isqrt.c', ins, outs, vectors });
    exp.forEach((e, k) => {
      const n = parseInt(vectors[k].in.n, 2), root = Math.floor(Math.sqrt(n));
      assert.deepEqual(e, { remainder: bin(n - root * root, 5), ap_return: bin(root, 4) }, `${lang} ${n}`);
    });
    const r = run(dut, { lang, uut: { name: 'isqrt', params: [] }, ports, vectors: vectors.map((v, k) => ({ ...v, exp: exp[k] })), handshake: hs, random });
    assert.deepEqual(r.log, [`${tail(lang)}: TEST PASSED: 24 vector(s) (seed 7)`], lang);
  }
});

test('#8696 the handshake\'s refusals: no clock, a start or a done that is no one-bit port, a valid of no output, a timeout out of range', () => {
  const ports = portsOf({ path: 'inc.vhd', lang: 'vhdl', text: INC.vhdl }, 'inc');
  const hs = guessHandshake(ports);
  const refused = (h, clock = CLOCK) => { try { handshakeOf(ports, h, clock); return null; } catch (e) { return e.message; } };
  assert.equal(refused(hs, null), 'handshake: a clock is needed (the transactions are counted in its cycles)');
  assert.equal(refused({ ...hs, start: 'x' }), "handshake: the start 'x' is not a one-bit input");
  assert.equal(refused({ ...hs, start: 'ap_done' }), "handshake: the start 'ap_done' is not a one-bit input");
  assert.equal(refused({ ...hs, done: 'none' }), "handshake: the done 'none' is not a one-bit output");
  assert.equal(refused({ ...hs, start: 'ap_clk' }), 'handshake: the start cannot be the clock');
  assert.equal(refused({ ...hs, valid: { x: 'y_ap_vld' } }), "handshake: 'x' is no output to read when it is valid");
  assert.equal(refused({ ...hs, valid: { y: 'ap_return' } }), "handshake: y's valid 'ap_return' is not a one-bit output");
  assert.equal(refused({ ...hs, ignore: ['x'] }), "handshake: 'x' is no output to leave unchecked");
  for (const t of [0, 1.5, HS_MAX_TIMEOUT + 1]) assert.equal(refused({ ...hs, timeoutCycles: t }), `handshake: the timeout must be 1 to ${HS_MAX_TIMEOUT} cycles`);
  assert.equal(refused({ ...hs, timeoutCycles: HS_MAX_TIMEOUT }), null);
  // (through the generator: the same message)
  assert.throws(() => generateTestbench({ name: 'tb_hs', lang: 'vhdl', uut: { name: 'inc', params: [] }, ports, clock: null, reset: null, vectors: [{ in: { x: '00000000' } }], handshake: hs }),
    /^Error: handshake: a clock is needed/);
});
