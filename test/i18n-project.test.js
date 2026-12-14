// The project's Portuguese patterns (web/js/i18n-project.js): Move to Library's lines translated as before, and in linear
// time on the texts CodeQL named (js/redos, #8338, #8339: a group of `.+` repeated, which backtracked exponentially)
import test from 'node:test';
import assert from 'node:assert/strict';
import '../web/js/i18n.js';   // (first, as the page loads it: i18n-project.js reads its helpers)
import { PROJECT_PT_PATTERNS } from '../web/js/i18n-project.js';

const pt = (s) => {
  for (const [re, to] of PROJECT_PT_PATTERNS) if (re.test(s)) return s.replace(re, to);
  return s;
};

test('#8338 #8339 Move to Library: one module, several, a bench drawing\'s, each in Portuguese as before', () => {
  assert.equal(pt('Move to Library: debounce (basys2/src/debounce.v → lib/debounce.v); basys2 lists it in its Modules.'),
    'Mover para a Biblioteca: debounce (basys2/src/debounce.v → lib/debounce.v); basys2 lista-o nos seus Módulos.');
  assert.equal(pt('Move to Library: top (basys2/src/top.vhd → lib/top.vhd, basys2/sim/tb_top.vhd → lib/sim/tb_top.vhd); bcd (basys2/src/bcd.vhd → lib/bcd.vhd); basys2 lists them in its Modules.'),
    'Mover para a Biblioteca: top (basys2/src/top.vhd → lib/top.vhd, basys2/sim/tb_top.vhd → lib/sim/tb_top.vhd); bcd (basys2/src/bcd.vhd → lib/bcd.vhd); basys2 lista-os nos seus Módulos.');
  assert.equal(pt('Move to Library: a (src/a.vhd → lib/a.vhd); b (src/b.vhd → lib/b.vhd); fpga lists them in its Modules; uno lists it in its Modules.'),
    'Mover para a Biblioteca: a (src/a.vhd → lib/a.vhd); b (src/b.vhd → lib/b.vhd); fpga lista-os nos seus Módulos; uno lista-o nos seus Módulos.');
  assert.equal(pt('Move to Library: traffic_bench (src/traffic_bench.fsm.json → lib/traffic_bench.fsm.json); fpga lists it in its Modules; uno lists it in its Modules.'),
    'Mover para a Biblioteca: traffic_bench (src/traffic_bench.fsm.json → lib/traffic_bench.fsm.json); fpga lista-o nos seus Módulos; uno lista-o nos seus Módulos.');
  const bench = pt('Move to Library: s (src/s.fsm.json → lib/s.fsm.json); fpga no longer lists it in its Modules; uno lists it in its Modules.');
  assert.match(bench, /^Mover para a Biblioteca: s \(src\/s\.fsm\.json → lib\/s\.fsm\.json\); /);
  assert.ok(!/lists it in its Modules/.test(bench), bench);
});

test('#8338 #8339 Move to Library\'s patterns in linear time on CodeQL\'s texts (js/redos)', () => {
  const n = 26;   // (about 2^26 steps before: seconds; a few now)
  for (const s of [`Move to Library: 0 (${'a); 0 ('.repeat(n)}`, `Move to Library: 0 ('); ${'a; '.repeat(n)}`]) {
    const t0 = performance.now();
    assert.equal(pt(s), s);
    assert.ok(performance.now() - t0 < 500, `${s.slice(0, 30)}…: ${Math.round(performance.now() - t0)} ms`);
  }
});
