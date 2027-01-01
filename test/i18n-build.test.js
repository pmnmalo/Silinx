// Build Plan's and Build All's lines in Portuguese (#9265, web/js/i18n-build.js): every line core/bench-plan.js's plan gives,
// each state, reason, build and programmer; Build All's own lines and each compiler's program and firmware lines; the uart-avr
// example's as its console shows them, exactly. No English word of theirs is left.
import { uf2Lines } from '../core/bench-program.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './ui/core-hooks.js';
import { chosenBuilds } from '../core/bench-build-all.js';
import { ownBuildLines, planLine, planLines, systemBuildPlan, buildRecord } from '../core/bench-plan.js';
import { MCU_BOARDS } from '../core/bench-doc.js';
import { systemPlan } from '../core/bench-build.js';
import { firmwareMemory, memoryLines } from '../core/mcu-memory.js';
import { buildPythonNode } from '../core/python-build.js';
import { pinClashes, uncalledLine } from '../core/device-units.js';
import { leftLine } from '../core/device-program-build.js';
import { nodeProgram } from '../core/xc16-compile.js';
import { tryPic24Function } from '../core/try-c-pic24.js';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
const { t, lateDictionaries } = await import('../web/js/i18n.js');
await lateDictionaries;

const ENGLISH = /\b(?:the|its|not|of|is|to|by|over|onto|built|build|building|compiled|assembled|programmed|yet|since|last|up|out|with|given|nothing|changed|removed|new|write|missing|made|outside|failed|left)\b/i;
const translated = (l) => { const pt = t(l); assert.notEqual(pt, l, l); assert.doesNotMatch(pt.replace(/\S*[/.]\S*/g, ''), ENGLISH, `${l}\n${pt}`); return pt; };

test('#10453 a firmware made outside Silinx, left as it is: its lines in Portuguese', () => {
  assert.equal(t(leftLine('uno', { hex: 'uno/build/a.hex', left: 'uno/my file.hex' })), 'uno: o seu firmware é agora uno/build/a.hex; uno/my file.hex, feito fora do Silinx, fica como está');
  assert.equal(t('uno: uno/a.hex, made outside Silinx, is left as it is'), 'uno: uno/a.hex, feito fora do Silinx, fica como está');
  assert.equal(t('  uno: given (its .elf uno/a.elf, made outside Silinx); its image uno/a.elf, programmed by avrdude (arduino-cli upload)'),
    '  uno: dado (o seu .elf uno/a.elf, feito fora do Silinx); a sua imagem uno/a.elf, programado pelo avrdude (arduino-cli upload)');
});

test('#9265 uart-avr: Build Plan and Build All in Portuguese, exactly', () => {
  const said = [
    ['Build plan (the FPGA devices first, then the microcontrollers):', 'Plano de construção (primeiro as FPGAs, depois os microcontroladores):'],
    ['  fpga: not built (no build/nodes/fpga/build/uart.bit yet); built by the Silinx toolchain to build/nodes/fpga/build/uart.bit, programmed over JTAG',
      '  fpga: não construído (ainda não há build/nodes/fpga/build/uart.bit); construído pelo toolchain do Silinx para build/nodes/fpga/build/uart.bit, programado por JTAG'],
    ['  uno: not built (no uno/build/hello.hex yet); assembled by Silinx\'s AVR assembler to uno/build/hello.hex, programmed by avrdude (arduino-cli upload)',
      '  uno: não construído (ainda não há uno/build/hello.hex); assemblado pelo assembler AVR do Silinx para uno/build/hello.hex, programado pelo avrdude (arduino-cli upload)'],
    ['fpga: building (not built).', 'fpga: a construir (não construído).'],
    ['fpga: its module uart on basys2 (250), its constraints fpga/uart.ucf, built in build/nodes/fpga/.', 'fpga: o seu módulo uart na basys2 (250), as suas restrições fpga/uart.ucf, construído em build/nodes/fpga/.'],
    ['fpga: built, build/nodes/fpga/build/uart.bit.', 'fpga: construído, build/nodes/fpga/build/uart.bit.'],
    ['uno: its program uno/hello.asm for arduino-uno, by Silinx\'s AVR assembler.', 'uno: o seu programa uno/hello.asm para arduino-uno, pelo assembler AVR do Silinx.'],
    ['uno: its firmware uno/build/hello.hex, 148 bytes of the flash.', 'uno: o seu firmware uno/build/hello.hex, 148 bytes da flash.'],
    ['Build: 2 device(s) built (fpga, uno), 0 failed, 0 left as they were.', 'Construção: 2 dispositivo(s) construído(s) (fpga, uno), 0 falhado(s), 0 deixado(s) como estava(m).'],
    ['Build: 0 device(s) built, 1 failed (uno), 1 left as they were (fpga).', 'Construção: 0 dispositivo(s) construído(s), 1 falhado(s) (uno), 1 deixado(s) como estava(m) (fpga).'],
  ];
  assert.deepEqual(said.map(([en]) => t(en)), said.map(([, pt]) => pt));
});

