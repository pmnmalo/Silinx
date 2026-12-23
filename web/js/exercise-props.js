// The Properties side panel of an exercise document (#3192, web/js/exercise-view.js): the exercise's title and
// statement in English and Portuguese and its top, then the selected test's settings by its kind (vectors: the clock,
// the period, the vectors' text; reference: the cycles, the seed; testbench: its module, its end message; synthesis:
// no latches, the LUTs, flip-flops and slices at most; equivalence: the depth, #3217; run: a program's time, what drives
// it and what it must show, a line each, #7894). A change is the exercise's at once (`changed`), saved as every
// document is (its tab's mark, saved after a moment). Its problems are the console's when the tests run.
import { h } from './ui.js';
import { kindsOf, isBench, isProgram } from '/core/grade-format.js';
import { RUNTIME_NAMES } from '/core/rp2040-firmware.js';
import { GRADE_BOARDS, entryLines, hasBaud, readEntries } from '/core/grade-program-format.js';
import { mcuBoard } from '/core/bench-doc.js';
import { uiLog } from './console.js';

const textOf = (v, L) => (v == null ? '' : typeof v === 'string' ? (L === 'en' ? v : '') : v[L] ?? '');
// a text of the exercise in language L set (a plain string becomes { en, pt })
function setText(obj, key, L, value) {
  const cur = obj[key];
  const o = cur && typeof cur === 'object' ? { ...cur } : { en: typeof cur === 'string' ? cur : '' };
  o[L] = value;
  obj[key] = o;
}

