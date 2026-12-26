// server/ise.js split (#10853's phase 4): its scripts, its build folder and its runs in modules of their own, each used
// alone here; server/ise.js gives what it gave before, the very same functions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { POSIX_ONLY } from './server-helpers.js';
import * as scripts from '../server/ise-scripts.js';
import * as build from '../server/ise-build.js';
import * as run from '../server/ise-run.js';
import * as ise from '../server/ise.js';

test('server/ise.js exports what it did, the modules\' own functions', () => {
  assert.deepEqual(Object.keys(ise).sort(), ['ALL_STEPS', 'DOCKER_ISOLATION', 'SIM_MODELS', 'STEPS', 'circuitsOf', 'collectReports', 'generateBuild',
    'generatePrj', 'generateRunSh', 'generateUt', 'generateXst', 'leaveOutCircuitWarnings', 'normalizeSteps', 'parseMrp', 'parsePar', 'parsePwr', 'parseSyr',
    'parseTwr', 'partStrings', 'remoteDirFor', 'remoteFlowCommand', 'runDocker', 'runImplementation', 'runLocal', 'runPipe', 'runSsh', 'shQuote', 'sshParts',
    'unconstrainedPorts', 'viewSources']);
  for (const m of [scripts, build, run]) for (const [name, v] of Object.entries(m)) assert.equal(ise[name], v, name);
});

test('server/ise-scripts.js alone: the steps, the project file, the part, run.sh naming the top', () => {
  assert.deepEqual(scripts.normalizeSteps(['xst', 'bit']), ['synth', 'bitgen', 'prombit']);
  assert.equal(scripts.generatePrj([{ lang: 'vhdl', buildPath: 'src/a.vhd' }, { lang: 'verilog', buildPath: 'src/b.v' }]), 'vhdl work "src/a.vhd"\nverilog work "src/b.v"\n');
  const device = { family: 'spartan3e', part: 'xc3s500e', package: 'fg320', speed: '-4' };
  assert.equal(scripts.partStrings(device).xst, 'xc3s500e-4-fg320');
  assert.match(scripts.generateRunSh({ top: 'counter', device, hasUcf: true }), /run_step translate ngdbuild .* -uc counter\.ucf -p xc3s500e-fg320-4 counter\.ngc counter\.ngd/);
});

test('server/ise-build.js alone: a project\'s build folder, its sources and scripts, no warnings', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ise-modules-'));
  try {
    fs.writeFileSync(path.join(dir, 'top.v'), 'module top(input a, output y);\n  assign y = ~a;\nendmodule\n');
    fs.writeFileSync(path.join(dir, 'top.ucf'), 'NET "a" LOC = "L13";\nNET "y" LOC = "F12";\n');
    const project = { name: 'p', top: 'top', device: { family: 'spartan3e', part: 'xc3s500e', package: 'fg320', speed: '-4' }, files: [{ path: 'top.v', lang: 'verilog', role: 'design' }], constraints: 'top.ucf' };
    const gen = await build.generateBuild(project, dir, { steps: ['synth'] });
    assert.deepEqual([gen.warnings, gen.steps, gen.hasUcf], [[], ['synth'], true]);
    assert.deepEqual(gen.files.sort(), ['run.sh', 'top.prj', 'top.ucf', 'top.ut', 'top.xst', 'top_prom.ut']);
    for (const f of gen.files) assert.ok(fs.existsSync(path.join(gen.buildDir, f)), f);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('server/ise-run.js alone: two commands piped, the first non-zero exit code; the host\'s folder and its command', { skip: POSIX_ONLY }, async () => {
  const job = () => ({ procs: new Set(), cancelled: false, lines: [], log(l) { this.lines.push(l); } });
  const j = job();
  assert.equal(await run.runPipe(j, ['echo', ['one two']], ['cat', []]), 0);
  assert.deepEqual([j.lines, j.procs.size], [['$ echo \'one two\' | cat', 'one two'], 0]);
  assert.equal(await run.runPipe(job(), ['echo', ['x']], ['sh', ['-c', 'cat > /dev/null; exit 3']]), 3);
  const cfg = { ssh: { host: 'h' } };
  assert.equal(run.remoteDirFor(cfg, 'p'), 'silinx-build/p');
  assert.equal(run.remoteFlowCommand(cfg, 'silinx-build/p', ['synth']), 'cd silinx-build/p && bash run.sh synth');
});
