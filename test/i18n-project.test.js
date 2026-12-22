// The project's messages in Portuguese (web/js/i18n-project.js): Move to Library's, translated, and in linear time on any
// line (CodeQL js/redos, #8338, #8339, #9482).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';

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

// `f` run, stopped after a minute (a pattern that backtracks exponentially fails the test, never hangs it): its time (ms)
function timeOf(f) {
  const t0 = performance.now();
  vm.runInNewContext('f()', { f }, { timeout: 60000 });
  return performance.now() - t0;
}

// #8338, #8339: '(.+?)' in each module's brackets and '(?:; .+)+' in the tail matched '); 0 (' or '; ' two ways, and a line of
// many of them backtracked exponentially (CodeQL alerts #269, #270). #9482: one '; .+' tail tried at each '); ' was still
// quadratic. Such a line, which no pattern takes, four times as long: about four times the time, 16 when quadratic (the
// least of five runs of each, in turn), so a slow machine changes nothing
test('#8338 #8339 #9482 the Move messages\' patterns in linear time on a line of many "); 0 (", "; " or "); b lists it in its Modules; 0 (" (CodeQL js/redos)', () => {
  const lines = {
    '); 0 (': (n) => `Move to Library: 0 (a); 0 (${'a); 0 ('.repeat(n)}`,
    '; ': (n) => `Move to Library: 0 ('); ${'a; '.repeat(n)}`,
    'lists it': (n) => `Move to Library: 0 (a${'); b lists it in its Modules; 0 (a'.repeat(n)}`,
  };
  for (const [name, line] of Object.entries(lines)) {
    const short = line(5000), long = line(20000);
    const ms = { short: Infinity, long: Infinity };
    for (let i = 0; i < 5; i++) {
      ms.short = Math.min(ms.short, timeOf(() => assert.equal(t(short), short, 'no translation')));
      ms.long = Math.min(ms.long, timeOf(() => assert.equal(t(long), long, 'no translation')));
    }
    assert.ok(ms.long < 8 * ms.short, `${name}: ${ms.short.toFixed(1)} ms, four times as long ${ms.long.toFixed(1)} ms`);
  }
});

test('Move to ▸: a file\'s name with brackets, a tail, no full stop (#9482)', () => {
  assert.equal(t('Move to fpga: g (src/g (1).vhd → fpga/g (1).vhd).'), 'Mover para fpga: g (src/g (1).vhd → fpga/g (1).vhd).');
  assert.equal(t('Move to the bench: g (fpga/g.sch → src/g.sch); fpga/g.vhd removed: the bench has no HDL.'),
    'Mover para a bancada: g (fpga/g.sch → src/g.sch); fpga/g.vhd removido: a bancada não tem HDL.');
  assert.equal(t('Move to fpga: g (src/g.vhd → fpga/g.vhd)'), 'Move to fpga: g (src/g.vhd → fpga/g.vhd)', 'no full stop: not the message');
});
