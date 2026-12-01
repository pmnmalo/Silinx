// Exact placement against nextpnr (#6623, scripts/exact-place.mjs and exact-place.py): nextpnr-ice40 places and
// routes a design, routes its own placement again unchanged, the delay model agrees with nextpnr's timing, and the
// windowed re-placement (when OR-Tools is installed: it is the research's, not a dependency) is never worse.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { ORTOOLS, PINNED, exactPlace, fmax, hasOrTools, placeAndRoute, route, stripRouting } from '../scripts/exact-place.mjs';

const COUNTER = 'module cnt(input clk, input en, output [7:0] q);\n  reg [7:0] r = 0; always @(posedge clk) if (en) r <= r + 1; assign q = r;\nendmodule\n';
const FSM = `module fsm(input clk, input [3:0] i, output reg [3:0] o);
  reg [3:0] s = 0;
  always @(posedge clk) begin
    case (s) 0: s <= i[0] ? 1 : 2; 1: s <= i[1] ? 3 : 0; 2: s <= i[2] ? 5 : 4; 3: s <= i[3] ? 7 : 1;
      4: s <= i[0] ^ i[1] ? 8 : 2; 5: s <= 9; 6: s <= i[2] ? 10 : 6; 7: s <= i[1] & i[3] ? 11 : 12;
      8: s <= 13; 9: s <= i[0] ? 14 : 15; 10: s <= 0; 11: s <= i[2] ? 6 : 3; 12: s <= 5; 13: s <= i[3] ? 1 : 7; 14: s <= 4; default: s <= 0; endcase
    o <= {s[0] ^ s[3], s[1] & i[0], s[2] | i[1], ^s};
  end
endmodule
`;
const python = (() => { try { execFileSync('python3', ['--version'], { stdio: 'ignore' }); return true; } catch { return false; } })();
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'exact-place-test-'));

test('stripRouting drops the nets\' routing and keeps the rest', () => {
  const j = { modules: { top: { cells: { a: { attributes: { NEXTPNR_BEL: 'X1/Y1/lc0' } } }, netnames: { n: { bits: [2], attributes: { ROUTING: 'x;y;1', src: 'd.v:1' } }, m: { bits: [3] } } } } };
  const s = JSON.parse(stripRouting(JSON.stringify(j)));
  assert.deepEqual(s.modules.top.netnames.n.attributes, { src: 'd.v:1' });
  assert.deepEqual(s.modules.top.netnames.m, { bits: [3] });
  assert.equal(s.modules.top.cells.a.attributes.NEXTPNR_BEL, 'X1/Y1/lc0');
});

test('fmax reads the slowest clock, and fails with none', () => {
  assert.equal(fmax({ fmax: { a: { achieved: 120.5, constraint: 12 }, b: { achieved: 99.25, constraint: 12 } } }), 99.25);
  assert.throws(() => fmax({ fmax: {} }), /no clock/);
  assert.throws(() => fmax({}), /no clock/);
});

test('OR-Tools is pinned, as a reported pin (not a dependency)', () => {
  assert.equal(PINNED.length, 1);
  assert.equal(PINNED[0].kind, 'reported');
  assert.equal(PINNED[0].current, ORTOOLS);
  assert.match(ORTOOLS, /^\d+\.\d+\.\d+$/);
  const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url)));
  assert.ok(!JSON.stringify(pkg).includes('ortools'));
});

test('nextpnr routes its own placement again to the same frequency', async () => {
  const base = await placeAndRoute(COUNTER, 'cnt');
  const again = await route(base.placed);
  assert.ok(fmax(base.report) > 200, `${fmax(base.report)} MHz`);
  assert.equal(fmax(again.report), fmax(base.report));
});

test('the delay model agrees with nextpnr\'s critical path within 2 %', { skip: !python && 'no python3' }, async () => {
  const dir = tmp();
  try {
    for (const [v, top] of [[COUNTER, 'cnt'], [FSM, 'fsm']]) {
      const base = await placeAndRoute(v, top);
      const file = path.join(dir, `${top}.json`);
      fs.writeFileSync(file, base.placed);
      const m = exactPlace(file);
      const real = 1e6 / fmax(base.report);
      assert.ok(m.lcs > 0);
      assert.ok(Math.abs(m.crit_ps / real - 1) < 0.02, `${top}: model ${m.crit_ps} ps, nextpnr ${real.toFixed(0)} ps`);
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('the windowed re-placement is legal, routes, and is never worse in the model', { skip: !(python && hasOrTools()) && 'OR-Tools not installed' }, async () => {
  const dir = tmp();
  try {
    const base = await placeAndRoute(FSM, 'fsm');
    const inp = path.join(dir, 'p.json'), out = path.join(dir, 'w.json');
    fs.writeFileSync(inp, base.placed);
    const r = exactPlace(inp, out, { window: 3, seconds: 3, sweeps: 1 });
    assert.ok(r.windowed.crit_ps <= r.nextpnr.crit_ps);
    assert.ok(r.windowed.crit_ps < r.nextpnr.crit_ps || r.windowed.hpwl <= r.nextpnr.hpwl);
    const placed = JSON.parse(fs.readFileSync(out, 'utf8'));
    const cells = Object.values(Object.values(placed.modules)[0].cells);
    const bels = cells.map(c => c.attributes.NEXTPNR_BEL);
    assert.equal(new Set(bels).size, bels.length, 'one cell per BEL');
    const again = await route(fs.readFileSync(out, 'utf8'));
    assert.ok(fmax(again.report) > 0);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
