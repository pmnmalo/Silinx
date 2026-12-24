// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// An assembly program's check (#6465): a processor's assembly source assembled as Compile Firmware assembles it, nothing
// written: an AVR's .asm by Silinx's AVR assembler (core/avr-asm.js, avrasm2's syntax), a PIC24's .s or .asm by
// silinx-pic24's (xc16-as's syntax); their errors and warnings by line. The editor's live check, Check Syntax and the MCP
// server's check_syntax of the file. An Arduino's .S is avr-gcc's (Compile Firmware's messages only). Isomorphic module.
import { avrAssemble } from './avr-asm.js';
import * as M328P from './avr-m328p.js';
import * as M2560 from './avr-m2560.js';
import * as M32U4 from './avr-m32u4.js';
import { assembleProgram } from '../packages/silinx-pic24/src/asm.js';

const ASSEMBLERS = {
  avr: { name: 'AVR assembly', run: (text, file, mcu) => avrAssemble(text, { file, names: { ATmega2560: M2560, ATmega32U4: M32U4 }[mcu] ?? M328P }) },
  pic24: { name: 'PIC24 assembly', run: (text, file) => assembleProgram(text, { file }) },
};

/** The assembly `path` is in, by its name and its processor (core/cpu-c.js cpuOfSources): 'avr' (an AVR's .asm),
 *  'pic24' (a PIC24's .s or .asm), or null (none Silinx assembles: an Arduino's .S, any other file). */
export const asmOf = (path, cpu) => (cpu === 'avr' && /\.asm$/i.test(String(path ?? '')) ? 'avr'
  : cpu === 'pic24' && /\.(s|asm)$/i.test(String(path ?? '')) ? 'pic24' : null);

/** The name of an assembly (asmOf's), as Check Syntax says it: "Analyzing AVR assembly file …". */
export const asmName = (kind) => ASSEMBLERS[kind].name;

/** The diagnostics of the assembly source `text` (the file `file`, of asmOf's kind `kind`, for the
 *  device `mcu`, core/cpu-c.js mcuOfSources': an AVR's names): [{ file, line, col, message,
 *  severity }], its errors first, each as the assembler says it (its column its line's first word's). */
export function checkAsm(text, file, kind, mcu = null) {
  const src = String(text ?? ''), lines = src.split(/\r?\n/), r = ASSEMBLERS[kind].run(src, file, mcu);
  // (its column the line's first word's: its mark under the statement, not its indentation)
  const col = (n) => 1 + Math.max(0, (lines[n - 1] ?? '').search(/\S/));
  const at = (severity) => (d) => ({ file, line: d.line, col: col(d.line), message: d.message, severity });
  return [...r.errors.map(at('error')), ...r.warnings.map(at('warning'))];
}