/** The panel in `side` (after its caption): render() draws it again for the exercise and the test selected. */
export function mountExerciseProps(side, { exercise, selected, changed }) {
  const body = h('div', { class: 'ex-props' });
  side.append(body);
  const field = (label, input, cls = '') => h('label', { class: `ex-field ${cls}` }, h('span', {}, label), input);
  const input = (value, onchange, attrs = {}) => h('input', { type: 'text', value: value ?? '', 'data-no-i18n': '', onchange: e => onchange(e.target.value), ...attrs });
  const area = (value, onchange, attrs = {}) => h('textarea', { 'data-no-i18n': '', onchange: e => onchange(e.target.value), ...attrs }, value ?? '');
  const numberIn = (value, onchange, attrs = {}) => h('input', { type: 'number', value: value ?? '', min: 0, onchange: e => onchange(e.target.value === '' ? undefined : Number(e.target.value)), ...attrs });
  const check = (value, onchange, attrs = {}) => h('input', { type: 'checkbox', checked: !!value, onchange: e => onchange(e.target.checked), ...attrs });
  const set = (obj, key) => v => { if (v === undefined || v === '') delete obj[key]; else obj[key] = v; changed(); };

  // a run test's list, a line per entry (#7894): lines that are none leave it as it was, said in the console
  const LINES = { controls: '200 D2 1', type: '500 "status\\n"', expect: '300 D13 1\n900 "ON"' };
  const BENCH_LINES = { controls: '200 fpga.btn0 1', type: '500 pc "status\\n"', expect: '300 uno.D13 1\n900 pc "ON"' };
  const entries = (x, name) => area(entryLines(x[name]), (v) => {
    const r = readEntries(name, v, { bench: isBench(exercise()) });
    if (r.problems.length) { for (const m of r.problems) uiLog(`ERROR: test ${x.id}: ${m}`, 'err'); return; }
    if (r.entries.length || name === 'expect') x[name] = r.entries; else delete x[name];
    changed();
  }, { rows: name === 'expect' ? 6 : 3, 'data-prop': `test-${name}`, placeholder: (isBench(exercise()) ? BENCH_LINES : LINES)[name], spellcheck: 'false' });

  function testFields(x) {
    const out = [
      field('Id', input(x.id, set(x, 'id'), { 'data-prop': 'test-id' })),
      field('Title (English)', input(textOf(x.title, 'en'), v => { setText(x, 'title', 'en', v); changed(); }, { 'data-prop': 'test-title-en' })),
      field('Title (Portuguese)', input(textOf(x.title, 'pt'), v => { setText(x, 'title', 'pt', v); changed(); }, { 'data-prop': 'test-title-pt' })),
      field('Kind', h('select', { 'data-prop': 'test-kind', onchange: e => { x.kind = e.target.value; changed(); render(); } },
        ...kindsOf(exercise()).map(k => h('option', { value: k, selected: x.kind === k }, k)))),
      field('Visible', check(x.visible, v => { x.visible = v; changed(); }, { 'data-prop': 'test-visible' }), 'check'),
      field('Points', numberIn(x.points, set(x, 'points'), { 'data-prop': 'test-points' })),
    ];
    if (x.kind === 'vectors' || x.kind === 'reference') {
      out.push(field('Clock', input(x.clock, set(x, 'clock'), { 'data-prop': 'test-clock' })),
        field('Period (ns)', numberIn(x.periodNs, set(x, 'periodNs'), { 'data-prop': 'test-period' })));
    }
    if (x.kind === 'vectors') out.push(field('Vectors', area(x.vectors, set(x, 'vectors'), { rows: 10, 'data-prop': 'test-vectors' })));
    if (x.kind === 'reference') out.push(field('Cycles', numberIn(x.cycles, set(x, 'cycles'), { 'data-prop': 'test-cycles' })), field('Seed', numberIn(x.seed, set(x, 'seed'), { 'data-prop': 'test-seed' })));
    if (x.kind === 'equivalence') out.push(field('Depth (clock cycles)', numberIn(x.depth, set(x, 'depth'), { 'data-prop': 'test-depth' })));
    if (x.kind === 'testbench') out.push(field('Test bench', input(x.top, set(x, 'top'), { 'data-prop': 'test-top' })), field('End message', input(x.done, set(x, 'done'), { 'data-prop': 'test-done' })));
    if (x.kind === 'run') {
      out.push(field('Run time (ms)', numberIn(x.ms, set(x, 'ms'), { 'data-prop': 'test-ms' })),
        field('Pins driven', entries(x, 'controls'), 'wide'), field('Serial text sent', entries(x, 'type'), 'wide'), field('Expected', entries(x, 'expect'), 'wide'),
        field('No warnings', check(x.warnings === false, v => { if (v) x.warnings = false; else delete x.warnings; changed(); }, { 'data-prop': 'test-warnings' }), 'check'));
    }
    if (x.kind === 'synthesis') {
      out.push(field('No latches', check(x.latches === false, v => { if (v) x.latches = false; else delete x.latches; changed(); }, { 'data-prop': 'test-latches' }), 'check'),
        field('LUTs at most', numberIn(x.luts, set(x, 'luts'), { 'data-prop': 'test-luts' })),
        field('Flip-flops at most', numberIn(x.ffs, set(x, 'ffs'), { 'data-prop': 'test-ffs' })),
        field('Slices at most', numberIn(x.slices, set(x, 'slices'), { 'data-prop': 'test-slices' })));
    }
    return out;
  }

  function render() {
    const ex = exercise(), x = selected();
    body.replaceChildren(
      h('div', { class: 'ex-section' }, h('h3', {}, 'Exercise'),
        field('Title (English)', input(textOf(ex.title, 'en'), v => { setText(ex, 'title', 'en', v); changed(); }, { 'data-prop': 'title-en' })),
        field('Title (Portuguese)', input(textOf(ex.title, 'pt'), v => { setText(ex, 'title', 'pt', v); changed(); }, { 'data-prop': 'title-pt' })),
        field('Statement (English)', area(textOf(ex.statement, 'en'), v => { setText(ex, 'statement', 'en', v); changed(); }, { rows: 5, 'data-prop': 'statement-en' })),
        field('Statement (Portuguese)', area(textOf(ex.statement, 'pt'), v => { setText(ex, 'statement', 'pt', v); changed(); }, { rows: 5, 'data-prop': 'statement-pt' })),
        ...(isBench(ex) ? [field('Wiring graded', check(ex.bench?.wiring === 'graded', v => { ex.bench = { ...ex.bench, wiring: 'graded' }; if (!v) delete ex.bench.wiring; changed(); }, { 'data-prop': 'wiring' }), 'check')]
          : isProgram(ex) ? [field('Board', h('select', { 'data-prop': 'board', 'data-no-i18n': '', onchange: e => { ex.program = { ...ex.program, board: e.target.value }; if (!hasBaud(ex.program.board)) delete ex.program.baud; if (!mcuBoard(ex.program.board).runtimes) delete ex.program.runtime; changed(); render(); } },
          ...GRADE_BOARDS.map(b => h('option', { value: b, selected: ex.program?.board === b }, mcuBoard(b).name)))),
        // (a Pico's: MicroPython's, none written, or CircuitPython's, #9996)
        ...(mcuBoard(ex.program?.board)?.runtimes ? [field('Python firmware', h('select', { 'data-prop': 'runtime', 'data-no-i18n': '', onchange: e => { ex.program = { ...ex.program, runtime: e.target.value }; if (e.target.value === 'micropython') delete ex.program.runtime; changed(); } },
          ...mcuBoard(ex.program.board).runtimes.map(r => h('option', { value: r, selected: (ex.program.runtime ?? 'micropython') === r }, RUNTIME_NAMES[r]))))] : []),
        ...(hasBaud(ex.program?.board) ? [field('Serial port (baud)', numberIn(ex.program?.baud, v => { ex.program = { ...ex.program, baud: v }; if (v === undefined) delete ex.program.baud; changed(); }, { 'data-prop': 'baud', placeholder: '9600' }))] : [])]
          : [field('Top module', input(ex.top, set(ex, 'top'), { 'data-prop': 'top' }))])),
      h('div', { class: 'ex-section' }, h('h3', {}, 'Test'), ...(x ? testFields(x) : [])));
  }
  return { render };
}
