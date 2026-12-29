// The workflows' hardening (the CI audit of 2026-10-17): what each job may do with its token, and what the
// self-hosted runner (the ISE machine) runs with.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import './git-env.js';   // (git's own variables taken out, #10549)
import { isWorkflowFile, workflowFiles, checkoutLayout, plainScalarProblems } from './workflows-lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, '.github/workflows');
const FILES = workflowFiles(DIR);
const read = f => fs.readFileSync(path.join(DIR, f), 'utf8');
// whether jq is there (usability.yml's plan makes its matrix with it, #6927)
const HAS_JQ = spawnSync('jq', ['--version']).status === 0;

test('workflows: the files checked are the .yml and the .yaml ones, as GitHub runs both (#1438)', () => {
  for (const f of ['ci.yml', 'ise.yaml', 'a.b.yml']) assert.ok(isWorkflowFile(f), f);
  for (const f of ['README.md', 'ci.yml.bak', 'ci.json', 'yml', '.yml.txt']) assert.ok(!isWorkflowFile(f), f);
  assert.ok(FILES.includes('ise.yml') && FILES.includes('quality.yml'));
  assert.deepEqual(FILES, fs.readdirSync(DIR).filter(isWorkflowFile).sort());
});

// the YAML files GitHub reads: the workflows, the repository's actions, Dependabot's
const YAML_FILES = [...FILES.map(f => path.join(DIR, f)),
  ...fs.readdirSync(path.join(ROOT, '.github/actions')).map(d => path.join(ROOT, '.github/actions', d, 'action.yml')).filter(f => fs.existsSync(f)),
  path.join(ROOT, '.github/dependabot.yml')];
const HAS_RUBY = spawnSync('ruby', ['-ryaml', '-e', '1']).status === 0;

test('workflows: no plain scalar YAML refuses, a value holding ": " unquoted (#9233: ise.yml rejected, no ISE run)', () => {
  for (const f of YAML_FILES) assert.deepEqual(plainScalarProblems(fs.readFileSync(f, 'utf8')), [], path.relative(ROOT, f));
  // the line of #9233 (ise.yml's vivado input, e0017e1d), and the other shapes of it
  const bad = '        description: The Vivado tests too, after the ISE tests (many hours: every example on every 7-series board)';
  const wf = l => `on:\n  workflow_dispatch:\n    inputs:\n      vivado:\n${l}\n        type: boolean\n`;
  assert.deepEqual(plainScalarProblems(wf(bad)), [{ line: 5, text: bad.trim() }]);
  for (const l of ['      - run: echo a: b', '      - name: a: b', '        run: echo done:', '    - a: b c: d', '      - echo a: b'])
    assert.equal(plainScalarProblems(wf(l)).length, 1, l);
  // what YAML accepts: quoted, ":" not followed by a space, a comment's, a block scalar's lines, a flow's, a key alone
  for (const l of [bad.replace('description: ', "description: '") + "'", bad.replace('description: ', 'description: "') + '"',
    '        run: echo a:b https://x.y/z', '        uses: actions/checkout@3d3c # v7: pinned', '        # a: b', '        env:',
    '        run: |\n          echo a: b\n          x: y', '        description: >-\n          a: b', '        os: [ubuntu-latest, "a: b"]',
    "        if: ${{ github.event_name == 'schedule' }}"])
    assert.deepEqual(plainScalarProblems(wf(l)), [], l);
});

