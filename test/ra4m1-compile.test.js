// The RA4M1's C programs (#10124, step 2; core/ra4m1-compile.js, core/ra4m1-header.js): Silinx's header against the
// manual's addresses (R01UH0887: each register's "Address(es)"), the startup, the clocks and the linker script, a program
// built by clang and run on the emulator from 0x4000, after the bootloader's place; its messages.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ra4m1Elf, ra4m1Program, ra4m1SilinxFiles, RA4M1_START } from '../core/ra4m1-compile.js';
import { stm32ClangBuild, stm32ClangSteps } from '../core/stm32-clang.js';
import { createRa4m1, Ra4m1Node } from '../packages/silinx-cortexm/src/index.js';
import { clangRun } from './stm32-lib.mjs';

/** The program of `texts` (main.c a text, or { file: text }) built: { errors, warnings, elf }. */
const build = (texts) => {
  const files = Object.fromEntries(Object.entries(typeof texts === 'string' ? { 'main.c': texts } : texts).map(([f, t]) => [`uno/${f}`, t]));
  const prog = ra4m1Program(Object.keys(files), { dir: 'uno', name: 'uno' });
  assert.equal(prog.error, undefined);
  return stm32ClangBuild(prog, files, clangRun);
};
/** Built with no error and no warning, and loaded: the part, its image, word(name, i). */
const run = async (texts) => {
  const r = await build(texts);
  assert.deepEqual([r.errors, r.warnings], [[], []]);
  const image = ra4m1Elf(r.elf);
  assert.equal(image.error, undefined);
  const soc = createRa4m1({ start: RA4M1_START });
  soc.load(image);
  return { soc, image, word: (n, i = 0) => soc.bus.read(image.symbols.get(n).value + 4 * i, 4) };
};
const log = (soc) => soc.cpu.log.map((m) => m.message);

