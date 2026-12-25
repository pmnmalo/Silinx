// A Zynq's PL's interrupt to its PS (#4692): the register map's `irq`, an output of the user's module on IRQ_F2P[0]. The map
// (core/regmap.js: kept, checked, merged; the slave the same with it), the PL's top (core/zynq-pl-top.js: the port on
// the PS7's IRQF2P, in VHDL and in Verilog, elaborated and simulated with no warning), the program's side (core/regmap-c.js
// the header, core/zynq-ps-compile.js the startup code's handler) compiled by the browser edition's clang and run by the
// Cortex-A9 emulator against an interrupt controller of this test's, written from UG585's registers: the function called
// once a request, what it interrupted unharmed, the interrupt ended, off when disabled. A program compiled before the
// map's interrupt not run. Its C interpreted refused; its simulation: test/zynq-ps-gic.test.js. On a board it was not tried.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkRegmap, normalizeRegmap, readRegmap, writeRegmap } from '../core/regmap.js';
import { mergeRegmaps } from '../core/regmap-merge.js';
import { generateRegmap } from '../core/regmap-hdl.js';
import { regmapHeader } from '../core/regmap-c.js';
import { plTopWiring, zynqPlTop, GP0 } from '../core/zynq-pl-top.js';
import { compile, elaborate, simulate } from '../core/compile.js';
import { PS_STARTUP, psBuilt, psElf, psProgram, psProgramIrq, psRecord, psStartLine, psStartup } from '../core/zynq-ps-compile.js';
import { systemInputs } from '../core/bench-run.js';
import { Bus, Cpu } from '../packages/silinx-cortexa/src/index.js';
import { otherPs7Ports } from './ps7-standin.mjs';
import { compilePs } from './zynq-ps-arm-lib.mjs';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true });
const { lateDictionaries, t } = await import('../web/js/i18n.js');
await lateDictionaries;

const REGS = [{ name: 'ack', addr: 0, width: 1, access: 'wo', strobe: true }, { name: 'count', addr: 4, width: 16, access: 'ro' }];
const MAP = (more = { irq: 'tick' }) => normalizeRegmap({ name: 'cnt_regs', bus: 'axi', ...more, registers: REGS });
const errors = (m) => checkRegmap(m).map((d) => `${d.severity}: ${d.message}`);

test('#4692 a map\'s interrupt: kept with AXI4-Lite alone, none as before; its name checked; the slave the same with it', () => {
  const m = MAP();
  assert.deepEqual([m.irq, readRegmap(writeRegmap(m)).regmap, errors(m)], ['tick', m, []]);
  assert.equal(writeRegmap(MAP({})).includes('irq'), false);
  assert.equal('irq' in MAP({ irq: '' }), false);
  assert.equal('irq' in normalizeRegmap({ ...m, bus: 'spi' }), false);
  assert.deepEqual(errors(MAP({ irq: '2x' })), ['error: the interrupt \'2x\' is not a port\'s name: a letter, then letters, digits and single _']);
  assert.deepEqual(errors(MAP({ irq: 'signal' })), ['error: the interrupt \'signal\' is not a port\'s name: a letter, then letters, digits and single _']);
  assert.deepEqual(errors(MAP({ irq: 'Count' })), ['error: the interrupt Count is a register\'s name: one port of the module for both']);
  assert.deepEqual(errors(MAP({ irq: 'ack_wr' })), ['error: the interrupt ack_wr is ack\'s strobe\'s name: one port of the module for both']);
  assert.deepEqual(errors(MAP({ irq: 'clk' })), ['error: the interrupt clk is the module\'s clock\'s name']);
  for (const lang of ['vhdl', 'verilog']) assert.equal(generateRegmap(m, { lang }).code, generateRegmap(MAP({}), { lang }).code, lang);
});

test('#4692 two versions of a map merged: an interrupt one side gave kept, two different ones a conflict', () => {
  const none = MAP({}), r = mergeRegmaps(none, MAP(), none);
  assert.deepEqual([r.merged.irq, r.conflicts], ['tick', []]);
  const two = mergeRegmaps(none, MAP(), MAP({ irq: 'done' }));
  assert.deepEqual(two.conflicts.map((c) => [c.prop, c.mine, c.theirs]), [['irq', 'tick', 'done']]);
});

