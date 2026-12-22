// Silinx HLS, an inner loop of a constant count in a pipelined loop, after a continue, a break or a return, or with a return
// in it (core/c-fsmd.js's SeqFlow.loop, #9388): unrolled, its count its own. Each function's results are the compiled C's
// (the host's cc), in the C simulation and co-simulated in VHDL and Verilog.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { noCC, againstCC } from './c-helpers.js';

const outer = (inner, { before = 'if ((a >> i) & 1) continue;', pragma = '' } = {}) => `int f(int a, int b) {\n  int s = 0;\n  for (int i = 0; i < 3; i++) {\n${pragma}    ${before}\n    ${inner}\n    s += 1000;\n  }\n  return s;\n}`;
const PLAIN = 'for (int j = 0; j < 3; j++) s += j + b;';
const RET = 'for (int j = 0; j < 3; j++) { if (((b >> j) & 3) == i) return s + j; s += j + b; }';
const NESTED = 'for (int j = 0; j < 3; j++) { if (j == (b & 3)) continue; for (int k = 0; k < 2; k++) { if (k == (a & 3)) break; s += k + j + b; } }';
const JUMPS = ['if ((a >> i) & 1) continue;', 'if ((a >> i) & 1) break;', 'if ((a >> i) & 1) return s;'];
const PIPELINE = '#pragma HLS PIPELINE\n';
const dependence = "(a dependence at this clock: the next iteration reads 's' before this one has written it)";
const ii = (n) => `4 warning: #pragma HLS PIPELINE II=1: II=${n} made ${dependence}`;
const auto = (line) => `${line} warning: this loop is pipelined automatically, as Vitis HLS does (II=1): II=2 made ${dependence}; #pragma HLS PIPELINE off in it turns that off`;

test('#9388 an inner loop of a constant count after a continue, a break or a return: unrolled in the pipelined one', { skip: noCC }, () => {
  for (const before of JUMPS) {
    const slow = !before.includes('return');   // (a return's loop has no loop's dependence said)
    assert.deepEqual(againstCC(outer(PLAIN, { before, pragma: PIPELINE })), [[true, []], [true, slow ? [ii(2)] : []]], before);
    assert.deepEqual(againstCC(outer(PLAIN, { before })), [[true, []], [true, slow ? [auto(4)] : []]], before);
  }
  assert.deepEqual(againstCC(outer(NESTED, { pragma: PIPELINE })), [[true, []], [true, [ii(4)]]]);
  assert.deepEqual(againstCC(outer(NESTED)), [[true, []], [true, [auto(6)]]]);
});

test('#9388 a return in the inner loop: the function\'s, at the iteration that makes it', { skip: noCC }, () => {
  const none = [[true, []], [true, []]];
  for (const before of ['', 'if ((a >> i) & 1)', 'if ((a >> i) & 4) return 7; if ((a >> i) & 1)']) {
    for (const pragma of ['', PIPELINE]) assert.deepEqual(againstCC(outer(RET, { before, pragma })), none, before);
  }
  assert.deepEqual(againstCC(outer(RET)), none);
  const said = [true, ["4 warning: #pragma HLS PIPELINE II=1: II=5 made (a 'continue' is in it)"]];
  assert.deepEqual(againstCC(outer(RET, { pragma: PIPELINE })), [said, said]);
});
