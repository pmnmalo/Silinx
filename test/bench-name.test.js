// The bench's name (#6466): a board with its breadboard, parts and shields (#6313's roadmap: a processor board's
// shield, a System's bench) is a Bench, Bancada in Portuguese, never an Assembly / Montagem, which would clash with
// assembly language (the AVR's, the PIC24's, the ARM's sources). Scans the interface's labels and lines (web/js), the
// console's and the MCP's texts (core/, server/) and the Portuguese dictionary: "assembly" only for the language,
// "montagem" nowhere.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { literalsOf } from './js-literals.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
const { lateDictionaries, LOCALES, treeName } = await import('../web/js/i18n.js');
await lateDictionaries;
const PT = LOCALES.pt;

// "assembly" said of the language: a source type's label or id, its processor's, its files (.asm, .s), the assembler,
// a program, files, a routine, source or code in it (Try it's, #6577, #6599), C with it, "em assembly" in Portuguese
const LANGUAGE = /^(Assembly|assembly|Código Assembly)$|\b(AVR|PIC24|PIC32|MSP430|ARM|C|sketch|programa em|ficheiros de|conditional|in)\b[^.;]*assembl|\bem assembly\b|assembl\w*\s+(program|file|routine|source|code|AVR|PIC24|PIC32|MSP430|ARM)|\.(asm|s)\b|assembler|\bassembl(e|es|ed|a)\b/i;
// (the word, not WebAssembly nor a module's path: core/project-assembly.js, core/circuit-assemblies.js)
const ASSEMBLY = /(?<![\w/-])assembl(y|ies)\b(?!\.js)/i;
const isLanguage = s => !ASSEMBLY.test(s) || LANGUAGE.test(s);

// the string literals and the templates' static parts of every source of a folder
function literals(dir) {
  return fs.readdirSync(path.join(ROOT, dir)).filter(f => f.endsWith('.js')).flatMap((f) => {
    const { strings, templates } = literalsOf(fs.readFileSync(path.join(ROOT, dir, f), 'utf8'));
    return [...strings, ...templates.map(t => t.join('…'))].map(text => ({ file: `${dir}/${f}`, text }));
  });
}

test('#6466 the rule: the language\'s texts pass, the bench\'s of before fail', () => {
  for (const s of ['Assembly', 'Código Assembly', 'AVR Assembly (GNU)', 'Assembly PIC24', 'PIC32 Assembly', '; blink.asm: an AVR assembly program (avra).',
    'uno: its program hello.asm for Arduino Uno, by Silinx\'s AVR assembler.', 'no C or assembly in its folder pic/', '(#pragma config JTAGEN = OFF; in assembly config __FICD, JTAGEN_OFF)',
    'não do programa ($3; em assembly $4)', '$1: o dispositivo não tem sketch (um .ino) nem programa em assembly (um .asm)', 'WebAssembly', '/core/project-assembly.js',
    'Try it an assembly routine', 'a processor\'s assembly routine tried', 'its assembly source', 'the assembly code of the routine']) assert.ok(isLanguage(s), s);
  for (const s of ['Create Assembly', 'View/Edit Assembly', 'pk: an assembly for its Raspberry Pi Pico, shield/shield.circ.json',
    'xk: the Explorer 16/32 has its own buttons and display, and no assembly', 'pk has an assembly already: shield/shield.circ.json',
    'its assemblies (a circuit holding boards)', 'a typical assembly: breadboards', 'the processor\'s assembly: its shield',
    'Assembly do Raspberry Pi Pico', 'Criar Assembly', 'uma assembly típica: breadboards', 'os LEDs em cada assembly']) assert.ok(!isLanguage(s), s);
});

test('#6466 the interface\'s labels and lines (web/js), the console\'s and the MCP\'s (core/, server/): "assembly" only for the language, no "montagem"', () => {
  const all = ['web/js', 'core', 'server'].flatMap(literals);
  assert.ok(all.length > 10000, `${all.length} literals`);
  assert.deepEqual(all.filter(l => !isLanguage(l.text)).map(l => `${l.file}: ${l.text}`), []);
  assert.deepEqual(all.filter(l => /montagem/i.test(l.text)).map(l => `${l.file}: ${l.text}`), []);
  // (the language's own labels are there still)
  assert.ok(all.some(l => l.file === 'web/js/new-source.js' && l.text === 'Assembly'));
});

test('#6466 the Portuguese dictionary: no "Montagem"; an "Assembly" kept Assembly in Portuguese (the language\'s); the patterns too', () => {
  const pairs = [...Object.entries(PT.strings), ...PT.patterns.map(([re, to]) => [re.source, typeof to === 'string' ? to : String(to)])];
  assert.ok(pairs.length > 3000, `${pairs.length} entries`);
  assert.deepEqual(pairs.filter(([k, v]) => /montagem/i.test(k) || /montagem/i.test(v)), []);
  assert.deepEqual(pairs.filter(([k, v]) => !isLanguage(k.replace(/\\/g, '')) || !isLanguage(v)), []);
  for (const [k, v] of Object.entries(PT.strings)) if (/\bAssembly\b/.test(k)) assert.match(v, /\bAssembly\b/, k);
  // (the bench's labels: Bancada)
  assert.deepEqual(['Add Bench', 'Open Bench'].map(k => PT.strings[k]), ['Criar Bancada', 'Abrir a Bancada']);
  assert.equal(PT.strings['Create Assembly'], undefined);
  assert.equal(PT.strings['View/Edit Assembly'], undefined);
});

test('#6466 the Design pane\'s row: Bench, Bancada in Portuguese; no Assembly row', () => {
  assert.equal(treeName('Bench'), 'Bancada');
  assert.equal(treeName('Assembly'), 'Assembly');
  const src = fs.readFileSync(path.join(ROOT, 'web/js/design-bench.js'), 'utf8');
  assert.match(src, /treeName\('Bench'\)/);
  assert.doesNotMatch(src, /treeName\('Assembly'\)/);
  assert.match(fs.readFileSync(path.join(ROOT, 'web/js/bench-processes.js'), 'utf8'), /label: 'Add Bench'.*label: 'Open Bench'|label: 'Open Bench'[\s\S]*label: 'Add Bench'/);
});
