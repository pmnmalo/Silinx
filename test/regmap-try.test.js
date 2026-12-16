// A register map's Try it (#8654, core/regmap-try.js): its slave stepped by transactions with no HDL, checked against the
// generated module (core/regmap-hdl.js) in VHDL and in Verilog, SPI and I²C, simulated with a master driving the same
// bytes (the reads' bytes and the outputs after each step the same); its steps' texts and warnings exact (a burst across
// registers, an address no register has, a read only register written, the address wrapping at 127, a multi-byte
// register written in part); AXI4-Lite's words (WSTRB, a 32-bit register); its refusals (a map in error, a wrong
// transaction).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeRegmap } from '../core/regmap.js';
import { generateRegmap } from '../core/regmap-hdl.js';
import { simulate } from '../core/compile.js';
import { prepareRegmapTry, regmapTryReset, regmapTryStep, regmapTryText, regmapTryOutputs, regmapBusName } from '../core/regmap-try.js';

// duty (rw, reset 5), count (ro, 12 bits: two bytes), go (wo, 1 bit, its strobe), mode (rw, 3 bits)
const MAP = (bus, more = {}) => normalizeRegmap({ name: 'pwm_regs', bus, ...more, registers: [
  { name: 'duty', addr: 0, width: 8, access: 'rw', reset: 5 }, { name: 'count', addr: 1, width: 12, access: 'ro' },
  { name: 'go', addr: 3, width: 1, access: 'wo', strobe: true }, { name: 'mode', addr: 4, width: 3, access: 'rw' }] });

// the transactions stepped from the reset: each step, the state after
function run(m, txs) {
  const { sim, errors } = prepareRegmapTry(m);
  assert.equal(errors, undefined);
  let st = regmapTryReset(sim);
  const steps = txs.map((tx) => { const x = regmapTryStep(sim, st, tx); st = x.st; return x.step; });
  return { sim, st, steps, lines: steps.map((s) => [...s.warnings.map((w) => `WARNING: ${w}`), regmapTryText(sim, s)]).flat() };
}

const TX = [{ op: 'write', reg: 'duty', value: 0xa5 }, { op: 'write', reg: 'mode', value: 6 }, { op: 'write', reg: 'go', value: 1 },
  { op: 'set', reg: 'count', value: 0x123 }, { op: 'read', reg: 'duty', count: 3 }, { op: 'write', addr: 3, bytes: [0, 5] },
  { op: 'read', reg: 'mode' }, { op: 'write', addr: 5, bytes: [7] }, { op: 'read', addr: 5 }, { op: 'write', reg: 'count', bytes: [0xff] }];

test('#8654 a register map tried on SPI: its steps said, its warnings exact, its outputs and strobes', () => {
  const { sim, st, steps, lines } = run(MAP('spi'), TX);
  assert.equal(regmapBusName(sim.m), 'SPI');
  assert.deepEqual(regmapTryOutputs(sim, regmapTryReset(sim)), { duty: 5, go: 0, mode: 0, go_wr: 0 });
  assert.deepEqual(lines, [
    'write duty = 0xa5; SPI: MOSI 0x00 0xa5',
    'write mode = 0x06; SPI: MOSI 0x04 0x06',
    'write go = 0x01; SPI: MOSI 0x03 0x01; go_wr pulsed',
    'set count = 0x0123 (its input)',
    'read duty → 0xa5, read count → 0x0123; SPI: MOSI 0x80 0x00 0x00 0x00; MISO -- 0xa5 0x23 0x01',
    'write go = 0x00, write mode = 0x05; SPI: MOSI 0x03 0x00 0x05; go_wr pulsed',
    'read mode → 0x05; SPI: MOSI 0x84 0x00; MISO -- 0x05',
    'WARNING: pwm_regs: a write at the address 0x05, no register\'s',
    'write at the address 0x05, no register\'s; SPI: MOSI 0x05 0x07',
    'WARNING: pwm_regs: a read at the address 0x05, no register\'s: 0x00 read',
    'read at the address 0x05, no register\'s; SPI: MOSI 0x85 0x00; MISO -- 0x00',
    'WARNING: pwm_regs: count is read only: its byte written is not kept',
    'write count = 0x00ff (partial); SPI: MOSI 0x01 0xff']);
  assert.deepEqual(steps.map((s) => s.strobes), [[], [], ['go'], [], [], ['go'], [], [], [], []]);
  assert.deepEqual(steps[2].outputs, { duty: 0xa5, go: 1, mode: 6, go_wr: 1 });
  assert.deepEqual(steps[3].outputs, { duty: 0xa5, go: 1, mode: 6, go_wr: 0 });
  assert.deepEqual([steps[4].bytes, steps[4].value], [[0xa5, 0x23, 0x01], 0xa5]);
  assert.deepEqual(st.values, { duty: 0xa5, count: 0x123, go: 0, mode: 5 });
});

