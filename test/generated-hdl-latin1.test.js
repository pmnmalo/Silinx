// The characters of the HDL made from the drawings (#11978): VHDL-93's are ISO 8859-1's, in a comment too (IEEE 1076-1993, 13.1), and GHDL
// --std=93 stopped at the long dash of a schematic's first line, at a truth table's sigma and at the minus of a circuit's rail.
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { viewHdl } from '../core/view-hdl.js';
import { generateCircuit } from '../core/circuit-hdl.js';
import { loadCircuitHdl } from '../core/circuit-hdl-lazy.js';
import { inLatin1 } from '../core/latin1.js';
import { formatExpr, generateTableHdl, parseExpr } from '../core/logic.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const files = re => execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' }).split('\n').filter(f => re.test(f));
const read = f => fs.readFileSync(root + f, 'utf8');
const others = text => text.split('\n').filter(l => /[^\n\t\x20-\x7e\xa0-\xff]/.test(l));

test('#11978 every schematic, table, diagram, chart and circuit of the repository, in VHDL and in Verilog', async () => {
  await loadCircuitHdl();
  let made = 0;
  for (const f of files(/\.(sch|bool|fsm|asm|pn|circ)\.json$/)) for (const lang of ['vhdl', 'verilog']) {
    const m = { ...JSON.parse(read(f)), lang };
    delete m.generatedFile;
    let text = null;
    try { text = f.endsWith('.circ.json') ? generateCircuit(m, lang).code : viewHdl(f, JSON.stringify(m)).text; } catch { continue; }   // (a test's, in error)
    if (!text) continue;
    made++;
    assert.deepEqual(others(text), [], `${f} ${lang}`);
  }
  assert.ok(made > 400, `${made} files`);
});

test('#11978 the examples\' VHDL', () => {
  for (const f of files(/^examples\/.*\.vhdl?$/)) assert.deepEqual(others(read(f)), [], f);
});

test('#11978 a truth table\'s sums, and an exclusive or', () => {
  const doc = { name: 'p', inputs: ['a', 'b'], outputs: ['y'], table: { y: '0110' } };
  for (const [lang, c] of [['vhdl', '--'], ['verilog', '//']]) assert.ok(generateTableHdl({ ...doc, lang }).code.includes(`${c} y = sum of m(1, 2)\n`));
  assert.equal(inLatin1(formatExpr(parseExpr('a ^ b').ast ?? parseExpr('a ^ b'), 'textbook')), 'a xor b');
});

test('#11978 Silinx\'s own characters with ASCII\'s, and a person\'s other text as it is', () => {
  assert.equal(inLatin1('P1 − 4.7 kΩ → Q̅, CLR̅ — 5 µs · à ção'), 'P1 - 4.7 kohm -> /Q, /CLR - 5 µs · à ção');
  assert.equal(inLatin1('電 a'), '電 a');
});