const FPGA = { id: 'fpga', kind: 'fpga', board: 'basys2', variant: '250', module: 'uart', pins: { clk: 'B8' } };
const mcu = (id, board, o = {}) => ({ id, kind: 'mcu', board, ...o });

test('#9265 the plan\'s every wording: each state, reason, toolchain and programmer', () => {
  const seen = new Set();
  const plan = (nodes, o) => { for (const l of planLines(systemBuildPlan({ nodes }, o))) seen.add(l); };
  const boards = [mcu('uno', 'arduino-uno'), mcu('pic', 'explorer-1632'), mcu('nuc', 'nucleo-f401re'), mcu('msp', 'msp-exp430g2et'), mcu('pico', 'pico'), mcu('mb', 'microbit-v2'),
    mcu('cp', 'pico', { runtime: 'circuitpython' })];
  const p16 = mcu('p16', 'picdem2plus');   // (its .hex given, or its C not built by Silinx, #5506)
  for (const [firmware, files] of [[null, ['p16/main.c']], ['p16/x.hex', []], ['p16/x.hex', ['p16/x.hex']]]) for (const board of ['picdem2plus', 'explorer-1632-dspic33', 'explorer-1632-pic32']) plan([{ ...p16, board, firmware }], { files });
  const src = ['uno/a.ino', 'pic/main.c', 'nuc/main.c', 'msp/main.c', 'pico/main.py', 'mb/main.py', 'cp/code.py', 'fpga/uart.vhd'];
  plan([FPGA, ...boards], { files: src });
  plan(boards, { files: src, sketch: 'arduino-cli' });
  for (const files of [['pc/main.c'], ['pc/main.py'], []]) plan([mcu('pc', 'pico', { lang: 'c' })], { files });   // (a Pico's C, #9231)
  plan([mcu('uno', 'arduino-uno'), mcu('pic', 'explorer-1632')], { files: ['uno/a.asm', 'pic/a.s'] });
  plan([FPGA, ...boards, mcu('x', 'nope')], { files: [] });   // (their folders empty: not buildable, each why)
  const hexes = boards.slice(0, 4).map((n) => ({ ...n, firmware: `${n.id}/x.hex` }));
  plan(hexes, { files: hexes.map((n) => n.firmware) });   // (given)
  plan(hexes, { files: [] });   // (their .hex missing)
  plan([{ ...FPGA, module: null }, { ...FPGA, id: 'b', board: null }, { ...FPGA, id: 'c', board: 'nope' }, { ...FPGA, id: 'd', pins: {} }], {});
  // out of date, each why; up to date
  const image = 'build/nodes/fpga/build/uart.bit', files = ['fpga/uart.vhd'], hashes = { 'fpga/uart.vhd': 'h' }, exists = [...files, image];
  const record = buildRecord(FPGA, files, hashes);
  plan([FPGA], { files, hashes, exists });
  plan([FPGA], { files, hashes, exists, records: { fpga: record } });
  plan([FPGA], { files, hashes: { 'fpga/uart.vhd': 'i' }, exists, records: { fpga: record } });
  plan([FPGA], { files: [...files, 'fpga/b.vhd'], hashes, exists, records: { fpga: record } });
  plan([FPGA], { files: [], hashes, exists, records: { fpga: record } });
  for (const [k, v] of Object.entries({ kind: 'k', board: 'nexys2', variant: '100', module: 'm', constraints: 'fpga/c.ucf', firmware: 'f', runtime: 'r', lang: 'l' })) {
    plan([FPGA], { files, hashes, exists, records: { fpga: { ...record, node: { ...record.node, [k]: v } } } });
  }
  const all = [...seen].join('\n');
  for (const s of ['up to date', 'out of date', 'not built', 'given', 'nothing to build', 'not buildable']) assert.match(all, new RegExp(`: ${s}\\b`), s);
  for (const s of ['built by the Silinx toolchain', 'avr-gcc', 'arduino-cli to', 'AVR assembler', 'XC16', 'silinx-pic24', 'arm-none-eabi-gcc', 'msp430-elf-gcc', 'JTAG', 'avrdude', 'PICkit', 'REPL', 'CIRCUITPY', 'MICROBIT', 'ST-Link', 'eZ-FET']) assert.ok(all.includes(s), s);
  for (const l of seen) translated(l);
  // a device's own Build refused, a reason within a reason's parentheses
  assert.equal(t(`uno: nothing to build: ${planLine(systemBuildPlan({ nodes: [mcu('uno', 'arduino-uno')] }).nodes[0]).slice(5)}`),
    'uno: nada para construir: não se pode construir (sem sketch na sua pasta uno/ (um .ino: escreva um, o seu programa, que chama <module>_init() e <module>_tick() dos seus desenhos)); programado pelo avrdude (arduino-cli upload)');
});

