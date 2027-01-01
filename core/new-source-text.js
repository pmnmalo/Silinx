// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A new source's text, as New Source's Finish writes it (#4751): one implementation for the interface (web/js/new-source.js)
// and the MCP server's new_source (server/mcp-new-source.js), which built it each its own way. Isomorphic module.
import * as T from './templates.js';
import { cTemplate, cppTemplate } from './c-templates.js';
import { constraintsFormatOf } from '../packages/silinx-fpga/src/parts.js';

/** The kinds of source (the MCP's new_source's types). */
export const SOURCE_KINDS = ['module', 'package', 'test_bench', 'constraints', 'mem', 'c', 'cpp', 'ps', 'schematic', 'asm', 'fsm', 'petri', 'circuit', 'boolean', 'regmap', 'lab',
  'sketch', 'c_source', 'cpp_source', 'assembly', 'c_header', 'python'];
const CONSTRAINTS = { ucf: T.ucfTemplate, pcf: T.pcfTemplate, lpf: T.lpfTemplate, cst: T.cstTemplate, ccf: T.ccfTemplate, xdc: T.xdcTemplate, qsf: T.qsfTemplate, pdc: T.pdcTemplate };
// a drawing's or a C function's name from the file's
const ident = n => String(n).replace(/[^A-Za-z0-9_]/g, '_');

/**
 * The text of a new source of kind `kind` (SOURCE_KINDS) named `file` (no extension) in project `pj`. lang: 'vhdl' |
 * 'verilog'; a module's entity, arch (VHDL) and ports; a test bench's uut (core/uut-info.js uutInfo); a constraints file's
 * format (ucf, pcf, lpf, cst, ccf, xdc, qsf, pdc; the device's when not given); a circuit's template ({ id, params }: the Digital
 * Electronic Circuit Wizard's assembly; none, a half breadboard and its supply), a state diagram's (the FSM Wizard's;
 * none, an empty diagram); a microcontroller's sketch, C, C++, assembly, header or Python file, empty (`device`, its kind
 * of device, core/source-types.js: a PIC24's main.c XC16's starter, its assembly xc16-as's, #6093). Throws for an unknown kind.
 */
export async function sourceText(kind, { file, lang = 'vhdl', pj = {}, entity, arch, ports = [], uut, format, template, device = null } = {}) {
  const n = ident(file);
  switch (kind) {
    case 'module': return lang === 'vhdl' ? T.vhdlModule(entity, arch, ports, pj) : T.vlogModule(entity, ports, pj);
    case 'package': return T.vhdlPackage(file, pj);
    case 'test_bench': return lang === 'vhdl' ? T.vhdlTestbench(file, uut, pj) : T.vlogTestbench(file, uut, pj);
    // (the device's format: UCF, the iCE40's PCF, the ECP5's LPF, the Gowin's CST, the GateMate's CCF, the 7-series' XDC, the Intel families' QSF, the Lattice Nexus's PDC)
    case 'constraints': return (CONSTRAINTS[format || constraintsFormatOf(pj.device)] || T.ucfTemplate)(pj);
    case 'mem': return '// memory initialization file ($readmemh format)\n00\n01\n02\n03\n';
    case 'c': return cTemplate(n);
    case 'cpp': return cppTemplate(n);
    case 'ps': return (await import('./zynq-ps.js')).boardPsStarter(pj);   // (a Zynq board's PS's program, #4686)
    case 'schematic': return JSON.stringify((await import('./schdoc.js')).newDoc(n, lang), null, 1);
    case 'asm': return JSON.stringify((await import('./asm.js')).normalizeModel({ name: n, lang }), null, 2);   // empty (#2176)
    // (empty, #2176; the FSM Wizard's template, #4902: a counter, a sequence detector of bits or of a regular expression…)
    case 'fsm': return JSON.stringify(template ? (await import('./chart-wizard.js')).fsmFromSpec({ name: n, lang, ...(await import('./chart-templates.js')).fsmTemplate(template.id, template.params) })
      : (await import('./fsm.js')).normalizeFsm({ name: n, lang }), null, 2);
    case 'petri': return JSON.stringify((await import('./petri.js')).normalizePetri({ name: n, lang }), null, 2);   // empty (#2176)
    // (a half breadboard and its supply, #3897; the Digital Electronic Circuit Wizard's assembly, #4061)
    case 'circuit': return JSON.stringify(template ? (await import('./circuit-templates.js')).circuitTemplate(template.id, template.params, { name: n, lang })
      : (await import('./circuit.js')).newCircuit(n, lang), null, 2);
    case 'boolean': return JSON.stringify({ ...(await import('./logic.js')).newTable(n, ['a', 'b', 'c'], ['f']), lang }, null, 2);
    case 'regmap': return (await import('./regmap.js')).writeRegmap((await import('./regmap.js')).newRegmap(n, 'spi', lang));   // (#5288)
    case 'lab': return `${JSON.stringify((await import('./labs.js')).newLab(file, { top: pj.top, simTop: pj.simTop }), null, 2)}\n`;
    // a microcontroller's (#5873: core/source-types.js): its program's files, empty
    case 'sketch': return `// ${file}.ino: an Arduino sketch.\n\nvoid setup() {\n}\n\nvoid loop() {\n}\n`;
    case 'c_source': return device === 'pic24' ? pic24C(file, 'PIC24') : device === 'dspic33' ? pic24C(file, 'dsPIC33') : device === 'pic32' ? `/* ${file}.c: a C source of the PIC32's program (xc.h: the device's registers). */\n#include <xc.h>\n` : device === 'pic16' ? `/* ${file}.c: a C source of the PIC16's program (xc.h: the device's registers). */\n#include <xc.h>\n` : device === 'stm32' ? `/* ${file}.c: a C source of the program (Silinx's stm32.h: the part's registers). */\n#include "stm32.h"\n` : device === 'ra4m1' ? `/* ${file}.c: a C source of the program (Silinx's ra4m1.h: the part's registers). */\n#include "ra4m1.h"\n` : device === 'msp430' ? `/* ${file}.c: a C source of the program (TI's msp430.h: the device's registers). */\n#include <msp430.h>\n` : `// ${file}.c: a C source of the program.\n`;
    case 'cpp_source': return `// ${file}.cpp: a C++ source of the program.\n`;
    case 'assembly': return device === 'pic24' ? pic24Asm(file) : device === 'stm32' || device === 'ra4m1' ? stm32Asm(file) : device === 'msp430' ? msp430Asm(file) : device === 'pic32' ? pic32Asm(file) : `; ${file}.asm: an AVR assembly program (avra).\nloop:\n    rjmp loop\n`;
    case 'c_header': { const g = `${n.toUpperCase()}_H`; return `// ${file}.h: a C header of the program.\n#ifndef ${g}\n#define ${g}\n\n#endif\n`; }
    case 'python': return `# ${file}.py: a Python program (MicroPython or CircuitPython).\n`;
    default: throw new Error(`no source of kind '${kind}'`);
  }
}

