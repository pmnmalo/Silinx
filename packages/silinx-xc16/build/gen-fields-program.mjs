// @silinx/xc16 (#7815): the oracle's fields program (build/oracle-xc/fields/fields.c), every bit field of Silinx's header
// written (all ones) and read, by its register's struct, a multi-bit field's single bits too. Built by XC16 v2.10 on its own
// header (build/oracle.sh's oracle-xc/) and by the package on Silinx's: the same .hex says every name, position and width
// is XC16's. silinx-xc16-bits' test checks the file is this script's.
//   usage: node gen-fields-program.mjs <silinx repo> [--write]
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { deviceFields } from './fields.mjs';

/** The program's C source, from the fields' table. */
export function fieldsProgram(bits) {
  const lines = [];
  for (const [reg, fs] of Object.entries(bits)) {
    for (const [n, , w, singles] of fs) {
      lines.push(`  ${reg}bits.${n} = ${w > 1 ? (1 << w) - 1 : 1};`, `  sink += ${reg}bits.${n};`);
      for (let i = 0; w > 1 && singles !== false && i < w; i++) lines.push(`  ${reg}bits.${n}${i} = 1;`, `  sink += ${reg}bits.${n}${i};`);
    }
  }
  return ['/* @silinx/xc16\'s oracle (#7815): every bit field of the header, written and read (gen-fields-program.mjs) */',
    '#include <xc.h>', '', 'volatile unsigned int sink;', '', 'int main(void) {', ...lines, '  for (;;);', '}', ''].join('\n');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const repo = path.resolve(process.argv[2]);
  const c = fieldsProgram(await deviceFields(repo));
  if (process.argv.includes('--write')) writeFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), 'oracle-xc/fields/fields.c'), c);
  else process.stdout.write(c);
}