// ---- the PL's top
const PORTS = [{ name: 'clk', dir: 'in', width: 1 }, { name: 'ack', dir: 'in', width: 1 }, { name: 'ack_wr', dir: 'in', width: 1 }, { name: 'count', dir: 'out', width: 16 },
  { name: 'tick', dir: 'out', width: 1 }, { name: 'led', dir: 'out', width: 1 }];
const MODULE = { name: 'ticker', ports: PORTS };
// (the request high from the 8th clock on)
const TICKER = { vhdl: `library IEEE;
use IEEE.STD_LOGIC_1164.ALL;
use IEEE.NUMERIC_STD.ALL;
entity ticker is
    Port ( clk, ack, ack_wr : in STD_LOGIC;
           count : out STD_LOGIC_VECTOR (15 downto 0);
           tick, led : out STD_LOGIC);
end ticker;
architecture rtl of ticker is
    signal c : unsigned (15 downto 0) := (others => '0');
begin
    process (clk)
    begin
        if rising_edge(clk) then
            if ack_wr = '1' and ack = '1' then c <= (others => '0'); else c <= c + 1; end if;
        end if;
    end process;
    count <= std_logic_vector(c);
    tick <= c(3);
    led <= c(3);
end rtl;
`, verilog: `module ticker (input wire clk, input wire ack, input wire ack_wr, output wire [15:0] count, output wire tick, output wire led);
    reg [15:0] c = 16'd0;
    always @(posedge clk) if (ack_wr && ack) c <= 16'd0; else c <= c + 16'd1;
    assign count = c;
    assign tick = c[3];
    assign led = c[3];
endmodule
` };

test('#4692 the PL\'s top\'s wiring: the interrupt\'s port not the board\'s; a module without it, an input or a wide one refused, said, in Portuguese too', () => {
  const w = plTopWiring(MODULE, MAP());
  assert.deepEqual([w.irq, w.board.map((p) => p.name), w.errors], ['tick', ['led'], []]);
  assert.deepEqual([plTopWiring(MODULE, MAP({})).irq, plTopWiring(MODULE, MAP({})).board.map((p) => p.name)], [null, ['tick', 'led']]);
  const bad = (f) => zynqPlTop({ module: { ...MODULE, ports: f(PORTS) }, map: MAP() }).errors;
  const none = ['the module ticker has no port tick for the register map cnt_regs\'s interrupt'], not = ['ticker\'s tick is not an output of 1 bit: the register map cnt_regs\'s interrupt'];
  const as = (x) => (ps) => ps.map((p) => (p.name === 'tick' ? { ...p, ...x } : p));
  assert.deepEqual([bad((ps) => ps.filter((p) => p.name !== 'tick')), bad(as({ dir: 'in' })), bad(as({ width: 2 }))], [none, not, not]);
  assert.equal(t(none[0]), 'o módulo ticker não tem nenhum porto tick para a interrupção do mapa de registos cnt_regs');
  assert.equal(t(not[0]), 'tick de ticker não é uma saída de 1 bit: a interrupção do mapa de registos cnt_regs');
});

const VCOMP = { path: 'vcomponents.vhd', text: 'package VCOMPONENTS is\nend VCOMPONENTS;\n' };
const OWN = new Set(['FCLKCLK', 'FCLKRESETN', 'IRQF2P', ...GP0.map(([s]) => `MAXIGP0${s}`)]);
// (the PS7: its clock and reset; what IRQF2P is at the clocks before and after the request)
const standin = (lang) => ['`timescale 1ns/1ps', 'module BUFG (input I, output O); assign O = I; endmodule',
  `module PS7 (output reg [3:0] FCLKCLK = 0, output reg [3:0] FCLKRESETN = 0, input [19:0] IRQF2P,
  ${[...GP0.map(([s, d, wd]) => `${d === 'out' ? 'output reg' : 'input'} ${wd === 1 ? '' : `[${wd - 1}:0] `}MAXIGP0${s}${d === 'out' ? ' = 0' : ''}`), ...otherPs7Ports(new Set([...OWN]), lang)].join(', ')});`,
  '  always #5 FCLKCLK[0] = ~FCLKCLK[0];',
  '  initial begin repeat (7) @(posedge FCLKCLK[0]); @(negedge FCLKCLK[0]); $display("irq %b", IRQF2P); @(negedge FCLKCLK[0]); $display("irq %b", IRQF2P); $finish; end', 'endmodule', ''].join('\n');

