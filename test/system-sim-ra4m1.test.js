// An Arduino Uno R4 Minima's node (#10124; core/bench-sim-ra4m1.js): the node contract met (its header's pins at 5 V, its
// fidelity notes), a C program built by clang (core/ra4m1-compile.js) run by the contract's run(t1, inputEvents) as the
// scheduler runs it: D13 blinking from SysTick, D2 pressed changing its period, D1 a UART's TX and D0 its RX echoed; saved
// and restored; the same program as an ELF, an Intel HEX and a binary; its messages.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { contractProblems, fidelityProblem } from '../core/bench-contract.js';
import { unoR4Contract, UnoR4Board, UNO_R4_FIDELITY, UNO_R4_MINIMA_PINS, UNO_R4_WIFI_PINS } from '../core/bench-sim-ra4m1.js';
import { ra4m1Elf, ra4m1Program } from '../core/ra4m1-compile.js';
import { stm32ClangBuild } from '../core/stm32-clang.js';
import { RA4M1_PINS, writeHex } from '../packages/silinx-cortexm/src/index.js';
import { AN } from '../packages/silinx-cortexm/src/ra4m1-maps.js';
import { clangRun } from './stm32-lib.mjs';
import { normalizeSystem } from '../core/bench-doc.js';
import { normalizeCircuit } from '../core/circuit.js';
import { PARTS } from '../core/circuit-parts.js';
import { analyzeSystem, checkSystem } from '../core/bench-check.js';
import { systemPlan } from '../core/bench-build.js';
import { systemInputs, systemFromInputs, systemReport } from '../core/bench-run.js';
import { designOf } from './compiled-diff.js';
import { netlistOf } from '../core/compiled-sim.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';

const BLINK = `#include "ra4m1.h"
volatile uint32_t ms;
void SysTick_Handler(void) {
  uint32_t every = R_PFS->PORT[1].PIN[5].PmnPFS & R_PFS_PORT_PIN_PmnPFS_PIDR_Msk ? 1 : 4;
  if (++ms % every == 0) R_PORT1->PODR ^= 1U << 11;
}
int main(void) {
  R_PMISC->PWPR = 0;
  R_PMISC->PWPR = R_PMISC_PWPR_PFSWE_Msk;
  R_PFS->PORT[1].PIN[5].PmnPFS = R_PFS_PORT_PIN_PmnPFS_PCR_Msk;
  R_PORT1->PDR |= 1U << 11;
  SysTick_Config(SystemCoreClock / 1000);
  for (;;) __WFI();
}
`;

async function firmware(c) {
  const build = ra4m1Program(['n/main.c'], { dir: 'n', name: 'n' });
  const r = await stm32ClangBuild(build, { 'n/main.c': c }, clangRun);
  assert.deepEqual([r.errors, r.warnings], [[], []]);
  return { name: 'n/build/n.elf', data: r.elf };
}
const edges = (outs, pin = 'D13') => outs.filter((o) => o.pin === pin).map((o) => [o.t, o.value]);