// a PIC24's C (#6093) and a dsPIC33's (#11044): its main.c XC16's starter (its device's header, the JTAG port off: RA0, RA1, RA4 and RA5 the
// Explorer 16/32's LEDs D3, D4, D7, D8, #6027; the watchdog off; the LEDs on), another file a unit of the program
const pic24C = (file, chip) => (file === 'main'
  ? `// main.c: the ${chip}'s program (XC16).\n#include <xc.h>\n\n${chip === 'PIC24' ? '' : '#pragma config FNOSC = FRC    // the device\'s own oscillator, 7.37 MHz\n'}#pragma config JTAGEN = OFF   // the JTAG port off: RA0, RA1, RA4, RA5 free for the LEDs D3, D4, D7, D8\n#pragma config FWDTEN = OFF   // the watchdog off\n\nint main(void) {\n    ${chip === 'PIC24' ? 'ANSA = 0;    ' : 'ANSELA = 0;  '}              // port A digital\n    TRISA = 0xff00;            // RA0-RA7 outputs: the LEDs D3-D10\n    LATA = 0x00ff;\n    while (1) {\n    }\n}\n`
  : `// ${file}.c: a C source of the ${chip}'s program (XC16).\n#include <xc.h>\n`);
// a PIC24's assembly program in xc16-as's syntax (#6093, #5931): its device's names, its entry __reset, the stack, the
// watchdog off as main.c's (silinx-pic24's assembler builds it, #5932; xc16-as warns that its config directive is deprecated)
// an STM32's assembly (#6647): GNU as's unified Thumb syntax, a function its C calls (a startup of its own is startup.s)
const stm32Asm = file => `@ ${file}.s: an assembly source of the program (GNU as, Thumb). A function C calls: int add1(int x).
    .syntax unified
    .thumb
    .text
    .global add1
    .thumb_func
add1:
    adds r0, r0, #1
    bx lr
`;
const pic24Asm = file => `; ${file}.s: a PIC24 assembly program (xc16-as).\n    .include "p24FJ1024GB610.inc"\n    config __FWDT, FWDTEN_OFF   ; the watchdog off\n    .global __reset\n    .text\n__reset:\n    mov #__SP_init, w15     ; the stack\n    mov #__SPLIM_init, w0\n    mov w0, SPLIM\nloop:\n    bra loop\n`;
// a PIC32's assembly (#12186): GNU as's for MIPS, a function C calls (o32: its argument in $a0, its result in $v0)
const pic32Asm = file => `# ${file}.s: an assembly source of the program (GNU as, MIPS32). A function C calls: int add1(int x).
    .text
    .global add1
    .ent add1
add1:
    addiu $v0, $a0, 1
    jr $ra
    .end add1
`;
// an MSP430's assembly (#6648): msp430-elf-as's syntax, a function C calls (msp430-gcc's ABI: its argument and its result
// in R12)
const msp430Asm = file => `; ${file}.s: an assembly source of the program (msp430-elf-as). A function C calls: int add1(int x).
    .text
    .global add1
add1:
    inc.w   R12
    ret
`;
