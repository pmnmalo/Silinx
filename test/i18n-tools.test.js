// Why a tool is not there, in Portuguese (#9542, web/js/i18n-tools.js): every reason server/ gives (its literals read, so
// that a new one without a translation fails), the detection's own answers on a computer with no tool, and the lines
// that carry a reason, exactly. A tool's name, a path and a setting's name stay as they are.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import './ui/core-hooks.js';
import { templatesOf } from './js-literals.js';
import { iseStatus } from '../server/toolchain.js';
import { vivadoStatus } from '../server/vivado.js';
import { quartusStatus } from '../server/quartus.js';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
const { t, lateDictionaries } = await import('../web/js/i18n.js');
await lateDictionaries;

const SERVER = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'server');
const ENGLISH = /\b(?:the|its|not|of|is|to|by|or|found|installed|install|needs|looked|under|with|without|here|this|run|put|set|used|available|neither|command not)\b/i;
// (what stays as it is: a setting's or a file's name, a path, a command to type)
const KEPT = /PUT \/api\/toolchain|arduino-cli core install arduino:avr|npm install \S+|make install|docker image inspect|\S*[/.]\S*/g;
const translated = (l) => { const pt = t(l); assert.notEqual(pt, l, `no Portuguese: ${l}`); assert.doesNotMatch(pt.replace(KEPT, ''), ENGLISH, `${l}\n${pt}`); return pt; };

