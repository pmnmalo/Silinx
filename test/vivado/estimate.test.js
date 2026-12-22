// How far nextpnr's timing estimate of its own routed design is from AMD Vivado's on the 7-series (#9216, phase b): each
// example placed and routed by nextpnr, its placement and routes fixed in Vivado, timed there
// (scripts/xc7-timing-vivado.mjs --routed). One design first, blinky on the Basys 3: with Vivado refusing nextpnr's routes the
// others would measure nothing. Then every example on the script's boards, as many as its time allows.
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
import { boardOrder, routedRows, routedTable, routedVerdict } from '../../scripts/xc7-timing-routed.mjs';
import { EXAMPLES } from '../examples-lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const recorded = routedRows(JSON.parse(fs.readFileSync(MEASURED, 'utf8'))).length;
const skip = process.env.SILINX_VIVADO_TESTS !== '1' ? 'set SILINX_VIVADO_TESTS=1 to run the Vivado tests'
  : !process.env.SILINX_ISE_HOST ? 'set SILINX_ISE_HOST=user@host (the machine with the Vivado Docker image), or local (the image here)'
    : recorded && process.env.SILINX_XC7_TIMING_AGAIN !== '1' ? `measured: ${recorded} designs recorded (SILINX_XC7_TIMING_AGAIN=1 to measure again)` : false;
// The Basys 3 and a Zynq, then a board of each other part, then the others: no board started after LAST_START, each design's
// Vivado stopped after DESIGN_S, so that examples.test.js, next in the same job, has its time whatever happens here
const FIRST = ['basys3', 'zybo-z7-10'];
const LAST_START = 90 * 60e3, DESIGN_S = '600';

// the script on a board, its lines as they come -> its exit code
const measure = (board, names, out, say) => new Promise((resolve) => {
  const p = spawn(process.execPath, [path.join(ROOT, 'scripts', 'xc7-timing-vivado.mjs'), '--routed', '--out', out, '--boards', board, '--filter', `^(${names.join('|')})$`],
    { cwd: ROOT, env: { ...process.env, SILINX_VIVADO_TIMEOUT: DESIGN_S }, stdio: ['ignore', 'pipe', 'pipe'] });
  let rest = '';
  const take = (d) => { const l = (rest + d).split('\n'); rest = l.pop(); l.filter(Boolean).forEach(say); };
  p.stdout.setEncoding('utf8').on('data', take);
  p.stderr.setEncoding('utf8').on('data', take);
  p.on('close', (code) => { if (rest) say(rest); resolve(code); });
});

// What Vivado does with nextpnr's routes is the measurement's result, logged (RESULT); the test fails when the script or
// Vivado breaks (routedVerdict)
test('nextpnr\'s routed 7-series designs timed by Vivado: both timings, or what Vivado refused, recorded', { skip }, async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-xc7-estimate-'));
  const out = process.env.SILINX_XC7_TIMING_OUT || path.join(tmp, 'vivado-timing.json');
  fs.rmSync(out, { force: true });
  const start = Date.now(), broken = [];
  const read = () => (fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : { examples: {} });
  // -> whether every design was timed on nextpnr's routes
  const run = async (board, names) => {
    const code = await measure(board, names, out, (l) => t.diagnostic(l));
    if (code !== 0) broken.push(`${board}: the script exited with ${code}`);
    const m = read(), said = names.map((name) => ({ name, ...routedVerdict(m, board, name) }));
    for (const v of said) {
      if (v.broken) broken.push(`${board} ${v.name}: ${v.broken}`);
      else if (v.result) t.diagnostic(`RESULT ${board} ${v.name}: ${v.result}`);
    }
    return said.every((v) => v.usable);
  };
  try {
    const first = 'blinky-fpga';
    if (await run(FIRST[0], [first])) {
      for (const board of boardOrder(BOARDS, FIRST)) {
        if (Date.now() - start > LAST_START) t.diagnostic(`${board}: not measured, the time is over`);
        else await run(board, EXAMPLES.filter((n) => board !== FIRST[0] || n !== first));
      }
    } else t.diagnostic('RESULT the other designs not measured: the first one was not timed on nextpnr\'s routes');
    assert.deepEqual(broken, []);
  } finally {
    t.diagnostic(`${Math.round((Date.now() - start) / 60e3)} minutes\n${routedTable(read())}`);
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
