// How far nextpnr's timing estimate of its own routed design is from AMD Vivado's on the 7-series (#9216, phase b): each
// example placed and routed by nextpnr, its placement and routes fixed in Vivado, timed there
// (scripts/xc7-timing-vivado.mjs --routed). One design first, blinky on the Basys 3: with Vivado refusing nextpnr's routes the
// others would measure nothing. Then every example on every board of the script's.
// Opt-in, as examples.test.js (its variables), and before it in the run. The numbers: SILINX_XC7_TIMING_OUT's file (ise.yml's
// artifact xc7-routed-timing) and the log's table. It measures until they are committed
// (packages/silinx-fpga/research/xc7/vivado-timing.json, which test/xc7-timing-routed.test.js checks), then skips.
//
//   SILINX_VIVADO_TESTS=1 SILINX_ISE_HOST=user@host node --test test/vivado/estimate.test.js
//   SILINX_XC7_TIMING_AGAIN=1: measured again, the recorded numbers there or not
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { BOARDS } from '../../scripts/xc7-timing-vivado.mjs';
import { MEASURED } from '../../scripts/xc7-timing-fit.mjs';
import { routedRows, routedTable } from '../../scripts/xc7-timing-routed.mjs';
import { EXAMPLES } from '../examples-lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const recorded = routedRows(JSON.parse(fs.readFileSync(MEASURED, 'utf8'))).length;
const skip = process.env.SILINX_VIVADO_TESTS !== '1' ? 'set SILINX_VIVADO_TESTS=1 to run the Vivado tests'
  : !process.env.SILINX_ISE_HOST ? 'set SILINX_ISE_HOST=user@host (the machine with the Vivado Docker image), or local (the image here)'
    : recorded && process.env.SILINX_XC7_TIMING_AGAIN !== '1' ? `measured: ${recorded} designs recorded (SILINX_XC7_TIMING_AGAIN=1 to measure again)` : false;
// (no board started after this: examples.test.js comes next in the same job)
const LAST_START = 5 * 3600e3;

// the script on a board, its lines as they come (stopped by nothing: Vivado's container would go on without it; each design
// has its own limit)
const measure = (board, names, out, say) => new Promise((resolve) => {
  const p = spawn(process.execPath, [path.join(ROOT, 'scripts', 'xc7-timing-vivado.mjs'), '--routed', '--out', out, '--boards', board, '--filter', `^(${names.join('|')})$`],
    { cwd: ROOT, env: { SILINX_VIVADO_TIMEOUT: '1200', ...process.env }, stdio: ['ignore', 'pipe', 'pipe'] });
  let rest = '';
  const take = (d) => { const l = (rest + d).split('\n'); rest = l.pop(); l.filter(Boolean).forEach(say); };
  p.stdout.setEncoding('utf8').on('data', take);
  p.stderr.setEncoding('utf8').on('data', take);
  p.on('close', (code) => { if (rest) say(rest); resolve(code); });
});

test('nextpnr\'s routed 7-series designs timed by Vivado: its routes kept, both timings recorded', { skip }, async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-xc7-estimate-'));
  const out = process.env.SILINX_XC7_TIMING_OUT || path.join(tmp, 'vivado-timing.json');
  fs.rmSync(out, { force: true });
  const start = Date.now(), problems = [];
  const read = () => (fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : { examples: {} });
  // a board's examples measured: what is wrong with each
  const run = async (board, names) => {
    const code = await measure(board, names, out, (l) => t.diagnostic(l));
    const m = read();
    return names.flatMap((name) => {
      const r = m.examples[board]?.[name]?.nextpnrRouting, id = `${board} ${name}`;
      if (!r) return [`${id}: not measured (the script exited with ${code})`];
      if (r.sameNetlist !== true) return [`${id}: not nextpnr's netlist`];
      if (r.routing?.fallback) return [`${id}: Vivado refused nextpnr's routes: ${r.routing.fallback}`];
      if (!(r.routing?.fixed > r.routing?.failed + r.routing?.unmapped)) return [`${id}: ${r.routing?.fixed ?? 0} routes fixed, ${r.routing?.failed ?? 0} refused, ${r.routing?.unmapped ?? 0} not found`];
      return r.routing.kept === r.routing.fixed ? [] : [`${id}: ${r.routing.kept} of ${r.routing.fixed} fixed routes kept`];
    });
  };
  try {
    const first = 'blinky-fpga';
    assert.deepEqual(await run('basys3', [first]), [], 'the first design: the others not measured');
    for (const board of Object.keys(BOARDS)) {
      if (Date.now() - start > LAST_START) { problems.push(`${board}: not measured, no time left`); continue; }
      problems.push(...await run(board, EXAMPLES.filter((n) => board !== 'basys3' || n !== first)));
    }
    assert.deepEqual(problems, []);
  } finally {
    t.diagnostic(`\n${routedTable(read())}`);
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