test('workflows: every YAML file GitHub reads parses with a real YAML parser (#9233)', { skip: !HAS_RUBY && 'no Ruby (its Psych is the parser; GitHub\'s runners have it)' }, () => {
  const parse = f => spawnSync('ruby', ['-ryaml', '-e', 'YAML.load_file(ARGV[0])', f], { encoding: 'utf8' });
  // (not dependabot.yml: Psych reads YAML 1.1, which refuses its flow lists' "version-update:semver-major", YAML 1.2's plain
  // scalars, as Dependabot reads them)
  for (const f of YAML_FILES.filter(f => !f.endsWith('dependabot.yml'))) assert.equal(parse(f).stderr, '', path.relative(ROOT, f));
  // the parser refuses #9233's line
  const tmp = fs.mkdtempSync(path.join(ROOT, 'test', '.yaml-'));
  try {
    const f = path.join(tmp, 'ise.yml');
    fs.writeFileSync(f, 'on:\n  workflow_dispatch:\n    inputs:\n      vivado:\n        description: The Vivado tests too (many hours: every example)\n');
    assert.match(parse(f).stderr, /mapping values are not allowed/);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

/** The jobs of a workflow: { name: [its lines] } (two-space keys under jobs:). */
export function jobs(yml) {
  const body = yml.slice(yml.indexOf('\njobs:\n') + 7);
  const out = {};
  let name = null;
  for (const line of body.split('\n')) {
    const m = line.match(/^  ([\w-]+):$/);
    if (m) out[name = m[1]] = [];
    else if (name && /^ {4}/.test(line)) out[name].push(line);
  }
  return out;
}

/** A job's permissions block: { scope: level }, null when it has none. */
function permissions(lines) {
  const at = lines.indexOf('    permissions:');
  if (at < 0) return null;
  const out = {};
  for (const l of lines.slice(at + 1)) {
    const m = l.match(/^ {6}([\w-]+): (\w+)/);
    if (!m) break;
    out[m[1]] = m[2];
  }
  return out;
}

test('workflows: the jobs parsed', () => {
  assert.deepEqual(Object.keys(jobs(read('quality.yml'))), ['changes', 'goals', 'xc7', 'compare', 'publish', 'report']);
  assert.deepEqual(permissions(jobs(read('quality.yml')).report), { actions: 'read', checks: 'read', contents: 'read', issues: 'write' });
});

test('workflows: the self-hosted runner only for main, read-only, without the checkout\'s credentials (#412)', () => {
  const selfHosted = [];
  for (const f of FILES) {
    const yml = read(f);
    for (const [name, lines] of Object.entries(jobs(yml))) {
      // (runs-on as a mapping, labels: / group: under it: the self-hosted check below refuses it, #3037)
      if (!lines.some(l => /^ {4}runs-on: .*self-hosted/.test(l) || /^ {4}runs-on:\s*(#.*)?$/.test(l))) continue;
      selfHosted.push(`${f}:${name}`);
      // never a pull request's code: scheduled or by hand, main only
      assert.doesNotMatch(yml.slice(0, yml.indexOf('\njobs:\n')), /pull_request|push:|workflow_run/, f);
      assert.ok(lines.some(l => l.includes("github.repository_id == '1407836659' && github.ref == 'refs/heads/main'")), `${f}:${name} main only`);
      // a read-only token, none kept in the work folder
      for (const [scope, level] of Object.entries(permissions(lines) || {})) assert.equal(level, 'read', `${f}:${name} ${scope}`);
      assert.doesNotMatch(yml.slice(0, yml.indexOf('\njobs:\n')), /^ {2}[\w-]+: write$/m, `${f}: no writing permission for the workflow`);
      const body = lines.join('\n');
      const checkouts = body.match(/uses: actions\/checkout@.+/g) || [];
      assert.ok(checkouts.length, `${f}:${name}`);
      assert.equal((body.match(/uses: actions\/checkout@.+\n\s+with:\n(?:\s+\w[\w-]*: .*\n)*?\s+persist-credentials: false/g) || []).length, checkouts.length, `${f}:${name} persist-credentials: false`);
      assert.doesNotMatch(body, /git push|GITHUB_TOKEN|GH_TOKEN|github\.token/, `${f}:${name} no token used`);
    }
  }
  assert.deepEqual(selfHosted, ['ise.yml:ise', 'ise.yml:vivado', 'quality.yml:xc7', 'quality.yml:compare']);
});

// GitHub's own runners: the only labels a job may run on, but the ISE runner's
const HOSTED = /^(ubuntu|macos|windows)-[\w.]+$/;
const SELF_HOSTED = '[self-hosted, ise]';
// the events that run only code already on the repository's branches (a pull request's own workflow files
// run on pull_request, pull_request_target, and on push / workflow_run / workflow_call from its branch)
const SELF_HOSTED_EVENTS = ['schedule', 'workflow_dispatch'];
const SELF_HOSTED_IF = "(github.event_name == 'schedule' || github.event_name == 'workflow_dispatch') && github.repository_id == '1407836659' && github.ref == 'refs/heads/main'";

// The project's own Mac for CI's macOS parts (#11442): two jobs only, each as it is written here. ci.yml's unit, whose workflow
// runs on tags, main's schedule and by hand, never a pull request; and the probe it starts on main
const CI_MAC_UNIT = "${{ matrix.os == 'macos-latest' && github.run_attempt == 1 && contains(fromJSON(needs.parts.outputs.mac || '[]'), matrix.shard) && 'ci-mac' || matrix.os }}";
const CI_MAC_PROBE_IF = "    if: github.repository_id == '1407836659' && github.ref == 'refs/heads/main'";

/** The line of the key a job's line i is under (the nearest line above it with less indentation), '' if none. */
function parentOf(lines, i) {
  const indent = lines[i].search(/\S/);
  for (let k = i - 1; k >= 0; k--) if (lines[k].trim() && lines[k].search(/\S/) < indent) return lines[k];
  return '';
}

/** What could send a pull request's code to the self-hosted ISE runner in a workflow: [problem] (#482). */
export function selfHostedProblems(f, yml) {
  const problems = [];
  const head = yml.slice(0, yml.indexOf('\njobs:\n'));
  const events = [...(/\non:\n((?: {2}.*\n|\s*\n)*)/.exec(head + '\n')?.[1] ?? '').matchAll(/^ {2}([\w-]+):/gm)].map(m => m[1]);
  for (const [name, lines] of Object.entries(jobs(yml))) {
    const body = lines.join('\n');
    const runsOn = lines.map(l => /^ {4}runs-on: (.*)$/.exec(l)?.[1]).filter(Boolean);
    // runs-on as a mapping (its labels: / group: on the lines below it, or { … } on its line): a runner group or
    // labels the checks below do not read, refused whatever it names (#3037)
    const mapping = lines.some(l => /^ {4}runs-on:\s*(#.*)?$/.test(l)) || runsOn.some(r => r.trim().startsWith('{'))
      || lines.some((l, i) => /^\s+(labels|group):/.test(l) && /^ {4}\S/.test(parentOf(lines, i)) && !/^ {4}concurrency:\s*$/.test(parentOf(lines, i)));
    if (mapping) { problems.push(`${f}:${name}: runs-on as a mapping (labels:, group:): GitHub's runners, or ${SELF_HOSTED}, on its line`); continue; }
    // a job calling a reusable workflow: one of the repository's (checked on its own: those have no self-hosted job)
    const uses = lines.map(l => /^ {4}uses: (.*)$/.exec(l)?.[1]).find(Boolean);
    if (uses && !/^\.\/\.github\/workflows\/[\w-]+\.yml$/.test(uses)) problems.push(`${f}:${name}: a reusable workflow from elsewhere (${uses})`);
    if (!runsOn.length) continue;
    const on = runsOn[0].trim();
    let labels;
    if (/ci-mac/.test(on)) {
      const ok = f === 'ci.yml' && name === 'unit' ? on === CI_MAC_UNIT && events.every(e => ['push', 'schedule', 'workflow_dispatch'].includes(e)) && !/^ {4}branches/m.test(head)
        : f === 'ci-mac-probe.yml' && name === 'probe' && on === 'ci-mac' && events.join() === 'workflow_dispatch' && lines.includes(CI_MAC_PROBE_IF) && /\npermissions:\n {2}contents: read(\n(?! )|$)/.test(head) && !/uses:/.test(body);
      if (!ok) problems.push(`${f}:${name}: on the CI Mac (${on}), but for ci.yml's unit and its probe as they are (#11442)`);
      continue;
    }
    if (on === '${{ matrix.os }}') {
      // the matrix's operating systems: GitHub's runners only, whatever the event
      const os = lines.map(l => /^ {8}os: (.*)$/.exec(l)?.[1]).find(Boolean) ?? '';
      labels = [...os.matchAll(/[\w.-]+-[\w.]+|self-hosted|\bise\b/g)].map(m => m[0]);
      if (!labels.length) problems.push(`${f}:${name}: runs-on ${on} without a matrix of runners`);
    } else if (on.includes('${{')) {
      problems.push(`${f}:${name}: runs-on from an expression (${on})`);
      continue;
    } else labels = on.replace(/^\[|\]$/g, '').split(',').map(s => s.trim());
    if (labels.every(l => HOSTED.test(l))) continue;
    if (on !== SELF_HOSTED) { problems.push(`${f}:${name}: runs-on ${on} (GitHub's runners, or ${SELF_HOSTED})`); continue; }
    // the ISE runner: scheduled or by hand only, on main, from this repository (not a fork)
    const other = events.filter(e => !SELF_HOSTED_EVENTS.includes(e));
    if (other.length) problems.push(`${f}:${name}: on the self-hosted runner, the workflow also runs on ${other.join(', ')}`);
    // (or after a job of its own whatever that one's result, #3834: !cancelled() added, the rest the same; gated by
    // another job of the workflow than changes, as ise.yml's vivado by vivado-changes, #9222)
    if (!lines.some(l => l === `    if: needs.changes.outputs.run == 'true' && ${SELF_HOSTED_IF}` || l === `    if: ${SELF_HOSTED_IF}`
      || /^ {4}if: \$\{\{ !cancelled\(\) && needs\.[\w-]+\.outputs\.run == 'true' && (.*) \}\}$/.exec(l)?.[1] === SELF_HOSTED_IF))
      problems.push(`${f}:${name}: on the self-hosted runner without the guard of its event and ref (${SELF_HOSTED_IF})`);
    if (/pull_request|github\.head_ref|\bref: /.test(body)) problems.push(`${f}:${name}: on the self-hosted runner, a pull request's ref`);
  }
  return problems;
}

test('workflows: no pull request\'s code can reach the self-hosted ISE runner (#482)', () => {
  // the repository's workflows: only ise.yml and quality.yml use it, scheduled or by hand, on main
  for (const f of FILES) assert.deepEqual(selfHostedProblems(f, read(f)), [], f);
  const users = FILES.filter(f => /^\s*(runs-on|os):.*(self-hosted|\bise\b)/m.test(read(f)));
  assert.deepEqual(users, ['ise.yml', 'quality.yml']);

  // the checker itself, on workflows that would send a pull request's code there
  const job = (runsOn, extra = '') => `    runs-on: ${runsOn}\n    timeout-minutes: 5\n${extra}    steps:\n      - run: make\n`;
  const wf = (on, ...js) => `name: X\non:\n${on}permissions:\n  contents: read\njobs:\n${js.map((j, i) => `  j${i}:\n${j}`).join('')}`;
  const SCHED = '  schedule:\n    - cron: \'0 0 * * *\'\n  workflow_dispatch:\n';
  const GUARD = `    if: ${SELF_HOSTED_IF}\n`;
  assert.deepEqual(selfHostedProblems('ok.yml', wf(SCHED, job(SELF_HOSTED, GUARD), job('ubuntu-latest'))), []);
  assert.deepEqual(selfHostedProblems('pr.yml', wf('  pull_request:\n' + SCHED, job(SELF_HOSTED, GUARD))),
    ['pr.yml:j0: on the self-hosted runner, the workflow also runs on pull_request']);
  assert.deepEqual(selfHostedProblems('prt.yml', wf('  pull_request_target:\n    branches: [main]\n', job(SELF_HOSTED, GUARD))),
    ['prt.yml:j0: on the self-hosted runner, the workflow also runs on pull_request_target']);
  for (const on of ['  push:\n', '  workflow_call:\n', '  workflow_run:\n    workflows: [CI]\n', '  issue_comment:\n'])
    assert.equal(selfHostedProblems('e.yml', wf(on + SCHED, job(SELF_HOSTED, GUARD))).length, 1, on);
  // (#3834: after another job whatever its result, the same guard; a guard with an || not)
  assert.deepEqual(selfHostedProblems('nc.yml', wf(SCHED, job(SELF_HOSTED, `    if: \${{ !cancelled() && needs.changes.outputs.run == 'true' && ${SELF_HOSTED_IF} }}\n`))), []);
  assert.equal(selfHostedProblems('or.yml', wf(SCHED, job(SELF_HOSTED, `    if: \${{ !cancelled() || needs.changes.outputs.run == 'true' && ${SELF_HOSTED_IF} }}\n`))).length, 1);
  // (#9222: gated by another job's output, the guard the same; a job's name with no more than letters, digits and -)
  assert.deepEqual(selfHostedProblems('nc.yml', wf(SCHED, job(SELF_HOSTED, `    if: \${{ !cancelled() && needs.vivado-changes.outputs.run == 'true' && ${SELF_HOSTED_IF} }}\n`))), []);
  assert.equal(selfHostedProblems('nc.yml', wf(SCHED, job(SELF_HOSTED, `    if: \${{ !cancelled() && needs.a || b.outputs.run == 'true' && ${SELF_HOSTED_IF} }}\n`))).length, 1);
  assert.deepEqual(selfHostedProblems('noif.yml', wf(SCHED, job(SELF_HOSTED))), [`noif.yml:j0: on the self-hosted runner without the guard of its event and ref (${SELF_HOSTED_IF})`]);
  assert.deepEqual(selfHostedProblems('ref.yml', wf(SCHED, job(SELF_HOSTED, GUARD + '    env:\n      R: ${{ github.head_ref }}\n'))), ['ref.yml:j0: on the self-hosted runner, a pull request\'s ref']);
  // other ways to name the runner: its labels in another order or alone, a matrix, an expression
  for (const runsOn of ['self-hosted', '[ise]', '[ise, self-hosted]', '[self-hosted, linux]'])
    assert.match(selfHostedProblems('l.yml', wf('  pull_request:\n', job(runsOn)))[0], /runs-on .* \(GitHub's runners, or \[self-hosted, ise\]\)/, runsOn);
  assert.equal(selfHostedProblems('m.yml', wf('  pull_request:\n', `    strategy:\n      matrix:\n        os: [ubuntu-latest, self-hosted]\n${job('${{ matrix.os }}')}`)).length, 1);
  assert.deepEqual(selfHostedProblems('m.yml', wf('  pull_request:\n', `    strategy:\n      matrix:\n        os: [ubuntu-latest, windows-latest]\n${job('${{ matrix.os }}')}`)), []);
  assert.deepEqual(selfHostedProblems('x.yml', wf('  pull_request:\n', job('${{ inputs.runner }}'))), ['x.yml:j0: runs-on from an expression (${{ inputs.runner }})']);
  assert.deepEqual(selfHostedProblems('u.yml', wf('  pull_request:\n', '    uses: someone/else/.github/workflows/x.yml@main\n')), ['u.yml:j0: a reusable workflow from elsewhere (someone/else/.github/workflows/x.yml@main)']);
  // the CI Mac (#11442): no other job, workflow, event or expression
  for (const [f, on, runsOn] of [['pr.yml', '  pull_request:\n', 'ci-mac'], ['pr.yml', SCHED, '[ci-mac]'], ['ci.yml', '  pull_request:\n', 'ci-mac'], ['ci-mac-probe.yml', '  pull_request:\n', 'ci-mac'], ['pr.yml', '  pull_request:\n', CI_MAC_UNIT]])
    assert.equal(selfHostedProblems(f, wf(on, job(runsOn))).length, 1, `${f} ${runsOn}`);
  const CI = read('ci.yml'), PROBE = read('ci-mac-probe.yml');
  for (const [f, yml, a, b] of [['ci.yml', CI, "  schedule:\n", "  pull_request:\n  schedule:\n"], ['ci.yml', CI, "    tags: ['v*'", "    branches: [main]\n    tags: ['v*'"], ['ci.yml', CI, 'github.run_attempt == 1 && contains', 'contains'],
    ['ci-mac-probe.yml', PROBE, CI_MAC_PROBE_IF + '\n', ''], ['ci-mac-probe.yml', PROBE, '  contents: read', '  contents: write'], ['ci-mac-probe.yml', PROBE, '      - run: sw_vers', '      - uses: a/b@c'], ['ci-mac-probe.yml', PROBE, '  workflow_dispatch:\n', '  push:\n  workflow_dispatch:\n']]) {
    assert.ok(yml.includes(a), a);
    assert.equal(selfHostedProblems(f, yml.replace(a, b)).length, 1, `${f}: ${b}`);
  }
  // runs-on as a mapping: its labels or its runner group on the lines below it, or { … } on its line (#3037)
  const MAPPING = 'runs-on as a mapping (labels:, group:): GitHub\'s runners, or [self-hosted, ise], on its line';
  for (const runsOn of ['\n      labels: [self-hosted, ise]', '\n      group: ise', '\n      group: ise\n      labels: [self-hosted]', '  # the runner\n      labels: ise', '{ group: ise }', '{ labels: [self-hosted, ise] }']) {
    assert.deepEqual(selfHostedProblems('g.yml', wf('  pull_request:\n', job(runsOn))), [`g.yml:j0: ${MAPPING}`], runsOn);
    assert.deepEqual(selfHostedProblems('g.yml', wf(SCHED, job(runsOn, GUARD))), [`g.yml:j0: ${MAPPING}`], runsOn);
  }
  // not one: a job's own concurrency group, the labels of a step's input, on GitHub's runner
  assert.deepEqual(selfHostedProblems('c.yml', wf('  pull_request:\n', job('ubuntu-latest', '    concurrency:\n      group: x-${{ github.ref }}\n      cancel-in-progress: true\n'))), []);
  assert.deepEqual(selfHostedProblems('c.yml', wf(SCHED, job(SELF_HOSTED, GUARD + '    concurrency:\n      group: ise\n'))), []);
  assert.deepEqual(selfHostedProblems('c.yml', wf('  pull_request:\n', job('ubuntu-latest') + '      - uses: actions/labeler@x\n        with:\n          labels: a\n          group: b\n')), []);
});

test('workflows: a pull request\'s job with a writing token runs the base\'s scripts at the root, the pull request under head/ (#3038)', () => {
  for (const f of ['yosys-update.yml', 'nextpnr-update.yml'])
    assert.deepEqual(checkoutLayout(jobs(read(f)).check.join('\n')), { base: '', head: 'head', clean: true }, f);
  // the checker itself: the old layout (the pull request at the root, where a bare import of base/scripts resolves),
  // the check missing or after node, the check of another folder
  const co = (ref, at) => `      - uses: actions/checkout@x\n        with:\n${ref ? '          ref: ${{ github.event.pull_request.base.sha }}\n' : ''}${at ? `          path: ${at}\n` : ''}          persist-credentials: false\n`;
  const job = (...steps) => `    runs-on: ubuntu-latest\n    steps:\n${steps.join('')}`;
  const TEST = '      - run: test ! -e node_modules\n', NODE = '      - run: node scripts/x.mjs versions package.json head/package.json\n';
  assert.deepEqual(checkoutLayout(job(co(true), co(false, 'head'), TEST, NODE)), { base: '', head: 'head', clean: true });
  assert.deepEqual(checkoutLayout(job(co(false), co(true, 'base'), '      - run: node base/scripts/x.mjs\n')), { base: 'base', head: '', clean: false });
  assert.deepEqual(checkoutLayout(job(co(false), co(true, 'base'), '      - run: test ! -e base/node_modules\n', '      - run: node base/scripts/x.mjs\n')), { base: 'base', head: '', clean: true });
  assert.deepEqual(checkoutLayout(job(co(true), co(false, 'head'), NODE)), { base: '', head: 'head', clean: false });
  assert.deepEqual(checkoutLayout(job(co(true), co(false, 'head'), NODE, TEST)), { base: '', head: 'head', clean: false });
  assert.deepEqual(checkoutLayout(job(co(true), co(false, 'head'), '      - run: test ! -e head/node_modules\n', NODE)), { base: '', head: 'head', clean: false });
});

test('workflows: the weekly comparisons\' results pushed from GitHub\'s runner, each after its passing comparison (#412, #3834)', () => {
  const j = jobs(read('quality.yml'));
  const publish = j.publish.join('\n');
  assert.match(publish, /^ {4}needs: \[compare, xc7\]$/m);
  // (only when a comparison passed, its --guard; each one's files only when it did)
  assert.match(publish, /^ {4}if: \$\{\{ !cancelled\(\) && \(needs\.compare\.result == 'success' \|\| needs\.xc7\.result == 'success'\) \}\}$/m);
  assert.match(publish, /- if: needs\.compare\.result == 'success'\n\s+uses: actions\/download-artifact@.+\n\s+with:\n\s+name: quality-results\n/);
  assert.match(publish, /- if: needs\.xc7\.result == 'success'\n\s+uses: actions\/download-artifact@.+\n\s+with:\n\s+name: quality-xc7\n/);
  for (const f of ['test/xc7-vivado-comparison.json', 'docs/TOOLCHAIN.md']) assert.match(publish, new RegExp(`git add .*${f.replace(/[./]/g, '\\$&')}`), f);
  assert.match(publish, /jq -e '\.boards \| type == "object"' "\$R\/test\/xc7-vivado-comparison\.json"/);
  // the 7-series' comparison first, the ISE comparison after it whatever its result; its results guarded, its artifact
  const xc7 = j.xc7.join('\n');
  assert.match(xc7, /^ {4}needs: changes$/m);
  assert.match(xc7, /SILINX_ISE_HOST: local/);
  assert.match(xc7, /run: node scripts\/xc7-vivado-compare\.mjs --guard --update$/m);
  assert.match(xc7, /uses: actions\/upload-artifact@.+\n\s+with:\n\s+name: quality-xc7\n\s+path: \|\n\s+test\/xc7-vivado-comparison\.json\n\s+docs\/TOOLCHAIN\.md/);
  assert.match(xc7, /^ {4}timeout-minutes: 360$/m);
  assert.match(j.compare.join('\n'), /^ {4}needs: \[changes, xc7, goals\]\n {4}if: \$\{\{ !cancelled\(\) && needs\.changes\.outputs\.run == 'true' && /m);
  assert.match(publish, /^ {4}runs-on: ubuntu-latest$/m);
  assert.deepEqual(permissions(j.publish), { contents: 'write' });
  assert.match(publish, /uses: actions\/download-artifact@.+\n\s+with:\n\s+name: quality-results/);
  assert.match(publish, /git push -q -f origin HEAD:refs\/heads\/quality-results/);
  // the artifact the compare job uploads holds the files the publish job commits
  const compare = j.compare.join('\n');
  // (each part of the comparison that compared replaces it, #3297)
  assert.match(compare, /- if: always\(\) && steps\.what\.outputs\.skip != 'true'\n\s+uses: actions\/upload-artifact@.+\n\s+with:\n\s+name: quality-results\n\s+overwrite: true\n\s+path: \|\n\s+test\/designs-corpus\/ise-comparison\.json\n\s+docs\/QUALITY\.md/);
  for (const f of ['test/designs-corpus/ise-comparison.json', 'docs/QUALITY.md']) assert.match(publish, new RegExp(`git add .*${f.replace(/[./]/g, '\\$&')}`), f);
  assert.match(compare, /compare-ise\.mjs .* --guard/);
  // #2498: the comparison passed 15 hours (14h13m on 2026-10-25)
  assert.match(compare, /^ {4}timeout-minutes: 1200$/m);
});

/** The run: scripts of a workflow: [{ line, script }] (one line, or a block | / >). */
export function runScripts(yml) {
  const lines = yml.split('\n'), out = [];
  lines.forEach((l, i) => {
    const m = l.match(/^(\s*)(?:- )?run: (.*)$/);
    if (!m) return;
    const indent = m[1].length + (l.trimStart().startsWith('- ') ? 2 : 0);
    // (not a job's output named run: its parent key is outputs:)
    let p = i - 1;
    while (p >= 0 && (!lines[p].trim() || lines[p].search(/\S/) >= m[1].length)) p--;
    if (p >= 0 && /^\s*outputs:$/.test(lines[p])) return;
    if (!/^[|>][-+]?$/.test(m[2])) return out.push({ line: i + 1, script: m[2] });
    const body = [];
    for (let k = i + 1; k < lines.length && (!lines[k].trim() || lines[k].search(/\S/) > indent); k++) body.push(lines[k]);
    out.push({ line: i + 1, script: body.join('\n') });
  });
  return out;
}

test('workflows: the run: scripts parsed', () => {
  const yml = 'jobs:\n  a:\n    outputs:\n      run: ${{ steps.c.outputs.run }}\n    steps:\n      - run: echo "$A"\n        env:\n          A: ${{ x }}\n      - name: b\n        run: |\n          one\n\n          two ${{ y }}\n      - run: three\n';
  assert.deepEqual(runScripts(yml), [{ line: 6, script: 'echo "$A"' }, { line: 10, script: '          one\n\n          two ${{ y }}' }, { line: 14, script: 'three' }]);
});

test('workflows: explicit permissions, and no ${{ }} expression inside a run: script (#413)', () => {
  for (const f of FILES) {
    const yml = read(f);
    // the token's permissions said by every workflow, not the repository's default
    assert.match(yml.slice(0, yml.indexOf('\njobs:\n')), /^permissions:\n {2}[\w-]+: (read|write)\b/m, `${f}: permissions`);
    // a value goes into a script through env:, never pasted into it (an injection: a pull request's package.json,
    // an input typed by hand)
    for (const { line, script } of runScripts(yml)) assert.doesNotMatch(script, /\$\{\{/, `${f}:${line}`);
  }
  for (const f of ['ci.yml', 'nightly.yml']) assert.match(read(f), /\npermissions:\n {2}contents: read\n/, f);
});

test('workflows: none runs on pull_request_target, a writing token for a pull request (#9651)', () => {
  // (the comments may name it)
  for (const f of FILES) assert.doesNotMatch(read(f).replace(/(^|\s)#.*$/gm, ''), /pull_request_target/, f);
});

test('workflows: every job has a time limit; the Playwright browsers cached by its version (#415)', () => {
  for (const f of FILES)
    for (const [name, lines] of Object.entries(jobs(read(f))))
      // (a job that calls a reusable workflow has none: its jobs have theirs)
      assert.ok(lines.some(l => /^ {4}timeout-minutes: \d+$/.test(l) || /^ {4}uses: \.\/\.github\/workflows\//.test(l)), `${f}:${name}: timeout-minutes (else 360 minutes)`);
  // every job that installs Playwright's browsers restores them first, keyed on the version that picks them
  const j = jobs(read('ci.yml'));
  const installs = Object.entries(j).filter(([, lines]) => lines.some(l => /npx playwright install/.test(l)));
  assert.deepEqual(installs.map(([n]) => n).sort(), ['browsers', 'webkit-standalone']);
  for (const [name, lines] of installs) {
    const body = lines.join('\n');
    // (a job per browser, #5170: its matrix's browser, $BROWSER, in the install and in the keys)
    const installed = /npx playwright install --with-deps ([\w ]+?|"\$BROWSER")(?: &&|;|\n|$)/.exec(body)[1];
    const browsers = [installed === '"$BROWSER"' ? '${{ matrix.browser }}' : installed.split(' ').join('-')];
    const cache = /uses: actions\/cache@.+\n\s+with:\n\s+path: ~\/\.cache\/ms-playwright\n\s+key: (.+)/.exec(body);
    assert.ok(cache, name);
    assert.equal(cache[1], `playwright-\${{ runner.os }}-${browsers.join('-')}-\${{ hashFiles('node_modules/playwright-core/package.json') }}`, name);
    assert.ok(body.indexOf('ms-playwright') > body.indexOf('npm ci') && body.indexOf('ms-playwright') < body.indexOf('npx playwright install'), `${name}: after npm ci (the key's file), before the install`);
    // the system's packages: apt's downloads restored for the runner's image before the install, saved after it
    // (before the tests, which may fail), and an install that stalls stopped and run once more (#2921, #2939)
    const key = `apt-${browsers.join('-')}-\${{ steps.image.outputs.key }}`;
    const restore = body.indexOf(`uses: actions/cache/restore@`), install = body.indexOf('npx playwright install');
    const save = body.indexOf(`- if: steps.apt.outputs.cache-hit != 'true'\n        uses: actions/cache/save@`), tests = body.search(/run: npm run test:/);
    assert.match(body, /- id: image\n\s+run: echo "key=\$ImageOS-\$ImageVersion" >> "\$GITHUB_OUTPUT"/, name);
    assert.ok(restore > 0 && restore < install && install < save && save < tests, `${name}: restore, install, save, tests`);
    assert.ok(body.slice(restore, install).includes(`path: ~/apt-archives\n          key: ${key}\n          restore-keys: apt-${browsers.join('-')}-\n`), name);
    assert.ok(body.slice(save, tests).includes(`path: ~/apt-archives\n          key: ${key}\n`), name);
    assert.match(body, /Dir::Cache::Archives "%s";.*' ~\/apt-archives/, name);
    assert.match(body, /for attempt in 1 2; do\n\s+if timeout 10m npx playwright install /, name);
    assert.match(body, /npx playwright install [^\n]+\n(?:.*\n){6}\s+exit 1\n\s+timeout-minutes: 25\n/, `${name}: the step's limit past its two attempts`);
    // (a stopped attempt's apt-get, root's, which timeout does not stop, stopped and waited for before dpkg's repair and
    // the next attempt: it kept dpkg's lock, #8563)
    assert.match(body, /\n\s+sudo pkill -x apt-get \|\| true\n\s+while pgrep -x apt-get > \/dev\/null \|\| pgrep -x dpkg > \/dev\/null; do sleep 2; done\n\s+sudo dpkg --configure -a\n\s+done\n/, name);
  }
  // the browsers job's limit past its steps' own (the install's 25 minutes, the tests' 30), so a step's fires
  assert.match(j.browsers.join('\n'), /^ {4}timeout-minutes: 60$/m);
});

test('workflows: one setup for the jobs that run the repository\'s code, the action of the repository (#417)', () => {
  const action = fs.readFileSync(path.join(ROOT, '.github/actions/setup/action.yml'), 'utf8');
  assert.match(action, /\nruns:\n  using: composite\n  steps:\n    - uses: actions\/setup-node@.+\n      with:\n        node-version: 22\n        cache: \$\{\{ inputs\.npm-cache == 'true' && 'npm' \|\| '' \}\}\n    - run: npm ci\n      shell: bash\n/);
  let n = 0;
  for (const f of FILES) {
    for (const [name, lines] of Object.entries(jobs(read(f)))) {
      const body = lines.join('\n');
      // npm ci is the action's, after the job's checkout; setup-node alone only where no npm ci follows
      assert.doesNotMatch(body, /setup-node@.+\n(?:\s+with:\n(?:\s+[\w-]+: .*\n)*)?\s+- run: npm ci/, `${f}:${name}`);
      if (!body.includes('uses: ./.github/actions/setup')) continue;
      n++;
      assert.ok(body.indexOf('actions/checkout@') >= 0 && body.indexOf('actions/checkout@') < body.indexOf('uses: ./.github/actions/setup'), `${f}:${name}: the checkout first`);
      // no npm cache on the self-hosted runner (a machine of our own)
      const selfHosted = lines.some(l => /^ {4}runs-on: .*self-hosted/.test(l));
      assert.equal(/uses: \.\/\.github\/actions\/setup\n\s+with:\n\s+npm-cache: false/.test(body), selfHosted, `${f}:${name}`);
    }
  }
  assert.ok(n >= 15, `${n} jobs`);
});

test('workflows: the firmwares the tests download from GitHub\'s cache: every job that runs the tests by file, and main\'s fills it; saved whole only (#10693)', () => {
  const action = fs.readFileSync(path.join(ROOT, '.github/actions/setup/action.yml'), 'utf8');
  const at = s => { const i = action.indexOf(s); assert.ok(i > 0, s); return i; };
  // (its key made of the files that hold the pins; restored, checked by the fetch, then saved: nothing saved that was not checked)
  assert.ok(at('actions/cache/restore@') < at('run: node scripts/fetch-firmwares.mjs') && at('run: node scripts/fetch-firmwares.mjs') < at('actions/cache/save@'));
  const pins = /key: firmwares-\$\{\{ runner\.os \}\}-\$\{\{ hashFiles\((.+)\) \}\}/.exec(action)[1].match(/[\w./-]+\.js/g);
  assert.deepEqual(pins, ['core/rp2040-firmware.js', 'core/microbit-firmware.js', 'core/uvm-lib.js']);
  for (const f of pins) assert.match(fs.readFileSync(path.join(ROOT, f), 'utf8'), /sha256: '[0-9a-f]{64}'/, f);
  assert.match(action, /- if: inputs\.firmwares == 'true' && steps\.firmwares\.outputs\.cache-hit != 'true' && steps\.fetched\.outputs\.complete == 'true'\n {6}uses: actions\/cache\/save@/);
  const users = FILES.flatMap(f => Object.entries(jobs(read(f))).filter(([, l]) => /uses: \.\/\.github\/actions\/setup\n\s+with:\n\s+firmwares: 'true'/.test(l.join('\n'))).map(([name]) => `${f}:${name}`));
  assert.deepEqual(users, ['ci.yml:unit', 'ci.yml:ui', 'dev-release.yml:firmwares', 'pages.yml:build', 'pr-tests.yml:tests']);
  // (the site's editions publish them: there before the first one is built, #10981)
  const pages = read('pages.yml');
  assert.ok(pages.indexOf("firmwares: 'true'") < pages.indexOf('node scripts/build-standalone.mjs'));
  // (no older cache taken for a changed pin's; main's job reads the repository and nothing else, looks the same key up and
  // stops there when it is kept, and neither its time nor its failure is the publishing's)
  assert.doesNotMatch(action, /restore-keys/);
  const dev = jobs(read('dev-release.yml')), body = dev.firmwares.join('\n'), key = /key: (firmwares-.+)/;
  assert.deepEqual(permissions(dev.firmwares), { contents: 'read' });
  assert.doesNotMatch(body, /secrets\.|github\.token|restore-keys/);
  assert.equal(key.exec(body)[1], key.exec(action)[1]);
  assert.match(body, /lookup-only: true\n {6}- if: steps\.kept\.outputs\.cache-hit != 'true'\n {8}uses: \.\/\.github\/actions\/setup\n/);
  assert.ok(dev.firmwares.includes('    continue-on-error: true') && dev.firmwares.includes("    if: github.ref == 'refs/heads/main'"));
  assert.deepEqual(Object.values(dev).flatMap(l => l.filter(x => /^ {4}needs:/.test(x))), ['    needs: build']);
});

test('workflows: every action pinned by its commit, its version in a comment, all of one version (#414)', () => {
  const action = '.github/actions/setup/action.yml';
  const uses = [];
  for (const [f, yml] of [...FILES.map(f => [f, read(f)]), [action, fs.readFileSync(path.join(ROOT, action), 'utf8')]])
    for (const m of yml.matchAll(/^\s*(?:- )?uses: (.+)$/gm)) uses.push([f, m[1]]);
  const version = {};
  for (const [f, u] of uses) {
    if (u.startsWith('./')) { assert.ok(fs.existsSync(path.join(ROOT, u.split('@')[0])), `${f}: ${u}`); continue; }
    // (github/codeql-action/init and /analyze: two actions of one repository, pinned together)
    const m = u.match(/^([\w.-]+\/[\w.-]+)(?:\/[\w.-]+)?@([0-9a-f]{40}) # (v\d+\.\d+\.\d+)$/);
    assert.ok(m, `${f}: ${u} (owner/repo@<40-hex sha> # vX.Y.Z)`);
    const [, name, sha, v] = m;
    // the same action at the same commit everywhere (one Dependabot pull request moves them all)
    assert.deepEqual(version[name] ??= [sha, v], [sha, v], `${f}: ${name}`);
  }
  assert.ok(Object.keys(version).length >= 7, Object.keys(version).join(', '));
  // first-party actions only: GitHub's (actions/*, and github/codeql-action for CodeQL, #498)
  for (const name of Object.keys(version)) assert.match(name, /^(actions\/|github\/codeql-action$)/, name);
  // Dependabot looks at the setup action too
  assert.match(fs.readFileSync(path.join(ROOT, '.github/dependabot.yml'), 'utf8'), /github-actions\n\s+directories: \[\/, \/\.github\/actions\/setup\]/);
});

test('dependabot: every ecosystem waits a week after a release before proposing it (cooldown, #1436, #3521)', () => {
  const yml = fs.readFileSync(path.join(ROOT, '.github/dependabot.yml'), 'utf8');
  const blocks = yml.split(/^  - package-ecosystem: /m).slice(1);
  assert.deepEqual(blocks.map(b => b.split('\n')[0]), ['npm', 'github-actions', 'docker']);
  for (const b of blocks) assert.match(b, /\n    cooldown:\n      default-days: 7\n/, b.split('\n')[0]);
});

test('workflows: a run: script that reads an env variable says shell: bash in a job that runs on Windows (#505)', () => {
  // (Windows runners' default shell is PowerShell: "$SHARD" is not expanded there, the unit tests got '/3')
  for (const f of FILES) {
    for (const [name, lines] of Object.entries(jobs(read(f)))) {
      if (!lines.some(l => /windows/.test(l))) continue;
      const steps = lines.join('\n').split(/\n(?= {6}- )/).filter(s => /^ {6}- /.test(s) && /\brun:/.test(s));
      for (const step of steps) {
        const script = step.slice(step.indexOf('run:') + 4).split(/\n {8}(?:env|shell|with|if|name|timeout-minutes|id):/)[0];
        if (/\$[A-Z_]{2,}\b/.test(script)) assert.match(step, /\n {8}shell: bash\b/, `${f} ${name}: ${script.trim().split('\n')[0]}`);
      }
    }
  }
});

test('workflows: a workflow_run trigger runs after the repository\'s own workflow only, by its file, not its name (#4170)', () => {
  // (workflow_run matches a workflow by its name: another file of that name, a pull request's, would start it too)
  const nameOf = f => /^name: (.+)$/m.exec(read(f))?.[1].trim();
  const triggered = FILES.filter(f => /^  workflow_run:\n/m.test(read(f)));
  assert.ok(triggered.includes('pages.yml'));
  for (const f of triggered) {
    const yml = read(f);
    const names = /^  workflow_run:\n    workflows: \[([^\]]+)\]/m.exec(yml)[1].split(',').map(s => s.trim());
    const files = names.map(n => FILES.filter(g => nameOf(g) === n));
    assert.ok(files.every(x => x.length === 1), `${f}: ${names}`);
    for (const [job, lines] of Object.entries(jobs(yml))) {
      if (lines.some(l => /^ {4}needs:/.test(l))) continue;
      const cond = lines.join('\n').split(/\n {4}if: >-\n/)[1]?.split(/\n {4}\w/)[0] ?? '';
      assert.match(cond, /github\.event\.workflow_run\.conclusion == 'success'/, `${f} ${job}`);
      assert.match(cond, /github\.event\.workflow_run\.event == 'push'/, `${f} ${job}`);
      assert.match(cond, /github\.event\.workflow_run\.head_repository\.full_name == github\.repository/, `${f} ${job}`);
      for (const [g] of files) assert.ok(cond.includes(`github.event.workflow_run.path == '.github/workflows/${g}'`), `${f} ${job}: ${g}`);
    }
  }
});

test('workflows: the ISE runner\'s nightly runs the real compilers\' tests on its own Docker\'s images (XC16 as the PIC24 assembler\'s oracle too, #5936, #5937), after the ISE tests, no host in it; an image missing fails them (#6019)', async () => {
  const yml = read('ise.yml');
  const body = jobs(yml).ise.join('\n');
  const { XC16_IMAGE } = await import('../core/xc16-compile.js');
  const { ARM_GCC_IMAGE } = await import('../core/zynq-ps-compile.js');
  const images = `      - name: The compilers' images\n        if: \${{ !cancelled() }}\n        run: docker image inspect --format '{{.Id}} {{.Size}}' ${XC16_IMAGE} ${ARM_GCC_IMAGE}\n`;
  // (XC16 as the oracle of silinx-pic24's assembler and symbol file too, #5936, #5937)
  const FILES6019 = ['test/reactive-pic24.test.js', 'test/try-c-pic24.test.js', 'test/zynq-ps-compile.test.js', 'test/examples-compilers.test.js', 'test/xc16-pic24-oracle.test.js', 'test/xc16-starters.test.js'];
  // (the servers' builds, #9451: their tests of the real compilers alone, by name; the others, on a stand-in, are CI's)
  const REAL9451 = ['test/xc16-compile-server.test.js', 'test/stm32-compile-server.test.js'];
  const tests = `      - name: Compiler tests\n        if: \${{ !cancelled() }}\n        env:\n          SILINX_TEST_COMPILERS: docker\n        run: node --test --test-reporter=spec ${FILES6019.join(' ')}\n`;
  const real = `      - name: The servers' builds by the real compilers\n        if: \${{ !cancelled() }}\n        env:\n          SILINX_TEST_COMPILERS: docker\n        run: node --test --test-reporter=spec --test-name-pattern='the real ' ${REAL9451.join(' ')}`;
  assert.ok(body.includes(images), 'the images checked');
  assert.ok(body.includes(tests), 'the tests run on this computer\'s Docker');
  assert.ok(body.includes(real), 'the servers\' builds too');
  for (const f of REAL9451) assert.equal(fs.readFileSync(path.join(ROOT, f), 'utf8').match(/^test\('[^\n]*the real /gm)?.length, 1, `${f}: one test of the real compiler, by its name`);
  const at = (s) => body.indexOf(s);
  assert.ok(at('- name: ISE tests') < at('- name: The compilers\' images') && at('- name: The compilers\' images') < at('- name: Compiler tests'), 'after the ISE tests');
  // (the runner's own Docker, its images as ISE's: no host, user or address in the workflow)
  // (and the Vivado tests', #9222)
  assert.deepEqual(yml.match(/SILINX_(TEST_COMPILERS|ISE_HOST): .*/g), ['SILINX_ISE_HOST: local    # the ISE Docker image on the runner itself', 'SILINX_TEST_COMPILERS: docker', 'SILINX_TEST_COMPILERS: docker', 'SILINX_ISE_HOST: local    # Vivado\'s Docker image on the runner itself']);
  assert.doesNotMatch(yml, /\b\d{1,3}(\.\d{1,3}){3}\b|[\w-]+@[\w-]+\.[\w.-]+/);
  // (each file asks for the compilers through test/compilers-lib.mjs: its tests fail, not skip, without them, or run on Silinx's
  // XC16 when none is asked for, #9444; and is
  // one of the workflow's inputs, as the helper is)
  const only = yml.match(/\n {6}only: (\S+)\n/)[1].split(',');
  for (const f of [...FILES6019, ...REAL9451]) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    assert.ok(src.includes("from './compilers-lib.mjs'") && src.includes('assertThere(') && (src.includes('skipWithout(') || src.includes('ASKED_OR_SILINX')), f);
    assert.ok(only.includes(f), `${f} among the workflow's inputs`);
  }
  assert.ok(only.includes('test/compilers-lib.mjs') && only.includes('test/pic24-oracle-lib.mjs'));
});

test('workflows: the Vivado tests run weekly in ise.yml, Wednesday\'s run, after the ISE tests, alone, on main only (#9222)', async () => {
  const { execFileSync } = await import('node:child_process');
  const os = await import('node:os');
  const yml = read('ise.yml');
  // one run a night, as before (the runner's window waits for ise.yml's run, scripts/ise-runner/window.mjs): Wednesday's its own line
  assert.match(yml, /\n  schedule:\n(?: {4}#.*\n)*    - cron: '47 21 \* \* 0-2,4-6'\n    - cron: '47 21 \* \* 3'\n  workflow_dispatch:\n    inputs:\n      vivado:\n(?: {8}.*\n)*? {8}type: boolean\n {8}default: false\n/);
  const job = jobs(yml).vivado, body = job.join('\n');
  assert.ok(job.includes('    needs: [ise, vivado-changes]'), 'after the ISE tests');
  assert.ok(job.includes(`    if: \${{ !cancelled() && needs.vivado-changes.outputs.run == 'true' && ${SELF_HOSTED_IF} }}`), 'whatever the ISE tests did; main only');
  assert.ok(job.includes(`    runs-on: ${SELF_HOSTED}`));
  for (const env of ["SILINX_VIVADO_TESTS: '1'", 'SILINX_ISE_HOST: local', "NPM_CONFIG_IGNORE_SCRIPTS: 'true'"]) assert.ok(body.includes(`      ${env}`), env);
  // every test file of test/vivado/, one at a time (Vivado alone on the 8 GB machine), the image checked first
  assert.ok(body.includes('        run: node --test --test-concurrency=1 --test-reporter=spec test/vivado/*.test.js'));
  assert.ok(body.indexOf("- name: Docker and Vivado's image") < body.indexOf('- name: Vivado tests'));
  // the 7-series' timing measured (#9216): written where the artifact takes it, whatever the tests said
  assert.match(body, /SILINX_XC7_TIMING_OUT: (\$\{\{ runner\.temp \}\}\/xc7-routed\/vivado-timing\.json)\n[^]*- if: \$\{\{ !cancelled\(\) \}\}\n\s+uses: actions\/upload-artifact@.+\n\s+with:\n\s+name: xc7-routed-timing\n\s+path: \1\n/);
  assert.ok(fs.readdirSync(path.join(ROOT, 'test/vivado')).some(f => f.endsWith('.test.js')));
  // a failure of either is an issue
  assert.match(yml, /\n  report:\n    needs: \[changes, ise, vivado-changes, vivado\]\n/);

  // the gate, on GitHub's runner: by hand when asked; scheduled, Wednesday's run only, when an input changed in the week
  const gate = jobs(yml)['vivado-changes'];
  assert.ok(gate.includes('    runs-on: ubuntu-latest') && gate.join('\n').includes('fetch-depth: 0'));
  const script = runScripts(gate.join('\n')).find(r => r.script.includes('run=$run')).script.replace(/^ {10}/gm, '');
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-vivado-gate-')), out = path.join(repo, '.out');
  const git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: repo, stdio: 'pipe' });
  const commit = (f, days) => {
    fs.mkdirSync(path.dirname(path.join(repo, f)), { recursive: true });
    fs.writeFileSync(path.join(repo, f), String(Math.random()));
    git('add', f);
    const date = new Date(Date.now() - days * 864e5).toISOString();
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', f], { cwd: repo, env: { ...process.env, GIT_COMMITTER_DATE: date, GIT_AUTHOR_DATE: date } });
  };
  const gateRun = env => {
    fs.writeFileSync(out, '');
    execFileSync('bash', ['-c', script], { cwd: repo, env: { PATH: process.env.PATH, GITHUB_OUTPUT: out, ...env }, stdio: 'pipe' });
    return fs.readFileSync(out, 'utf8').trim();
  };
  git('init', '-q');
  commit('examples/gates-fpga/gates.vhd', 10);
  commit('web/js/app.js', 1);
  const WED = { EVENT: 'schedule', SCHEDULE: '47 21 * * 3' };
  assert.equal(gateRun(WED), 'run=false', 'only the interface changed this week');
  assert.equal(gateRun({ EVENT: 'workflow_dispatch', VIVADO: 'true' }), 'run=true');
  assert.equal(gateRun({ EVENT: 'workflow_dispatch', VIVADO: 'false' }), 'run=false');
  for (const f of ['server/vivado.js', 'core/boards-vivado.js', 'examples/blinky-fpga/blinky.v', 'test/vivado/examples.test.js', 'test/vivado-examples-config.mjs']) {
    commit(f, 2);
    assert.equal(gateRun(WED), 'run=true', f);
    assert.equal(gateRun({ EVENT: 'schedule', SCHEDULE: '47 21 * * 0-2,4-6' }), 'run=false', `${f}: not on the other nights`);
    git('reset', '-q', '--hard', 'HEAD~1');
  }
  fs.rmSync(repo, { recursive: true, force: true });
});

test('workflows: usability.yml\'s plan takes an interface, a language, test/usability\'s test files and whole numbers only, its matrix made by jq (#6927)', { skip: !HAS_JQ && 'no jq (GitHub\'s runners have it)' }, async () => {
  const { execFileSync } = await import('node:child_process');
  const plan = runScripts(read('usability.yml')).find(r => r.script.includes('echo "matrix=')).script.replace(/^ {10}/gm, '');
  const out = path.join(fs.mkdtempSync(path.join((await import('node:os')).tmpdir(), 'silinx-usability-')), 'out');
  const run = env => { fs.writeFileSync(out, ''); try { execFileSync('bash', ['-c', plan], { env: { PATH: process.env.PATH, GITHUB_OUTPUT: out, ...env }, stdio: 'pipe' }); return fs.readFileSync(out, 'utf8').trim(); } catch (e) { return String(e.stdout).trim(); } };
  assert.equal(run({ UI: 'silinx', LANG_IN: 'pt', FILES: 'test/usability/asm.test.js test/usability/circuit-build.test.js' }), 'matrix={"include":[{"interface":"silinx","lang":"pt","part":1,"parts":1}]}');
  assert.equal(run({ UI: 'silinx', LANG_IN: 'both', FILES: '' }).split('"part"').length - 1, 8);
  assert.equal(run({ UI: 'silinx', LANG_IN: 'de', FILES: '' }), '::error::language \'de\': en, pt or both');
  for (const f of ['test/usability/../../x.test.js', '--test-reporter=x', 'test/usability/a.test.js;id', 'scripts/x.test.js', 'test/usability/"a.test.js'])
    assert.equal(run({ UI: 'silinx', LANG_IN: 'en', FILES: f }), `::error::files: '${f}' is not a test file of test/usability`, f);
  // the matrix as JSON, whole (each language's parts), the files' own spaces and lines splitting them
  assert.deepEqual(JSON.parse(run({ UI: '', LANG_IN: '', FILES: '' }).slice(7)), { include: [1, 2, 3, 4].map(part => ({ interface: 'silinx', lang: 'en', part, parts: 4 }))
    .concat([1, 2, 3, 4].map(part => ({ interface: 'silinx', lang: 'pt', part, parts: 4 }))) });
  assert.equal(run({ UI: 'silinx', LANG_IN: 'en', FILES: '  test/usability/asm.test.js \t test/usability/fsm.test.js ', SEED: '42', STEPS: '300' }), 'matrix={"include":[{"interface":"silinx","lang":"en","part":1,"parts":1}]}');
  // the seed and the steps: whole numbers or nothing
  for (const [k, v] of [['SEED', '1;id'], ['SEED', '-1'], ['STEPS', '1e9'], ['STEPS', '$(id)']])
    assert.equal(run({ UI: 'silinx', LANG_IN: 'en', FILES: '', [k]: v }), `::error::${k.toLowerCase()}: '${v}' is not a whole number`, `${k}=${v}`);
  // the test step: the files as one argument each, after --, never word-split nor globbed unquoted
  const step = runScripts(read('usability.yml')).find(r => r.script.includes('node --test')).script;
  assert.match(step, /read -ra files <<< "\$FILES"/);
  assert.match(step, /-- "\$\{files\[@\]\}"/);
  assert.doesNotMatch(step, /\$FILES(?!")/);
});

// (#8117) a Pages deployment stuck on GitHub's side (syncing_files) took the deploy job's 10 minutes: the deployment
// cancelled after 8 minutes and tried once more, both within the job's time
test('#8117 pages.yml: a stuck deployment tried once more, both within the deploy job\'s time', () => {
  const deploy = read('pages.yml').slice(read('pages.yml').indexOf('\n  deploy:\n'));
  const minutes = Number(/\n    timeout-minutes: (\d+)\n/.exec(deploy)[1]);
  const steps = [...deploy.matchAll(/ {6}- id: (\w+)\n((?: {8}.*\n)+)/g)].map(m => ({ id: m[1], body: m[2] }));
  assert.deepEqual(steps.map(s => s.id), ['deployment', 'again']);
  for (const s of steps) assert.match(s.body, /uses: actions\/deploy-pages@[0-9a-f]{40} /, s.id);
  assert.match(steps[0].body, /continue-on-error: true/);
  assert.match(steps[1].body, /if: steps\.deployment\.outcome == 'failure'/);
  const ms = steps.map(s => Number(/timeout: (\d+)/.exec(s.body)[1]));
  assert.ok(ms.reduce((a, b) => a + b) / 60000 + 2 <= minutes, `${ms} ms within ${minutes} minutes`);
  assert.match(deploy, /url: \$\{\{ steps\.deployment\.outputs\.page_url \|\| steps\.again\.outputs\.page_url \}\}/);
});

// (#8474) ci.yml's comment on the unit tests' parts said as many as its matrix ran; since #11452 it says no number: UNIT_PARTS does
test('#8474, #11452 ci.yml: no number of the unit tests\' parts in it, but UNIT_PARTS, where it is said', () => {
  const unit = /\n  # how many parts the unit tests have[\s\S]*?\n  unit:\n[\s\S]*?\n  # the UI tests in headless Chrome/.exec(read('ci.yml'))[0];
  assert.equal(unit.match(/UNIT_PARTS in scripts\/test-shard\.mjs/g).length, 1);
  assert.doesNotMatch(unit, /\bin (?:\w+ )?(?:six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|\d+) parts|shard: \[|&& \d+ \|\| \d+/);
});

test('workflows: the nightly runs the schematic, Petri net and HLS corpora, the HLS one in four parts and only when the HLS or the simulator changed; a failed one is reported (#9451)', () => {
  const j = jobs(read('nightly.yml'));
  const drawings = j.drawings.join('\n'), hls = j.hls.join('\n'), gate = j['hls-changes'].join('\n');
  assert.match(drawings, /run: npm run test:schematics -- --stages flow\n[^]*run: npm run test:diagrams$/);   // (the other stages are unit tests, CI's)
  // the nets kept in a cache whose key follows their list; their download a step of its own, the tests only after it (#10651)
  assert.match(drawings, /uses: actions\/cache\/restore@[0-9a-f]{40} # v[\d.]+\n {8}id: kept\n {8}if: \$\{\{ !cancelled\(\) \}\}\n {8}with:\n {10}path: \.cache\/diagram-corpus\n {10}key: diagram-corpus-\$\{\{ hashFiles\('test\/diagram-corpus\/mcc\.json'\) \}\}\n/);
  assert.match(drawings, /id: nets\n {8}if: \$\{\{ !cancelled\(\) \}\}\n {8}run: npm run fetch:diagrams\n[^]*if: \$\{\{ !cancelled\(\) && steps\.nets\.outcome == 'success' \}\}\n {8}run: npm run test:diagrams$/);
  // (the nets saved right after their fetch, all of them there: the job's own end, which may fail, does not decide it, #10968)
  assert.match(drawings, /run: npm run fetch:diagrams\n {6}- uses: actions\/cache\/save@[0-9a-f]{40} # v[\d.]+\n {8}if: \$\{\{ !cancelled\(\) && steps\.nets\.outcome == 'success' && steps\.kept\.outputs\.cache-hit != 'true' \}\}\n {8}with:\n {10}path: \.cache\/diagram-corpus\n {10}key: \$\{\{ steps\.kept\.outputs\.cache-primary-key \}\}\n/);
  assert.match(hls, /needs: hls-changes\n {4}if: needs\.hls-changes\.outputs\.run == 'true'/);
  assert.match(hls, /shard: \[1, 2, 3, 4\][^]*npm run test:hls -- --shard "\$SHARD\/4"/);
  assert.match(gate, /workflow: nightly\.yml\n {6}only: \S+/);
  for (const p of gate.match(/only: (\S+)/)[1].split(',')) assert.ok(fs.readdirSync(path.join(ROOT, path.dirname(p))).some((f) => f.startsWith(path.basename(p))), `${p}: a file`);
  // every module the corpus runs is among the gate's inputs, but those that only re-export a moved one (#1710)
  const only = gate.match(/only: (\S+)/)[1].split(','), seen = new Set(), todo = ['test/hls-corpus/run.mjs'];
  while (todo.length) {
    const f = todo.pop();
    if (seen.has(f)) continue;
    seen.add(f);
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    for (const [, to] of src.matchAll(/(?:from\s*|import\s*\(?\s*)'(\.[^']+\.m?js)'/g)) { const g = path.posix.join(path.posix.dirname(f), to); if (/^(core|packages\/silinx-hdl|test\/hls-corpus)\//.test(g)) todo.push(g); }
  }
  assert.ok(['packages/silinx-hdl/src/simulator.js', 'core/hls-'].every((p) => [...seen].some((f) => f.startsWith(p))), 'the walk reaches the HLS and the simulator');
  const reexport = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').split('\n').every((l) => !l.trim() || l.startsWith('//') || l.startsWith('export * from'));
  assert.deepEqual([...seen].filter((f) => !only.some((p) => f.startsWith(p)) && !reexport(f)), []);
  for (const n of ['drawings', 'hls', 'hls-changes']) assert.match(j.report.join('\n'), new RegExp(`needs: \\[[^\\]]*\\b${n}\\b`), n);
});
