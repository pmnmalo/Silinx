// The VHDL to Verilog translator's modules (#11675): core/translate-to-verilog.js, and its types and expressions
// (core/translate-ver-exprs.js), which it imports: each loads alone, and works.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

const alone = (code) => execFileSync(process.execPath, ['--input-type=module', '-e', code], { cwd: new URL('..', import.meta.url), encoding: 'utf8' }).trim();

test('#11675 the types, loaded alone: a type resolved, its declaration and its width', () => {
  assert.equal(alone(`const t = await import('./core/translate-ver-exprs.js');
    const int = (n) => ({ op: 'int', value: String(n) }), cx = { types: new Map(), names: new Map(), spell: (n) => n, renamed: [] };
    const R = t.resolveType(cx, { kind: 'logic', mark: 'std_logic_vector', signed: false, range: { left: int(7), right: int(4), dir: 'downto' } });
    console.log([R.k, t.declText(t.typeDecl(cx, R, true), 'a'), t.widthOf(cx, R).n, t.outName(cx, 'reg'), t.outName(cx, 'q'), cx.renamed].join('|'));`),
  'vec|reg [7:4] a|4|reg_|q|reg,reg_');
});
test('#11675 the expressions, loaded alone: a literal, a number and an operator', () => {
  assert.equal(alone(`const x = await import('./core/translate-ver-exprs.js');
    const cx = { types: new Map(), names: new Map(), funcs: new Map(), spell: (n) => n, renamed: [] };
    console.log([x.selfV(cx, { op: 'lit', bits: '1010', sized: true }), x.selfV(cx, { op: 'int', value: '5' })].join('|'));`), "4'b1010|5");
});
test('#11675 the translator, loaded alone, still exports moduleToVerilog', () => {
  assert.equal(alone("console.log(typeof (await import('./core/translate-to-verilog.js')).moduleToVerilog)"), 'function');
});
