// The progress of a flow's run (#10853, server/flow-progress.js), read by one function for ISE, Quartus, Vivado and the open
// toolchain: a run that ends, one that fails, one stopped, and the lines that only look like a marker.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { progressReader } from '../server/flow-progress.js';

const run = lines => {
  const job = {}, result = { currentStep: null, completedSteps: [], failedStep: null }, read = progressReader(job, result);
  const seen = lines.map(l => { read(l); return result.currentStep; });
  return { job, result, seen };
};

test('a run that ends: each step completed when the next begins, the last at DONE', () => {
  const { job, result, seen } = run(['Started', '=== SILINX STEP synth ===', 'WARNING:Xst:1', '=== SILINX STEP par ===', '=== SILINX DONE ===']);
  assert.deepEqual(seen, [null, 'synth', 'synth', 'par', null]);
  assert.deepEqual(result, { currentStep: null, completedSteps: ['synth', 'par'], failedStep: null });
  assert.equal(job.result, result, 'the job shows the run\'s own result');
});

test('a run that fails: the step failed is not completed; one stopped keeps its step', () => {
  assert.deepEqual(run(['=== SILINX STEP synth ===', '=== SILINX STEP map ===', '=== SILINX FAILED map (exit code 2) ===']).result,
    { currentStep: null, completedSteps: ['synth'], failedStep: 'map' });
  assert.deepEqual(run(['=== SILINX STEP synth ===']).result, { currentStep: 'synth', completedSteps: [], failedStep: null });
});

test('a line that is no marker changes nothing, nor the job', () => {
  const { job, result } = run(['', ' === SILINX STEP synth ===', '=== SILINX STEP ===', '=== SILINX STEP synth', 'echo "=== SILINX DONE ==="', '=== silinx done ===']);
  assert.deepEqual([job, result], [{}, { currentStep: null, completedSteps: [], failedStep: null }]);
});

test('no flow reads the markers by a copy of its own', () => {
  for (const f of ['ise', 'vendor-run', 'open-flow']) {   // (vendor-run.js: Quartus's and Vivado's, #11032)
    const src = fs.readFileSync(new URL(`../server/${f}.js`, import.meta.url), 'utf8');
    assert.match(src, /const onLine = progressReader\(job, result\);/, f);
  }
  // (every module of server/ read: a flow's code moved to another is not lost, #11022)
  const server = new URL('../server/', import.meta.url), copies = fs.readdirSync(server).filter((f) => f.endsWith('.js') && /completedSteps\.push\(result\.currentStep\)/.test(fs.readFileSync(new URL(f, server), 'utf8')));
  assert.deepEqual(copies, ['flow-progress.js']);
});
