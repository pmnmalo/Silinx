// @silinx/xc16 (#7816): picolibc, the C library, built for each device by the package's own cc1, as and ar (dist/tools/):
// its libc (ctype, string, stdlib, search, errno, tinystdio; libos's fallback: raise, signal, getpid…) and libm (math,
// common) from its source as it is, by the source lists of its CMakeLists.txt files, with Silinx's configuration and
// port (build/picolibc/: picolibc.h, the standard streams on UART1, sbrk on the linker's heap, _exit, setjmp and
// longjmp; free.c through a wrapper, its pragmas being gcc 4.6's). XC16's smart IO off (-msmart-io=0, as the driver's):
// its cc1 would rename printf and its kin, their definitions too. Writes libc.a and libm.a in each device's folder (targets.mjs), and
// picolibc's headers (with picolibc.h) in dist/sysroot/picolibc/include/. No meson: its options are picolibc.h's.
//   usage: node picolibc.mjs <dist folder> <picolibc's source folder>
import fs from 'node:fs';
import path from 'node:path';
import { createXc16 } from '../src/index.js';
import { TARGETS } from './targets.mjs';

const HERE = path.dirname(new URL(import.meta.url).pathname);
const [dist, pl] = process.argv.slice(2).map((p) => path.resolve(p));

// a folder's sources, its CMakeLists.txt's picolibc_sources() lists, the branches of Silinx's options
const OPTIONS = { ENABLE_MALLOC: true, __IO_FLOAT_EXACT: true, POSIX_CONSOLE: false };
export function sources(dir) {
  const stack = [true], list = [];
  for (const l of fs.readFileSync(path.join(pl, dir, 'CMakeLists.txt'), 'utf8').split('\n').map((x) => x.trim())) {
    let m;
    if ((m = /^if\((\w+)\)/.exec(l))) stack.push(stack.at(-1) && !!OPTIONS[m[1]]);
    else if (/^else\(\)/.test(l)) stack.push(!stack.pop() && stack.at(-1));
    else if (/^endif\(\)/.test(l)) stack.pop();
    else if (/^[\w.-]+\.c$/.test(l) && stack.at(-1)) list.push(`pl/${dir}/${l}`);
  }
  return list;
}
const PORT = (f) => `cfg/${f}`;
const LIBS = {
  'libc.a': [...['libc/ctype', 'libc/string', 'libc/stdlib', 'libc/search', 'libc/errno', 'libc/stdio', 'libos/fallback'].flatMap(sources)
    .filter((s) => !['pl/libc/stdlib/free.c', 'pl/libos/fallback/sbrk.c'].includes(s)),
    ...['stdlib-free.c', 'uart1.c', 'stdin.c', 'stdout.c', 'stderr.c', 'sbrk.c', 'exit.c', 'setjmp.s'].map(PORT)],
  'libm.a': ['libm/math', 'libm/common'].flatMap(sources),
};

// the work folder: picolibc's libc and libm, Silinx's port, the device's header
const work = {};
const walk = (d, rel) => {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name), r = `${rel}/${e.name}`;
    if (e.isDirectory()) walk(p, r); else if (/\.(h|c|t)$/.test(e.name)) work[r] = fs.readFileSync(p);
  }
};
for (const d of ['libc', 'libm', 'libos']) walk(path.join(pl, d), `pl/${d}`);
for (const f of fs.readdirSync(path.join(HERE, 'picolibc'))) work[PORT(f)] = fs.readFileSync(path.join(HERE, 'picolibc', f));

// the powers of ten (1eE, a float's: E from -45 to 38) the float nearest them is below, exactly (BigInt): a float m * 2^q,
// m of 24 bits (fewer for the subnormals, q from -149), rounded half to even
function belowPowersOfTen() {
  const bits = (n) => n.toString(2).length, below = [];
  for (let E = -45; E <= 38; E++) {
    const num = E >= 0 ? 10n ** BigInt(E) : 1n, den = E >= 0 ? 1n : 10n ** BigInt(-E);
    let t = bits(num) - bits(den);
    if (t >= 0 ? num < den << BigInt(t) : num << BigInt(-t) < den) t--;
    const q = Math.max(t - 23, -149);
    const N = num << BigInt(Math.max(-q, 0)), D = den << BigInt(Math.max(q, 0));
    let m = N / D;
    const r = N - m * D;
    if (2n * r > D || (2n * r === D && m % 2n === 1n)) m++;
    if (m * D < N) below.push(E);
  }
  return below;
}
const BELOW = belowPowersOfTen();

