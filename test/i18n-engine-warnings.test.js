// The engines' own warnings in Portuguese (#9830, web/js/i18n-fidelity.js): every text that silinx-cortexm, silinx-pic24,
// silinx-msp430 and silinx-riscv say of a running program (its warnings, faults, lockups, traps and resets), read from their code,
// each value put in by a sample and each of its words as the code writes it: a new one with no Portuguese fails, with its
// text and its file. And whole lines, exactly.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
const { t, lateDictionaries } = await import('../web/js/i18n.js');
await lateDictionaries;
const { NOT_EMULATED } = await import('../packages/silinx-pic24/src/dspic/mu810-rest.js');

const ENGLISH = /\b(?:the|its|not|of|is|are|with|without|which|and|by|from|said|only|other|each|while|written|read|lost)\b/;

// ---- the texts of the code
// what says a text, or gives one its reason: how its argument is found, and the line that carries it to the console
const line = (x) => x;
const CARRIERS = {
  'say': line, 'sayRepeated': line, 'stop': (x) => `lockup: ${x}`, 'warnings.push': line,
  'new Fault': (x) => `UsageFault at 0x08000100: ${x}`, 'new BusError': (x) => `BusFault at 0x08000100: bus error: read of 0x20005000: ${x}`,
  'refuse': (x) => `BusFault at 0x08000100: bus error: write to 0x08000000: ${x}`,
  'nocp': (x) => `UsageFault at 0x08000100: ${x} 0xEE00 0x0A00`, 'undefined32': (x) => `UsageFault at 0x08000100: ${x} 0xEE00 0x0A00`,
  'forceHard': (x) => `lockup: a fault where a HardFault cannot be taken (${x})`, 'debugEvent': (x) => `lockup: a fault where a HardFault cannot be taken (${x})`,
  'deviceReset': (x) => `PC 0x000200: ${x}: the device resets`, 'trap': (x) => `PC 0x000200: ${x}: address error trap`, 'mathTrap': (x) => `PC 0x000200: ${x}: math error trap`, 'expire': (x) => `${x} (18 ms): the device resets`,
  'requestReset': (x) => `reset: ${x}`, 'violation': (x) => `a flash access violation (ACCVIFG): ${x}`,
};
// an ESP32-C3's lines of the same calls, and its own (#9232)
const RISCV = { ...CARRIERS, 'new BusError': (x) => `load access fault: read of 0x20005000: ${x}, at 0x40380000`, 'new Trap': (x) => `${x}, at 0x40380000`, 'restart': (x) => `the chip was reset: ${x}` };
// a PIC32's (#5506): its exceptions, a bus error's reason after its access
const PIC32 = { ...CARRIERS, 'new BusError': (x) => `exception: read of the physical address 0x40000000: ${x}`, 'new Trap': (x) => `exception: ${x}`, 'overflow': (x) => `exception: ${x}'s result does not fit in 32 bits` };
const CALL = new RegExp(`(?<![\\w])(${[...new Set([...Object.keys(RISCV), ...Object.keys(PIC32)])].map((k) => k.replace('.', '\\.')).join('|')})(?:\\?\\.)?\\(`, 'g');

/** The literal (', " or `) at i of the code: its end. */
function literalEnd(code, i) {
  const q = code[i];
  for (let j = i + 1; j < code.length; j++) {
    if (code[j] === '\\') j++;
    else if (code[j] === q) return j + 1;
    else if (q === '`' && code[j] === '$' && code[j + 1] === '{') j = braceEnd(code, j + 2) - 1;
  }
  throw new Error('a literal with no end');
}
/** The end of the ${…} whose inside begins at i. */
function braceEnd(code, i) {
  for (let depth = 1; ; i++) {
    if ('\'"`'.includes(code[i])) i = literalEnd(code, i) - 1;
    else if (code[i] === '{') depth++;
    else if (code[i] === '}' && !--depth) return i + 1;
  }
}
/** A call's literals at its own level, from after its '(': each argument that is one, those joined by + one. */
function argumentsOf(code, i) {
  const out = [];
  let depth = 1, joins = false;
  for (; depth; i++) {
    const c = code[i];
    if ('\'"`'.includes(c)) {
      const end = literalEnd(code, i);
      if (depth === 1) { const x = code.slice(i, end); if (joins) out[out.length - 1].push(x); else out.push([x]); joins = false; }
      i = end - 1;
    } else if ('([{'.includes(c)) depth++; else if (')]}'.includes(c)) depth--;
    else if (c === '+' && depth === 1 && out.length) joins = true;
    else if (c === ',') joins = false;
  }
  return out;
}