test('#9610 Build All\'s refusals in Portuguese: a device not on the bench, a processor with no program', () => {
  const { error } = chosenBuilds({ nodes: [{ id: 'fpga' }, { id: 'uno' }] }, 'lab', 'nope');
  assert.equal(error, "no device 'nope' to build on the bench of 'lab' (fpga, uno)");
  assert.equal(t(error), "nenhum dispositivo 'nope' para construir na bancada de 'lab' (fpga, uno)");
  assert.equal(t(`Process "Build (nope)" failed: ${error}`), `Processo "Construir (nope)" falhou: ${t(error)}`);
  assert.equal(t('uno: no program in its folder uno/'), 'uno: não tem nenhum programa na sua pasta uno/');
});

test('#9265 a build\'s own lines: each compiler\'s program, its firmware, its memory, its failure', () => {
  for (const l of [
    'uno: its sketch uno/a.ino (2 file(s) of uno/) for arduino-uno (arduino:avr:uno), by arduino-cli, in build/nodes/uno/firmware/.',
    'pic: its program pic/a.s for the PIC24FJ1024GB610 (Explorer 16/32), by silinx-pic24\'s assembler.',
    'nuc: its program (3 C and assembly file(s) of nuc/) for the STM32F401RE (Nucleo-F401RE), by arm-none-eabi-gcc 13.2, in build/nodes/nuc/firmware/.',
    'uno: its firmware set to uno/build/a.hex in bench.circ.json.', 'msp: its firmware msp/build/msp.hex, 3969 bytes of the FRAM.', 'nuc: its firmware nuc/build/nuc.hex, 900 byte(s) of flash.',
    'pic: its firmware pic/build/a.hex, 31 program word(s).', 'fpga: done.', 'ERROR: uno: uno: its sketch did not compile (1 error(s), 0 warning(s))', 'Process failed: the device(s) uno failed',
    'The bench has no FPGA or microcontroller to build.', 'the bench of \'Lab\' has no FPGA or microcontroller to build', 'a build of \'Lab\' is already running (job 3); wait for it or cancel it',
    ...memoryLines(firmwareMemory(mcu('uno', 'arduino-uno'), { flash: 40000, ram: 1900 })), ...memoryLines(firmwareMemory(mcu('pic', 'explorer-1632'), { flash: 31, assembly: true })),
  ]) translated(l);
  assert.equal(t('uno: a compiler\'s own words'), 'uno: a compiler\'s own words');
});