// Silinx's changes to picolibc's source, each replacing text found there once: %g's style (f or e) chosen by the value's
// exponent before it is rounded to the precision, as XC16's printf does (Pedro's choice, #7816; C's is the rounded
// one's): 0.0001f, 9.9999997e-05, prints 1e-04 (C's 0.0001), 999999.5f 1000000 (C's 1e+06). float's (and double's,
// 32 bits) only: long double's %Lg as C says. The exponent before rounding is that of the value's shortest digits
// (picolibc's Ryu), but where those are a power of ten's (1e-4): the float nearest it, below it or not (BELOW)
const PATCHES = [
  ['pl/libc/stdio/vfprintf_float.c', '    uint8_t       ndigs_exp;    /* number of digis in exponent */\n',
    '    uint8_t       ndigs_exp;    /* number of digis in exponent */\n    int           gexp = INT_MIN; /* Silinx: %g\'s exponent before rounding, XC16\'s */\n'],
  ['pl/libc/stdio/vfprintf_float.c', `                c += 'e' - 'g';
                ndigs = prec;
                if (ndigs < 1)
                    ndigs = 1;
            }

            if (ndigs > FLOAT_MAX_DIG)
                ndigs = FLOAT_MAX_DIG;

            ndigs = __float_d_engine(`, `                c += 'e' - 'g';
                ndigs = prec;
                if (ndigs < 1)
                    ndigs = 1;
                {
                    static const signed char below[] = { ${BELOW.join(', ')} };
                    struct dtoa unrounded;
                    int u = __float_d_engine(fval, &unrounded, FLOAT_MAX_DIG, false, 0);
                    gexp = unrounded.exp;
                    if (u == 1 && unrounded.digits[0] == '1')
                        for (unsigned i = 0; i < sizeof below; i++)
                            if (below[i] == gexp) { gexp--; break; }
                }
            }

            if (ndigs > FLOAT_MAX_DIG)
                ndigs = FLOAT_MAX_DIG;

            ndigs = __float_d_engine(`],
  ['pl/libc/stdio/vfprintf_float.c', '            if (-4 <= exp && exp < req_prec) {\n',
    '            int style = gexp == INT_MIN ? exp : gexp;\n            if (-4 <= style && style < req_prec) {\n'],
];
for (const [f, from, to] of PATCHES) {
  const text = work[f].toString();
  if (text.split(from).length !== 2) throw new Error(`${f}: the text to change is not there once (picolibc's version?)`);
  work[f] = Buffer.from(text.replace(from, () => to));
}

const files = ['xc16/bin/c30_device.info', ...['sysroot/include', 'sysroot/silinx/include'].flatMap((d) =>
  fs.readdirSync(path.join(dist, d)).map((f) => `${d}/${f}`))];
const xc16 = await createXc16({ read: (p) => fs.readFileSync(path.join(dist, p)), files });
const fail = (what, r) => { console.error(`${what}:\n${r.log}`); process.exit(1); };
for (const t of TARGETS) {
  fs.mkdirSync(path.join(dist, t.lib), { recursive: true });
  for (const [lib, srcs] of Object.entries(LIBS)) {
    const objects = {};
    for (const src of srcs) {
      const obj = `${src.replace(/^(pl|cfg)\//, '').replaceAll('/', '_').replace(/\.[cs]$/, '')}.o`;
      let s = src;
      if (src.endsWith('.c')) {
        s = 'x.s';
        const c = await xc16.run('cc1', ['-quiet', '-nostdinc', '-isystem', 'cfg', '-isystem', 'pl/libc/include', '-isystem', '/sysroot/silinx/include',
          '-isystem', '/sysroot/include', `-I${path.dirname(src).replace(/^cfg$/, 'pl/libc/stdlib')}`, '-Ipl/libc/locale', '-Ipl/libm/common', '-Ipl/libc/stdio',
          '-D_LIBC', '-include', 'cfg/picolibc.h', '-msmart-io=0', src, ...t.cc1, '-O2', '-o', s], work);
        if (c.code !== 0 || !c.work[s]) fail(src, c);
        work[s] = c.work[s];
      }
      const a = await xc16.run('as', [...t.as, '-o', obj, s], { [s]: work[s] });
      if (a.code !== 0 || !a.work[obj]) fail(`${src} (as)`, a);
      objects[obj] = a.work[obj];
    }
    const names = Object.keys(objects).sort();
    const ar = await xc16.run('ar', ['-mdfp=/xc16', 'rcs', lib, ...names], objects);
    if (ar.code !== 0 || !ar.work[lib]) fail(`${lib} (ar)`, ar);
    fs.writeFileSync(path.join(dist, t.lib, lib), ar.work[lib]);
    console.log(`${t.name}: ${lib}: ${names.length} objects, ${ar.work[lib].length} bytes`);
  }
}

// the headers: picolibc's libc/include/ as it is, and picolibc.h
const inc = path.join(dist, 'sysroot/picolibc/include');
fs.cpSync(path.join(pl, 'libc/include'), inc, { recursive: true, filter: (f) => !/(CMakeLists\.txt|meson\.build)$/.test(f) });
fs.copyFileSync(path.join(HERE, 'picolibc/picolibc.h'), path.join(inc, 'picolibc.h'));