// register -> its address, as the manual gives it
const MANUAL = {
  'SYSTEM->HOCOCR2': 0x4001e000, 'SYSTEM->SBYCR': 0x4001e00c, 'SYSTEM->MSTPCRA': 0x4001e01c, 'SYSTEM->SCKDIVCR': 0x4001e020, 'SYSTEM->SCKSCR': 0x4001e026,
  'SYSTEM->PLLCR': 0x4001e02a, 'SYSTEM->PLLCCR2': 0x4001e02b, 'SYSTEM->MEMWAIT': 0x4001e031, 'SYSTEM->MOSCCR': 0x4001e032, 'SYSTEM->HOCOCR': 0x4001e036,
  'SYSTEM->MOCOCR': 0x4001e038, 'SYSTEM->OSCSF': 0x4001e03c, 'SYSTEM->CKOCR': 0x4001e03e, 'SYSTEM->OPCCR': 0x4001e0a0, 'SYSTEM->MOSCWTCR': 0x4001e0a2,
  'SYSTEM->HOCOWTCR': 0x4001e0a5, 'SYSTEM->SOPCCR': 0x4001e0aa, 'SYSTEM->RSTSR1': 0x4001e0c0, 'SYSTEM->PRCR': 0x4001e3fe, 'SYSTEM->RSTSR0': 0x4001e410, 'SYSTEM->RSTSR2': 0x4001e411,
  'SYSTEM->MOMCR': 0x4001e413, 'SYSTEM->SOSCCR': 0x4001e480, 'SYSTEM->SOMCR': 0x4001e481, 'SYSTEM->LOCOCR': 0x4001e490,
  'MSTP->MSTPCRB': 0x40047000, 'MSTP->MSTPCRC': 0x40047004, 'MSTP->MSTPCRD': 0x40047008, 'FCACHE->FCACHEE': 0x4001c100, 'FCACHE->FCACHEIV': 0x4001c104,
  'PORT1->PCNTR1': 0x40040020, 'PORT1->PODR': 0x40040020, 'PORT1->PDR': 0x40040022, 'PORT1->PCNTR2': 0x40040024, 'PORT1->EIDR': 0x40040024, 'PORT1->PIDR': 0x40040026,
  'PORT1->PCNTR3': 0x40040028, 'PORT1->PORR': 0x40040028, 'PORT1->POSR': 0x4004002a, 'PORT1->PCNTR4': 0x4004002c, 'PORT1->EORR': 0x4004002c, 'PORT1->EOSR': 0x4004002e,
  'PFS->PORT[0].PIN[0].PmnPFS': 0x40040800, 'PFS->PORT[1].PIN[15].PmnPFS': 0x4004087c, 'PFS->PORT[3].PIN[7].PmnPFS_HA': 0x400408de, 'PFS->PORT[5].PIN[5].PmnPFS_BY': 0x40040957,
  'PMISC->PWPR': 0x40040d03, 'ICU->IRQCR[15]': 0x4000600f, 'ICU->IELSR[0]': 0x40006300, 'ICU->IELSR[31]': 0x4000637c,
  'AGT0->AGT': 0x40084000, 'AGT0->AGTCMA': 0x40084002, 'AGT0->AGTCMB': 0x40084004, 'AGT0->AGTCR': 0x40084008, 'AGT0->AGTMR1': 0x40084009, 'AGT0->AGTMR2': 0x4008400a,
  'AGT0->AGTIOC': 0x4008400c, 'AGT0->AGTISR': 0x4008400d, 'AGT0->AGTCMSR': 0x4008400e, 'AGT0->AGTIOSEL': 0x4008400f, 'AGT1->AGT': 0x40084100,
  'SCI2->SMR': 0x40070040, 'SCI2->BRR': 0x40070041, 'SCI2->SCR': 0x40070042, 'SCI2->TDR': 0x40070043, 'SCI2->SSR': 0x40070044, 'SCI2->RDR': 0x40070045,
  'SCI2->SCMR': 0x40070046, 'SCI2->SEMR': 0x40070047, 'SCI2->SNFR': 0x40070048, 'SCI2->SIMR1': 0x40070049, 'SCI2->SIMR2': 0x4007004a, 'SCI2->SIMR3': 0x4007004b,
  'SCI2->SISR': 0x4007004c, 'SCI2->SPMR': 0x4007004d, 'SCI2->TDRHL': 0x4007004e, 'SCI2->RDRHL': 0x40070050, 'SCI2->MDDR': 0x40070052, 'SCI2->DCCR': 0x40070053,
  'GPT0->GTWP': 0x40078000, 'GPT0->GTSTR': 0x40078004, 'GPT0->GTSTP': 0x40078008, 'GPT0->GTCLR': 0x4007800c, 'GPT0->GTSSR': 0x40078010, 'GPT0->GTPSR': 0x40078014,
  'GPT0->GTCSR': 0x40078018, 'GPT0->GTUPSR': 0x4007801c, 'GPT0->GTDNSR': 0x40078020, 'GPT0->GTICASR': 0x40078024, 'GPT0->GTICBSR': 0x40078028, 'GPT0->GTCR': 0x4007802c,
  'GPT1->GTUDDTYC': 0x40078130, 'GPT2->GTIOR': 0x40078234, 'GPT3->GTINTAD': 0x40078338, 'GPT4->GTST': 0x4007843c, 'GPT5->GTBER': 0x40078540, 'GPT6->GTCNT': 0x40078648,
  'GPT7->GTCCR[0]': 0x4007874c, 'GPT7->GTCCR[1]': 0x40078750, 'GPT7->GTCCR[2]': 0x40078754, 'GPT7->GTCCR[3]': 0x40078758, 'GPT7->GTCCR[4]': 0x4007875c, 'GPT7->GTCCR[5]': 0x40078760,
  'GPT7->GTPR': 0x40078764, 'GPT7->GTPBR': 0x40078768, 'GPT7->GTDTCR': 0x40078788, 'GPT7->GTDVU': 0x4007878c,
  'IIC0->ICCR1': 0x40053000, 'IIC1->ICCR2': 0x40053101, 'IIC1->ICMR1': 0x40053102, 'IIC1->ICMR2': 0x40053103, 'IIC1->ICMR3': 0x40053104, 'IIC1->ICFER': 0x40053105, 'IIC1->ICSER': 0x40053106, 'IIC1->ICIER': 0x40053107,
  'IIC1->ICSR1': 0x40053108, 'IIC1->ICSR2': 0x40053109, 'IIC1->SAR[0].L': 0x4005310a, 'IIC1->SAR[2].U': 0x4005310f, 'IIC1->ICBRL': 0x40053110, 'IIC1->ICBRH': 0x40053111, 'IIC1->ICDRT': 0x40053112, 'IIC1->ICDRR': 0x40053113,
  'IIC0->ICWUR': 0x40053016, 'IIC0->ICWUR2': 0x40053017,
  'SPI0->SPCR': 0x40072000, 'SPI1->SSLP': 0x40072101, 'SPI1->SPPCR': 0x40072102, 'SPI1->SPSR': 0x40072103, 'SPI1->SPDR': 0x40072104, 'SPI1->SPDR_HA': 0x40072104, 'SPI1->SPDR_BY': 0x40072104,
  'SPI1->SPBR': 0x4007210a, 'SPI1->SPDCR': 0x4007210b, 'SPI1->SPCKD': 0x4007210c, 'SPI1->SSLND': 0x4007210d, 'SPI1->SPND': 0x4007210e, 'SPI1->SPCR2': 0x4007210f, 'SPI1->SPCMD0': 0x40072110,
  'ADC0->ADCSR': 0x4005c000, 'ADC0->ADANSA[1]': 0x4005c006, 'ADC0->ADADS[0]': 0x4005c008, 'ADC0->ADADC': 0x4005c00c, 'ADC0->ADCER': 0x4005c00e, 'ADC0->ADSTRGR': 0x4005c010, 'ADC0->ADEXICR': 0x4005c012,
  'ADC0->ADANSB[0]': 0x4005c014, 'ADC0->ADDBLDR': 0x4005c018, 'ADC0->ADTSDR': 0x4005c01a, 'ADC0->ADOCDR': 0x4005c01c, 'ADC0->ADRD': 0x4005c01e, 'ADC0->ADDR[0]': 0x4005c020, 'ADC0->ADDR[14]': 0x4005c03c,
  'ADC0->ADDR[16]': 0x4005c040, 'ADC0->ADDR[25]': 0x4005c052, 'ADC0->ADDISCR': 0x4005c07a, 'ADC0->ADGSPCR': 0x4005c080, 'ADC0->ADDBLDRA': 0x4005c084, 'ADC0->ADDBLDRB': 0x4005c086, 'ADC0->ADHVREFCNT': 0x4005c08a,
  'ADC0->ADWINMON': 0x4005c08c, 'ADC0->ADCMPCR': 0x4005c090, 'ADC0->ADSSTRL': 0x4005c0dd, 'ADC0->ADSSTRT': 0x4005c0de, 'ADC0->ADSSTRO': 0x4005c0df, 'ADC0->ADSSTR[0]': 0x4005c0e0, 'ADC0->ADSSTR[14]': 0x4005c0ee,
  'SCI2->CDR': 0x4007005a, 'SCI2->SPTR': 0x4007005c, 'SCI9->SMR': 0x40070120,
};