test('#9265 Build All\'s own lines, drawn in the interface\'s language, told from the toolchains\' output', () => {
  const own = ownBuildLines();
  const OURS = ['Build plan (the FPGA devices first, then the microcontrollers):', '  fpga: not built (no x.bit yet)', '  uno: up to date', 'fpga: building (not built).',
    'fpga: its module uart on basys2 (250), its constraints fpga/uart.ucf, built in build/nodes/fpga/.'];
  const TOOLS = ['Silinx implementation with the Silinx toolchain (no ISE): P top=uart device=xc3s250ecp132-4', 'Device: xc3s250ecp132-4: device description', '=== SILINX STEP synth ===',
    '  Number of IOs: 24 out of 92 26%', 'Bitstream: build/uart.bit (169287 bytes, every feature in the bit database)', 'WARNING: fpga/uart.vhd:3: a tool\'s', ''];
  const THEN = ['fpga: built, build/nodes/fpga/build/uart.bit.', 'ERROR: uno: no sketch in its folder', 'Memory of uno (ATmega328P, Arduino Uno):', '  Flash: 2 of 32256 bytes (0%)', '  RAM: 0 of 2048 bytes (0%)',
    'Build: 1 device(s) built (fpga), 1 failed (uno), 0 left as they were.'];
  const said = [...OURS, ...TOOLS, ...THEN];
  assert.deepEqual(said.filter(l => own(l)), [...OURS, ...THEN]);
});

test('#9463 a device\'s own Build: every line of its own in Portuguese, each kind of device', () => {
  for (const [en, pt] of [
    ['Started : "Build (uno)".', 'Iniciado : "Construir (uno)".'], ['Process "Build (uno)" completed successfully', 'Processo "Construir (uno)" concluído com sucesso'], ['Process "Build (uno)" failed', 'Processo "Construir (uno)" falhou'],
    ['uno: its sketch uno/a.ino (2 file(s) of uno/) for arduino-uno, by Silinx\'s avr-gcc 7.3.0 (Arduino\'s toolchain in WebAssembly, @silinx/avr-gcc 1.0.0).',
      'uno: o seu sketch uno/a.ino (2 ficheiro(s) de uno/) para arduino-uno, por avr-gcc do Silinx 7.3.0 (o toolchain do Arduino em WebAssembly, @silinx/avr-gcc 1.0.0).'],
    ['pic: its program (2 C and assembly file(s) of pic/) for the PIC24FJ1024GB610 (Explorer 16/32), by Silinx\'s XC16, -O1 (XC16\'s free licence: -O0 to -O2).',
      'pic: o seu programa (2 ficheiro(s) C e assembly de pic/) para o PIC24FJ1024GB610 (Explorer 16/32), por XC16 do Silinx, -O1 (a licença gratuita do XC16: -O0 a -O2).'],
    ['nuc: its program (3 C and assembly file(s) of nuc/) for the STM32F401RE (Nucleo-F401RE), by clang and lld in this browser.', 'nuc: o seu programa (3 ficheiro(s) C e assembly de nuc/) para o STM32F401RE (Nucleo-F401RE), por clang e lld neste navegador.'],
    ['nuc: its program (3 C and assembly file(s) of nuc/) for the STM32F401RE (Nucleo-F401RE), by arm-none-eabi-gcc 13.2 on this computer, in build/nodes/nuc/firmware/.',
      'nuc: o seu programa (3 ficheiro(s) C e assembly de nuc/) para o STM32F401RE (Nucleo-F401RE), por arm-none-eabi-gcc 13.2 neste computador, em build/nodes/nuc/firmware/.'],
    ['pico: its program (2 C and assembly file(s) of pico/) for the RP2040 (Raspberry Pi Pico), by clang and lld in this browser.', 'pico: o seu programa (2 ficheiro(s) C e assembly de pico/) para o RP2040 (Raspberry Pi Pico), por clang e lld neste navegador.'],
    ['pic32: its program (2 C file(s) of pic32/) for the PIC32MX360F512L (Explorer 16/32 (PIC32MX360F512L)), by Silinx\'s mipsel-elf-gcc 16.2.0 (GNU GCC in WebAssembly, @silinx/mips-gcc 0.1.0).',
      'pic32: o seu programa (2 ficheiro(s) C de pic32/) para o PIC32MX360F512L (Explorer 16/32 (PIC32MX360F512L)), pelo mipsel-elf-gcc 16.2.0 do Silinx (o GCC da GNU em WebAssembly, @silinx/mips-gcc 0.1.0).'],
    ['WARNING: pic32/set.h:1: #pragma config is read in a C file (.c), not in assembly, the only one that includes this header: this setting is not made', 'WARNING: pic32/set.h:1: #pragma config é lido num ficheiro C (.c), não em assembly, a única que inclui este cabeçalho: esta configuração não é feita'],
    ['WARNING: pic32/main.S:2: #pragma config is read in a C file (.c), not in assembly: this setting is not made', 'WARNING: pic32/main.S:2: #pragma config é lido num ficheiro C (.c), não em assembly: esta configuração não é feita'],
    ['pic32: its firmware pic32/build/blinky.hex, 3200 bytes of the flash.', 'pic32: o seu firmware pic32/build/blinky.hex, 3200 bytes da flash.'],
    ['pico: its firmware pico/build/pico.hex, 3652 byte(s) of flash.', 'pico: o seu firmware pico/build/pico.hex, 3652 byte(s) da flash.'],
    ['ERROR: uno: arduino-cli failed (exit code 1): no message', 'ERROR: uno: o arduino-cli falhou (código de saída 1): sem mensagem'], ['ERROR: pic: XC16 failed: ld: no memory', 'ERROR: pic: o XC16 falhou: ld: no memory'],
    ['uno: arduino-cli made no a.ino.hex', 'uno: o arduino-cli não fez a.ino.hex'], ['ERROR: msp: the build failed: ld: no memory', 'ERROR: msp: a construção falhou: ld: no memory'],
    ['uno: a module it lists is not made (1 error(s))', 'uno: um módulo da sua lista não foi feito (1 erro(s))'], ['uno: uno/a.asm has no instruction', 'uno: uno/a.asm não tem nenhuma instrução'],
  ]) assert.equal(t(en), pt);
});

