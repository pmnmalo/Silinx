// The project's messages in Portuguese (web/js/i18n-project.js): Move to Library's, translated, and in linear time on any
// line (CodeQL js/redos, #8338, #8339).
import { test } from 'node:test';
import assert from 'node:assert/strict';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true });
const { t } = await import('../web/js/i18n.js');

test('Move to Library: a module, several, a device listing them, what was made, translated (core/library-moves.js)', () => {
  const cases = [
    ['Move to Library: dec (basys2/dec.sch → lib/dec.sch, basys2/dec.vhd → lib/dec.vhd); add (basys2/add.vhd → lib/add.vhd); basys2 lists them in its Modules.',
      'Mover para a Biblioteca: dec (basys2/dec.sch → lib/dec.sch, basys2/dec.vhd → lib/dec.vhd); add (basys2/add.vhd → lib/add.vhd); basys2 lista-os nos seus Módulos.'],
    ['Move to Library: dec (basys2/dec.sch → lib/dec.sch); add (basys2/add.vhd → lib/add.vhd); basys2 lists them in its Modules; dec.vhd generated from dec.sch.',
      'Mover para a Biblioteca: dec (basys2/dec.sch → lib/dec.sch); add (basys2/add.vhd → lib/add.vhd); basys2 lista-os nos seus Módulos; dec.vhd gerado a partir de dec.sch.'],
    ['Move to Library: dec (basys2/dec.sch → lib/dec.sch); basys2 lists it in its Modules.',
      'Mover para a Biblioteca: dec (basys2/dec.sch → lib/dec.sch); basys2 lista-o nos seus Módulos.'],
    ['Move to Library: dec (bench/dec.sch → lib/dec.sch); dec.vhd generated from dec.sch; uno lists it in its Modules.',
      'Mover para a Biblioteca: dec (bench/dec.sch → lib/dec.sch); dec.vhd gerado a partir de dec.sch; uno lista-o nos seus Módulos.'],
    ['Move to Library: dec (bench/dec.sch → lib/dec.sch).', 'Mover para a Biblioteca: dec (bench/dec.sch → lib/dec.sch).'],
  ];
  for (const [en, pt] of cases) assert.equal(t(en), pt);
});

// #8338, #8339: '(.+?)' in each module's brackets and '(?:; .+)+' in the tail matched '); 0 (' or '; ' two ways, and a line of
// many of them backtracked exponentially (CodeQL alerts #269, #270): such a line, which no pattern takes, now in milliseconds
test('#8338 #8339 Move to Library\'s patterns in linear time on a line of many "); 0 (" or "; " (CodeQL js/redos)', () => {
  for (const line of [`Move to Library: 0 (a); 0 (${'a); 0 ('.repeat(5000)}`, `Move to Library: 0 ('); ${'a; '.repeat(5000)}`]) {
    const t0 = performance.now();
    assert.equal(t(line), line, 'no translation');
    assert.ok(performance.now() - t0 < 1000, `${Math.round(performance.now() - t0)} ms`);
  }
});
