// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The files of one kind damaged at random and read, for test/damaged-input.test.js (#11260), in a process of its own:
//   node read-kind.mjs KIND CASES SEED
// Each case is one of the repository's files with one to four changes (words taken out, put in, moved, repeated, the file cut; in a
// drawing, values and items of its JSON), made by a generator of its seed alone, so that the seed repeats it. Prints
// { cases, refused, faults: [{ seed, file, said }] }: a fault is a reader's JavaScript error, thrown or told as a message.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = path.join(import.meta.dirname, '..', '..', '..');
const [kind, cases, seed0] = [process.argv[2], +process.argv[3], +process.argv[4]];
const INTERNAL = /internal error|Cannot (?:read|set|destructure|convert|mix)|is not a function|is not iterable|Maximum call stack|Invalid (?:array|string) length|BigInt|Reduce of empty/;

// (mulberry32: the same numbers of a seed everywhere)
const numbers = a => () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const WORDS = ['', '0', '-1', '99999999999999999999', '1e999', '2147483648', "'", '"', '(', ')', ';', '{', '}', '[', ']', '<=', ':=', '**', '\0', '\uFEFF', 'é', '--', '/*', '*/', '#', '`', '\\', 'end', 'begin', "1000000000'd1", 'constructor'];
const VALUES = [null, 0, -1, 1e308, 2 ** 31, 0.5, true, '', 'x', '\0', [], [null], {}, [[[]]], 'constructor', '__proto__', 'toString', 'a'.repeat(5000)];

function damaged(text, r, json) {
  const pick = l => l[Math.floor(r() * l.length)];
  if (json && r() < 0.85) {
    const doc = JSON.parse(text);
    for (let k = 1 + Math.floor(r() * 3); k--;) {
      let at = doc, key = null, of = null;
      for (let d = 1 + Math.floor(r() * 6); d-- && at && typeof at === 'object' && Object.keys(at).length;) { of = at; key = pick(Object.keys(at)); at = at[key]; }
      if (of === null) break;
      const w = r();
      if (w < 0.6) of[key] = structuredClone(pick(VALUES));
      else if (!Array.isArray(of)) delete of[key];
      else if (w < 0.8) of.splice(+key, 1);
      else of.push(structuredClone(of[key]));
    }
    return JSON.stringify(doc);
  }
  let words = text.match(/\w+|\s+|[^\w\s]/g) ?? [];
  for (let k = 1 + Math.floor(r() * 4); k--;) {
    const i = Math.floor(r() * words.length), w = r();
    if (w < 0.3) words.splice(i, 1 + Math.floor(r() * 3));
    else if (w < 0.55) words.splice(i, 0, ' ', pick(WORDS), ' ');
    else if (w < 0.7) words[i] = pick(WORDS);
    else if (w < 0.8) words = words.slice(0, i);
    else if (w < 0.9) words.splice(i, 0, ...words.slice(i, i + 40));
    else words[i] = pick(words);
  }
  return words.join('');
}