test('#9463 a Python device\'s Build, a micro:bit\'s, a drawing\'s pins and Library modules: the lines their own code makes', async () => {
  const lines = [];
  const pico = mcu('pico', 'pico'), read = (o) => async (f) => o[f] ?? '';
  const build = async (node, files, check) => { const r = await buildPythonNode(node, Object.keys(files), read(files), check); lines.push(...r.lines, ...(r.error ? [r.error, `ERROR: ${node.id}: ${r.error}`] : [])); return r; };
  assert.equal((await build(pico, { 'pico/main.py': 'x = 1\n' }, async () => [])).ok, true);
  assert.equal((await build(pico, { 'pico/main.py': 'x = 1\n' }, async () => null)).warnings, 1);   // (no compiler here)
  assert.equal((await build(pico, {}, async () => [])).ok, false);
  const bad = await buildPythonNode(pico, ['pico/main.py'], async () => 'x = \n', async (text, file) => [{ severity: 'error', file, line: 1, col: 5, message: 'SyntaxError: invalid syntax' }]);
  assert.equal(bad.errors, 1);
  lines.push(bad.error);
  await build({ ...mcu('mb', 'microbit-v2'), modules: ['lib/a.fsm.json', 'none'] }, { 'mb/main.py': '', 'lib/a.fsm.json': '{}' }, async () => []);
  await build({ ...pico, id: 'cp', runtime: 'circuitpython', modules: ['lib/a.fsm.json'] }, { 'cp/code.py': '', 'lib/a.fsm.json': '{}' }, async () => []);
  const unit = (module, port) => ({ module, code: `// Outputs: ${port} D3 D4.` });
  const clashes = pinClashes('uno', [unit('lock', 'led'), unit('gate', 'y')]);
  assert.equal(clashes.length, 1);
  lines.push(...clashes.map((w) => `WARNING: ${w}`), uncalledLine({ module: 'lock', file: 'uno/lock.c' }, 'uno'));
  const own = ownBuildLines(['pico', 'mb', 'cp', 'uno']);
  for (const l of lines) { assert.ok(own(l) || /^Memory|^ {2}/.test(l), l); translated(l); }
  assert.ok(lines.length >= 12, `${lines.length} lines`);
});

