// The LEKO/LEKU rerun (#6566, scripts/leko-leku.mjs): its flows map small circuits whose optimum is known, the
// statistics read, the 2005 figures as the project page printed them, the table.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CIRCUITS, FLOWS, PINNED, countLuts, lutsOf, table } from '../scripts/leko-leku.mjs';

/** An AND of n inputs as a chain of 2-input gates: its optimum is ceil((n - 1) / 3) 4-LUTs. */
function andChain(n) {
  const ins = Array.from({ length: n }, (_, i) => `i${i}`);
  const lines = ['.model top', `.inputs ${ins.join(' ')}`, '.outputs y'];
  let prev = 'i0';
  for (let i = 1; i < n; i++) {
    const out = i === n - 1 ? 'y' : `t${i}`;
    lines.push(`.names ${prev} i${i} ${out}`, '11 1');
    prev = out;
  }
  return lines.concat('.end').join('\n') + '\n';
}

test('every flow maps an AND chain to its optimum of 4-LUTs', async () => {
  for (const n of [4, 7, 10]) {
    for (const flow of ['map', 'area', 'yosys', 'strong']) {
      const r = await lutsOf(andChain(n), FLOWS[flow].cmd);
      assert.equal(r.luts, Math.ceil((n - 1) / 3), `${flow}, ${n} inputs`);
    }
  }
});

test('an XOR of 2 inputs and its complement: one LUT each, whatever the flow', async () => {
  const blif = '.model top\n.inputs a b\n.outputs x y\n.names a b x\n10 1\n01 1\n.names a b y\n11 1\n00 1\n.end\n';
  for (const flow of Object.keys(FLOWS)) assert.equal((await lutsOf(blif, FLOWS[flow].cmd)).luts, 2, flow);
});

test('the flows: ABC\'s scripts inline, with commas for spaces', () => {
  assert.equal(FLOWS.map.cmd, 'lut2mux; abc -lut 4 -script +strash;if,-K,4');
  assert.match(FLOWS.strong.cmd, /\+strash;balance;rewrite;refactor;.*rewrite,-z;.*dch,-f;if,-a,-K,4;mfs2$/);
  for (const f of Object.values(FLOWS)) assert.ok(!/ -script \S* /.test(f.cmd), f.cmd);
});

test('Yosys\'s statistics: the $lut cells read, none an error', async () => {
  assert.equal(countLuts('     330 wires\n      280 cells\n      280   $lut\n'), 280);
  assert.throws(() => countLuts('      12 cells\n      12   $_AND_\n'), /no \$lut cells/);
  await assert.rejects(lutsOf('.model top\n.inputs a\n.outputs y\n.names a q y\n11 1\n.end\n.bad\n', FLOWS.map.cmd), /ERROR|failed/);
});

test('the 2005 figures: the project page\'s ratios recomputed from its LUT counts', () => {
  // the page's ratios (Table 1: LEKO; Table 2: LEKU), the reference for the counts transcribed
  const printed = { g25: [1.19, 1.14, 1.03, 1.14], g125: [1.24, 1.16, 1.07, 1.12], g625: [1.27, 1.16, 1.07, 1.14],
    g36: [1.16, 1.24, 1.01, 1.32], g216: [1.20, 1.24, 1.00, 1.00], g1296: [1.24, 1.23, 1.00, 1.00],
    cb: [4.6, 2.7, 3.4, 4.0], cd: [325, 436, 148, null], cd1: [361, 504, 72, 139] };
  for (const c of CIRCUITS) {
    const got = ['DAOmap', 'ABC', 'Quartus', 'ISE'].map(t => c.y2005[t] == null ? null : c.y2005[t] / c.bound);
    printed[c.id].forEach((p, i) => p == null ? assert.equal(got[i], null) : assert.ok(Math.abs(got[i] - p) <= (p >= 10 ? 1 : 0.051), `${c.id} ${i}: ${got[i]} vs ${p}`));
  }
  assert.equal(CIRCUITS.find(c => c.id === 'cd1').files.length, 25);
  assert.deepEqual(PINNED.map(p => [p.kind, p.repo, p.commit.length]), [['commit', 'minkovich/LEKO_LEKU', 40]]);
});

test('the table: LUTs and ratio to the bound, a failure and a flow not run', () => {
  const t = table({ g25: { map: { luts: 81 }, area: { error: 'x' } }, cd: { map: { luts: 7000 } } }, ['map', 'area']);
  const lines = t.split('\n');
  assert.equal(lines[0], '| Circuit | Bound | DAOmap 2005 | ABC 2005 | Quartus 2005 | ISE 2005 | map | area |');
  assert.equal(lines[2], '| LEKO(G25) | 70 (opt.) | 83 (1.19) | 80 (1.14) | 72 (1.03) | 80 (1.14) | 81 (1.16) | failed |');
  assert.equal(lines[3], '| LEKU-CD(G25) | 70 (UB) | 22717 (325) | 30511 (436) | 10381 (148) | – | 7000 (100) | – |');
  assert.equal(lines.length, 4);
});