test('#8654 a register map tried on I²C: the bus\'s bytes at its address, a read through a repeated START', () => {
  const { lines } = run(MAP('i2c', { address: 0x21 }), TX.slice(0, 5));
  assert.deepEqual(lines, ['write duty = 0xa5; I²C: START 0x42 0x00 0xa5 STOP', 'write mode = 0x06; I²C: START 0x42 0x04 0x06 STOP',
    'write go = 0x01; I²C: START 0x42 0x03 0x01 STOP; go_wr pulsed', 'set count = 0x0123 (its input)',
    'read duty → 0xa5, read count → 0x0123; I²C: START 0x42 0x00 START 0x43 ← 0xa5 0x23 0x01 STOP']);
});

test('#8654 edge cases: bits above a register\'s width dropped, a multi-byte register in part, the address wrapping at 127', () => {
  const m = normalizeRegmap({ name: 'r', bus: 'spi', registers: [{ name: 'lo', addr: 127, width: 8, access: 'rw' }, { name: 'wide', addr: 0, width: 32, access: 'rw', reset: 0x80000001 }, { name: 'tiny', addr: 4, width: 3, access: 'rw' }] });
  const { st, steps, lines } = run(m, [{ op: 'write', addr: 127, bytes: [0x11, 0xff] }, { op: 'write', reg: 'tiny', bytes: [0xff] }, { op: 'read', reg: 'wide' }, { op: 'write', reg: 'wide', value: 0xffffffff }]);
  assert.deepEqual(lines, ['write lo = 0x11, write wide = 0x000000ff (partial); SPI: MOSI 0x7f 0x11 0xff', 'write tiny = 0xff; SPI: MOSI 0x04 0xff',
    'read wide → 0x800000ff; SPI: MOSI 0x80 0x00 0x00 0x00 0x00; MISO -- 0xff 0x00 0x00 0x80', 'write wide = 0xffffffff; SPI: MOSI 0x00 0xff 0xff 0xff 0xff']);
  assert.deepEqual(steps[2].value, 0x800000ff);
  assert.deepEqual(st.values, { wide: 0xffffffff, tiny: 7, lo: 0x11 });
});

test('#8654 AXI4-Lite: words at their offsets, WSTRB, a wo read as 0, an offset no register has', () => {
  const m = normalizeRegmap({ name: 'axr', bus: 'axi', base: 0x43C00000, registers: [{ name: 'ctl', addr: 0, width: 32, access: 'rw', strobe: true },
    { name: 'stat', addr: 4, width: 16, access: 'ro' }, { name: 'cmd', addr: 8, width: 8, access: 'wo', reset: 3 }] });
  const { st, lines, steps } = run(m, [{ op: 'write', reg: 'ctl', value: 0xdeadbeef }, { op: 'write', reg: 'ctl', value: 0x11223344, wstrb: 0b0101 },
    { op: 'set', reg: 'stat', value: 0xbeef }, { op: 'read', reg: 'stat' }, { op: 'read', reg: 'cmd' }, { op: 'write', addr: 0x10, value: 1 }, { op: 'read', addr: 0x10 }]);
  assert.deepEqual(lines, ['write ctl = 0xdeadbeef; AXI4-Lite: AW 0x43c00000; W 0xdeadbeef WSTRB 1111; B OKAY; ctl_wr pulsed',
    'write ctl = 0x11223344 (partial); AXI4-Lite: AW 0x43c00000; W 0x11223344 WSTRB 0101; B OKAY; ctl_wr pulsed',
    'set stat = 0xbeef (its input)', 'read stat → 0xbeef; AXI4-Lite: AR 0x43c00004; R 0x0000beef OKAY', 'read cmd → 0x00; AXI4-Lite: AR 0x43c00008; R 0x00000000 OKAY',
    'WARNING: axr: a write at the offset 0x010, no register\'s', 'write at the offset 0x10, no register\'s; AXI4-Lite: AW 0x43c00010; W 0x00000001 WSTRB 1111; B OKAY',
    'WARNING: axr: a read at the offset 0x010, no register\'s: 0x00000000 read', 'read at the offset 0x10, no register\'s; AXI4-Lite: AR 0x43c00010; R 0x00000000 OKAY']);
  assert.equal(st.values.ctl, 0xde22be44);
  assert.deepEqual(steps[1].outputs, { ctl: 0xde22be44, cmd: 3, ctl_wr: 1 });
});