test('#9463 a device\'s own Build, with no plan: its lines told from the compiler\'s by its name', () => {
  const said = ['uno: its program uno/hello.asm for arduino-uno, by Silinx\'s AVR assembler.', 'ERROR: uno/hello.asm:2: no instruction frob', 'main.c: In function \'main\':', 'lock (uno/lock.c): not built: uno\'s program calls neither lock_init() nor lock_tick()', 'ERROR: uno: x', 'ERROR: the device(s) uno failed'];
  const own = ownBuildLines(['uno']);
  assert.deepEqual(said.filter((l) => own(l)), [said[0], said[3], said[4], said[5]]);
  assert.equal(t(said[5].slice(7)), 'o(s) dispositivo(s) uno falhou(aram)');
  const none = ownBuildLines();
  assert.equal(none(said[0]), false);
});

test('#9493 why a process failed: Silinx\'s own words in Portuguese, a tool\'s as it wrote them', () => {
  for (const [en, pt] of [
    ['see log', 'ver o registo'],
    ['the device(s) uno, fpga not programmed', 'o(s) dispositivo(s) uno, fpga não programado(s)'], ['the device(s) fpga failed', 'o(s) dispositivo(s) fpga falhou(aram)'],
    ['Silinx toolchain failed in step \'par\': see the messages above.', 'a Toolchain Silinx falhou no passo \'par\': veja as mensagens acima.'],
    ['Silinx toolchain failed: see the messages above.', 'a Toolchain Silinx falhou: veja as mensagens acima.'], ['Silinx toolchain failed', 'a Toolchain Silinx falhou'],
    ['Silinx toolchain failed: ld: no memory', 'a Toolchain Silinx falhou: ld: no memory'],
    ['ISE flow failed in step \'map\' (exit code 1)', 'o fluxo do ISE falhou no passo \'map\' (código de saída 1)'], ['Vivado flow failed (exit code 1)', 'o fluxo do Vivado falhou (código de saída 1)'],
    ['Quartus flow failed in step \'synth\' (exit code 3)', 'o fluxo do Quartus falhou no passo \'synth\' (código de saída 3)'],
    ['its PS program did not compile (2 error(s), 1 warning(s))', 'o seu programa do PS não compilou (2 erro(s), 1 aviso(s))'],
    ['its PS program was not started (is the board connected and on, its boot jumper on JTAG?)', 'o seu programa do PS não arrancou (a placa está ligada ao computador e à corrente, com o jumper de arranque em JTAG?)'],
    ['the Silinx toolchain made no bitstream of the identifying design', 'a Toolchain Silinx não fez nenhum bitstream do projeto de identificação'],
    ['djtgcfg: device not found', 'djtgcfg: device not found'],
  ]) assert.equal(t(`Process failed: ${en}`), `O processo falhou: ${pt}`);
});

test('#9231 a Pico\'s .uf2: Program\'s lines and refusals in Portuguese, whole', () => {
  for (const l of uf2Lines('pico', 'pico/build/pico.uf2', 21)) assert.notEqual(t(l), l, l);
  assert.equal(t('pico: pico.uf2 downloaded.'), 'pico: pico.uf2 descarregado.');
  assert.equal(t('pico: out of date (pico/main.c changed since its last build): its .uf2 is its last build\'s'), `pico: desatualizado (${t('pico/main.c changed since its last build')}): o seu .uf2 é o da sua última construção`);
  assert.equal(t('pico: its firmware p.hex: no end-of-file record: the file is cut short'), 'pico: o seu firmware p.hex: sem registo de fim de ficheiro: o ficheiro está cortado');
  for (const e of ['its boot2\'s CRC-32 is wrong (0x00000001): the bootrom would not run it', 'no boot2 at the flash\'s start 0x10000000 and vector table at 0x10000100 (its linker script)',
    'a segment at 0x00000000–0x00000003, outside the RP2040\'s flash 0x10000000–0x101FFFFF (its linker script)', 'nothing to load']) assert.match(t(`pico: its firmware p.hex: ${e}`), /^pico: o seu firmware p\.hex: (o CRC|não tem|um segmento|nada)/);
});

