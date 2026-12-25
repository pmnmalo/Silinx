// The table of the drawings' kinds (#10703, core/drawing-kinds.js): its patterns against those written by hand before it, on
// every file name of the repository and on each kind's in several forms; and no list of three kinds or more written by
// hand in core/, web/js/, server/ or scripts/, but the deliberate subsets (SUBSETS), each with its reason.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { writeRegmap } from '../core/regmap.js';
import { DRAWING_KINDS, TABLE_RE, VIEW_KINDS, VIEW_RE, drawingKind, drawingText, liveDrawing } from '../core/drawing-kinds.js';
import * as layout from '../core/bench-layout.js';
import * as merge from '../core/drawing-merge.js';
import { FIND_DRAWING } from '../core/find.js';
import { SILINX_ONLY } from '../core/project-software.js';
import { latePath } from '../core/collab-late.js';
import { relinked } from '../core/file-moves.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const KINDS = ['sch', 'asm', 'fsm', 'tt', 'bool', 'pn', 'circ', 'regs'];
const OTHERS = ['sym', 'sys', 'stim', 'lab', 'exercise', 'parts', 'xsch', 'sch2'];
const names = [...execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 }).split('\n').filter(Boolean),
  ...[...KINDS, ...OTHERS].flatMap(k => [`a.${k}.json`, `src/A.${k.toUpperCase()}.JSON`, `a.${k}.json.bak`, `${k}.json`, `.${k}.json`, `a.${k}`, `a.${k}_json`, `${k}/x.json`, `a.late.${k}.json`]),
  'silinx.json', 'x/silinx.json', 'top.vhd', 'a.b.v', 'Makefile', '', 'a.sch.json\nb'];

test('the table\'s patterns are the ones written by hand before it, on every name', () => {
  const VIEW = /\.(sch|asm|fsm|tt|bool|pn|circ|regs)\.json$/i, INDENT = /\.(asm|tt|bool|fsm|pn|circ|regs)\.json$/i;
  const ONLY = /(^|\/)(silinx|[^/]+\.(sch|asm|fsm|tt|bool|pn|circ|sym|regs|stim|sys|lab|exercise))\.json$/i;
  const NAMED = /^(.*?)((?:\.(?:sch|asm|tt|bool|fsm|pn|circ|regs))?\.[^./]+)?$/is;
  const LIVE = { fsm: /\.fsm\.json$/i, tt: /\.(bool|tt)\.json$/i, asm: /\.asm\.json$/i, pn: /\.pn\.json$/i, sch: /\.sch\.json$/i, circ: /\.circ\.json$/i };
  assert.ok(names.filter(n => VIEW.test(n)).length > 100, 'the repository has drawings');
  for (const n of names) {
    assert.deepEqual([VIEW_RE.test(n), VIEW_RE.exec(n)?.[1], drawingText(n, { a: 1 }), SILINX_ONLY.test(n)], [VIEW.test(n), VIEW.exec(n)?.[1], `{\n${INDENT.test(n) ? '  ' : ' '}"a": 1\n}${/\.regs\.json$/i.test(n) ? '\n' : ''}`, ONLY.test(n)], n);
    const live = Object.keys(LIVE).find(k => LIVE[k].test(n)) ?? null;
    assert.deepEqual([drawingKind(n), liveDrawing(n)], [live, live !== null], n);
    const [, stem, ext] = NAMED.exec(n);
    assert.equal(latePath(n, () => false), `${stem}.late${ext ?? ''}`, n);
  }
  for (const v of [undefined, null, 5]) assert.deepEqual([VIEW_RE.test(v), drawingText(v, { a: 1 }), drawingKind(v)], [false, '{\n "a": 1\n}', null]);
});