test('#8654 refused: a map in error, a wrong transaction (its reason)', () => {
  assert.deepEqual(prepareRegmapTry(normalizeRegmap({ name: 'r', registers: [{ name: 'ra', addr: 0 }, { name: 'rb', addr: 0 }] })), { errors: ['rb and ra both at address 0'] });
  const { sim } = prepareRegmapTry(MAP('spi'));
  const st = regmapTryReset(sim);
  const no = (tx, why) => assert.throws(() => regmapTryStep(sim, st, tx), { message: why });
  no(null, 'a transaction is a write, a read or a set: { op: \'write\' | \'read\' | \'set\', reg, … }');
  no({ op: 'write', reg: 'duty', value: 256 }, 'duty: \'256\' does not fit its 8 bit(s)');
  no({ op: 'write', reg: 'duty', value: -1 }, 'duty: \'-1\' does not fit its 8 bit(s)');
  no({ op: 'write', reg: 'x', value: 1 }, 'no register \'x\' (the registers: duty, count, go, mode)');
  no({ op: 'write', addr: 128, bytes: [1] }, 'the address \'128\' is not 0 to 127');
  no({ op: 'write', addr: 5, value: 1 }, 'write: no register at the address 0x05: its bytes (bytes) are written there');
  no({ op: 'write', reg: 'duty', bytes: [256] }, 'bytes: a list of bytes, 0 to 255');
  no({ op: 'write', reg: 'duty', bytes: [] }, 'bytes: a list of bytes, 0 to 255');
  no({ op: 'read', reg: 'duty', count: 0 }, 'count: \'0\' is not 1 to 128 bytes');
  no({ op: 'set', reg: 'mode', value: 1 }, 'set: mode is rw, the program\'s to write: set takes an ro register, an input of the module');
  no({ op: 'set', reg: 'count', value: 4096 }, 'count: \'4096\' does not fit its 12 bit(s)');
  const axi = prepareRegmapTry(normalizeRegmap({ name: 'a', bus: 'axi', registers: [{ name: 'r', addr: 0, width: 8 }] })).sim;
  assert.throws(() => regmapTryStep(axi, regmapTryReset(axi), { op: 'write', reg: 'r', bytes: [1] }), { message: 'bytes: an AXI4-Lite map\'s transactions are words (value, wstrb)' });
  assert.throws(() => regmapTryStep(axi, regmapTryReset(axi), { op: 'read', addr: 2 }), { message: 'the offset \'2\' is not a word\'s: 0x000 to 0xffc, a multiple of 4' });
  assert.throws(() => regmapTryStep(axi, regmapTryReset(axi), { op: 'write', reg: 'r', value: 1, wstrb: 16 }), { message: 'wstrb: \'16\' is not 4 bits' });
});

// ---- the reference: the generated module driven by a master with each step's bytes, its reads and outputs said

