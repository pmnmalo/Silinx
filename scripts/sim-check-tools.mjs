// The other simulators (#11114), each run on a design in a folder of its own: { text: [lines], reports: [`<ps> <severity> <text>`], vcd, strip }
// or { refused: why }. Their programs are those of SILINX_SIMULATORS's bin/ (scripts/install-simulators.sh), or the PATH's.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const LIMIT = 300_000;
const program = name => (process.env.SILINX_SIMULATORS ? path.join(process.env.SILINX_SIMULATORS, 'bin', name) : name);
function run(cmd, args, cwd) {
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', maxBuffer: 1 << 29, timeout: LIMIT, killSignal: 'SIGKILL' });
  if (r.error?.code === 'ENOENT') throw new Error(`${cmd} is not installed`);
  return { ok: r.status === 0, late: r.error?.code === 'ETIMEDOUT', out: r.stdout ?? '', err: r.stderr ?? '' };
}
const lines = s => s.replace(/\n$/, '').split('\n').filter((l, k, a) => l || a.length > 1);
const refused = (step, r) => ({ refused: `${step}: ${r.late ? 'its time limit' : `${r.err}\n${r.out}`.split('\n').find(l => /error|sorry|unsupported/i.test(l)) ?? `${r.err}${r.out}`.split('\n')[0]}`.slice(0, 300) });

