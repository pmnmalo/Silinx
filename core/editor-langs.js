// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The text editor's languages (#6407): which language a project's text source is in, by its name and, for a processor's
// assembly, by its node's processor (core/cpu-c.js cpuOfSources: an AVR's, a PIC24's, a Zynq PS's), and each language's
// name (the editor's status line), its comments (Toggle Comment) and its indentation. The editor's view of them (their
// highlighting, web/js/editor-modes.js) is loaded with the first file of the language opened. Isomorphic module (browser +
// Node).

/** Each language: { name (the status line's), line and block (its comments, for Toggle Comment), indent (its spaces) }. */
export const EDITOR_LANGS = {
  vhdl: { name: 'VHDL', line: '--', block: null, indent: 2 },
  verilog: { name: 'Verilog', line: '//', block: ['/*', '*/'], indent: 2 },
  systemverilog: { name: 'SystemVerilog', line: '//', block: ['/*', '*/'], indent: 2 },
  ucf: { name: 'UCF', line: '#', block: null, indent: 2 },
  c: { name: 'C', line: '//', block: ['/*', '*/'], indent: 2 },
  cpp: { name: 'C++', line: '//', block: ['/*', '*/'], indent: 2 },
  arduino: { name: 'Arduino', line: '//', block: ['/*', '*/'], indent: 2 },
  // (avrasm2's syntax, Silinx's assembler: core/avr-asm.js; an Arduino's .S, avr-gcc's, its preprocessor's comments too)
  'asm-avr': { name: 'AVR Assembly', line: ';', block: null, indent: 2 },
  'asm-avr-gnu': { name: 'AVR Assembly (GNU)', line: ';', block: ['/*', '*/'], indent: 2 },
  // (xc16-as's and Silinx's PIC24 assembler's, packages/silinx-pic24/src/asm.js)
  'asm-pic24': { name: 'PIC24 Assembly', line: ';', block: null, indent: 2 },
  // (an MSP430 LaunchPad's, the GNU assembler's for the MSP430: msp430-elf-as, #6648)
  'asm-msp430': { name: 'MSP430 Assembly', line: ';', block: ['/*', '*/'], indent: 2 },
  // (a PIC32's, the GNU assembler's for MIPS, #12186)
  'asm-mips': { name: 'PIC32 Assembly', line: '#', block: ['/*', '*/'], indent: 2 },
  // (a Zynq PS's, the GNU assembler's for ARM)
  'asm-arm': { name: 'ARM Assembly', line: '@', block: ['/*', '*/'], indent: 2 },
  python: { name: 'Python', line: '#', block: null, indent: 4 },
  xdc: { name: 'XDC', line: '#', block: null, indent: 2 },
  sdc: { name: 'SDC', line: '#', block: null, indent: 2 },
  qsf: { name: 'QSF', line: '#', block: null, indent: 2 },
  pdc: { name: 'PDC', line: '#', block: null, indent: 2 },
  pcf: { name: 'PCF', line: '#', block: null, indent: 2 },
  lpf: { name: 'LPF', line: '#', block: null, indent: 2 },
  cst: { name: 'CST', line: '//', block: null, indent: 2 },
  ccf: { name: 'CCF', line: '#', block: null, indent: 2 },
  toml: { name: 'TOML', line: '#', block: null, indent: 2 },
  json: { name: 'JSON', line: null, block: null, indent: 2 },
  csv: { name: 'CSV', line: null, block: null, indent: 2 },
  makefile: { name: 'Makefile', line: '#', block: null, indent: 2 },
  text: { name: 'Text', line: null, block: null, indent: 2 },
};

// the languages by the file's end (its case too where it matters: a .S is preprocessed, a .s not)
const BY_END = [
  [/\.(vhd|vhdl)$/i, 'vhdl'], [/\.sv$/i, 'systemverilog'], [/\.(v|vh)$/i, 'verilog'], [/\.ucf$/i, 'ucf'],
  [/\.c$/i, 'c'], [/\.h$/i, 'c'], [/\.(cpp|cc|cxx|hpp|hh)$/i, 'cpp'], [/\.ino$/i, 'arduino'],
  [/\.asm$/i, 'asm-avr'], [/\.S$/, 'asm-avr-gnu'], [/\.s$/, 'asm-pic24'],
  [/\.py$/i, 'python'], [/\.xdc$/i, 'xdc'], [/\.sdc$/i, 'sdc'], [/\.qsf$/i, 'qsf'], [/\.pdc$/i, 'pdc'], [/\.pcf$/i, 'pcf'], [/\.lpf$/i, 'lpf'],
  [/\.cst$/i, 'cst'], [/\.ccf$/i, 'ccf'], [/\.toml$/i, 'toml'], [/\.json$/i, 'json'], [/\.csv$/i, 'csv'],
  [/(^|\/)(GNUmakefile|[Mm]akefile)$|\.mk$/, 'makefile'],
];

/**
 * The editor's language of the project file `path`: an EDITOR_LANGS key ('text' when none). `cpu` the processor the file
 * is for (core/cpu-c.js cpuOfSources: 'avr', 'pic24', 'ps', 'stm32', 'msp430', or null): a PIC24's assembly is xc16-as's (.s, .S,
 * .asm), a Zynq PS's and an STM32's ARM's (.s, .S), an MSP430's msp430-elf-as's (.s, .S), an AVR's .asm avrasm2's and its .S
 * avr-gcc's.
 */
export function editorLangOf(path, { cpu = null } = {}) {
  const p = String(path ?? '');
  const lang = BY_END.find(([re]) => re.test(p))?.[1] ?? 'text';
  if (!lang.startsWith('asm-')) return lang;
  if (cpu === 'pic24') return 'asm-pic24';
  if (cpu === 'msp430') return /\.asm$/i.test(p) ? 'text' : 'asm-msp430';   // (#6648)
  if (cpu === 'pic32') return /\.asm$/i.test(p) ? 'text' : 'asm-mips';   // (#12186)
  if (cpu === 'ps' || cpu === 'stm32' || cpu === 'ra4m1') return /\.asm$/i.test(p) ? 'text' : 'asm-arm';   // (an STM32's GNU as Thumb, #6647)
  if (cpu === 'avr') return /\.asm$/i.test(p) ? 'asm-avr' : /\.S$/.test(p) ? 'asm-avr-gnu' : 'text';   // (a .s: not compiled, #6094)
  return lang;
}

/** The status line's name of the language `lang` (an EDITOR_LANGS key; Text for another). */
export const editorLangName = (lang) => (Object.hasOwn(EDITOR_LANGS, lang) ? EDITOR_LANGS[lang] : EDITOR_LANGS.text).name;