const H = (v) => `8'h${v.toString(16).padStart(2, '0')}`;
// the master's Verilog for each step (SPI or I²C), each read's bytes and the outputs after the step displayed
function masterBench(m, steps) {
  const spi = m.bus === 'spi', aw = H(m.address << 1), ar = H((m.address << 1) | 1);
  const out = '    $display("duty=%h mode=%h go=%b strobes=%0d", duty, mode, go, strobes);';
  const body = steps.flatMap((s) => {
    if (s.op === 'set') return [`    count = 12'h${s.value.toString(16)};`, out];
    if (spi) return s.op === 'write' ? [`    ss = 0; #400; xfer(${H(s.addr)});`, ...s.bytes.map((b) => `    xfer(${H(b)});`), '    #400 ss = 1; #400;', out]
      : [`    ss = 0; #400; xfer(${H(0x80 | s.addr)});`, ...s.bytes.map(() => '    xfer(0); $display("read %h", got);'), '    #400 ss = 1; #400;', out];
    return s.op === 'write' ? [`    start; wbyte(${aw}); wbyte(${H(s.addr)});`, ...s.bytes.map((b) => `    wbyte(${H(b)});`), '    stop;', out]
      : [`    start; wbyte(${aw}); wbyte(${H(s.addr)}); restart; wbyte(${ar});`, ...s.bytes.map((_, i) => `    rbyte(${i === s.bytes.length - 1 ? 1 : 0});`), '    stop;', out];
  });
  const head = ['`timescale 1ns/1ps', 'module tb;', '  reg clk = 0;', '  always #10 clk = ~clk;', '  reg [11:0] count = 0;', '  wire [7:0] duty; wire [2:0] mode; wire go, go_wr;',
    '  reg [7:0] got; integer i, strobes = 0;', '  always @(posedge clk) if (go_wr) strobes = strobes + 1;'];
  const bus = spi ? ['  reg sck = 0, mosi = 0, ss = 1; wire miso;',
    '  pwm_regs uut (.clk(clk), .sck(sck), .mosi(mosi), .ss(ss), .miso(miso), .duty(duty), .count(count), .go(go), .mode(mode), .go_wr(go_wr));',
    '  task xfer(input [7:0] o); begin for (i = 7; i >= 0; i = i - 1) begin mosi = o[i]; #200 sck = 1; got[i] = miso; #200 sck = 0; end end endtask']
    : ['  tri1 sda; reg scl = 1, low = 0, nack; assign sda = low ? 1\'b0 : 1\'bz;',
      '  pwm_regs uut (.clk(clk), .scl(scl), .sda(sda), .duty(duty), .count(count), .go(go), .mode(mode), .go_wr(go_wr));',
      '  task clock; begin #1250 scl = 1; #1250 scl = 0; end endtask', '  task start; begin low = 1; #1250 scl = 0; #625; end endtask',
      '  task restart; begin low = 0; #625 scl = 1; #625 low = 1; #1250 scl = 0; #625; end endtask', '  task stop; begin low = 1; #1250 scl = 1; #1250 low = 0; #2500; end endtask',
      '  task wbyte(input [7:0] o); begin for (i = 7; i >= 0; i = i - 1) begin low = !o[i]; clock; end low = 0; #1250 scl = 1; nack = sda; #1250 scl = 0; if (nack) $display("NACK"); end endtask',
      '  task rbyte(input last); begin low = 0; for (i = 7; i >= 0; i = i - 1) begin #1250 scl = 1; got[i] = sda; #1250 scl = 0; end low = !last; clock; low = 0; $display("read %h", got); end endtask'];
  return [...head, ...bus, '  initial begin', '    #500;', ...body, '    $finish;', '  end', 'endmodule', ''].join('\n');
}
// what the master should display, from the steps
const expected = (steps) => {
  let strobes = 0;
  return steps.flatMap((s) => {
    strobes += s.strobes.length;
    const o = s.outputs, h2 = (v) => v.toString(16).padStart(2, '0');
    return [...(s.op === 'read' ? s.bytes.map((b) => `read ${h2(b)}`) : []), `duty=${h2(o.duty)} mode=${o.mode} go=${o.go} strobes=${strobes}`];
  });
};

test('#8654 Try it\'s steps against the generated module simulated (VHDL and Verilog, SPI and I²C): the same reads and outputs', () => {
  for (const bus of ['spi', 'i2c']) {
    const m = MAP(bus);
    const { steps } = run(m, TX);
    for (const lang of ['vhdl', 'verilog']) {
      const g = generateRegmap(m, { lang });
      const r = simulate([{ path: g.file, text: g.code }, { path: 'tb.v', text: masterBench(m, steps) }], 'tb', { until: 1e12 });
      assert.deepEqual(r.errors, [], `${bus} ${lang}`);
      const log = r.sim.log.map((l) => l.text);
      assert.match(log.pop(), /^simulation finished \(\$finish\) at \d+ [nu]s$/);
      assert.deepEqual(log, expected(steps), `${bus} ${lang}`);
    }
  }
});
