// @silinx/xc16 (#5938): the configuration oracle's programs (build/oracle-config/), from Silinx's table (config.mjs):
// value<k> sets every setting of every word to its k-th value (by name; its values in turn, the aliases too), so the 16
// programs use every value of every setting; BSLIM a number. The new source's program (core/new-source-text.js's
// pragmas: two settings, the other words erased) as template. Built by XC16 v2.10 (build/oracle.sh) and by the package:
// the same .hex (build/oracle-config.json).
//   usage: node gen-config-programs.mjs
import fs from 'node:fs';
import path from 'node:path';
import { CONFIG } from './config.mjs';

const HERE = path.join(path.dirname(new URL(import.meta.url).pathname), 'oracle-config');
const most = Math.max(...Object.values(CONFIG).flatMap(([, , s]) => s.map(([, , , v]) => Object.keys(v).length)));
const program = (pragmas, what) => [`/* @silinx/xc16's configuration oracle (#5938, gen-config-programs.mjs): ${what} */`, '#include <xc.h>', '',
  ...pragmas.map((p) => `#pragma config ${p}`), '', 'int main(void) {', '  TRISA = 0;', '  LATA = 0xa5;', '  for (;;) { }', '}', ''].join('\n');
fs.rmSync(HERE, { recursive: true, force: true });
for (let k = 0; k < most; k++) {
  const pragmas = Object.entries(CONFIG).map(([word, [, , settings]]) => settings.map(([name, , w, values]) => {
    const names = Object.keys(values);
    return `${name} = ${names.length ? names[k % names.length] : (k * 0x1ff + 1) % (1 << w)}`;
  }).join(', '));
  fs.mkdirSync(path.join(HERE, `value${k}`), { recursive: true });
  fs.writeFileSync(path.join(HERE, `value${k}`, 'main.c'), program(pragmas, `every setting's value number ${k} (of each one's values in turn)`));
}
fs.mkdirSync(path.join(HERE, 'template'), { recursive: true });
fs.writeFileSync(path.join(HERE, 'template', 'main.c'), program(['JTAGEN = OFF', 'FWDTEN = OFF'], 'the new source\'s two settings'));
console.log(`${most} + 1 programs`);