test('#4692 the PL\'s top in VHDL and in Verilog: the module\'s interrupt on IRQF2P[0], its 19 others low; no error nor warning; without an interrupt no IRQF2P of the top\'s', () => {
  for (const lang of ['vhdl', 'verilog']) {
    const top = zynqPlTop({ module: MODULE, map: MAP(), lang, fixedIo: false }), slave = generateRegmap(MAP(), { lang });
    assert.deepEqual(top.errors, []);
    assert.match(top.code, /its interrupt tick on IRQ_F2P\[0\]/);
    const files = [VCOMP, { path: slave.file, text: slave.code }, { path: `ticker.${lang === 'vhdl' ? 'vhd' : 'v'}`, text: TICKER[lang] }, { path: top.file, text: top.code }, { path: 'standin.v', text: standin(lang) }];
    const lib = compile(files), d = elaborate(lib, 'ticker_zynq');
    assert.deepEqual([...lib.errors, ...d.diags].map((e) => `${e.severity}: ${e.message}`), [], lang);
    const r = simulate([...files, { path: 'tb.v', text: '`timescale 1ns/1ps\nmodule tb; wire led; ticker_zynq dut (.led(led)); endmodule\n' }], 'tb', { until: 1e6 });
    assert.deepEqual(r.errors, [], lang);
    assert.deepEqual(r.sim.log.map((l) => l.text).filter((l) => l.startsWith('irq ')), [`irq ${'0'.repeat(20)}`, `irq ${'0'.repeat(19)}1`], lang);
    const before = zynqPlTop({ module: MODULE, map: MAP({}), lang, fixedIo: false }).code;
    assert.equal(/ps_irqf2p|interrupt/.test(before), false);
    if (lang === 'verilog') assert.match(before, /\.IRQF2P\(\{20\{1'b0\}\}\)/);
  }
});

// ---- the program's side
const MAIN = 'zybo/ps/main.c', RM = 'zybo/cnt_regs.regs.json';
const NODE = { id: 'zybo', kind: 'fpga', board: 'zybo-z7', variant: '20', ps: MAIN, psMap: RM, module: 'ticker' };
const reader = (files) => async (p) => files[p];

test('#4692 the program\'s side: the header\'s functions, the startup code\'s handler; both as before with no interrupt', async () => {
  const h = regmapHeader(MAP()).code, plain = regmapHeader(MAP({})).code;
  assert.equal(h.replace(/\n\/\* The PL's interrupt[\s\S]*ICDICER1: 61 off \*\/\n/, ''), plain);
  for (const l of ['void cnt_regs_irq(void);', 'static inline void cnt_regs_irq_enable(void) {', '  *(volatile uint32_t *)0xF8F01104u = 1u << 29;   /* ICDISER1: 61 on */']) assert.ok(h.split('\n').includes(l), l);
  assert.equal(psStartup(undefined, null), PS_STARTUP);
  assert.equal(PS_STARTUP.match(/^ {2}b \. /gm).length, 7);
  assert.match(psStartup(undefined, 'cnt_regs_irq'), / {2}b _irq +\/\* IRQ \*\/\n[\s\S]* {2}bleq cnt_regs_irq\n/);
  const files = { [MAIN]: '', [RM]: writeRegmap(MAP()) }, all = [MAIN, RM], prog = await psProgramIrq(NODE, all, reader(files));
  assert.equal(prog.irq, 'cnt_regs_irq');
  assert.match(psStartLine(NODE, prog, 'clang'), /with Silinx's startup code \(its IRQ handler calls cnt_regs_irq\) and Silinx's linker script/);
  const irqOf = async (n, map, more = []) => psProgramIrq(n, [...all, ...more], reader({ ...files, [RM]: map }));
  assert.equal((await irqOf(NODE, writeRegmap(MAP({})))).irq, null);
  assert.equal((await irqOf({ ...NODE, psMap: undefined }, files[RM])).irq, null);
  assert.equal((await irqOf(NODE, files[RM], ['zybo/ps/startup.S'])).irq, null, 'the user\'s startup code: theirs');
  assert.deepEqual(await irqOf(NODE, writeRegmap(MAP({ irq: 'count' }))), { error: `zybo: ${RM}: the interrupt count is a register's name: one port of the module for both` });
  assert.deepEqual(await psProgramIrq(NODE, [RM], reader(files)), psProgram(NODE, [RM]));
});

test('#4692 a program compiled before its map had its interrupt, or of a map that no longer has one, is not run: said, in Portuguese too', async () => {
  const files = { [MAIN]: 'int main(void) { return 0; }' }, all = [MAIN, RM];
  const built = async (from, now) => {
    const read = (m) => reader({ ...files, [RM]: writeRegmap(m) });
    const record = JSON.stringify(await psRecord(await psProgramIrq(NODE, all, read(from)), read(from)));
    return (await psBuilt(NODE, all, async (p) => (p.endsWith('.elf') ? new Uint8Array(4) : p.endsWith('built-from.json') ? record : read(now)(p)))).error;
  };
  const no = `zybo: its PS's compiled program is out of date (the interrupt of ${RM} changed): Compile PS Program, then run it again`;
  assert.deepEqual([await built(MAP({}), MAP()), await built(MAP(), MAP({})), await built(MAP(), MAP()), await built(MAP({}), MAP({}))], [no, no, undefined, undefined]);
  assert.equal(t(no), `zybo: o programa compilado do seu PS está desatualizado (a interrupção de ${RM} mudou): Compilar o Programa do PS e correr outra vez`);
});

test('#4692 a bench whose map has an interrupt: its C interpreted refused, the setting said, in Portuguese too; the instruction engine not', async () => {
  const run = (psEngine) => systemInputs({ nodes: [{ ...NODE, ...(psEngine ? { psEngine } : {}) }], links: [] }, { ports: { ticker: PORTS }, firmware: reader({ [MAIN]: 'int main(void) { return 0; }', [RM]: writeRegmap(MAP()) }) });
  const no = `zybo: its register map ${RM} has an interrupt (tick), which its C interpreted cannot take: set PS program simulated as to Compiled ARM code in its Properties`;
  assert.equal((await run()).error, no);
  assert.equal(t(no), `zybo: o seu mapa de registos ${RM} tem uma interrupção (tick), que o seu C interpretado não pode receber: defina Programa do PS simulado como Código ARM compilado nas suas Propriedades`);
  assert.doesNotMatch(String((await run('arm').catch((e) => ({ error: e.message }))).error), /interrupt/);
});

// the interrupt controller as UG585 (mpcore) has it, the shared interrupt 61 alone and the secure state, and a PL whose
// request is high until `ack` is written; `log` the controller's accesses of a handler
function machine(elf) {
  const bus = new Bus(), g = { cfg: 0x55555555, target: 0, enabled: false, pmr: 0, cpuOn: 0, distOn: 0, active: false, line: false, log: [], calls: [] };
  bus.memory('ocm', 0, 0x30000);
  for (const s of elf.segments) bus.load(s.addr, s.bytes);
  const cpu = new Cpu({ bus, pc: elf.entry });
  const asks = () => g.line && g.enabled && ((g.cfg >>> 26) & 3) === 1 && ((g.target >>> 8) & 1) === 1 && g.pmr > 0 && (g.cpuOn & 1) === 1 && (g.distOn & 1) === 1 && !g.active;
  const update = () => { cpu.irq = asks(); };
  const R = { 0x0100: ['cpuOn'], 0x0104: ['pmr'], 0x1000: ['distOn'], 0x183C: ['target'], 0x1C0C: ['cfg'] };
  bus.device('gic', 0xF8F00000, 0x2000, {
    read: (off) => {
      if (off === 0x010C) { const id = asks() ? 61 : 1023; if (id === 61) g.active = true; g.log.push(`ICCIAR ${id}`); update(); return id; }
      assert.ok(R[off], `a read of 0x${off.toString(16)}`);
      return g[R[off][0]];
    },
    write: (off, size, v) => {
      assert.equal(size, 4);
      if (off === 0x0110) { g.log.push(`ICCEOIR ${v}`); if (v === 61) g.active = false; }
      else if (off === 0x1104) { if ((v >>> 29) & 1) g.enabled = true; }
      else if (off === 0x1184) { if ((v >>> 29) & 1) g.enabled = false; }
      else { assert.ok(R[off], `a write of 0x${off.toString(16)}`); g[R[off][0]] = v >>> 0; }
      update();
    },
  });
  bus.device('pl', 0x43C00000, 0x1000, { read: () => 0x1234, write: (off, size, v) => { if (off === 0 && v === 1) { g.line = false; g.calls.push(cpu.cycles); } else g.done = [off, v >>> 0]; update(); } });
  return { cpu, g, ask: () => { g.line = true; update(); } };
}

// (a sum of 20000 turns with every register it can use, a request in it now and then; its handler uses the registers a call may, and the stack)
const PROGRAM = `#include "cnt_regs.h"
static volatile uint32_t calls;
static uint32_t mix(uint32_t x) { volatile uint32_t a[8]; for (int i = 0; i < 8; i++) a[i] = x * 31u + (uint32_t)i; return a[7] / 3u; }
void cnt_regs_irq(void) { calls = calls + (mix(cnt_regs_read_count()) != 0u); cnt_regs_write_ack(1); }
int main(void) {
  uint32_t s = 1;
  cnt_regs_irq_enable();
  for (uint32_t i = 0; i < 20000u; i++) s = (s << 5) ^ (s >> 3) ^ (s + i * 7u);
  cnt_regs_irq_disable();
  *(volatile uint32_t *)0x43C00010u = s;
  *(volatile uint32_t *)0x43C00014u = calls;
  return 0;
}
`;
const sum = () => { let s = 1; for (let i = 0; i < 20000; i++) s = ((s << 5) ^ (s >>> 3) ^ (s + i * 7)) >>> 0; return s; };

test('#4692 on the Cortex-A9: the function called once a request, acknowledged and ended; what it interrupted unharmed; none once disabled', { timeout: 120000 }, async () => {
  const texts = { 'ps/cnt_regs.h': regmapHeader(MAP()).code }, sources = ['ps/cnt_regs.h', 'ps/main.c'];
  const elf = psElf(await compilePs(PROGRAM, { texts, sources, irq: 'cnt_regs_irq' }));
  assert.equal(elf.error, undefined);
  const run = (requests) => {
    const m = machine(elf);
    let asked = 0;
    for (let k = 0; k < 2000; k++) {
      m.cpu.run(997);
      if (asked < requests && m.g.enabled && k % 3 === 0) { m.ask(); asked++; }
      if (m.g.done?.[0] === 0x14) break;
    }
    return { ...m, asked, said: m.cpu.log.filter((x) => /undefined|abort/i.test(x.message)) };
  };
  const m = run(12);
  assert.deepEqual([m.asked, m.g.calls.length, m.g.done, m.said], [12, 12, [0x14, 12], []]);
  assert.deepEqual(m.g.log, Array.from({ length: 12 }, () => ['ICCIAR 61', 'ICCEOIR 61']).flat());
  // (the sum: read from the program's own result, a second run stopped at its write)
  const one = machine(elf);
  let s = null;
  for (let k = 0; k < 200000 && s === null; k++) { one.cpu.run(7); if (k % 501 === 0 && one.g.enabled) one.ask(); if (one.g.done?.[0] === 0x10) s = one.g.done[1]; }
  assert.ok(one.g.calls.length > 3, `${one.g.calls.length} calls`);
  assert.equal(s, sum());
  // (disabled: a request then calls nothing)
  for (let k = 0; k < 10; k++) one.cpu.run(997);
  const calls = one.g.calls.length;
  one.ask();
  one.cpu.run(5000);
  assert.deepEqual([one.g.enabled, one.g.calls.length], [false, calls]);
});

test('#4692 a program with no function for its map\'s interrupt does not link: said by its name', async () => {
  await assert.rejects(compilePs('int main(void) { return 0; }', { irq: 'cnt_regs_irq' }), /undefined symbol: cnt_regs_irq/);
});