// a literal that says a tool is missing, wherever it is; and each reason given with `available: false`
const MISSING = /\bnot found\b|\bnot installed\b|\bneither \w+ nor \w+ found\b|\bno \S+ installed here\b|\bneeds [^:\n]+? on (?:the local server|this computer)\b|\bnot available \(/;
const UNAVAILABLE = /available: false,[^\n]*?\breason: (?=(['`]))([^\n]*)/g;
// not a tool's: a project's, a file's, a job's or a request's; a run's own answer, its line made of it; the command line's
const NOT_TOOLS = [/^(?:project|file|job) '\$\{\}' not found$/, /^bitstream not found: /, /^not found$/, /^\$\{\} not found$/, /not found: run (?:the step|Place & Route)/, /^\$dcp not found/,
  /404 Not Found/, /^method not found: /, /silinx\.json not found/, /^\$\{\} not found: run/,
  /^no[- ]top(?: module)?$/, /^no-ncd$/, /^error$/, /^$/, /out of memory/, /^\$\{\}; \$\{\}$/];   // (a view's state codes; a run's; two reasons joined, below)
// what fills a literal's ${…}, by what it interpolates; else one of SAMPLES
const FILL = [[/configured path/, ''], [/exit code/, 'exit code 1'], [/c\.cmd/, 'openFPGALoader'], [/GLOBS\.join/, '/opt/x/*/bin, ~/x/*/bin'], [/macOS|darwin|^mac$/, ''], [/GCC/, 'arm-none-eabi-gcc'], [/AVR_CORE/, 'arduino:avr'], [/reason/, 'ssh not found'], [/mode/, 'local'], [/code/, '1'], [/version/, '2.10'], [/image/, 'a/b:1']];
const SAMPLES = ['x', '/opt/x', ''];
const text = (parts, exprs, s) => parts.map((p, k) => p + (k < exprs.length ? (FILL.find(([re]) => re.test(exprs[k]))?.[1] ?? s) : '')).join('');

/** The reasons of a source: [{ said (with ${} where it interpolates), texts (it with sample values) }]. */
function reasonsOf(src) {
  const { strings, templates } = templatesOf(src), out = new Map();
  const add = (parts, exprs = []) => {
    const at = parts.join('${}');
    if (at.includes('\n')) {   // (a script: what its lines echo)
      for (const m of at.matchAll(/^\s*echo "ERROR: ([^"]+)"/gm)) if (MISSING.test(m[1])) out.set(m[1], [m[1]]);
    } else out.set(at, SAMPLES.map((s) => text(parts, exprs, s).replace('  ', ' ')));
  };
  for (const s of strings) if (MISSING.test(s)) add([s]);
  for (const x of templates) if (MISSING.test(x.parts.join('${}'))) add(x.parts, x.exprs);
  for (const [, quote, rest] of src.matchAll(UNAVAILABLE)) {
    const x = templatesOf(rest);
    if (quote === "'") add([x.strings[0]]);
    else { const y = x.templates.find((z) => rest.startsWith(`\`${z.parts[0]}`) && z.parts[0]) ?? x.templates.at(-1); add(y.parts, y.exprs); }   // (one inside a ${…} is listed before it)
  }
  return [...out].filter(([said]) => !NOT_TOOLS.some((re) => re.test(said))).map(([said, texts]) => ({ said, texts: texts.map((x) => x.replace(/^(?:ERROR|WARNING|NOTE): /, '')) }));
}
/** Those of `src` with no Portuguese. */
const untranslated = (src) => reasonsOf(src).filter(({ texts }) => !texts.some((x) => t(x) !== x && !ENGLISH.test(t(x).replace(KEPT, '')))).map((x) => x.said);

// (the MCP server's and the command line's own texts, in English: never the interface's)
const SOURCES = fs.readdirSync(SERVER).filter((f) => f.endsWith('.js') && !/^(?:mcp|classroom|grade|cli)/.test(f));

test('#9542 every reason of a missing tool in server/ has its Portuguese', () => {
  const none = [], seen = new Set();
  for (const f of SOURCES) {
    const src = fs.readFileSync(path.join(SERVER, f), 'utf8');
    if (reasonsOf(src).length) seen.add(f);
    for (const said of untranslated(src)) none.push(`${f}: ${said}`);
  }
  assert.deepEqual(none, [], 'add each to web/js/i18n-tools.js (or, no tool\'s, to NOT_TOOLS here)');
  // (the scan sees the issue's own files and the others that detect a tool)
  for (const f of ['avr-compile.js', 'zynq-ps-run.js', 'toolchain.js', 'pic24-program.js', 'vivado.js', 'quartus.js', 'xc16-compile.js', 'zynq-ps-compile.js', 'image-remote.js', 'msp430-program.js', 'programmer.js']) assert.ok(seen.has(f), f);
});

test('#9542 a new reason without its Portuguese fails the check', () => {
  assert.deepEqual(untranslated("x = { available: false, reason: 'frobnicator is missing' };"), ['frobnicator is missing']);
  assert.deepEqual(untranslated("throw new Error(`frobnicator not found (install it: ${x})`);"), ['frobnicator not found (install it: ${})']);
  assert.deepEqual(untranslated("x = `\n  echo \"ERROR: frobnicator not found. Install it.\" >&2\n`;"), ['frobnicator not found. Install it.']);
  assert.deepEqual(untranslated("// frobnicator not found\nx = { available: true, reason: 'frobnicator found' };\nthrow bad(`project '${name}' not found`);"), []);
});

test('#9542 the toolchains\' answers on a computer with no tool, and with each, in every mode', () => {
  const none = { ise: {}, vivado: null, quartus: null, helpers: {} }, all = { bash: '/bin/bash', docker: '/bin/docker', ssh: '/bin/ssh', tar: '/bin/tar' };
  for (const [status, cfg] of [[iseStatus, (mode, x) => ({ mode, docker: { image: x.image ?? '' }, ssh: { host: x.host ?? '', user: 'dev', image: x.image } })],
    [vivadoStatus, (mode, x) => ({ vivado: { mode, image: x.image }, docker: {}, ssh: { host: x.host } })], [quartusStatus, (mode, x) => ({ quartus: { mode, image: x.image }, docker: {}, ssh: { host: x.host } })]]) {
    for (const mode of ['local', 'docker', 'ssh', 'odd']) for (const x of [{}, { image: 'a/b:1', host: 'lab' }]) {
      for (const det of [none, { ...none, helpers: { ssh: '/bin/ssh' } }, { ...none, helpers: all }, { ...none, helpers: all, dockerImage: { present: false } },
        { ise: { onPath: true }, vivado: { found: true, path: '/v/vivado' }, quartus: { found: true, path: '/q/bin' }, helpers: all },
        { ise: { settings: '/i/settings64.sh' }, vivado: { found: true, settings: '/v/settings64.sh' }, quartus: { found: true, path: '/q/bin' }, helpers: all }]) translated(status(cfg(mode, x), det).reason);
    }
  }
});

test('#9542 the issue\'s reasons and the lines that carry one, exactly', () => {
  const said = [
    ['Xilinx ISE 14.7 not found (looked for xst/ngdbuild on PATH and settings64.sh under /opt/Xilinx/14.7/ISE_DS, $XILINX). Xilinx ISE does not run natively on macOS; use the docker or ssh mode.',
      'Xilinx ISE 14.7 não encontrado (procurados xst/ngdbuild no PATH e settings64.sh em /opt/Xilinx/14.7/ISE_DS, $XILINX). O Xilinx ISE não corre em macOS; use o modo docker ou ssh.'],
    ['Intel Quartus Prime not available (local mode): Intel Quartus Prime not found (looked for quartus_sh on PATH and under /opt/q/bin).',
      'Intel Quartus Prime não disponível (modo local): Intel Quartus Prime não encontrado (procurado quartus_sh no PATH e em /opt/q/bin).'],
    ['Build needs arduino-cli on the local server: arduino-cli not found (install it and its Arduino AVR core: arduino-cli core install arduino:avr)',
      'o Construir precisa do arduino-cli no servidor local: arduino-cli não encontrado (instale-o e ao seu core Arduino AVR: arduino-cli core install arduino:avr)'],
    ["nuc: its programming needs OpenOCD on the local server: OpenOCD not found (install it: on the PATH or in config.json's paths.openocd; Silinx does not install it); or program it from the browser, over WebUSB",
      'nuc: a sua programação precisa do OpenOCD no servidor local: OpenOCD não encontrado (instale-o: no PATH ou em paths.openocd do config.json; o Silinx não o instala); ou programe-a a partir do navegador, por WebUSB'],
    ["its firmware needs XC16 on the local server or the ISE machine: not used (config.json's xc16.mode is docker); docker not found on this computer",
      'o seu firmware precisa do XC16 no servidor local ou na máquina do ISE: não usado (xc16.mode do config.json é docker); docker não encontrado neste computador'],
    ['AMD Vivado not available (docker mode): no Vivado docker image configured (vivado.image). Configure it in Toolchain Settings (vivado in ~/.silinx/config.json, PUT /api/toolchain), or run /p/build/run.sh on a machine with Vivado.',
      'AMD Vivado não disponível (modo docker): nenhuma imagem docker do Vivado configurada (vivado.image). Configure-o nas Definições da Toolchain (vivado em ~/.silinx/config.json, PUT /api/toolchain) ou execute /p/build/run.sh numa máquina com o Vivado.'],
    ['Xilinx ISE not available (local mode): Xilinx ISE 14.7 not found (looked for xst on PATH and settings64.sh under /opt/x). Configure it in Toolchain Settings.',
      'Xilinx ISE não disponível (modo local): Xilinx ISE 14.7 não encontrado (procurados xst no PATH e settings64.sh em /opt/x). Configure-o nas Definições da Toolchain.'],
    ['Identify nuc: its sign needs OpenOCD on the local server: ssh not found', 'Identificar nuc: o seu sinal precisa do OpenOCD no servidor local: ssh não encontrado'],
    ['nuc: the local server has no OpenOCD (ssh not found): program it from this browser?', 'nuc: o servidor local não tem o OpenOCD (ssh não encontrado): programá-la a partir deste navegador?'],
    ["Program: pic: the local server cannot program it: config.json's paths.ipecmd (/x/ipe) is not MPLAB IPE's ipecmd", 'Program: pic: o servidor local não a pode programar: paths.ipecmd do config.json (/x/ipe) não é o ipecmd do MPLAB IPE'],
    ["Toolchain settings saved (docker: 'docker' command not found).", "Definições da Toolchain guardadas (docker: comando 'docker' não encontrado)."],
  ];
  assert.deepEqual(said.map(([en]) => t(en)), said.map(([, pt]) => pt));
  // a tool's own message, as it wrote it
  assert.equal(t("this computer's Docker did not answer (docker image inspect: spawn EACCES)"), 'o Docker deste computador não respondeu (docker image inspect: spawn EACCES)');
});
