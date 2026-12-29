// @silinx/mips-gcc's oracle (#11103): every program of build/oracle/ built at each level by the package's WebAssembly tools and
// by the same GCC 16.2.0 and binutils 2.45 built for this machine (native.sh), its own driver running them, with the same
// flags: the same .hex, byte for byte, and the same messages. The native driver's commands (-###) are printed, the package's
// src/flags.js being their copy. Exit status 1 on a difference.
//
//   node packages/silinx-mips-gcc/build/oracle.mjs <dist> <native toolchain folder>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createMipsGcc } from '../src/index.js';
import { TARGET, CODE, linkArgs } from '../src/flags.js';
import { configOptions, withoutConfig } from '../src/config.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const [dist, tc] = process.argv.slice(2, 4).map((p) => p && path.resolve(p));
if (!dist || !tc) { console.error('usage: oracle.mjs <dist> <native toolchain>'); process.exit(2); }
const LEVELS = [['-O0'], ['-O1'], ['-Os'], ['-O2'], ['-O3'], ['-Os', '-g']], WARN = ['-Wall', '-Wextra'];
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mips-oracle-')), root = path.join(dist, 'sysroot');
const native = (tool, args, cwd) => spawnSync(path.join(tc, 'bin', `mipsel-elf-${tool}`), args, { cwd, encoding: 'utf8' });
const flags = [...TARGET, ...CODE, '-nostdinc', ...['pic32', 'picolibc', 'gcc'].flatMap((d) => ['-isystem', path.join(root, d, 'include')])];
// (a diagnostic line, without the tool's own path)
const messages = (log) => String(log).split('\n').filter((l) => /(^|: )(warning|error|note): /.test(l)).map((l) => l.replace(/^\S*mipsel-elf-\w+: /, '')).sort();

fs.writeFileSync(path.join(tmp, 'p.c'), 'int main(void) { return 0; }\n');
console.log(`== mipsel-elf-gcc -###:\n${native('gcc', ['-###', ...flags, '-Os', '-g', '-c', 'p.c'], tmp).stderr.split('\n').filter((l) => /^ /.test(l)).join('\n')}`);

const gcc = await createMipsGcc({ read: (p) => fs.readFileSync(path.join(dist, p)) });
let bad = 0;
for (const name of fs.readdirSync(path.join(HERE, 'oracle')).sort()) {
  const dir = path.join(HERE, 'oracle', name), files = Object.fromEntries(fs.readdirSync(dir).map((f) => [f, fs.readFileSync(path.join(dir, f), 'utf8')]));
  for (const level of LEVELS) {
    const t0 = performance.now(), r = await gcc.build({ files, debug: level.includes('-g'), optimize: level[0], extra: WARN }), ms = performance.now() - t0;
    const what = `${name} ${level.join(' ')}`, out = path.join(tmp, what.replace(/\W+/g, '_'));
    fs.mkdirSync(out);
    // natively: the same sources, their #pragma config lines blank as the package gives them to its cc1, in the same order
    for (const [f, t] of Object.entries(files)) fs.writeFileSync(path.join(out, f), withoutConfig(t));
    let said = '', ok = r.ok;
    const objs = Object.keys(files).filter((f) => /\.(c|S|s)$/.test(f)).sort().map((f) => {
      const n = native('gcc', [...flags, ...level, ...WARN, '-c', f, '-o', `${f}.o`], out);
      said += n.stderr; ok &&= n.status === 0;
      return `${f}.o`;
    });
    if (ok) {
      const l = native('ld', ['-EL', '-o', 'program.elf', ...linkArgs(objs, { root, config: configOptions(r.config) })], out);
      said += l.stderr; ok = l.status === 0 && native('objcopy', ['-O', 'ihex', 'program.elf', 'program.hex'], out).status === 0;
    }
    if (!ok) { bad++; console.log(`${what}: ${r.ok ? 'the native build failed' : 'the WebAssembly build failed'}\n${r.log}\n${said}`); continue; }
    const same = fs.readFileSync(path.join(out, 'program.hex'), 'utf8') === r.hex, warnings = JSON.stringify(messages(r.log)) === JSON.stringify(messages(said));
    if (!same || !warnings) bad++;
    console.log(`${what}: ${r.size} bytes, ${ms.toFixed(0)} ms in WebAssembly; native toolchain ${same ? 'the same .hex' : 'A DIFFERENT .hex'}${warnings ? '' : `, DIFFERENT MESSAGES\n  ${messages(r.log).join('\n  ')}\n  vs\n  ${messages(said).join('\n  ')}`}`);
  }
}
fs.rmSync(tmp, { recursive: true, force: true });
console.log(bad ? `${bad} difference(s)` : 'every program the same');
process.exit(bad ? 1 : 0);