test('#10124 ra4m1.h: each register where the manual has it', async () => {
  const names = Object.keys(MANUAL);
  const { word } = await run(`#include "ra4m1.h"\nuint32_t at[${names.length}];\nint main(void) {\n${names.map((n, i) => `  at[${i}] = (uint32_t) &R_${n};`).join('\n')}\n  __BKPT();\n  return 0;\n}\n`)
    .then((r) => { r.soc.runTo(1e10); assert.equal(r.soc.cpu.halted?.reason, 'breakpoint'); return r; });
  names.forEach((n, i) => assert.equal(word('at', i), MANUAL[n], n));
});

const BLINK = `#include "ra4m1.h"
uint32_t counter = 5, zero, clock;
void SysTick_Handler(void) { counter++; if (counter & 1) R_PORT1->PORR = 1U << 11; else R_PORT1->POSR = 1U << 11; }
int main(void) {
  clock = SystemCoreClock + zero;
  R_PORT1->PDR |= 1U << 11;
  SysTick_Config(SystemCoreClock / 1000);
  for (;;) __WFI();
}
`;

test('#10124 a program from 0x4000: .data and .bss, the clocks by SystemInit, SysTick on P111 each millisecond; reset by itself, it starts again', async () => {
  const { soc, image, word } = await run(BLINK);
  assert.equal(Math.min(...image.segments.map((s) => s.address)), 0x4000);
  assert.equal(image.symbols.get('g_pfnVectors').value, 0x4000);
  const edges = [];
  soc.onChange((pin, value, t) => { if (pin === 'P111') edges.push([value, t]); });
  soc.runTo(6e9);
  assert.deepEqual([word('clock'), word('zero')], [48000000, 0]);
  assert.deepEqual(soc.system.clocks, { source: 'HOCO', system: 48e6, ICLK: 48e6, FCLK: 24e6, PCLKA: 48e6, PCLKB: 24e6, PCLKC: 48e6, PCLKD: 48e6 });
  assert.equal(soc.cpu.scs.vtor, 0x4000);
  assert.ok(edges.length >= 5);
  for (let i = 2; i < edges.length; i++) assert.ok(Math.abs(edges[i][1] - edges[i - 1][1] - 1e9) < 1e6, `edge ${i}`);
  assert.deepEqual(log(soc), []);
  const at = word('counter');
  soc.bus.write(0xe000ed0c, 4, 0x05fa0004);   // (SYSRESETREQ)
  soc.runTo(soc.ps + 2.5e9);
  assert.ok(word('counter') < at && word('counter') >= 6, `${word('counter')} after ${at}`);
  assert.equal(soc.system.clocks.ICLK, 48e6);
  assert.deepEqual(log(soc), []);
});