test('#9909 a board programmed by its own USB, its plan\'s line in Portuguese, exactly', () => {
  for (const [way, pt] of [['into its SPI flash, over its USB', 'na sua flash SPI, por USB'], ['by its DFU bootloader, over its USB', 'pelo seu bootloader DFU, por USB']])
    assert.equal(t(`  fpga: up to date; built by the Silinx toolchain to build/nodes/fpga/build/top.bin, programmed ${way}`), `  fpga: atualizado; construído pelo toolchain do Silinx para build/nodes/fpga/build/top.bin, programado ${pt}`);
});

test('#5506 a PICDEM 2 Plus, not programmed by Silinx: said in Portuguese, exactly', () => {
  const end = "MPLAB IPE, a PICkit on the board's ICD connector", fim = 'o MPLAB IPE, um PICkit no conector ICD da placa';
  assert.equal(t(`Silinx does not program its board: use ${end}`), `o Silinx não programa a sua placa: use ${fim}`);
  assert.equal(t(`Silinx does not program its board: load pic16/a.hex with ${end}`), `o Silinx não programa a sua placa: carregue pic16/a.hex com ${fim}`);
});

test('#9910 the warning of a 5 V output on an input of less in Portuguese, on an FPGA\'s pin and on a microcontroller\'s, exactly', () => {
  const end = ': the real board may be damaged; use a level shifter or a divider', fim = ': a placa real pode ficar danificada; use um conversor de nível ou um divisor';
  for (const [en, pt] of [
    ["w: uno's D2, a 5 V output, drives fpga's x (pin T8), a 1.8 V input of the FPGA (LVCMOS18)", 'w: D2 de uno, uma saída de 5 V, conduz x de fpga (pino T8), uma entrada de 1.8 V da FPGA (LVCMOS18)'],
    ["w: uno's D2, a 5 V output, drives fpga's sw<0> (pin PIN_AB20), a 3.3 V input of the FPGA (3.3-V LVTTL)", 'w: D2 de uno, uma saída de 5 V, conduz sw<0> de fpga (pino PIN_AB20), uma entrada de 3.3 V da FPGA (3.3-V LVTTL)'],
    ["uart: uno's D1, a 5 V output, drives pico's GP1, a 3.3 V input of the Raspberry Pi Pico", 'uart: D1 de uno, uma saída de 5 V, conduz GP1 de pico, uma entrada de 3.3 V da Raspberry Pi Pico'],
  ]) assert.equal(t(en + end), pt + fim);
});