/** The sources written in dir: { files: those compiled, dirs: those with headers }. */
function write(dir, sources) {
  const files = [], dirs = new Set(['.']);
  for (const s of sources) {
    fs.mkdirSync(path.dirname(path.join(dir, s.path)), { recursive: true });
    fs.writeFileSync(path.join(dir, s.path), s.text);
    dirs.add(path.dirname(s.path));
    if (!s.header) files.push(s.path);
  }
  return { files, dirs: [...dirs] };
}
// (a source with no `timescale is in ns, and so are the times printed, as in Silinx: the standard leaves it to the tool, IEEE 1800-2017
// 3.14.2; in ps where a delay is not of whole ns; a source's own `timescale stays)
const scaleOf = sources => `\`timescale 1ns/${!sources.some(s => /`timescale/.test(s.text)) && sources.some(s => /#\s*\(?\s*\d*\.\d|\d\s*(?:ps|fs)\b/.test(s.text)) ? '1ps' : '1ns'}\n`;
const scale = sources => ({ path: 'sim_check_ts.v', text: scaleOf(sources) });
/** The module over a Verilog bench: its waves and its end, one ns after the last instant compared. */
const over = ({ sources, top, generics, until, vcd }) => ({ path: 'sim_check.v', text: `${scaleOf(sources)}module sim_check;
  ${top} ${generics ? `#(${Object.entries(generics).map(([k, v]) => `.${k}(${+v})`).join(', ')}) ` : ''}t();
${vcd ? '  initial begin $dumpfile("out.vcd"); $dumpvars(0, t); end\n' : ''}${Number.isFinite(until) ? `  initial begin #${Math.ceil(until / 1000) + 1} $finish; end\n` : ''}endmodule
` });
const verilogText = (out, top) => lines(out).map(l => l.replaceAll('sim_check.t', top)).filter(l => !/^VCD (info|warning): |^ +using existing file |\$finish called|Verilog \$finish|^- /.test(l));
const waves = (dir, job) => (job.vcd && fs.existsSync(path.join(dir, 'out.vcd')) ? fs.readFileSync(path.join(dir, 'out.vcd'), 'latin1') : null);

function icarus(dir, job) {
  const { files, dirs } = write(dir, [scale(job.sources), ...job.sources, over(job)]);
  const c = run(program('iverilog'), ['-g2012', ...dirs.map(d => `-I${d}`), '-s', 'sim_check', '-o', 'out.vvp', ...files], dir);
  if (!c.ok) return refused('iverilog', c);
  const r = run(program('vvp'), ['-n', 'out.vvp', ...(job.vcd ? [] : ['-none'])], dir);
  return r.late ? refused('vvp', r) : { text: verilogText(r.out, job.top), vcd: waves(dir, job), strip: 'sim_check.t.' };
}

/** job.main: the design alone, called from C++ (cppMain); else its bench as it is. */
function verilator(dir, job) {
  const { files, dirs } = write(dir, [scale(job.sources), ...job.sources, ...(job.main ? [] : [over(job)])]);
  if (job.main) fs.writeFileSync(path.join(dir, 'main.cpp'), job.main);
  const c = run(program('verilator'), ['--cc', '--exe', '--threads', '1', '--x-initial', '0', '-Wno-fatal', '-Wno-lint', '-Wno-style', ...dirs.map(d => `-I${d}`), '--prefix', 'Vtop', '--Mdir', 'obj',
    ...(job.main ? ['--no-timing', '--no-assert', '--top-module', job.top, ...Object.entries(job.generics ?? {}).map(([k, v]) => `-G${k}=${+v}`), 'main.cpp'] : ['--main', '--timing', '--top-module', 'sim_check']), ...files], dir);
  if (!c.ok) return refused('verilator', c);
  const m = run('make', ['-C', 'obj', '-f', 'Vtop.mk', '-j', '2', 'Vtop'], dir);
  if (!m.ok) return refused('its C++', m);
  const r = run(path.join(dir, 'obj/Vtop'), [], dir);
  // (random values under constraints: solved by a program of their own, which the check does not have)
  if (/SAT solver/.test(r.out + r.err)) return { refused: 'verilator: no solver for randomize()' };
  return r.late ? refused('its run', r) : { text: verilogText(r.out, job.top).filter(l => !/^\[\d+\] %\w+: .*Assertion failed|^%(Error|Warning)[:-]|^Aborting\.\.\./.test(l)), vcd: null, strip: '' };
}

const LIBRARY = /metavalue|there is an 'U'|null (argument|vector)|NUMERIC_STD[.:]|NUMERIC_STD.*(null|truncated)/i;   // (its library's own warnings)
const PS = { fs: 1e-3, ps: 1, ns: 1e3, us: 1e6, ms: 1e9, s: 1e12 };
/** job.std: '93' or '08', the first tried; the other, then the relaxed rules, when GHDL refuses the sources by it. */
function ghdl(dir, job) {
  const { files } = write(dir, job.sources), synopsys = job.sources.some(s => /std_logic_(unsigned|signed|arith)/i.test(s.text)) ? ['-fsynopsys'] : [];
  const order = job.std === '08' ? [['--std=08'], ['--std=93c'], ['--std=08', '-frelaxed']] : [['--std=93c'], ['--std=08'], ['--std=93c', '-frelaxed']];
  let first = null;
  for (const std of order) {
    const flags = [...std, ...synopsys], g = program('ghdl');
    for (const f of fs.readdirSync(dir)) if (/\.(o|cf)$|^bench\.exe$/.test(f)) fs.rmSync(path.join(dir, f));
    let c = run(g, ['-a', ...flags, ...files], dir);
    // (the files' order when it serves: a component's default binding needs its entity analysed first; else the order GHDL finds)
    if (c.ok) c = run(g, ['-e', ...flags, '-o', 'bench.exe', job.top], dir);
    else { c = run(g, ['-i', ...flags, ...files], dir); if (c.ok) c = run(g, ['-m', ...flags, '-o', 'bench.exe', job.top], dir); }
    if (!c.ok) { first ??= refused('ghdl', c); continue; }
    const r = run(path.join(dir, 'bench.exe'), [...Object.entries(job.generics ?? {}).map(([k, v]) => `-g${k}=${v}`), ...(Number.isFinite(job.until) ? [`--stop-time=${Math.round(job.until / 1000)}ns`] : []), ...(job.vcd ? ['--vcd=out.vcd'] : [])], dir);
    if (r.late) return refused('its run', r);
    const all = lines(`${r.out}\n${r.err}`), stopped = all.find(l => /bound check failure|:error:|overflow/.test(l));
    return {
      text: lines(r.out).filter(l => !/:@[\d.]+\w+:\(/.test(l) && !/simulation (stopped|finished)|bench\.exe:\w+: |^ {2}(instance|from): /.test(l)),
      reports: all.filter(l => !LIBRARY.test(l)).map(l => /^.*?:\d+:\d+:@([\d.]+)(fs|ps|ns|us|ms|s):\((?:report|assertion) (\w+)\): (.*)$/.exec(l)).filter(Boolean).map(m => `${Math.round(+m[1] * PS[m[2]])} ${m[3]} ${m[4]}`),
      vcd: waves(dir, job), strip: '', ...(stopped && { stopped }),
    };
  }
  return first;
}

/** Each: the language it reads, whether it has the values x and z, its version's line, its run. */
export const TOOLS = {
  icarus: { lang: 'verilog', states: 4, version: () => run(program('iverilog'), ['-V'], '.').out.split('\n')[0], run: icarus },
  verilator: { lang: 'verilog', states: 2, version: () => run(program('verilator'), ['--version'], '.').out.trim(), run: verilator },
  ghdl: { lang: 'vhdl', states: 4, version: () => run(program('ghdl'), ['--version'], '.').out.split('\n')[0], run: ghdl },
};