test('a command that moves a drawing\'s HDL file changes that line of it alone, as its editor saves it (#10704)', () => {
  const kinds = new Set();
  for (const f of names.filter(n => VIEW_RE.test(n) && fs.existsSync(path.join(ROOT, n)))) {
    const kind = VIEW_RE.exec(f)[1], end = kind === 'regs' ? '\n' : '', text = fs.readFileSync(path.join(ROOT, f), 'utf8').trimEnd() + end;
    let d;
    try { d = JSON.parse(text); } catch { continue; }   // (a fixture that does not read)
    if (typeof d.generatedFile !== 'string' || JSON.stringify(d, null, kind === 'sch' ? 1 : 2) + end !== text) continue;   // (written by hand)
    const was = text.split('\n'), now = relinked(f, text, [{ from: d.generatedFile, to: 'moved/x.vhd' }]).split('\n');
    assert.deepEqual([now.length, now.filter((l, i) => l !== was[i]).map(l => l.trim().replace(/,$/, ''))], [was.length, ['"generatedFile": "moved/x.vhd"']], f);
    kinds.add(kind);
  }
  assert.ok(['sch', 'fsm', 'pn'].every(k => kinds.has(k)), [...kinds].join());
  // each kind, a circuit's too: a schematic's 1, the others' 2
  for (const k of KINDS) {
    const d = { name: 'a', generatedFile: 'a.vhd', parts: [{ id: 'x' }] }, n = k === 'sch' ? 1 : 2;
    assert.equal(relinked(`a.${k}.json`, JSON.stringify(d, null, n), [{ from: 'a.vhd', to: 'b.vhd' }]), JSON.stringify({ ...d, generatedFile: 'b.vhd' }, null, n) + (k === 'regs' ? '\n' : ''), k);
  }
  // a register map as its editor writes it, its last newline kept (#10852)
  const map = writeRegmap({ name: 'pwm', generatedFile: 'src/pwm.vhd', registers: [] });
  assert.equal(relinked('src/pwm.regs.json', map, [{ from: 'src/pwm.vhd', to: 'lib/pwm.vhd' }]), map.replace('src/pwm.vhd', 'lib/pwm.vhd'));
});

test('the kinds, and one pattern under the names its modules export', () => {
  assert.deepEqual(Object.keys(DRAWING_KINDS), KINDS);
  assert.equal(VIEW_KINDS, KINDS.join('|'));
  for (const re of [layout.VIEW_RE, merge.DRAWING_RE, FIND_DRAWING]) assert.equal(re, VIEW_RE);
  assert.deepEqual(KINDS.filter(k => TABLE_RE.test(`a.${k}.json`)), ['tt', 'bool']);
});

