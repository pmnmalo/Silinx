// @silinx/msp430-gcc's oracle (#6648): every program of build/oracle/ built for each device, with and without -g, by the
// package's WebAssembly tools and by TI's native msp430-elf-gcc (the same 9.3.1.11, its Linux build) with the same flags and
// support files: the same .hex, byte for byte, and the same warnings (the tools' messages at their file and line). The
// native driver's commands (-###) are printed for each device, the package's src/flags.js being their copy. Exit status 1 on
// a difference.
//
//   node packages/silinx-msp430-gcc/build/oracle.mjs <dist> <native toolchain folder> <support files' include folder>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createMsp430Gcc, DEVICES } from '../src/index.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const [dist, tc, sup] = process.argv.slice(2, 5).map((p) => p && path.resolve(p));
if (!dist || !tc || !sup) { console.error('usage: oracle.mjs <dist> <native toolchain> <support files\' include folder>'); process.exit(2); }
const bin = (t) => path.join(tc, 'bin', `msp430-elf-${t}`);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'msp430-oracle-'));
// a diagnostic line of GCC's or the binutils' (its file and line, the kind), without the tool's own name
const messages = (log) => String(log).split('\n').filter((l) => /(^|: )(warning|error|note): /.test(l)).map((l) => l.replace(/^\S*msp430-elf-\w+: /, '')).sort();

for (const device of Object.keys(DEVICES)) {
  fs.writeFileSync(path.join(tmp, 'p.c'), 'int main(void) { return 0; }\n');
  const r = spawnSync(bin('gcc'), ['-###', `-mmcu=${device}`, '-I', sup, '-L', sup, '-Os', '-g', '-o', 'p.elf', 'p.c'], { cwd: tmp, encoding: 'utf8' });
  console.log(`== msp430-elf-gcc -### for ${device} (exit status ${r.status}):\n${String(r.stderr || r.error || '').split('\n').filter((l) => l.trim() && !/^(COLLECT_|Using built-in specs|Target:|Configured with:|Thread model:|gcc version)/.test(l)).join('\n')}`);
}

const gcc = await createMsp430Gcc({ read: (p) => fs.readFileSync(path.join(dist, p)) });
let bad = 0;
for (const name of fs.readdirSync(path.join(HERE, 'oracle')).sort()) {
  const dir = path.join(HERE, 'oracle', name);
  const files = Object.fromEntries(fs.readdirSync(dir).map((f) => [f, fs.readFileSync(path.join(dir, f), 'utf8')]));
  for (const device of Object.keys(DEVICES)) {
    for (const debug of [true, false]) {
      const t0 = performance.now();
      const r = await gcc.build({ files, device, debug });
      const ms = performance.now() - t0, what = `${name} ${device}${debug ? ' -g' : ''}`;
      // natively: the same sources in the same order, the driver's own link
      const out = path.join(tmp, `${name}-${device}-${debug}`);
      fs.mkdirSync(out, { recursive: true });
      for (const [f, t] of Object.entries(files)) fs.writeFileSync(path.join(out, f), t);
      const srcs = Object.keys(files).filter((f) => /\.(c|S|s)$/.test(f)).sort();
      const n = spawnSync(bin('gcc'), [`-mmcu=${device}`, '-I', sup, '-L', sup, '-Os', ...(debug ? ['-g'] : []), '-o', 'program.elf', ...srcs], { cwd: out, encoding: 'utf8' });
      if (!r.ok || n.status !== 0) {
        bad++;
        console.log(`${what}: ${r.ok ? '' : 'the WebAssembly build failed'}${!r.ok && n.status ? ', ' : ''}${n.status ? 'the native build failed' : ''}\n${r.log}\n${n.stderr}`);
        continue;
      }
      execFileSync(bin('objcopy'), ['-O', 'ihex', 'program.elf', 'program.hex'], { cwd: out });
      const same = fs.readFileSync(path.join(out, 'program.hex'), 'utf8') === r.hex;
      const warnings = JSON.stringify(messages(r.log)) === JSON.stringify(messages(n.stderr));
      if (!same || !warnings) bad++;
      console.log(`${what}: ${r.size} bytes, ${ms.toFixed(0)} ms in WebAssembly; native toolchain ${same ? 'the same .hex' : 'A DIFFERENT .hex'}${warnings ? '' : `, DIFFERENT WARNINGS\n  ${messages(r.log).join('\n  ')}\n  vs\n  ${messages(n.stderr).join('\n  ')}`}`);
    }
  }
}
fs.rmSync(tmp, { recursive: true, force: true });
console.log(bad ? `${bad} difference(s)` : 'every program the same');
process.exit(bad ? 1 : 0);