test('#10124 the Uno R4\'s node meets the contract: its header\'s pins at 5 V, the part\'s others by its names, its fidelity notes', async () => {
  const node = unoR4Contract({ firmware: await firmware(BLINK) });
  assert.deepEqual(contractProblems(node), []);
  assert.equal(fidelityProblem(UNO_R4_FIDELITY), null);
  const pins = node.ports.filter((p) => p.kind === 'pin').map((p) => p.name);
  const analog = node.ports.filter((p) => p.kind === 'analog');
  assert.deepEqual(analog.map((p) => [p.name, p.dir]), ['A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'D4', 'D5'].map((p) => [`~${p}`, 'in']));
  assert.equal(node.ports.length, pins.length + analog.length);
  assert.equal(pins.length, RA4M1_PINS.length);
  assert.ok(node.ports.filter((p) => p.kind === 'pin').every((p) => p.volts === 5 && p.dir === 'inout'));
  const header = Object.keys(UNO_R4_MINIMA_PINS), parts = Object.values(UNO_R4_MINIMA_PINS);
  assert.equal(header.length, 20);
  assert.equal(new Set(parts).size, 20);
  assert.ok(header.every((p) => pins.includes(p)) && parts.every((p) => RA4M1_PINS.includes(p) && !pins.includes(p)));
  assert.ok(pins.includes('P012') && pins.includes('P013'), 'the TX and RX LEDs\'');
});

test('#10124 run(t1, inputEvents): D13 every millisecond, every 4 ms while D2 is 0; its pull-up; saved and restored', async () => {
  const fw = await firmware(BLINK), node = unoR4Contract({ firmware: fw });
  const a = edges(node.run(5.5e9).outputs);
  assert.deepEqual(a.map(([, v]) => v), [0, 1, 0, 1, 0, 1]);
  for (let i = 2; i < a.length; i++) assert.ok(Math.abs(a[i][0] - a[i - 1][0] - 1e9) < 1e6, `edge ${i}`);
  assert.equal(node.value('D2'), 1);
  assert.equal(node.engine.pulled('D2'), true);
  const saved = node.save();
  const press = [{ pin: 'D2', t: 6e9 + 1e6, value: 0 }];
  const b = node.run(20e9, press).outputs;
  const e = edges(b).filter(([t]) => t > 6.5e9);
  assert.equal(node.value('D2'), 0);
  assert.ok(e.length >= 3);
  for (let i = 1; i < e.length; i++) assert.ok(Math.abs(e[i][0] - e[i - 1][0] - 4e9) < 1e6, `edge ${i}`);
  const again = unoR4Contract({ firmware: fw });
  again.restore(saved);
  assert.deepEqual(again.run(20e9, press).outputs, b);
  assert.deepEqual(node.messages(), []);
});

test('#10124 the header\'s UART: D1 sends what D0 receives, at 115200 baud', async () => {
  const node = unoR4Contract({ firmware: await firmware(`#include "ra4m1.h"
int main(void) {
  R_MSTP->MSTPCRB &= ~R_MSTP_MSTPCRB_MSTPB29_Msk;
  R_PMISC->PWPR = 0;
  R_PMISC->PWPR = R_PMISC_PWPR_PFSWE_Msk;
  R_PFS->PORT[3].PIN[1].PmnPFS = 0x04010000;
  R_PFS->PORT[3].PIN[2].PmnPFS = 0x04010000;
  R_SCI2->SEMR = R_SCI0_SEMR_BGDM_Msk;   /* PCLKA, 48 MHz, / 16 / 26: 115385 */
  R_SCI2->BRR = 25;
  R_SCI2->SCR = R_SCI0_SCR_TE_Msk | R_SCI0_SCR_RE_Msk;
  for (;;) { while (!(R_SCI2->SSR & R_SCI0_SSR_RDRF_Msk)) { } R_SCI2->TDR = R_SCI2->RDR; }
}
`) });
  const bit = 1e12 / 115200, t0 = 2e9;
  const frame = [0, ...Array.from({ length: 8 }, (_, i) => (0x55 >> i) & 1), 1];
  const events = [{ pin: 'D0', t: 0, value: 1 }, ...frame.map((value, i) => ({ pin: 'D0', t: Math.round(t0 + i * bit), value }))];
  const out = edges(node.run(4e9, events).outputs, 'D1').filter(([t]) => t > t0);
  assert.deepEqual(out.map(([, v]) => v), [0, 1, 0, 1, 0, 1, 0, 1, 0, 1]);
  for (let i = 1; i < out.length; i++) assert.ok(Math.abs(out[i][0] - out[i - 1][0] - bit) < bit * 0.02, `bit ${i}`);
  assert.deepEqual(node.messages(), []);
});

test('#10124 the same program as an ELF, an Intel HEX and a binary at 0x4000; a firmware not read; a block not modelled said', async () => {
  const fw = await firmware(BLINK), image = ra4m1Elf(fw.data), end = Math.max(...image.segments.map((s) => s.address + s.bytes.length));
  const bin = new Uint8Array(end - 0x4000).fill(0xff);
  for (const s of image.segments) bin.set(s.bytes, s.address - 0x4000);
  const run = (firmware) => edges(new UnoR4Board({ firmware }).run(4e9).outputs);
  const elf = run(fw);
  assert.equal(elf.length, 4);
  assert.deepEqual(run({ name: 'n.hex', data: writeHex(image.segments, image.entry) }), elf);
  assert.deepEqual(run({ name: 'n.bin', data: bin }), elf);
  const none = new UnoR4Board({ firmware: { name: 'n.txt', data: '' } });
  assert.equal(none.finished, 'error');
  assert.deepEqual(none.messages(), [{ kind: 'error', time: 0, text: 'its firmware n.txt: n.txt is not an .elf, a .hex or a .bin' }]);
  const dac = unoR4Contract({ firmware: await firmware('#include "ra4m1.h"\nint main(void) { (void) *(volatile uint16_t *) 0x4005E000; for (;;) { } }\n') });
  dac.run(1e9);
  assert.deepEqual(dac.messages().map((m) => [m.kind, m.text]), [['warning', 'DAC is not modelled yet: its registers read 0 and ignore writes (at 0x4005E000)']]);
});

test('#10124 the guide\'s PWM on D9, on both Uno R4s: 1 kHz at 25 % by GPT7; the board\'s own LED at half by its timer; saved and restored', async () => {
  const guide = fs.readFileSync(new URL('../docs/user/en/processor-boards.md', import.meta.url), 'utf8');
  const c = /```c\n(#include "ra4m1\.h"[^`]*R_GPT7[^`]*)```/.exec(guide)[1];
  for (const [board, port, gpt, out] of [['uno-r4-minima', 11, 3, 0], ['uno-r4-wifi', 2, 2, 1]]) {
    const led = `  R_PFS->PORT[1].PIN[${port}].PmnPFS = (3UL << R_PFS_PORT_PIN_PmnPFS_PSEL_Pos) | R_PFS_PORT_PIN_PmnPFS_PMR_Msk;
  R_GPT${gpt}->GTPR = 24000 - 1;
  R_GPT${gpt}->GTCCR[${out}] = 12000 - 1;
  R_GPT${gpt}->GTIOR = 0x119UL << ${16 * out};
  R_GPT${gpt}->GTCR = R_GPT0_GTCR_CST_Msk;
  R_PFS_Lock();
`;
    const fw = await firmware(c.replace('  R_PFS_Lock();\n', () => led)), node = unoR4Contract({ board, firmware: fw });
    const shape = (outs, pin) => { const e = edges(outs, pin), k = e.findIndex(([, v]) => v === 1); return e.slice(k).map(([t, v]) => [v, Math.round((t - e[k][0]) / 1e6)]); };
    const first = node.run(3.5e9).outputs;
    assert.deepEqual(shape(first, 'D9'), [[1, 0], [0, 250], [1, 1000], [0, 1250], [1, 2000], [0, 2250], [1, 3000], [0, 3250]], board);
    assert.deepEqual(shape(first, 'D13').slice(0, 4), [[1, 0], [0, 250], [1, 500], [0, 750]], board);
    const saved = node.save(), more = node.run(6e9).outputs, again = unoR4Contract({ board, firmware: fw });
    again.restore(saved);
    assert.deepEqual(again.run(6e9).outputs, more);
    assert.deepEqual(node.messages(), []);
  }
});

test('#10124 the guide\'s analog program, on both Uno R4s: A0\'s voltage in 14 bits, D9 at 1 over 2.5 V; each ADC pin of the header its own channel; saved and restored', async () => {
  const guide = fs.readFileSync(new URL('../docs/user/en/processor-boards.md', import.meta.url), 'utf8');
  const c = /```c\n(#include "ra4m1\.h"[^`]*R_ADC0[^`]*)```/.exec(guide)[1];
  for (const [board, pins, own] of [['uno-r4-minima', UNO_R4_MINIMA_PINS, ['D4', 'D5']], ['uno-r4-wifi', UNO_R4_WIFI_PINS, ['D10', 'D13']]]) {
    const fw = await firmware(c), node = unoR4Contract({ board, firmware: fw });
    const out = edges(node.run(4e9, [{ pin: '~A0', t: 0, value: 1 }, { pin: '~A0', t: 1e9, value: 2.6 }, { pin: '~A0', t: 2e9, value: 2.4 }]).outputs, 'D9');
    assert.deepEqual(out.map(([t, v]) => [Math.floor(t / 1e8), v]).slice(-2), [[10, 1], [20, 0]], board);
    const saved = node.save(), late = [{ pin: '~A0', t: 4.5e9, value: 5 }], more = node.run(6e9, late).outputs, again = unoR4Contract({ board, firmware: fw });
    again.restore(saved);
    assert.deepEqual(again.run(6e9, late).outputs, more);
    assert.equal(more.filter((o) => o.pin === 'D9').at(-1).value, 1);
    assert.deepEqual(node.messages(), []);
    // each pin's own voltage on its own channel
    const e = new UnoR4Board({ board, firmware: fw }), adc = ['A0', 'A1', 'A2', 'A3', 'A4', 'A5', ...own], soc = e.node.soc;
    assert.deepEqual(e.inputs.filter((p) => p.startsWith('~')), adc.map((p) => `~${p}`));
    e.run(1e9, adc.map((p, k) => ({ pin: `~${p}`, t: 0, value: (k + 1) / 2 })));
    const channel = Object.fromEntries(Object.entries(AN).map(([n, p]) => [p, n]));
    assert.deepEqual(adc.map((p) => soc.adc.volts(channel[pins[p]])), adc.map((p, k) => (k + 1) / 2));
  }
});

test('#10124 the guide\'s SPI program, on both Uno R4s: a link to an FPGA on D10 to D13, checked with its levels\' warnings; 0x41 0x42 0x43 at 125 kHz, the answers kept, the FPGA\'s LEDs the last; saved and restored in the middle of a byte', async () => {
  const guide = fs.readFileSync(new URL('../docs/user/en/processor-boards.md', import.meta.url), 'utf8');
  const minima = /```c\n(#include "ra4m1\.h"[^`]*R_SPI1[^`]*)```/.exec(guide)[1];
  // (the WiFi's, as the guide says it: SPI0, D10 P103, D11 P411, D12 P410, D13 P102)
  const wifi = minima.replaceAll('R_SPI1', 'R_SPI0').replace('MSTPB18', 'MSTPB19').replaceAll('1U << 12', '1U << 3').replaceAll('PIN(1, 9)', 'PIN(4, 11)').replaceAll('PIN(1, 10)', 'PIN(4, 10)').replace('PIN(1, 11)', 'PIN(1, 2)');
  const top = 'spi_echo', text = fs.readFileSync(new URL('../examples/spi-avr/fpga/spi_echo.vhd', import.meta.url), 'utf8');
  const netlist = await netlistOf(designOf([{ path: `src/${top}.vhd`, lang: 'vhdl', role: 'design', text }], top), { run: yosysNode });
  const ports = { [top]: [['clk', 'in', 1], ['sck', 'in', 1], ['mosi', 'in', 1], ['ss', 'in', 1], ['miso', 'out', 1], ['led', 'out', 8]].map(([name, dir, width]) => ({ name, dir, width })) };
  const high = (pin, port, loc) => `warning: spi: n's ${pin}, a 5 V output, drives fpga's ${port} (pin ${loc}), a 3.3 V input of the FPGA (LVCMOS33): the real board may be damaged; use a level shifter or a divider`;
  for (const [board, name, bus, c] of [['uno-r4-minima', 'Arduino Uno R4 Minima', 'SPI1', minima], ['uno-r4-wifi', 'Arduino Uno R4 WiFi', 'SPI0', wifi]]) {
    const fw = await firmware(c);
    const sys = normalizeSystem({ format: 'silinx-system', version: 2, name: 's', nodes: [
      { id: 'fpga', kind: 'fpga', module: top, board: 'basys2', variant: '250', pins: { clk: 'B8', sck: 'B2', mosi: 'A3', miso: 'J3', ss: 'B5' }, interfaces: [{ name: 'bus', kind: 'spi', sck: 'sck', mosi: 'mosi', miso: 'miso', ss: 'ss' }] },
      { id: 'n', kind: 'mcu', board, firmware: fw.name, interfaces: [{ name: bus, kind: 'spi' }] },
    ], links: [{ id: 'spi', kind: 'spi', a: `n.${bus}`, b: 'fpga.bus' }] });
    assert.deepEqual(checkSystem(sys, { modules: ports, files: [fw.name] }).map((d) => `${d.severity}: ${d.message}`), [high('D13', 'sck', 'B2'), high('D11', 'mosi', 'A3'),
      `warning: spi: fpga's miso (pin J3), a 3.3 V output, drives n's D12, a 5 V input of the ${name}: the input may not read it high (at least 2.9 V, it needs 4 V); use a level shifter`, high('D10', 'ss', 'B5')]);
    const plan = systemPlan(sys, { ports });
    assert.deepEqual(plan.wires.map((w) => [w.name, w.from, w.to]), [['spi_sck', 'n.D13', 'fpga.sck'], ['spi_mosi', 'n.D11', 'fpga.mosi'], ['spi_ss', 'n.D10', 'fpga.ss'], ['spi_miso', 'fpga.miso', 'n.D12']]);
    const r = systemFromInputs(sys, { plan, netlists: { fpga: netlist }, firmware: { n: fw } });
    assert.equal(r.error, undefined);
    r.sim.run(1e9);
    const rep = systemReport(r);
    assert.deepEqual(rep.spi.map((s) => [s.link, s.from, s.to, s.mode, s.transfers.map((x) => [x.mosi, x.miso])]), [['spi', 'n', 'fpga', 0, [[0x41, 0x00], [0x42, 0x42], [0x43, 0x43]]]], board);
    assert.ok(Math.abs(rep.spi[0].hz - 125000) < 200, `${rep.spi[0].hz} Hz`);
    assert.equal(r.sim.nodes.get('fpga').value('led'), 0x43);
    const got = ra4m1Elf(fw.data).symbols.get('got').value;
    assert.deepEqual([0, 1, 2].map((k) => r.sim.nodes.get('n').node.engine.node.soc.bus.read(got + k, 1)), [0x00, 0x42, 0x43], 'what the RA4M1 read');
    assert.deepEqual([rep.warnings, rep.errors], [[], []]);
    // saved in the middle of its second byte, MISO at 1, and restored: the same edges and the same answers
    const run = (from) => {
      const node = unoR4Contract({ board, firmware: fw });
      if (from) node.restore(from); else { const sck = edges(node.run(1e9, [{ pin: 'D12', t: 0, value: 1 }]).outputs, 'D13').filter(([, v]) => v === 1).map(([t]) => t); return [sck, node]; }
      const outs = node.run(1e9).outputs;
      return [outs.filter((o) => ['D10', 'D11', 'D13'].includes(o.pin)), [0, 1, 2].map((k) => node.engine.node.soc.bus.read(got + k, 1)), node.messages()];
    };
    const [sck] = run(), half = unoR4Contract({ board, firmware: fw });
    assert.equal(sck.length, 24, board);
    half.run(sck[11] + 1e6, [{ pin: 'D12', t: 0, value: 1 }]);
    const saved = half.save(), rest = half.run(1e9).outputs.filter((o) => ['D10', 'D11', 'D13'].includes(o.pin));
    assert.equal(rest.filter((o) => o.pin === 'D13' && o.value === 1).length, 12, board);
    assert.deepEqual(run(saved), [rest, [0xff, 0xff, 0xff], []], board);
  }
});

test('#10124 the guide\'s I²C program, on both Uno R4s: a link to an FPGA on A4 and A5; 0x07 written at 100 kHz, its LEDs; its switches (0x5A) read back, not acknowledged; saved in the middle of a byte; no pull-up, said', async () => {
  const guide = fs.readFileSync(new URL('../docs/user/en/processor-boards.md', import.meta.url), 'utf8');
  const fw = await firmware(/```c\n(#include "ra4m1\.h"[^`]*R_IIC1[^`]*)```/.exec(guide)[1]);
  const top = 'i2c_leds', text = fs.readFileSync(new URL('../examples/i2c-avr/fpga/i2c_leds.vhd', import.meta.url), 'utf8');
  const netlist = await netlistOf(designOf([{ path: `src/${top}.vhd`, lang: 'vhdl', role: 'design', text }], top), { run: yosysNode });
  const ports = { [top]: [['clk', 'in', 1], ['scl', 'in', 1], ['sda', 'inout', 1], ['sw', 'in', 8], ['led', 'out', 8]].map(([name, dir, width]) => ({ name, dir, width })) };
  for (const board of ['uno-r4-minima', 'uno-r4-wifi']) {
    const sys = normalizeSystem({ format: 'silinx-system', version: 2, name: 's', nodes: [
      { id: 'fpga', kind: 'fpga', module: top, board: 'basys2', variant: '250', pins: { clk: 'B8', scl: 'B2', sda: 'A3' }, interfaces: [{ name: 'bus', kind: 'i2c', scl: 'scl', sda: 'sda' }] },
      { id: 'n', kind: 'mcu', board, firmware: fw.name, interfaces: [{ name: 'IIC1', kind: 'i2c' }] },
    ], links: [{ id: 'i2c', kind: 'i2c', a: 'n.IIC1', b: 'fpga.bus' }] });
    assert.deepEqual(checkSystem(sys, { modules: ports, files: [fw.name] }).map((d) => `${d.severity}: ${d.message}`), [['A5', 'scl', 'B2'], ['A4', 'sda', 'A3']].map(([a, port, pin]) =>
      `warning: i2c: n's ${a}, a 5 V output, drives fpga's ${port} (pin ${pin}), a 3.3 V input of the FPGA (LVCMOS33): the real board may be damaged; use a level shifter or a divider`));
    const plan = systemPlan(sys, { ports });
    assert.deepEqual(plan.wires.map((w) => [w.name, w.from, w.to]), [['i2c_scl', 'n.A5', 'fpga.scl'], ['i2c_sda', 'n.A4', 'fpga.sda'], ['i2c_sda_back', 'fpga.sda', 'n.A4']]);
    const r = systemFromInputs(sys, { plan, netlists: { fpga: netlist }, firmware: { n: fw } });
    assert.equal(r.error, undefined);
    r.sim.nodes.get('fpga').setPin('sw', 0x5a);
    r.sim.run(1e9);
    const rep = systemReport(r);
    assert.deepEqual(rep.i2c.map((s) => [s.link, s.from, s.to, s.transfers.map((x) => [x.read ? 'R' : 'W', x.addr, x.ack, x.data.map((d) => [d.byte, d.ack])])]),
      [['i2c', 'n', 'fpga', [['W', 0x42, true, [[0x07, true]]], ['R', 0x42, true, [[0x5a, false]]]]]], board);
    assert.ok(Math.abs(rep.i2c[0].hz - 100000) < 200, `${rep.i2c[0].hz} Hz`);
    assert.equal(r.sim.nodes.get('fpga').value('led'), 0x07);
    assert.equal(r.sim.nodes.get('n').node.engine.node.soc.bus.read(ra4m1Elf(fw.data).symbols.get('got').value, 1), 0x5a, 'what the RA4M1 read');
    assert.deepEqual([rep.warnings, rep.errors], [[], []]);
    // the node alone, no device answering: saved in the middle of the address's byte, the restored one goes on the same
    const opts = { board, firmware: fw, pullUp: ['A5', 'A4'] }, lines = (r) => r.outputs.filter((o) => ['A4', 'A5'].includes(o.pin)), half = unoR4Contract(opts), whole = unoR4Contract(opts);
    const start = whole.save(), all = lines(whole.run(1e9)), clocks = edges(all, 'A5').filter(([, v]) => v === 0).map(([t]) => t);
    assert.ok(clocks.length >= 9, `${clocks.length} clocks`);
    const at = Math.round((clocks[4] + clocks[5]) / 2), first = lines(half.run(at)), again = unoR4Contract(opts);
    again.restore(half.save());
    assert.deepEqual([...first, ...lines(half.run(1e9))], all);
    assert.deepEqual([...first, ...lines(again.run(1e9))], all);
    assert.deepEqual(whole.messages(), []);
    // back to before its pins were given and its module on: a new engine, which keeps nothing of them
    whole.restore(start);
    assert.deepEqual([whole.engine.node.soc.io.pinFor('IIC1', 'SCL'), whole.engine.node.soc.peripherals.includes(whole.engine.node.soc.iics[1])], [null, false]);
    assert.deepEqual(lines(whole.run(1e9)), all);
    // on a circuit with no pull-up: said, by the board's pin
    const bare = unoR4Contract({ board, firmware: fw, circuit: ['A5', 'A4'] });
    bare.run(1e9);
    assert.deepEqual(bare.messages().map((m) => [m.kind, m.text]), [['warning', 'IIC1: its SCL (A5) has no pull-up: released, it does not rise']]);
  }
});

test('#10124 the same program on an LM75 in a circuit, both Uno R4s: its register 3 (0x07\'s two bits) read, 80 °C; without its pull-ups nothing rises, said', async () => {
  const guide = fs.readFileSync(new URL('../docs/user/en/processor-boards.md', import.meta.url), 'utf8');
  const fw = await firmware(/```c\n(#include "ra4m1\.h"[^`]*R_IIC1[^`]*)```/.exec(guide)[1].replace('#define ADDRESS 0x42', '#define ADDRESS 0x48'));
  for (const board of ['uno-r4-minima', 'uno-r4-wifi']) for (const pulls of [true, false]) {
    const at = (name) => { const q = PARTS[board].pins.find((x) => x.name === name); return [q.dx, q.dy]; };
    const circ = normalizeCircuit({ name: 'bench', parts: [{ id: 'A1', type: board, x: 0, y: 0, label: 'uno' }, { id: 'U1', type: 'lm75', x: 30, y: 25 }, ...(pulls ? [{ id: 'R1', type: 'pull-up', x: 36, y: 20 }, { id: 'R2', type: 'pull-up', x: 38, y: 20 }] : [])],
      wires: [{ id: 'c', points: [at('A5'), [31, 25]] }, { id: 'd', points: [at('A4'), [30, 25]] }, { id: 'v', points: [at('5V'), [30, 22]] }, { id: 'g', points: [at('GND'), [33, 25]] },
        ...[31, 32, 33].map((x) => ({ id: `a${x}`, points: [[x, 22], [33, 25]] })), ...(pulls ? [{ id: 'wr1', points: [[36, 20], [31, 25]] }, { id: 'wr2', points: [[38, 20], [30, 25]] }] : [])] });
    const sys = normalizeSystem({ format: 'silinx-system', version: 2, name: 's', nodes: [{ id: 'uno', kind: 'mcu', board, firmware: fw.name, interfaces: [] }, { id: 'bench', kind: 'circuit', circuit: 'src/bench.circ.json', interfaces: [] }], links: [] });
    const diags = analyzeSystem(sys, { modules: {}, files: [fw.name, 'src/bench.circ.json'], circuits: { 'src/bench.circ.json': circ } }).diags.map((d) => `${d.severity}: ${d.message}`);
    const r = systemFromInputs(sys, await systemInputs(sys, { firmware: async () => fw.data, circuit: async () => JSON.stringify(circ), netlist: () => null }));
    r.sim.run(3e9);
    const rep = systemReport(r), got = r.sim.nodes.get('uno').node.engine.node.soc.bus.read(ra4m1Elf(fw.data).symbols.get('got').value, 1);
    assert.deepEqual([diags, rep.errors], [[], []], board);
    assert.deepEqual([got, rep.warnings], pulls ? [80, []] : [0, ['uno: IIC1: its SCL (A5) has no pull-up: released, it does not rise']], board);
  }
});
