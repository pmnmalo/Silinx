// The run Quartus and Vivado share (server/vendor-run.js, #11032), with a tool made for the test: its folder generated, run.sh run with
// the steps and the tool's environment, the exact console, the reports written; an earlier run's reports cleared at the synthesis
// only; a tool that is not available, a failed step, reports that cannot be read. (Both tools' own: quartus.test.js, vivado.test.js.)
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, writeConfig, POSIX_ONLY } from './server-helpers.js';

const tmp = await scratchEnv('silinx-vendor-run-');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { runVendorFlow } = await import('../server/vendor-run.js');
const { createJob } = await import('../server/jobs.js');
await writeConfig({ mode: 'silinx' });

const RUN = 'echo "=== SILINX STEP synth ==="\necho "$ACME $@"\n[ -n "$ACME_FAILS" ] && { echo "=== SILINX FAILED synth (exit 3) ==="; exit 3; }\necho "=== SILINX DONE ==="\n';
let n = 0;
/** The job of a run of the tool Acme (its parts replaced by `own`): its lines after bash's own, its result, its error, what the tool was asked. */
async function run(own = {}, more = {}) {
  const buildDir = path.join(tmp, `b${++n}`), asked = [];
  fs.mkdirSync(buildDir);
  fs.writeFileSync(path.join(buildDir, 'run.sh'), RUN);
  const tool = {
    id: 'acme', name: 'Acme', vendorName: 'Acme Prime', device: 'part=a1', product: 'Image',
    generate: async () => ({ buildDir, top: 'top', files: ['top.prj', 'run.sh'], warnings: ['no pins'] }),
    runConfig: (cfg) => ({ ...cfg, mode: 'local' }),
    status: (cfg, helpers) => { asked.push(Object.keys(helpers).join(' ')); return { available: true, reason: 'Acme found' }; },
    clean: async (dir) => { asked.push(`clean ${path.basename(dir)}`); },
    env: () => ({ ACME: 'v1' }),
    sshOptions: () => ({}),
    collect: async (gen) => ({ top: gen.top, bit: { path: 'build/top.img' } }),
    ...own,
  };
  let error = null;
  const job = createJob('implement', (j) => runVendorFlow(j, tool, { project: { name: 'P', top: 'top' }, steps: ['synth', 'par'], ...more }).catch((e) => { error = e; throw e; }));
  while (job.status === 'running') await new Promise((r) => setTimeout(r, 5));
  return { job, error, asked, buildDir, lines: job.lines.filter((l) => !/^(\$ |\[|ERROR: )/.test(l)), reports: path.join(buildDir, 'reports.json') };
}
const HEAD = (dir) => ['Silinx implementation (Acme Prime): P top=top part=a1', 'WARNING: no pins', `Generated top.prj, run.sh in ${dir}`];

test('a run: the console, the steps and the environment given to run.sh, the reports written', { skip: POSIX_ONLY }, async () => {
  const { job, asked, buildDir, lines, reports } = await run();
  assert.equal(job.status, 'ok', job.error);
  assert.deepEqual(lines, [...HEAD(buildDir), 'Running the Acme flow in \'local\' mode: Acme found', '=== SILINX STEP synth ===', 'v1 synth par', '=== SILINX DONE ===', 'Image: build/top.img']);
  assert.deepEqual(asked, ['bash docker ssh tar', `clean ${path.basename(buildDir)}`]);
  assert.deepEqual(job.result, { buildDir, generated: ['top.prj', 'run.sh'], steps: ['synth', 'par'], warnings: ['no pins'], mode: 'local', reports: { top: 'top', bit: { path: 'build/top.img' } },
    completedSteps: ['synth'], failedStep: null, toolchain: 'acme', currentStep: null });
  assert.deepEqual(JSON.parse(fs.readFileSync(reports, 'utf8')), job.result.reports);
});

test('without the synthesis an earlier run\'s reports are kept; no programming file: "Flow finished."', { skip: POSIX_ONLY }, async () => {
  const { job, asked, lines } = await run({ collect: async () => ({}) }, { steps: ['par'] });
  assert.equal(job.status, 'ok', job.error);
  assert.deepEqual(asked, ['bash docker ssh tar']);
  assert.equal(lines.at(-1), 'Flow finished.');
});

test('the scripts alone: nothing asked of the tool, nothing run', async () => {
  const { job, asked, buildDir, lines, reports } = await run({}, { generateOnly: true });
  assert.equal(job.status, 'ok', job.error);
  assert.deepEqual(lines, [...HEAD(buildDir), 'Scripts generated only (generateOnly). Run build/run.sh on a machine with Acme.']);
  assert.deepEqual([asked, job.result.mode, fs.existsSync(reports)], [[], null, false]);
});

test('a tool that is not available: why, how to fix it, and the job\'s error with its result', async () => {
  const { job, error, asked, buildDir, lines } = await run({ status: () => ({ available: false, reason: 'no Acme here.', help: 'Install it.' }) });
  assert.equal(job.status, 'error');
  assert.deepEqual(lines, [...HEAD(buildDir), 'Acme is not available in mode \'local\': no Acme here.', 'How to fix: Install it.']);
  assert.equal(error.message, `Acme Prime not available (local mode): no Acme here. Configure it in Toolchain Settings (acme in ~/.silinx/config.json, PUT /api/toolchain), or run ${path.join(buildDir, 'run.sh')} on a machine with Acme.`);
  assert.deepEqual([error.result.mode, error.result.reports, asked], ['local', null, []]);
});

test('a failed step: its name and exit code, the reports still written; reports that cannot be read: a warning', { skip: POSIX_ONLY }, async () => {
  const failed = await run({ env: () => ({ ACME: 'v1', ACME_FAILS: '1' }) });
  assert.equal(failed.error.message, 'Acme flow failed in step \'synth\' (exit code 3)');
  assert.deepEqual([failed.error.result.failedStep, failed.error.result.completedSteps, fs.existsSync(failed.reports)], ['synth', [], true]);
  const unread = await run({ collect: async () => { throw new Error('bad report'); } });
  assert.equal(unread.job.status, 'ok', unread.job.error);
  assert.deepEqual(unread.lines.slice(-2), ['WARNING: report parsing failed: bad report', 'Flow finished.']);
  assert.equal(fs.existsSync(unread.reports), false);
});
