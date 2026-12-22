// The Errors / Warnings tabs' entries of the processes whose runs the UI tests do not reach (#4728): an implementation's
// job error said once (jobLog, "Process failed: <error>" its one entry, "see log" none), the user's own Stop
// information, not a warning; the elaboration errors given to setDiagnostics not listed again from their console
// lines; the constraints' quiet check not listing the open editors' problems twice; a summary "generated with errors"
// no entry; Rename Project's refusal information. (The console's runs themselves: test/ui/errors-tab-runs.test.js.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const read = (f) => readFileSync(new URL(`../web/js/${f}`, import.meta.url), 'utf8');

test('implement.js: the job\'s error said once, its failure one entry, the user\'s Stop information', () => {
  const src = read('implement.js');
  assert.match(src, /^import \{ jobLog \} from '\.\/job-log\.js';$/m);
  // (its lines as they come, only the line of the top Silinx writes for a lone Zynq drawn in the interface's language, #9683)
  assert.match(src, /const jl = jobLog\(\(l, o\) => track\.line\(l, \/ its PL's top \/\.test\(l\) \? \{ \.\.\.o, draw: appText \} : o\)\);\n\s+const res = await followJob\(job, jl\.line\);\n\s+jl\.end\(res\);/);
  assert.match(src, /R\.failed\(res\.error\);/);
  assert.match(read('console.js'), /failed: error => log\(`\\nProcess failed: \$\{error \|\| 'see log'\}`, 'err', \{ diag: !!error, draw: appText, \.\.\.own \}\)/);
  assert.match(src, /R\.stopped\(\);/);
  assert.match(read('console.js'), /stopped: \(\) => log\('\\nProcess stopped by the user\.', 'info', \{ draw: appText, \.\.\.own \}\)/);
  assert.match(src, /uiLog\('Stopping…', 'info'\)/);
  assert.doesNotMatch(src, /stopped by the user\.', 'warn'/);
  // (the quiet constraints' check: the console's, the simulation's (#4746) and the editors' entries left to
  // setDiagnostics, which keeps them)
  assert.match(src, /procState\.diags\.filter\(d => d\.source !== 'console' && d\.source !== 'sim' && d\.source !== 'editor' && d\.tool !== 'ConstraintSystem'\)/);
});

test('viewers.js: the elaboration errors listed by setDiagnostics only; "generated with errors" no entry', () => {
  const src = read('viewers.js');
  assert.match(src, /log\(line\(d\.message\), 'err', \{ diag: false, draw: \(\) => line\(drawnMessage\(d\)\) \}\);/);
  assert.match(src, /more error\(s\) in the Errors tab\.`, 'err', \{ diag: false \}\);/);
  assert.match(src, /generated with errors \(see Errors tab\)\.`, 'err', \{ diag: false \}\)/);
});

test('console.js: a run\'s header drops its previous entries; its result and SILINX FAILED no entries', () => {
  const src = read('console.js');
  assert.match(src, /procState\.diags = procState\.diags\.filter\(d => !\(d\.source === 'console' && d\.run === run\)\);/);   // (dropRun, #4749)
  assert.match(src, /if \(RUN_SUMMARY\.test\(line\)\) return;/);
  assert.match(readFileSync(new URL('../core/message.js', import.meta.url), 'utf8'), /if \(!m && \/=== SILINX FAILED\/\.test\(msg\.text\)\) return null;/);   // (entryOf, #4749)
  assert.match(read('project-rename.js'), /if \(no\) \{ logInfo\(`Rename Project: \$\{no\}\.`\); return; \}/);
});

// (#9493: said by each process's own code, the line stayed in English in Portuguese wherever its drawing was forgotten)
test('#9493 a failed job\'s result is a run\'s failed(), a stopped one\'s its stopped(), in every process: no other source writes the lines', () => {
  const dir = new URL('../web/js/', import.meta.url);
  const files = readdirSync(dir).filter((f) => f.endsWith('.js'));
  assert.deepEqual(files.filter((f) => /(?:log|line|end|say)\w*\([^\n]*Process failed: /i.test(read(f))), ['console.js']);
  for (const f of ['implement.js', 'bench-implement-ui.js', 'bench-build-ui.js', 'bench-firmware-ui.js', 'bench-program-ui.js', 'board-identify-ui.js', 'zynq-ps-ui.js']) assert.match(read(f), /R\.failed\(res\.error\);/, f);
  // (Run Regression's, no run of startRun's, says its own in the interface's language: uiLog)
  assert.deepEqual(files.filter((f) => /Process stopped by the user\./.test(read(f)) && !f.startsWith('i18n')), ['console.js', 'regression-run.js']);
  assert.match(read('regression-run.js'), /uiLog\('Process stopped by the user\.', 'info'\)/);
  for (const f of ['implement.js', 'bench-implement-ui.js', 'bench-build-ui.js', 'bench-firmware-ui.js', 'bench-program-ui.js', 'zynq-ps-ui.js']) assert.match(read(f), /if \((?:runState\.stopRequested|stopped)\) \{[\s\S]{0,700}?R\.stopped\(\);/, f);
});