const said = (...lists) => lists.flatMap(l => (l ?? []).map(d => String(d?.message ?? d)));
const load = p => import(path.join('..', '..', '..', p).split(path.sep).join('/'));
// what each kind reads: its files, and their reader -> the messages said
const KINDS = {
  hdl: { files: /^(?:examples|test-designs)\/.*\.(?:vhdl?|v)$/, reader: async () => {
    const { compile, elaborate } = await load('core/compile.js'), { primitiveSources } = await load('core/unisim.js');
    return (file, text) => {
      const s = [{ path: file, lang: /\.vhdl?$/.test(file) ? 'vhdl' : 'verilog', text, role: 'design' }], lib = compile([...primitiveSources(s), ...s]);
      const top = [...text.matchAll(/^\s*(?:entity|module)\s+([A-Za-z]\w*)/gim)].at(-1)?.[1];
      return said(lib.errors, top ? elaborate(lib, top).diags : []);
    };
  } },
  constraints: { files: /^examples\/.*\.(?:ucf|xdc|pcf|lpf|cst|ccf|qsf)$/, reader: async () => {
    const { constraintsFileDiagnostics } = await load('core/constraints-diagnostics.js'), { resolveBoard } = await load('core/devices.js');
    const boards = { ucf: 'basys2', xdc: 'basys3', pcf: 'icebreaker', lpf: 'ulx3s', cst: 'tangnano9k', ccf: 'gatemate-evb', qsf: 'de10-lite' };
    const ports = [{ name: 'clk', dir: 'in', width: 1 }, { name: 'led', dir: 'out', width: 8, msb: 7, lsb: 0 }];
    return (file, text) => { const b = resolveBoard(boards[file.split('.').pop()]); return said(constraintsFileDiagnostics(file, text, { device: b.device, board: b.board, ports, top: 'top' })); };
  } },
  drawing: { files: /^(?:examples|test-designs)\/.*\.(?:sch|asm|fsm|bool|pn|regs|circ)\.json$/, reader: async () => {
    const { viewHdl } = await load('core/view-hdl.js'), { checkDrawing } = await load('server/mcp-check.js');
    await (await load('core/circuit-hdl-lazy.js')).loadCircuitHdl();
    return async (file, text) => {
      let doc;
      try { doc = JSON.parse(text); } catch { doc = undefined; }
      const c = doc === undefined ? null : await checkDrawing(file, doc);
      return said(c?.errors, c?.warnings, viewHdl(file, text)?.errors);
    };
  } },
  ise: { files: /^test\/fixtures\/.*\.(?:sch|xise)$/, reader: async () => {
    const { importIseSch } = await load('core/isesch.js'), { importXise } = await load('core/xise.js');
    return (file, text) => { if (file.endsWith('.sch')) importIseSch(text, { name: 'x' }); else importXise(text); return []; };
  } },
  c: { files: /^(?:examples|test-designs)\/(?:isqrt-sim|lock-fpga|fir|gcd|popcount|sort|stream_sum)\/.*\.(?:c|cpp)$/, reader: async () => {
    await (await load('core/c-hdl-lazy.js')).loadCHdl();
    const { viewHdl } = await load('core/view-hdl.js');
    return (file, text) => said(viewHdl(file, text, { lang: 'vhdl', clock: 20 })?.errors);
  } },
  firmware: { files: /^test\/fixtures\/.*\.(?:hex|kicad_sym)$/, reader: async () => {
    const { readIntelHex } = await load('core/avr-firmware.js'), { readKicadSymbols } = await load('core/kicad-sym.js');
    return (file, text) => { if (file.endsWith('.hex')) return said([readIntelHex(text).error].filter(Boolean)); readKicadSymbols(text); return []; };
  } },
};

const { files: of, reader } = KINDS[kind];
const files = execFileSync('git', ['ls-files', 'examples', 'test-designs', 'test/fixtures'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 }).split('\n').filter(f => of.test(f));
if (!files.length) throw new Error(`no file of the kind ${kind}`);
await load('core/mcu-chips.js');
const read = await reader(), faults = [];
let refused = 0;
for (let n = 0; n < cases; n++) {
  const seed = seed0 + n, r = numbers(seed), file = files[Math.floor(r() * files.length)];
  const text = damaged(fs.readFileSync(path.join(ROOT, file), 'utf8'), r, file.endsWith('.json'));
  process.stderr.write(`${seed} ${file}\n`);   // (the last one: the case a stop or an end of the memory was at)
  try {
    const wrong = (await read(file, text)).find(m => INTERNAL.test(m));
    if (wrong) faults.push({ seed, file, said: wrong.slice(0, 200) });
  } catch (e) {
    refused++;   // (thrown with a message of Silinx's: the reader's refusal)
    if (e.constructor !== Error && !/^(?:ElabError|SimError|SyntaxError|HttpError)$/.test(e.constructor.name) || INTERNAL.test(e.message)) faults.push({ seed, file, said: `${e.constructor.name}: ${e.message}`.slice(0, 200) });
  }
}
process.stdout.write(JSON.stringify({ cases, refused, faults }));
process.exit(0);