test('#9907 a processor with nothing to run: told a file its board takes, every board, exactly, in English and in Portuguese', () => {
  const PY = ['n: no program: a .py of the project (MicroPython)', 'n: sem programa: um .py do projeto (MicroPython)'];
  const PICO = ['n: no program: a .py of the project (MicroPython or CircuitPython)', 'n: sem programa: um .py do projeto (MicroPython ou CircuitPython)'];
  const ANY = ['n: no firmware: a .hex or an .elf of the project', 'n: sem firmware: um .hex ou um .elf do projeto'];
  const BUILT = ['n: no firmware: a .hex of the project (its Build\'s) or an .elf', 'n: sem firmware: um .hex do projeto (o do seu Construir) ou um .elf'];
  const SAID = { 'arduino-uno': ANY, 'arduino-nano': ANY, 'arduino-pro-mini': ANY, 'arduino-pro-mini-3v3': ANY, 'arduino-mega': ANY, 'arduino-leonardo': ANY, 'pro-micro': ANY, 'pro-micro-3v3': ANY, 'explorer-1632': ['n: no firmware: a .hex of the project (XC16\'s)', 'n: sem firmware: um .hex do projeto (do XC16)'],
    'explorer-1632-pic32': ['n: no firmware: a .hex of the project (its Build\'s or XC32\'s)', 'n: sem firmware: um .hex do projeto (o do seu Construir ou do XC32)'],
    'explorer-1632-dspic33': ['n: no firmware: a .hex of the project (XC16\'s)', 'n: sem firmware: um .hex do projeto (do XC16)'],
    picdem2plus: ['n: no firmware: a .hex of the project (its Build\'s or XC8\'s)', 'n: sem firmware: um .hex do projeto (o do seu Construir ou do XC8)'],
    picdem4: ['n: no firmware: a .hex of the project (its Build\'s or XC8\'s)', 'n: sem firmware: um .hex do projeto (o do seu Construir ou do XC8)'],
    pico: PICO, 'pico-w': PICO, pico2: PY, 'pico2-w': PY, 'esp32-devkitc': PY, 'esp32-devkit-v1': PY, 'esp32-c3-devkitm': PY, 'esp32-s3-devkitc': PY, 'xiao-esp32c3': PY, 'xiao-esp32s3': PY, 'esp32c3-supermini': PY, 'nano-esp32': PY, 'd1-mini': PY, 'nodemcu-v1': PY, 'microbit-v2': PY, 'nano-33-ble': PY,
    'nucleo-f401re': BUILT, 'nucleo-f446re': BUILT, bluepill: BUILT, blackpill: BUILT, 'uno-r4-minima': BUILT, 'uno-r4-wifi': BUILT, 'msp-exp430g2et': BUILT, 'msp-exp430fr2433': BUILT };
  for (const b of MCU_BOARDS) {
    const { errors } = systemPlan({ nodes: [{ id: 'n', kind: 'mcu', board: b.id, interfaces: [] }], links: [] });
    assert.deepEqual([errors, errors.map(t)], [[SAID[b.id]?.[0]], [SAID[b.id]?.[1]]], b.id);
    for (const [, ext] of errors[0].matchAll(/\.(py|hex|elf)\b/g)) assert.ok(b.firmwares.includes(ext), `${b.id} takes no .${ext}`);
  }
  // (a Pico whose language is C: its Build's)
  const { errors } = systemPlan({ nodes: [{ id: 'n', kind: 'mcu', board: 'pico', lang: 'c', interfaces: [] }], links: [] });
  assert.deepEqual([errors, errors.map(t)], [['n: no firmware: a .hex of the project (its Build\'s)'], ['n: sem firmware: um .hex do projeto (o do seu Construir)']]);
});

test('#11044 what XC16\'s Build and Try it a C function refuse, exactly, in Portuguese', async () => {
  assert.equal(t(nodeProgram({ id: 'pic', board: 'explorer-1632' }, []).error), 'pic: nenhum C nem assembly na sua pasta pic/ (um .c ou um .s: escreva um)');
  assert.equal(t(nodeProgram({ id: 'uno', board: 'arduino-uno' }, []).error), 'uno: o XC16 não tem dispositivo para a sua placa arduino-uno');
  const tried = async (o) => t((await tryPic24Function({ board: 'explorer-1632-dspic33', files: { 'main.c': 'int add(int a, int b) { return a + b; }\nint one(void) { return 1; }\n' }, file: 'main.c', fn: 'add', args: [1, 2],
    build: async () => ({ ok: false, log: 'main.c:1:3: error: x' }), ...o })).error);
  assert.equal(await tried({ board: 'arduino-uno' }), 'uma função em C do XC16 experimenta-se num dispositivo PIC24 ou dsPIC33 (não em arduino-uno)');
  assert.equal(await tried({ fn: 'sub' }), 'nenhuma função \'sub\' de parâmetros escalares em main.c (as suas funções: add, one)');
  assert.equal(await tried({ fn: 'sub', files: { 'main.c': '' } }), 'nenhuma função \'sub\' de parâmetros escalares em main.c (as suas funções: nenhuma)');
  assert.equal(await tried({ args: [1] }), 'add recebe 2 argumento(s) (int a, int b), não 1');
  assert.equal(await tried({ fn: 'one' }), 'one recebe 0 argumento(s) (nenhum), não 2');
  assert.equal(await tried({}), 'o seu programa não se constrói: main.c:1:3: error: x');
  // (what the linker and the run say: their words alone)
  assert.equal(t('add: not in its program (inlined or left out by the linker)'), 'add: não está no seu programa (expandida onde é chamada, ou deixada de fora pelo linker)');
  assert.equal(t('its program cannot be run: a.hex is not a .hex'), 'o seu programa não pode ser executado: a.hex is not a .hex');
  assert.equal(t('its program did not reach the function within 5000000 cycles'), 'o seu programa não chegou à função em 5000000 ciclos');
});
