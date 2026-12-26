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
