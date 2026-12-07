// #5491: Silinx's driver for XC16's tools built for WebAssembly (or the native ones, --native): a C program's .c files
// compiled (cc1, which preprocesses too), assembled (as), linked with Silinx's crt0 and linker script (ld) and made a
// .hex (bin2hex), as xc16-gcc chains them (its cc1, as and ld options, but -omf=elf: this cc1 refuses it). Each step's time printed.
//   usage: node silinx-xc16.mjs [--native] -O<level> -o <out folder> <file.c>... [-- extra cc1 options]
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
const W = process.env.XC16_WASM_DIR || join(process.env.HOME, 'xc16-wasm');
const args = process.argv.slice(2);
const native = args.includes('--native');
const opt = args.find((a) => /^-O/.test(a)) ?? '-O1';
const out = args[args.indexOf('-o') + 1];
const dashes = args.indexOf('--');
const extra = dashes >= 0 ? args.slice(dashes + 1) : [];
const files = (dashes >= 0 ? args.slice(0, dashes) : args).filter((a) => a.endsWith('.c'));
const root = join(W, native ? 'native' : 'wasm', 'install/bin');
const rt = join(W, 'runtime');
const tool = (name) => (native ? [join(root, 'bin', `elf-${name}`)] : [process.execPath, join(root, 'bin', `elf-${name}.js`)]);
mkdirSync(out, { recursive: true });
const times = {};
function run(step, name, argv) {
  const [cmd, ...pre] = tool(name);
  const t = process.hrtime.bigint();
  const r = spawnSync(cmd, [...pre, ...argv], { encoding: 'utf8' });
  times[step] = (times[step] ?? 0) + Number(process.hrtime.bigint() - t) / 1e6;
  const err = (r.stderr ?? '').split('\n').filter((l) => l && !/unsupported syscall/.test(l)).join('\n');
  if (err) console.error(err);
  if (r.status !== 0) { console.error(`${step} failed (${r.status})`); process.exit(1); }
}
const objs = [];
for (const f of files) {
  const b = join(out, basename(f, '.c'));
  run('compile', 'cc1', ['-quiet', '-mcpu=24FJ1024GB610', `-mresource=${root}/c30_device.info`, opt, '-I', rt, '-isystem', join(rt, 'include'), '-I', dirname(f), ...extra, f, '-o', `${b}.s`]);
  run('assemble', 'as', ['--relax', '-p24FJ1024GB610', `-mdfp=${root}/..`, `${b}.s`, '-o', `${b}.o`]);
  objs.push(`${b}.o`);
}
run('assemble', 'as', ['-p24FJ1024GB610', `-mdfp=${root}/..`, join(rt, 'silinx-crt0.s'), '-o', join(out, 'silinx-crt0.o')]);
run('link', 'ld', ['-p24FJ1024GB610', `-mdfp=${root}/..`, '--heap=512', '-L', out, '-T', join(rt, 'silinx-p24FJ1024GB610.gld'), '-Map', join(out, 'prog.map'), '-o', join(out, 'prog.elf'), join(out, 'silinx-crt0.o'), ...objs]);
run('hex', 'bin2hex', [join(out, 'prog.elf'), '-a', `-mdfp=${root}/..`]);
console.log(Object.entries(times).map(([k, v]) => `${k} ${v.toFixed(0)} ms`).join(', '));