// the lists that are not the whole table on purpose: 'file: kinds' → why
const DOC = 'open documents\' ids, a truth table\'s and a Boolean function\'s one (tt:)';
const SUBSETS = new Map([
  ['core/c-blackbox.js: asm,bool,circ,fsm,pn,regs,sch,tt', 'Silinx HLS\'s, the whole table: to import it when that work is done'],
  ['core/collab-try.js: asm,circ,fsm,pn,sch,tt', 'the kinds a Try it is followed in, a Boolean function\'s a truth table\'s'],
  ['core/design-link.js: asm,circ,fsm,pn,sch', 'the drawings a link\'s view=try opens (#2869)'],
  ['core/collab-try.js: asm,fsm,pn,sch,tt', DOC],
  ['core/design-link.js: asm,circ,fsm,pn,regs,sch,tt', DOC],
  ['core/drawing-sync.js: asm,bool,fsm,pn,sch,tt', 'the drawings a chip runs by its engine; the circuits read after them'],
  ['core/grade-format.js: asm,circ,fsm,pn,sch,tt', 'the drawings an exercise may ask, a Boolean function\'s a truth table\'s'],
  ['core/grade-program-format.js: asm,fsm,pn,tt', 'the drawings a program may be'],
  ['core/reactive-from.js: asm,bool,fsm,pn,tt', 'the drawings a program is made from'],
  ['server/mcp-bench-sim.js: asm,bool,circ,fsm,pn,sch,tt', 'the drawings a chip runs by its engine: no register map'],
  ['server/mcp-timing.js: asm,fsm,sch', 'the drawings a path is shown on'],
  ['server/mcp-views.js: asm,bool,fsm,pn,sch,tt', 'the drawings with a C model'],
  ['web/js/app.js: asm,fsm,sch,tt', DOC],
  ['web/js/collab-follow.js: asm,fsm,pn,sch,tt', DOC],
  ['web/js/collab-share.js: asm,fsm,pn,sch,tt', DOC],
  ['web/js/docs-written.js: asm,circ,fsm,pn,regs,sch,tt', DOC],
  ['web/js/drawing-path.js: asm,fsm,sch', 'the drawings a path is shown on'],
  ['web/js/drawings.js: asm,circ,fsm,pn,regs,sch,tt', 'the Design pane\'s selections, a Boolean function\'s a truth table\'s'],
  ['web/js/project-watch.js: asm,circ,fsm,pn,regs,sch,tt', DOC],
  ['web/js/related-views.js: asm,bool,fsm,pn,sch,tt', 'the drawings with a Show … Beside'],
  ['web/js/signal-rename-ui.js: asm,fsm,pn,sch', 'the drawings a signal is renamed in'],
  ['web/js/tasks.js: asm,circ,fsm,pn,regs,sch,tt', DOC],
]);
const ID = `(?:${KINDS.join('|')})`;
// a run of three kinds or more joined by | or , (each quoted or not)
const RUN = new RegExp(`(?:['"\`]?\\b${ID}\\b['"\`]?\\s*[|,]\\s*){2,}['"\`]?\\b${ID}\\b['"\`]?`, 'g');
/** The lists of kinds of a source: [{ line, kinds (sorted, unique) }]. Comments do not count, nor bare words with commas. */
export function kindLists(text) {
  const out = [];
  text.split('\n').forEach((line, i) => {
    if (/^\s*(\/\/|\*|\/\*)/.test(line)) return;
    for (const [run] of line.replace(/\s\/\/\s.*$/, '').matchAll(RUN)) {
      if (!run.includes('|') && !/['"`]/.test(run)) continue;   // (sch, asm, tt: names passed to a function)
      out.push({ line: i + 1, kinds: [...new Set(run.match(new RegExp(`\\b${ID}\\b`, 'g')))].sort() });
    }
  });
  return out;
}

test('the scan finds a list in its forms, not two kinds, a comment nor plain names', () => {
  for (const l of ["const V = /\\.(sch|asm|fsm)\\.json$/i;", "['fsm', 'asm', 'pn'].includes(k)", '/^(file|sch|asm|tt|fsm):/']) assert.equal(kindLists(l).length, 1, l);
  for (const l of ["['fsm', 'asm'].includes(k)", '// sch|asm|fsm', 'x(); // sch|asm|fsm', 'f(sch, asm, tt)', '/\\.(tt|bool)\\.json/']) assert.deepEqual(kindLists(l), [], l);
});

test('no list of the drawings\' kinds is written by hand, but the deliberate subsets', () => {
  const bad = [], used = new Set();
  const files = execFileSync('git', ['ls-files', 'core', 'web/js', 'server', 'scripts'], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(f => /\.m?js$/.test(f) && f !== 'core/drawing-kinds.js');
  for (const f of files) {
    if (!fs.existsSync(path.join(ROOT, f))) continue;
    for (const { line, kinds } of kindLists(fs.readFileSync(path.join(ROOT, f), 'utf8'))) {
      const key = `${f}: ${kinds.join(',')}`;
      if (SUBSETS.has(key)) used.add(key); else bad.push(`${f}:${line}: ${kinds.join(',')}`);
    }
  }
  assert.deepEqual(bad, [], 'a list of the drawings\' kinds written by hand: use core/drawing-kinds.js (or, a subset on purpose, SUBSETS with its reason)');
  assert.deepEqual([...SUBSETS.keys()].filter(k => !used.has(k)), [], 'a subset listed that is no longer there: remove it');
});