test('#10124 the ICU\'s links by IELn_IRQHandler: AGT0 each millisecond, SCI2 writes 2.5 by snprintf on P302', async () => {
  const { soc, word } = await run(`#include "ra4m1.h"
#include <stdio.h>
uint32_t ms;
void IEL0_IRQHandler(void) { R_ICU->IELSR[0] &= ~R_ICU_IELSR_IR_Msk; ms++; }
int main(void) {
  char text[8];
  R_MSTP->MSTPCRD &= ~R_MSTP_MSTPCRD_MSTPD3_Msk;
  R_MSTP->MSTPCRB &= ~R_MSTP_MSTPCRB_MSTPB29_Msk;
  R_AGT0->AGT = 3000 - 1;
  R_AGT0->AGTMR1 = 1U << R_AGT0_AGTMR1_TCK_Pos;
  R_ICU->IELSR[0] = ELC_EVENT_AGT0_INT;
  NVIC_EnableIRQ(IEL0_IRQn);
  R_AGT0->AGTCR = R_AGT0_AGTCR_TSTART_Msk;
  R_PFS_Unlock();
  R_PFS->PORT[3].PIN[2].PmnPFS = (4U << R_PFS_PORT_PIN_PmnPFS_PSEL_Pos) | R_PFS_PORT_PIN_PmnPFS_PMR_Msk;
  R_PFS_Lock();
  R_SCI2->BRR = 155;
  R_SCI2->SCR = R_SCI0_SCR_TE_Msk;
  snprintf(text, sizeof text, "%.1f", 2.5);
  for (const char *c = text; *c; c++) { while (!(R_SCI2->SSR & R_SCI0_SSR_TDRE_Msk)) { } R_SCI2->TDR = *c; }
  for (;;) __WFI();
}
`);
  const sent = [];
  soc.sci('SCI2').onTransmit((b) => sent.push(b));
  soc.runTo(10.5e9);
  assert.equal(word('ms'), 10);
  assert.equal(String.fromCharCode(...sent), '2.5');
  assert.deepEqual(log(soc), []);
});

test('#10124 the clocks whatever the bootloader left: HOCO at 24 MHz running, HOCO at 48 MHz as the system\'s clock', async () => {
  for (const [ofs1, left] of [[0xffff8eff, null], [0xffffcfff, null], [0xffffceff, [[0x4001e0a0, 1, 0], [0x4001e031, 1, 1], [0x4001e020, 4, 0x10010100], [0x4001e026, 1, 0], [0x4001c100, 2, 1]]]]) {
    const { soc, image } = await run(BLINK);
    soc.load({ segments: [...image.segments, { address: 0x404, bytes: new Uint8Array(new Uint32Array([ofs1]).buffer) }] });
    if (left) { soc.bus.write(0x4001e3fe, 2, 0xa503); for (const [a, n, v] of left) soc.bus.write(a, n, v); soc.bus.write(0x4001e3fe, 2, 0xa500); }
    soc.runTo(3e9);
    assert.equal(soc.system.clocks.ICLK, 48e6);
    assert.equal(soc.system.clocks.PCLKB, 24e6);
    assert.equal(soc.bus.read(0x4001c100, 2), 1);
    assert.deepEqual(log(soc), []);
  }
});