/** The texts a literal makes: a ${…} that chooses between words is each of them, any other a sample. */
function textsOf(literal, sample) {
  const q = literal[0], code = literal.slice(1, -1);
  let out = [''];
  for (let i = 0; i < code.length; i++) {
    if (code[i] === '\\') { i++; out = out.map((x) => x + code[i]); continue; }
    if (q !== '`' || code[i] !== '$' || code[i + 1] !== '{') { out = out.map((x) => x + code[i]); continue; }
    const end = braceEnd(code, i + 2), inside = code.slice(i + 2, end - 1);
    out = out.flatMap((x) => valuesOf(inside, sample, x === '').map((v) => x + v));
    i = end - 1;
  }
  return out;
}
function valuesOf(inside, sample, first) {
  if (Object.hasOwn(sample, inside)) return [].concat(sample[inside]);
  // (a ternary's words: what comes after its ? and its :, not what is compared)
  if (/\?[^.?]/.test(inside)) {
    const words = [...inside.matchAll(/[?:]\s*('(?:\\.|[^'\\])*'|`[^`]*`)/g)].flatMap((m) => textsOf(m[1], sample));
    if (words.length) return [...new Set(words)];
  }
  return [first ? 'SPI1' : '7'];
}

// (an ESP32-C3's peripherals that are not modelled, a UART's modes: as their tables in the code name them)
const riscvNames = (file, re) => [...fs.readFileSync(new URL(`../packages/silinx-riscv/src/${file}`, import.meta.url), 'utf8').matchAll(re)].map((m) => m[1].replace(/\\'/g, "'"));
const UNMODELLED = riscvNames('esp32c3.js', /\['((?:\\.|[^'\\])+)', 0x6/g), UART_MODES = riscvNames('esp32c3-uart.js', /\[\w+, 1(?: << \d+)?, '((?:\\.|[^'\\])+)'\]/g);
const RISCV_MEMORIES = ['the SRAM', 'the SRAM 0', 'the RTC memory'];

// what a value holds when it is a text of its own, by its expression in the file
const SAMPLES = {
  'silinx-cortexm/src/exceptions.js': { 'exceptionName(f.exception)': 'BusFault', 'exceptionName(derived)': 'HardFault', 'exceptionName(n)': ['SysTick', 'IRQ3'],
    'f.message': 'division by zero at 0x8000100', 'e.message': 'read of 0x30000000: no memory or device there',
    why: ["stacking for SysTick at 0x20000000, under the stack's limit 0x20000100 (a stack overflow)", 'BKPT #1 with no debugger'] },
  'silinx-cortexm/src/cpu.js': { reason: 'unstacking failed: read of 0x30000000: no memory or device there', 'e.message': 'write to 0x08000000: flash is read-only' },
  // (checkRegulator's: each of its three ways, whole)
  'silinx-cortexm/src/stm32-rcc.js': { what: ["without the over-drive (PWR->CR's ODEN, then ODSWEN)", "with the regulator's scale 2 (PWR->CR's VOS)", "with the regulator's scale 1 (PWR->CR's VOS) and the over-drive"] },
  'silinx-cortexm/src/rp2350-bootrom.js': { why: ['not an executable', 'a Non-secure executable', 'not for the Arm cores'], "['normal', '', 'BOOTSEL', 'a RAM image', 'a flash update'][type] || 'other'": ['normal', 'BOOTSEL', 'a RAM image', 'a flash update', 'other'] },
  'silinx-cortexm/src/rp2350-dma.js': { what: ['read', 'written'] },
  'silinx-cortexm/src/rp2350-io.js': { 'FUNCTION_NAMES[f] ?? f': ['JTAG or HSTX', 'SPI', 'a clock or trace', 'USB'] },
  'silinx-cortexm/src/rp2350-sio.js': { what: ['interpolators', 'TMDS encoder', 'RISC-V platform timer (MTIME) and soft IRQs', 'register at 0xD0000060'] },
  'silinx-pic24/src/cpu.js': { cause: 'illegal instruction 0xFF0000', why: 'a divide by zero', 'TRAPS[n].name': ['oscillator failure', 'address error', 'general hardware error', 'stack error', 'math error', 'general software error'] },
  'silinx-pic24/src/i2c.js': { 'this.name': 'I2C1' },
  'silinx-pic24/src/wdt.js': { why: ['the watchdog timed out', "CLRWDT before the watchdog's window"] },
  'silinx-pic24/src/dspic/spi.js': { 'this.name': 'SPI1' },
  'silinx-pic24/src/dspic/mu810.js': { name: NOT_EMULATED.map((x) => x.name) },
  'silinx-pic24/src/pic16/exec.js': { what: ["TRIS PORTA is not in the PIC16F87XA's instruction set", 'no instruction has this opcode'] },
  'silinx-pic24/src/pic16/ccp.js': { what: ['a reserved', 'the capture', 'the compare'], 'this.pin': ['RC2', 'RB3'], 'this.port': ['TRISC', 'TRISB'] },
  'silinx-pic24/src/pic16/hex.js': { 'device.name': ['PIC16F877A', 'PIC16F628A'], 'device.lvpPin': ['RB3', 'RB4'] },
  'silinx-pic24/src/pic16/eeprom.js': { 'this.mcu.device.name': 'PIC16F628A' },
  'silinx-pic24/src/pic16/picdem4.js': { oscillator: ['XT', 'EC'], needs: ['a crystal (Y3)', 'an oscillator (Y1)'] },
  'silinx-pic24/src/pic16/usart.js': { 'this.pins.tx': 'RB2', 'this.pins.rx': 'RB1' },
  'silinx-pic24/src/pic16/mssp.js': { what: ['SPI', 'an I2C slave', 'a firmware controlled I2C master', 'a reserved mode', 'SCL at 0 at a start', 'SCL at 0 in a start', 'SDA at 0 in a repeated start',
    'SCL at 0 in a stop', 'SDA at 0 after a stop', 'SDA at 0 while the MSSP sends a 1', 'SDA at 0 while the MSSP does not acknowledge'] },
  'silinx-pic24/src/pic16/picdem2plus.js': { power: 'RD7' },
  'silinx-pic24/src/pic16/ports.js': { name: 'RB3', 'this.taken[name]': ['low-voltage programming (LVP)', 'the in-circuit debugger'] },
  'silinx-pic24/src/pic32/adc.js': { '+(ns * 1e9).toFixed(1)': '25' },
  'silinx-pic24/src/pic32/bus.js': { 'r.name': ['the program flash', 'the boot flash'] },
  'silinx-pic24/src/pic32/clock.js': { 'NAMES[this.source]': ['primary oscillator', 'secondary oscillator'], 'NAMES[to]': ['primary oscillator', 'primary oscillator with the PLL'], 'mhz(hz)': '8 MHz', 'mhz(this.hz)': '96 MHz' },
  'silinx-pic24/src/pic32/cpu.js': { 't.text': ["0xFFFFFFFF is no instruction of the PIC32MX's", 'write to the physical address 0x1D000000: the program flash is read-only'],
    'e.message': 'read of the physical address 0x1F000000: no memory or device there', "code === IBE ? 'BMXERRIS' : 'BMXERRDS'": ['BMXERRIS', 'BMXERRDS'] },
  'silinx-pic24/src/pic32/exec.js': { "typeof op === 'number' ? hex(op) : op": ['0xFFFFFFFF', '0x3801 (MIPS16e)'], what: 'ADDI', "unit === 1 ? ' (floating point)' : ''": ['', ' (floating point)'] },
  'silinx-pic24/src/pic32/hex.js': { 'device.name': 'PIC32MX360F512L', "missing.sort().join(', ')": ['DEVCFG0', 'DEVCFG0, DEVCFG1'], 'hex(BOOT_BASE)': '0x1FC00000' },
  'silinx-pic24/src/pic18/memory.js': { what: ['EEPROM', 'program memory'] },
  'silinx-pic24/src/pic18/ports.js': { name: 'RB5', 'this.taken[name]': ['low-voltage programming (LVP)', 'the in-circuit debugger'] },
  'silinx-pic24/src/pic32/ports.js': { name: 'RA0', 'JTAG[name]': 'TMS' },
  'silinx-pic24/src/pic32/reset.js': { '+(this.period * 1000).toFixed(3)': '1.024', "mcu.asleep ? 'it wakes the program' : 'a reset'": ['it wakes the program', 'a reset'] },
  'silinx-pic24/src/pic32/sfr.js': { at: '0xBF800200' },
  'silinx-pic24/src/pic32/spi.js': { 'this.name': 'SPI1', 'this.n': '1' },
  'silinx-pic24/src/pic32/uart.js': { 'this.name': 'UART1', 'this.n': '1', what: ['IREN, its infrared coder,', 'ABAUD, its measure of the bauds,', "RTSMD, RTS's simplex mode,"] },
  'silinx-riscv/src/bus.js': { 'r.name': RISCV_MEMORIES },
  'silinx-riscv/src/cpu.js': { 'r.name': ['the RTC memory', "the chip's ROM", 'the ADC'], 't.message': ['illegal instruction 0x0000', 'store access fault: write to 0x00000000: no memory or device there'],
    'this.stuck.reason': ['no memory there', "the instruction's second half, at 0x50001FFE, is in no memory"].map((x) => `the exception handler at 0x00000000 raises an exception at its first instruction (instruction access fault: ${x})`) },
  'silinx-riscv/src/esp32c3-csrs.js': { name: 'pmpcfg0', what: ['the physical memory protection is', 'the triggers are'] },
  'silinx-riscv/src/esp32c3-periph.js': { 'this.name': UNMODELLED },
  'silinx-riscv/src/esp32c3-system.js': { 'list[0].name': ['UART0', 'TIMG1', 'the system timer'] },
  'silinx-riscv/src/esp32c3-uart.js': { 'this.name': 'UART1', what: UART_MODES },
  'silinx-riscv/src/esp32c3.js': { why: ["TIMG0's watchdog was not fed", 'the super watchdog was not fed'] },
  'silinx-riscv/src/exec.js': { why: ['', ' (no CSR 0xC00)', ' (mstatus in user mode)', ' (mvendorid is read-only)'] },
  'silinx-msp430/src/flash.js': { text: 'FCTL2 written while the flash is busy (BUSY): ignored' },
};

/** Every line that the packages' code can say: { file, text }. */
function* said(dir) {
  for (const f of fs.readdirSync(new URL(`../packages/${dir}`, import.meta.url), { recursive: true }).map((x) => String(x).replace(/\\/g, '/')).filter((x) => x.endsWith('.js')).sort()) {
    const file = `${dir}/${f}`, sample = SAMPLES[file] ?? {}, carriers = dir.includes('riscv') ? RISCV : f.startsWith('pic32/') ? PIC32 : CARRIERS;
    // (its comments out: a line of its own, or after the code)
    const code = fs.readFileSync(new URL(`../packages/${file}`, import.meta.url), 'utf8').split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).map((l) => l.replace(/\s\/\/ .*$/, '')).join('\n');
    for (const m of code.matchAll(CALL)) {
      // (a definition is no call)
      const args = /^[^()]*(?:\([^()]*\)[^()]*)*\)\s*\{/.test(code.slice(m.index + m[0].length)) ? [] : argumentsOf(code, m.index + m[0].length);
      // (what is said, not its key, one word or two: an MSP430's say(key, text), the others' say(text, key))
      const texts = args.map((parts) => parts.reduce((all, p) => all.flatMap((a) => textsOf(p, sample).map((b) => a + b)), [''])).filter((x) => x[0].split(' ').length > 2);
      const own = dir.includes('msp430') ? texts.at(-1) : texts[0];
      for (const text of own ?? []) if (carriers[m[1]]) yield { file, text: carriers[m[1]](text) };
    }
  }
}

test('#9830 every warning, fault, lockup, trap and reset that the engines say, in Portuguese', () => {
  // (fewer: the code no longer read as it is written)
  const AT_LEAST = { 'silinx-cortexm/src': 130, 'silinx-pic24/src': 80, 'silinx-msp430/src': 45, 'silinx-riscv/src': 80 };
  const wrong = [];
  for (const [dir, n] of Object.entries(AT_LEAST)) {
    const all = [...said(dir)];
    assert.ok(all.length >= n, `${dir}: ${all.length} texts`);
    for (const { file, text } of all) {
      const pt = t(`uno: ${text}`);
      if (pt === `uno: ${text}`) wrong.push(`no Portuguese: add this text of packages/${file} to WARNINGS in web/js/i18n-fidelity.js: ${JSON.stringify(text)}`);
      else if (!pt.startsWith('uno: ') || ENGLISH.test(pt)) wrong.push(`English left in web/js/i18n-fidelity.js (WARNINGS or WARNING_PARTS), of packages/${file}: ${JSON.stringify(text)}: ${JSON.stringify(pt)}`);
      if (dir.includes('pic24') && t(`uno: ${text} (PC 0x1a2)`) !== `${pt} (PC 0x1a2)`) wrong.push(`with its PC, of packages/${file}: ${JSON.stringify(text)}`);
    }
  }
  assert.equal([...new Set(wrong)].join('\n'), '');
});

test('#9830 the console\'s lines, exactly: a value, a word chosen, a fault\'s reason inside', () => {
  const LINES = {
    'SPI1: the slave mode (SPE with MSTR clear) is not modelled: it shifts nothing': 'SPI1: o modo periférico (SPE com MSTR a 0) não é modelado: não desloca nada',
    'CAN1 is not modelled yet: its registers read 0 and ignore writes (at 0x40006400)': 'CAN1 ainda não é modelado: os seus registos leem-se a 0 e ignoram as escritas (em 0x40006400)',
    "GPIOC read while its clock is off (RCC->APB2ENR's IOPCEN): it reads 0": 'GPIOC lido com o seu relógio desligado (IOPCEN de RCC->APB2ENR): lê-se 0',
    "HCLK at 72 MHz needs 2 flash wait states (FLASH->ACR's LATENCY), it has 0: the part would fetch wrong instructions": 'HCLK a 72 MHz precisa de 2 ciclo(s) de espera da flash (LATENCY de FLASH->ACR), tem 0: o chip leria instruções erradas',
    // (a clock's own limits and manual, its chip's: the F401's, the F411's, #10122)
    "the PLL's VCO at 96 MHz (× PLLN) is out of its range, 100 to 432 MHz": 'o VCO da PLL a 96 MHz (× PLLN) está fora da sua gama, 100 a 432 MHz',
    "the PLL's VCO at 180 MHz (× PLLN) is out of its range, 192 to 432 MHz": 'o VCO da PLL a 180 MHz (× PLLN) está fora da sua gama, 192 a 432 MHz',
    'PLLCFGR written while the PLL is on: kept as it was (RM0383: written only with the PLL off)': 'PLLCFGR escrito com a PLL ligada: fica como estava (RM0383: só se escreve com a PLL desligada)',
    // (the regulator's, the F446's with its over-drive, #10122)
    "HCLK at 180 MHz without the over-drive (PWR->CR's ODEN, then ODSWEN): past the 168 MHz it gives (RM0390)": 'HCLK a 180 MHz sem o over-drive (ODEN de PWR->CR, depois ODSWEN): acima dos 168 MHz que permite (RM0390)',
    "HCLK at 100 MHz with the regulator's scale 2 (PWR->CR's VOS): past the 84 MHz it gives (RM0383)": 'HCLK a 100 MHz com o regulador na escala 2 (VOS de PWR->CR): acima dos 84 MHz que permite (RM0383)',
    "HCLK at 180 MHz with the regulator's scale 2 (PWR->CR's VOS) and the over-drive: past the 168 MHz it gives (RM0390)": 'HCLK a 180 MHz com o regulador na escala 2 (VOS de PWR->CR) e o over-drive: acima dos 168 MHz que permite (RM0390)',
    "AGT0 written while its module is stopped (MSTPCRD's bit 3 is 1): the write is lost": 'AGT0 escrito com o seu módulo parado (o bit 3 de MSTPCRD está a 1): a escrita perde-se',
    'ICLK at 48 MHz, past the 4 MHz of the Low-voltage mode (OPCM in OPCCR)': 'ICLK a 48 MHz, acima dos 4 MHz do modo Low-voltage (OPCM em OPCCR)',
    'SCKSCR selects no clock, which does not run: the clock is kept': 'SCKSCR escolhe um relógio que não existe, que não está a funcionar: o relógio mantém-se',
    "the core's register at 0xE000E008 is not modelled: it reads as 0": 'o registo do núcleo em 0xE000E008 não é modelado: lê-se como 0',
    "the core's register at 0xE000E008 is not modelled: it reads as 0, the write ignored": 'o registo do núcleo em 0xE000E008 não é modelado: lê-se como 0, a escrita ignorada',
    "XIP_QMI: the flash's command 0x20 in direct mode is not emulated: it answers 0xFF, the flash is as it was": 'XIP_QMI: o comando 0x20 da flash em modo direto não é emulado: responde 0xFF, a flash fica como estava', // (#11271)
    'BusFault at 0x08000102: bus error: read of 0x30000000: no memory or device there': 'BusFault em 0x08000102: erro de barramento: leitura de 0x30000000: não há aí memória nem dispositivo',
    'lockup: a fault where a HardFault cannot be taken (BKPT #0 with no debugger)': 'bloqueio (lockup): uma falha onde não se pode entrar num HardFault (BKPT #0 sem depurador)',
    'PC 0x000200: a divide by zero: math error trap (PC 0x200)': 'PC 0x000200: uma divisão por zero: trap de erro aritmético (PC 0x200)',
    // (#11038: a page register at 0, a PIC24's and a dsPIC33's; a repeated trap or reset, with its count)
    "PC 0x000272: a write at 0x8200, above 0x7FFF, with DSWPAG 0: address error trap. Set DSWPAG to the variable's page first (1 for the RAM above 0x7FFF; in C, see the guide: Processor boards, C variables above 0x7FFF)": 'PC 0x000272: uma escrita em 0x8200, acima de 0x7FFF, com DSWPAG 0: trap de erro de endereço. Põe primeiro em DSWPAG a página da variável (1 para a RAM acima de 0x7FFF; em C, vê o guia: Processor boards, C variables above 0x7FFF)',
    "PC 0x000200: a read at 0x9000, above 0x7FFF, with DSRPAG 0: address error trap. Set DSRPAG to the variable's page first (1 for the RAM above 0x7FFF)": 'PC 0x000200: uma leitura em 0x9000, acima de 0x7FFF, com DSRPAG 0: trap de erro de endereço. Põe primeiro em DSRPAG a página da variável (1 para a RAM acima de 0x7FFF)',
    'PC 0x000200: a divide by zero: math error trap (10 times so far)': 'PC 0x000200: uma divisão por zero: trap de erro aritmético (10 vezes até agora)',
    'PC 0x0002AE: BREAK with no debugger attached: the device resets (1000 times so far)': 'PC 0x0002AE: BREAK sem depurador ligado: o dispositivo faz reset (1000 vezes até agora)',
    'the watchdog timed out (1.03 ms): the device resets (100 times so far)': 'o watchdog esgotou o seu tempo (1.03 ms): o dispositivo faz reset (100 vezes até agora)',
    // (a dsPIC33's core, #5506)
    'an X prefetch at 0x9000, in the Y data space: it reads 0': 'uma leitura antecipada (prefetch) de X em 0x9000, no espaço de dados Y: lê-se 0',
    'a Y prefetch at 0x1000, outside the Y data space: it reads 0 (PC 0x200)': 'uma leitura antecipada (prefetch) de Y em 0x1000, fora do espaço de dados Y: lê-se 0 (PC 0x200)',
    'PC 0x000200: accumulator A overflowed into its guard bits: math error trap': 'PC 0x000200: o acumulador A transbordou para os seus bits de guarda: trap de erro aritmético',
    'PC 0x000200: accumulator B overflowed its 40 bits: math error trap': 'PC 0x000200: o acumulador B transbordou os seus 40 bits: trap de erro aritmético',
    'PC 0x000200: SFTAC by -17, not -16 to 16: math error trap': 'PC 0x000200: SFTAC de -17, não de -16 a 16: trap de erro aritmético',
    'PC 0x000200: a DO loop in 4 others: general software error trap': 'PC 0x000200: um ciclo DO dentro de outros 4: trap de erro geral de software',
    "RB6 is the in-circuit debugger's in the configuration word: the program does not drive it": 'RB6 está reservado na palavra de configuração (o depurador no circuito (ICD)): o programa não o controla',
    "the A/D converter's clock is too fast: TAD 0.4 us (Fosc / 2), 1.6 us at least": 'o relógio do conversor A/D é rápido demais: TAD de 0.4 us (Fosc / 2), no mínimo 1.6 us',
    'an A/D conversion of RA0 4.5 us after its channel was selected: it needs 10 us at least to acquire it': 'uma conversão A/D de RA0 4.5 us depois de escolhido o seu canal: precisa de pelo menos 10 us para o adquirir',
    'CCP1 in the capture mode (CCP1M 0101) is not emulated: RC2 stays a port': 'o modo de captura do CCP1 (CCP1M 0101) não é emulado: RC2 continua um porto',
    'EEADR 0x85 is past the PIC16F628A\'s 128 bytes of EEPROM: it reads as 0 and is not written': 'EEADR 0x85 está para lá dos 128 bytes de EEPROM do PIC16F628A: lê-se 0 e não é escrita',
    'the configuration word\'s oscillator is EC, which needs an oscillator (Y1): the PICDEM 4 has none as it comes, and the real one would not run': 'o oscilador da palavra de configuração é EC, que precisa de um oscilador (Y1): a PICDEM 4 não o traz de origem, e a real não correria',
    'no configuration word (0x2007) in the .hex: the erased one is used (the RC oscillator, the watchdog on, RB4 kept for low-voltage programming)': 'nenhuma palavra de configuração (0x2007) no .hex: é usada a apagada (o oscilador RC, o watchdog ligado, RB4 reservado para a programação de baixa tensão)',
    'the MSSP as an I2C slave (SSPM 0110) is not emulated: RC3, RC4 and RC5 stay ports': 'o MSSP como um periférico I2C (SSPM 0110) não é emulado: RC3, RC4 e RC5 continuam portos',
    'the LCD is written with its power off (RD7 is not 1): the write is ignored': 'o LCD é escrito com a sua alimentação desligada (RD7 não está a 1): a escrita é ignorada',
    'an I2C bus collision (BCLIF): SDA at 0 at a start; is each line pulled up?': 'uma colisão no barramento I2C (BCLIF): SDA a 0 num start; cada linha tem a sua resistência de pull-up?',
    // (a PIC18F452's, #5506)
    'PC 0x000200: the 31-level stack is full: the device is reset (STVREN)': 'PC 0x000200: a pilha de 31 níveis está cheia: o dispositivo faz reset (STVREN)',
    "PC 0x008000: the program runs past the PIC18F452's program memory": 'PC 0x008000: o programa passa para lá do fim da memória de programa do PIC18F452',
    "RB5 is low-voltage programming (LVP)'s in the configuration: the program does not drive it": 'RB5 está reservado na configuração (programação de baixa tensão (LVP)): o programa não o controla',
    "CCP2CON's CCP2M 0011 is reserved: the module does nothing": 'CCP2M 0011 de CCP2CON é reservado: o módulo não faz nada',
    "4 byte(s) outside the PIC18F452's memories ignored": '4 byte(s) fora das memórias do PIC18F452 ignorado(s)',
    // (a dsPIC33EP512MU810's, #5506)
    "DMA3CON's CHEN, DMA channel 3: not emulated on the dsPIC33EP512MU810, its registers are memory": 'CHEN de DMA3CON, o canal 3 do DMA: não emulado no dsPIC33EP512MU810, os seus registos são memória',
    "ADC1's DMA (ADDMAEN): not emulated, its results go to the buffers": 'o DMA do ADC1 (ADDMAEN): não emulado, os seus resultados vão para os buffers',
    "Fosc 200 MHz, above the device's 140 MHz": 'Fosc a 200 MHz, acima dos 140 MHz do dispositivo',
    // (an ESP32-C3's, #9232)
    "the RTC's I2C is not modelled: its registers read 0 and ignore writes": 'não modelado: o I2C do RTC; os seus registos leem 0 e ignoram as escritas',
    "GPIO5: the IO MUX's function 2 is not modelled: it drives nothing": 'GPIO5: a função 2 do IO MUX não é modelada: não põe nada no pino',
    'store access fault: write to 0x00000000: no memory or device there, at 0x40380010': 'falha de acesso numa escrita: escrita em 0x00000000: não há aí memória nem dispositivo, em 0x40380010',
    'illegal instruction 0xC0001073 (no CSR 0xC00), at 0x40380010': 'instrução ilegal 0xC0001073 (não há o CSR 0xC00), em 0x40380010',
    'stopped: the exception handler at 0x00000000 raises an exception at its first instruction (instruction access fault: no memory there)':
      'parado: a rotina de exceção em 0x00000000 levanta uma exceção na sua primeira instrução (falha de acesso a uma instrução: não há memória aí)',
    'reset: the PC out of range, 0x0000': 'reset: o PC fora da gama, 0x0000',
    "a write to the program FRAM at 0xc400 while SYSCFG0's PFWP protects it, lost": 'uma escrita na FRAM de programa em 0xc400 com PFWP de SYSCFG0 a protegê-la, perdida',
  };
  for (const [en, pt] of Object.entries(LINES)) {
    assert.equal(t(`uno: ${en}`), `uno: ${pt}`);
    assert.equal(t(`WARNING: Simulate Bench: uno: ${en}`), `WARNING: Simular a Bancada: uno: ${pt}`);
  }
  // (another line with an "at" and a ':' is none of theirs)
  assert.equal(t('uno: the user\'s own at 3: text'), 'uno: the user\'s own at 3: text');
});
