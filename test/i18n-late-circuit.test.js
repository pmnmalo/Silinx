// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The circuit editor's dictionary loaded after start-up (#6596: the start-up's budget, #5093): web/js/i18n.js imports
// it only in lateDictionaries, and merges it where it was (#3897's place among the editors' dictionaries): its labels but
// those translated before its turn (the FSM's, the Petri net's, the System's win), its patterns behind those of the
// dictionaries after it and ahead of those before it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
const I = await import('../web/js/i18n.js');
const { CIRCUIT_PT, CIRCUIT_PT_PATTERNS } = await import('../web/js/i18n-circuit.js');
const { SYSTEM_PT_PATTERNS } = await import('../web/js/i18n-bench.js');
const { SYMBOL_PT_PATTERNS } = await import('../web/js/i18n-symbol.js');

test('#6596 the circuit editor\'s dictionary is no start-up import of i18n.js: loaded by lateDictionaries', () => {
  const src = fs.readFileSync(new URL('../web/js/i18n.js', import.meta.url), 'utf8');
  assert.equal(/^import .* from '\.\/i18n-circuit\.js';$/m.test(src), false);
  assert.match(src, /import\('\.\/i18n-circuit\.js'\)/);
});

test('#6596 merged where it was: its labels, its patterns after the Symbol Editor\'s and before the System editor\'s', async () => {
  await I.lateDictionaries;
  const PT = I.LOCALES.pt;
  assert.equal(I.t('Components'), 'Componentes');
  assert.equal(I.t('3 components · 1 link'), '3 componentes · 1 ligação');
  assert.equal(I.t('1 other part: Components again shows it'), '1 outra peça: Componentes de novo mostra-a');
  const at = (re) => PT.patterns.findIndex(([r]) => String(r) === String(re));
  const c0 = at(CIRCUIT_PT_PATTERNS[0][0]), cN = at(CIRCUIT_PT_PATTERNS.at(-1)[0]);
  assert.ok(c0 >= 0 && cN === c0 + CIRCUIT_PT_PATTERNS.length - 1, 'its patterns together, in their order');
  assert.ok(at(SYMBOL_PT_PATTERNS.at(-1)[0]) < c0, 'behind the Symbol Editor\'s (after it)');
  assert.ok(at(SYSTEM_PT_PATTERNS[0][0]) > cN, 'ahead of the System editor\'s (before it)');
  // (a label of its own translated as it says, unless an earlier dictionary had it)
  const own = Object.keys(CIRCUIT_PT).find((k) => PT.strings[k] === CIRCUIT_PT[k]);
  assert.ok(own, 'its own labels');
});

test('#10363 the boards\' texts, a module of their own: loaded with the circuit editor\'s dictionary, whole and together in it', async () => {
  const { CIRCUIT_BOARDS_PT } = await import('../web/js/i18n-circuit-boards.js');
  const src = (f) => fs.readFileSync(new URL(`../web/js/${f}`, import.meta.url), 'utf8');
  assert.equal(src('i18n.js').includes('i18n-circuit-boards.js'), false, 'no start-up import');
  assert.match(src('i18n-circuit.js'), /^import \{ CIRCUIT_BOARDS_PT \} from '\.\/i18n-circuit-boards\.js';$/m);
  const boards = Object.entries(CIRCUIT_BOARDS_PT), all = Object.entries(CIRCUIT_PT), at = all.findIndex(([k]) => k === boards[0][0]);
  assert.ok(boards.length > 50);
  assert.deepEqual(all.slice(at, at + boards.length), boards);
  await I.lateDictionaries;
  assert.equal(I.t('Boards'), 'Placas');
});

// #9278: "RV1 (Potentiometer) não liga a nada": the warning's lookup missed the titles translated by patterns of their own
test('#9278 every part\'s title in the "joins nothing" warning in Portuguese, the names that stay the same listed', async () => {
  await I.lateDictionaries;
  const { PARTS } = await import('../core/circuit-parts.js');
  const said = (title) => I.t(`U1 (${title}) joins nothing`);
  assert.equal(said('Resistor'), 'U1 (Resistência) não liga a nada');
  assert.equal(said('Capacitor'), 'U1 (Condensador) não liga a nada');
  assert.equal(said('Potentiometer'), 'U1 (Potenciómetro) não liga a nada');
  assert.equal(said('Quad 2-input NAND'), 'U1 (Quatro portas NAND de 2 entradas) não liga a nada');
  const parts = Object.values(PARTS);
  for (const d of parts) assert.match(said(d.title), /^U1 \(.+\) não liga a nada$/, d.title);
  // (a board's title is its maker's name for it; the others the same word in Portuguese)
  const same = parts.filter((d) => d.kind !== 'board' && said(d.title) === `U1 (${d.title}) não liga a nada`).map((d) => d.title);
  assert.deepEqual([...new Set(same)].sort(), ['LED', 'Servo (SG90, PWM)', 'Terminal']);
});