test('#10124 a node from its program\'s start; a program\'s own startup and linker script; the FPU\'s libraries', async () => {
  const { image } = await run(BLINK);
  const { outputs } = new Ra4m1Node({ image, start: RA4M1_START }).run(3.5e9);
  assert.deepEqual(outputs.map((o) => [o.pin, o.value]).slice(0, 3), [['P111', 0], ['P111', 1], ['P111', 0]]);
  const own = ra4m1Program(['uno/main.c', 'uno/startup.c', 'uno/board.ld'], { dir: 'uno', name: 'uno' });
  assert.deepEqual(Object.keys(own.silinxFiles), ['cortex_m.h', 'ra4m1.h', 'system.c', 'stdio.c']);
  assert.deepEqual(own.silinxUnits, ['silinx/system.c', 'silinx/stdio.c']);
  const link = stm32ClangSteps(own).at(-1).args;
  assert.deepEqual(link.slice(1, 4), ['src/board.ld', '-z', 'max-page-size=4096']);
  assert.ok(link.includes('-L/usr/arm-none-eabi/lib/thumb/v7e-m/nofp'));
  assert.match(ra4m1SilinxFiles()['ra4m1.ld'], /FLASH \(rx\) : ORIGIN = 0x00004000, LENGTH = 240K\n {2}RAM \(rwx\) {2}: ORIGIN = 0x20000000, LENGTH = 32K/);
  const files = ra4m1SilinxFiles();
  const custom = await run({ 'main.c': BLINK, 'startup.c': files['startup.c'], 'board.ld': files['ra4m1.ld'] });
  custom.soc.runTo(2e9);
  assert.equal(custom.soc.system.clocks.ICLK, 48e6);
});

test('#10124 what a build says: no C, a name undefined, the flash after the bootloader and the SRAM overflowed; an image elsewhere refused', async () => {
  assert.deepEqual(ra4m1Program(['uno/a.h'], { dir: 'uno', name: 'uno' }), { error: 'uno: no C in uno (its main.c)' });
  const said = async (c) => { const r = await build(c); assert.equal(r.elf, null); return [r.errors, r.warnings]; };
  assert.deepEqual(await said('void nowhere(void);\nint main(void) {\n  nowhere();\n  return 0;\n}\n'), [['ERROR: uno/main.c:3: undefined reference to `nowhere\''], []]);
  const [flash] = await said('const char big[240 * 1024] = { 1 };\nvolatile int i;\nint main(void) { return big[i]; }\n');
  assert.equal(flash.length, 1);
  assert.match(flash[0], /^ERROR: the program does not fit in the RA4M1's 240 KB of flash: \d+ bytes too many$/);
  const [sram] = await said('char big[32 * 1024];\nvolatile int i;\nint main(void) { return big[i]; }\n');
  assert.equal(sram.length, 1);
  assert.match(sram[0], /^ERROR: the program's data does not fit in the RA4M1's 32 KB of SRAM \(the stack's 1 KB kept\): \d+ bytes too many$/);
  const ld = ra4m1SilinxFiles()['ra4m1.ld'];
  const at = async (origin) => ra4m1Elf((await build({ 'main.c': BLINK, 'board.ld': ld.replace('0x00004000', origin) })).elf).error;
  assert.match(await at('0x00000000'), /^its ELF: a segment at 0x00000000–0x[0-9A-F]{8}, outside the RA4M1's flash 0x00004000–0x0003FFFF \(its linker script\)$/);
  assert.equal(await at('0x00005000'), 'its ELF: nothing at the program\'s start 0x00004000, where the vector table is read at the reset');
});
