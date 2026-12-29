// The project's own Mac for part of CI's macOS unit parts (#11442, scripts/ci-mac/): which parts go there, the probe, what
// happens when it is gone, the hook that refuses every other job, the machines' network rules, and ci.yml's use of it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { macParts, api, probe, probeTitle, choose, state, watch, GONE_MINUTES, LABEL, PROBE } from '../scripts/ci-mac/choose.mjs';
import { UNIT_PARTS } from '../scripts/test-shard.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, 'scripts/ci-mac');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const posix = process.platform !== 'win32';

/** A clock moved by sleep, and an API that answers by `answer(method, path, minute)` and records what it is asked. */
function fake(answer) {
  let t = 0;
  const calls = [], logs = [];
  const minute = () => t / 60000;
  return { calls, logs, minute, runId: '7', attempt: '1', now: () => t, sleep: async ms => { t += ms; }, log: l => logs.push(l),
    call: async (method, p, body) => { calls.push([method, p, body]); return answer(method, p, minute()); } };
}
const posts = f => f.calls.filter(c => c[0] === 'POST').map(c => c[1]);

test('#11442 the parts for the Mac: the first ones, as many as the variable says; none for nothing or for anything else', () => {
  assert.deepEqual(macParts('3', 8), [1, 2, 3]);
  assert.deepEqual(macParts(' 8 ', 8), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(macParts('99', 8), [1, 2, 3, 4, 5, 6, 7, 8], 'no more than there are');
  for (const t of ['', '0', undefined, null, '-1', '2.5', 'all', '1,2', '0x3']) assert.deepEqual(macParts(t, 8), [], String(t));
  assert.equal(macParts('99').length, UNIT_PARTS['macos-latest']);
});

const listed = (over, more = []) => ({ workflow_runs: [...more, { id: 5, display_title: probeTitle('7', '1'), status: 'queued', conclusion: null, ...over }] });

test('#11442 the probe: taken and passed, the parts go to the Mac; another run\'s probe is not its own', async () => {
  const other = { id: 4, display_title: probeTitle('6', '1'), status: 'completed', conclusion: 'success' };
  const f = fake((m, p, min) => m === 'POST' ? null : listed(min >= 1 ? { status: 'completed', conclusion: 'success' } : {}, [other]));
  assert.deepEqual(await choose({ text: '4', ...f }), [1, 2, 3, 4]);
  assert.equal(f.minute(), 1, 'not before its own passed');
  assert.deepEqual(posts(f), [`workflows/${PROBE}/dispatches`]);
  assert.deepEqual(f.calls[0][2], { ref: 'main', inputs: { run: '7', attempt: '1' } });
  assert.ok(!f.logs.some(l => l.startsWith('::warning::')), 'no warning');
});

test('#11442 the fallback: the Mac off or busy, its probe refused, an error of the API: every part on GitHub in three minutes, the probe cancelled, a warning', async () => {
  const off = fake(m => m === 'POST' ? null : listed({}));
  assert.deepEqual(await choose({ text: '4', ...off }), []);
  assert.equal(off.minute(), 3);
  assert.deepEqual(posts(off), [`workflows/${PROBE}/dispatches`, 'runs/5/cancel']);
  const refused = fake(m => m === 'POST' ? null : listed({ status: 'completed', conclusion: 'failure' }));
  assert.deepEqual(await choose({ text: '4', ...refused }), []);
  assert.deepEqual(posts(refused), [`workflows/${PROBE}/dispatches`]);
  const unlisted = fake(m => m === 'POST' ? null : { workflow_runs: [] });
  assert.deepEqual(await choose({ text: '4', ...unlisted }), []);
  const down = fake(() => { throw new Error('GitHub API: 500'); });
  assert.deepEqual(await choose({ text: '4', ...down }), []);
  const flaky = fake((m, p) => { if (m === 'GET' || p.endsWith('/cancel')) throw new Error('GitHub API: 502'); return null; });
  assert.deepEqual(await choose({ text: '4', ...flaky }), []);
  assert.equal(flaky.minute(), 3);
  for (const f of [off, refused, unlisted, down, flaky]) assert.equal(f.logs.filter(l => l.startsWith('::warning::')).length, 1);
  // the variable empty: nothing asked, no warning
  const none = fake(() => assert.fail('asked'));
  assert.deepEqual(await choose({ text: '', ...none }), []);
  assert.ok(!none.logs.some(l => l.startsWith('::warning::')));
});

test('#11442 an answer of the API: its JSON, nothing for none, an error with its status', async () => {
  const asked = [];
  const call = r => api({ repo: 'o/r', token: 't', fetch: async (u, o) => { asked.push([u, o]); return r; } });
  assert.deepEqual(await call(new Response('{"a":1}'))('GET', 'runs/1'), { a: 1 });
  assert.equal(await call(new Response(null, { status: 204 }))('POST', 'x', { ref: 'main' }), null);
  assert.equal(asked[0][0], 'https://api.github.com/repos/o/r/actions/runs/1');
  assert.equal(asked[1][1].body, '{"ref":"main"}');
  await assert.rejects(call(new Response('', { status: 403, statusText: 'Forbidden' }))('GET', 'runs?x=1'), /^Error: GitHub API: GET runs: 403 Forbidden$/);
});

const J = (name, status, ...labels) => ({ name, status, labels });
const SELF = J('mac-watch', 'in_progress', 'ubuntu-latest');
test('#11442 what a run\'s jobs say of the Mac\'s parts', () => {
  const done = J('u1', 'completed', LABEL), taken = J('u2', 'in_progress', LABEL), waits = J('u3', 'queued', LABEL), hosted = J('u4', 'queued', 'macos-latest');
  assert.equal(state([SELF, done, hosted], 'mac-watch'), 'over');
  assert.equal(state([SELF, done, waits], 'mac-watch'), 'left');
  assert.equal(state([SELF, taken, waits], 'mac-watch'), 'going', 'the Mac works');
  assert.equal(state([SELF, waits, hosted], 'mac-watch'), 'going', 'a part of GitHub\'s is not over');
});

test('#11442 the Mac gone: the run cancelled ten minutes after nothing but its parts is left, never before nor on an error', async () => {
  const jobs = l => ({ total_count: l.length, jobs: l });
  const waits = J('u3', 'queued', LABEL);
  const gone = fake((m, p, min) => m === 'POST' ? null : jobs([SELF, waits, J('u4', min < 20 ? 'in_progress' : 'completed', 'macos-latest')]));
  assert.equal(await watch({ self: 'mac-watch', ...gone }), 'cancelled');
  assert.equal(gone.minute(), 20 + GONE_MINUTES);
  assert.deepEqual(posts(gone), ['runs/7/cancel']);
  // a machine made anew between two jobs, then taken; an error of the API in the middle
  const slow = fake((m, p, min) => { if (min === 5) throw new Error('GitHub API: 502'); return jobs([SELF, J('u3', min < 8 ? 'queued' : min < 40 ? 'in_progress' : 'completed', LABEL)]); });
  assert.equal(await watch({ self: 'mac-watch', ...slow }), 'over');
  assert.deepEqual(posts(slow), []);
  // more jobs than a page; and hours without an end: it gives up, the run left as it is
  const pages = fake((m, p) => ({ total_count: 101, jobs: p.endsWith('page=1') ? Array(100).fill(J('x', 'completed', 'ubuntu-latest')) : [J('u2', 'in_progress', LABEL)] }));
  assert.equal(await watch({ self: 'mac-watch', ...pages }), 'given up');
  assert.ok(pages.minute() < 350, 'before its job\'s limit');
  assert.deepEqual(posts(pages), []);
});

const REPO = 'pmnmalo/Silinx', ID = '1407836659';
const MARK = '/usr/local/silinx-ci/jobs';
/** The hook with its mark (guest.sh's, root's in a machine) in a folder of its own: `before` its text, null for none. */
function hook(env, { before = '', after } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-ci-mac-')), mark = path.join(dir, 'jobs'), sh = path.join(dir, 'job-started.sh');
  try {
    const text = read('scripts/ci-mac/job-started.sh');
    assert.equal(text.split(MARK).length, 2, 'the mark named once');
    fs.writeFileSync(sh, text.replace(MARK, mark));
    if (before !== null) fs.writeFileSync(mark, before);
    const run = e => spawnSync('sh', [sh], { env: { PATH: process.env.PATH, GITHUB_REPOSITORY: REPO, GITHUB_REPOSITORY_ID: ID, ...e }, encoding: 'utf8' });
    const r = run(env);
    return after ? [r, run(after), fs.readFileSync(mark, 'utf8')] : r;
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
const job = (event, ref, file, at = ref) => ({ GITHUB_EVENT_NAME: event, GITHUB_REF: ref, GITHUB_WORKFLOW_REF: `${REPO}/.github/workflows/${file}@${at}` });
const MAIN = 'refs/heads/main', TAG = 'refs/tags/v16.2.0';

test('#11442 hook: ci.yml by a version tag or main\'s schedule, and its probe, run on the Mac', { skip: !posix }, () => {
  for (const e of [job('schedule', MAIN, 'ci.yml'), job('push', TAG, 'ci.yml'), job('workflow_dispatch', MAIN, PROBE)]) {
    const r = hook(e);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stderr, '');
    assert.match(r.stdout, /^Silinx CI Mac: .* allowed\n$/);
  }
});

test('#11442 hook: every other job is refused before its first step', { skip: !posix }, () => {
  for (const e of [
    job('pull_request', 'refs/pull/1/merge', 'ci.yml'), job('pull_request', MAIN, 'ci.yml'), job('pull_request_target', MAIN, 'ci.yml'),
    job('push', MAIN, 'ci.yml'), job('push', 'refs/heads/v1', 'ci.yml'), job('push', 'refs/tags/silinx-fpga-v1.0.0', 'ci.yml'), job('push', 'refs/tags/vx', 'ci.yml'),
    job('push', TAG, 'ci.yml', 'refs/heads/x'), job('push', TAG, 'release.yml'), job('schedule', MAIN, 'nightly.yml'), job('schedule', 'refs/heads/x', 'ci.yml'),
    job('workflow_dispatch', MAIN, 'ci.yml'), job('workflow_dispatch', 'refs/heads/x', PROBE), job('schedule', MAIN, PROBE), {},
    { ...job('schedule', MAIN, 'ci.yml'), GITHUB_REPOSITORY_ID: '1' }, { ...job('schedule', MAIN, 'ci.yml'), GITHUB_REPOSITORY: '' },
  ]) {
    const r = hook(e);
    assert.equal(r.status, 1, JSON.stringify(e));
    assert.match(r.stderr, /^Silinx CI Mac: refused, /);
    assert.equal(r.stdout, '');
  }
});

test('#11442 hook: one job a machine, a second one refused whatever it is, also after a refused one; no mark, no job', { skip: !posix }, () => {
  const ok = { ...job('schedule', MAIN, 'ci.yml'), GITHUB_RUN_ID: '7' }, SECOND = /^Silinx CI Mac: refused, a second job in the same machine /;
  for (const [first, status] of [[ok, 0], [job('pull_request', MAIN, 'ci.yml'), 1]]) {
    const [a, b, mark] = hook(first, { after: ok });
    assert.equal(a.status, status, a.stderr);
    assert.equal(b.status, 1);
    assert.match(b.stderr, SECOND);
    assert.equal(b.stdout, '');
    assert.equal(mark, status ? 'job\n' : '7\n', 'the first job\'s alone');
  }
  const none = hook(ok, { before: null });
  assert.equal(none.status, 1);
  assert.match(none.stderr, /^Silinx CI Mac: refused, no mark of the machine's jobs /);
  // the machine's own mark: where the hook looks, root's and append-only, in place and empty before the runner starts
  const guest = read('scripts/ci-mac/guest.sh'), OWN = /^OWN=(\S+)/m.exec(guest)[1];
  assert.equal(`${OWN}/jobs`, MARK);
  assert.match(guest, /chown -R root:wheel "\$OWN"[\s\S]*: > "\$OWN\/jobs"; chmod 622 "\$OWN\/jobs"; chflags sappnd "\$OWN\/jobs"\n[\s\S]*\nclose\(\) \{[\s\S]*= 'root sappnd 0' \][\s\S]*\njob\(\) \{\n {2}close\n/);
});

test('#11442 the machines: the scripts parse; no private network but the DNS; the runner pinned; no host nor user named', { skip: !posix }, () => {
  for (const f of fs.readdirSync(DIR).filter(f => f.endsWith('.sh'))) assert.equal(spawnSync('bash', ['-n', path.join(DIR, f)], { encoding: 'utf8' }).stderr, '', f);
  const rules = spawnSync('bash', [path.join(DIR, 'guest.sh'), 'rules', '192.0.2.1'], { encoding: 'utf8' });
  assert.equal(rules.stderr, '');
  const lines = rules.stdout.trim().split('\n');
  // (pf: the first `quick` rule that matches decides, so the DNS before the block, and nothing else let through before it)
  assert.deepEqual(lines.filter(l => /^pass .*quick/.test(l)), ['pass out quick inet proto udp from any port 68 to any port 67', 'pass out quick inet proto { tcp, udp } to 192.0.2.1 port 53']);
  const block = lines.indexOf('block drop out quick inet to <private>'), nets = lines.find(l => l.startsWith('table <private> const {'));
  for (const net of ['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', '169.254.0.0/16', '100.64.0.0/10']) assert.ok(nets.includes(` ${net}`), net);
  assert.ok(block > 0 && lines.indexOf('pass out inet all') > block);
  // (all of IPv6, before anything is let through: the home network's and a Tailscale network's, whose IPv4 is 100.64.0.0/10)
  assert.ok(lines.includes('block drop out quick inet6 all'));
  assert.ok(lines.indexOf('block drop out quick inet6 all') < lines.findIndex(l => l.startsWith('pass')));
  const guest = read('scripts/ci-mac/guest.sh'), mac = read('scripts/ci-mac/mac.sh');
  assert.match(guest, /^RUNNER_SHA=[0-9a-f]{64}$/m);
  // the rules, and the check that they hold, before the runner's configuration is taken and the job runs
  const order = ['pfctl -q -E', 'pfctl -sr', 'nc -z', 'pwpolicy -u admin -disableuser', 'sudo -n true', 'tar -xf -', './run.sh --once'].map(s => guest.indexOf(s));
  assert.ok(order.every((at, k) => at > 0 && (!k || at > order[k - 1])), order.join());
  assert.match(mac, /--no-default-labels --labels ci-mac'/, 'never self-hosted nor ise');
  // the usage, and a command that is not one
  const r = spawnSync('bash', [path.join(DIR, 'mac.sh'), 'x'], { encoding: 'utf8', env: { ...process.env, SILINX_CI_DIR: '/nonexistent' } });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /mac\.sh remove/);
});

/** mac.sh with a stand-in for Tart, which writes down how it was called (its PATH first), and one for Softnet: a link to one of
 *  the system's own programs that are root's and run as root, or what `softnet` makes. */
function mac(args, { softnet = f => fs.symlinkSync('/usr/bin/su', f), input = '' } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-ci-mac-')), bin = path.join(dir, 'bin'), calls = path.join(dir, 'calls');
  try {
    const script = (f, text) => fs.writeFileSync(f, `#!/bin/bash\n${text}\n`, { mode: 0o755 });
    fs.mkdirSync(bin); fs.mkdirSync(path.join(dir, 'runners/1'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'runners/1/config.tar'), '');
    // (a call a line, its arguments apart by |; the runner answers as one that ran a job, once its machine was started)
    script(path.join(dir, 'tart'), `(IFS='|'; echo "$PATH|$*") >> '${calls}'\ncase "$*" in *'guest.sh job') for _ in $(seq 100); do grep -q '|run|' '${calls}' && break; sleep 0.1; done; echo 'Running job: x' ;; esac`);
    script(path.join(bin, 'caffeinate'), 'shift; exec "$@"');   // (where the system has none)
    softnet(path.join(bin, 'softnet'));
    const r = spawnSync('bash', [path.join(DIR, 'mac.sh'), ...args], { encoding: 'utf8', input,
      env: { ...process.env, HOME: dir, SILINX_CI_DIR: dir, SILINX_CI_TART: path.join(dir, 'tart'), SILINX_CI_SOFTNET: path.join(bin, 'softnet') } });
    return { ...r, dir, bin, calls: fs.existsSync(calls) ? fs.readFileSync(calls, 'utf8').trim().split('\n').map(l => l.split('|')) : [] };
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

test('#11442 a machine starts behind Softnet alone: the Mac closed but for its DNS, the private networks and Tailscale\'s too', { skip: !posix }, () => {
  const r = mac(['once', '1']);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /ci-mac-1: Running job: x\n/);
  const runs = r.calls.filter(c => c[1] === 'run');
  assert.equal(runs.length, 1);
  assert.deepEqual(runs[0].slice(1), ['run', '--no-graphics', '--no-audio', '--no-clipboard', '--net-softnet',
    '--net-softnet-block=@host,0.0.0.0/8,10.0.0.0/8,100.64.0.0/10,169.254.0.0/16,172.16.0.0/12,192.168.0.0/16,224.0.0.0/3',
    '--net-softnet-allow=out proto udp @host port 53,out proto tcp @host port 53', 'ci-mac-1']);
  // (Tart looks for softnet in its PATH, the same whoever starts mac.sh)
  assert.equal(runs[0][0], `/usr/bin:/bin:/usr/sbin:/sbin:${r.bin}`);
  // no other way to start a machine
  const text = read('scripts/ci-mac/mac.sh');
  assert.equal(text.match(/"\$TART" run /g).length, 1);
  assert.doesNotMatch(text, /--net-(?:bridged|host|fd)/);
  assert.match(text, /^SOFTNET=\$\{SILINX_CI_SOFTNET:-\/usr\/local\/bin\/softnet\}$/m);
  assert.match(text, /^SOFTNET_TAG=\S+ SOFTNET_SHA=[0-9a-f]{64}$/m);
});

test('#11442 without Softnet, or with one that is not root\'s, nothing starts and it is said; never Tart\'s shared network', { skip: !posix }, () => {
  const missing = () => {}, own = f => { fs.writeFileSync(f, '#!/bin/sh\n'); fs.chmodSync(f, 0o4755); }, plain = f => fs.symlinkSync('/bin/ls', f);
  const SAID = /Softnet [0-9.]+ is not at \S+\/softnet, root's with mode 4750: no machine starts without it\n$/;
  for (const [softnet, what] of [[missing, 'none'], [own, 'the user\'s own'], [plain, 'not run as root']]) {
    // (tests run as root: a file of theirs is root's)
    if (softnet === own && process.getuid() === 0) continue;
    for (const args of [['once', '1'], ['image'], ['register', '1'], ['install']]) {
      const r = mac(args, { softnet, input: 'token\n' }), name = `${args[0]}, ${what}`;
      assert.equal(r.status, 1, name);
      assert.match(args[0] === 'once' ? r.stdout : r.stderr, SAID, name);
      assert.deepEqual(r.calls, [], `${name}: Tart not called`);
      assert.doesNotMatch(r.stdout + r.stderr, /token/, name);
    }
  }
});

test('#11442 ci.yml: the Mac asked only by a tag v* or main\'s scheduled run, with the variable set, at the first attempt; the smoke tests on GitHub', () => {
  const ci = read('ci.yml'.replace(/^/, '.github/workflows/'));
  const step = /\n      - id: mac\n([\s\S]*?)\n(?=\n|      - )/.exec(ci)[1];
  assert.match(step, /^        if: vars\.CI_MAC_PARTS != '' && github\.run_attempt == 1 && github\.repository_id == '1407836659' && \(github\.event_name == 'schedule' && github\.ref == 'refs\/heads\/main' \|\| github\.event_name == 'push' && startsWith\(github\.ref, 'refs\/tags\/v'\)\)$/m);
  assert.match(step, /^        continue-on-error: true/m);
  assert.match(step, /^        timeout-minutes: 6$/m);
  assert.equal(ci.match(/'ci-mac'/g).length, 1, 'the unit job alone');
  const watched = /\n  mac-watch:\n([\s\S]*?)\n\n/.exec(ci)[1];
  assert.match(watched, /^    needs: \[parts, ui\]$/m);
  assert.match(watched, /^    continue-on-error: true$/m, 'never the run\'s verdict');
  assert.match(watched, /^          SELF: mac-watch$/m);
  assert.match(/\n  ci-ok:\n([\s\S]*?)\n\n/.exec(ci)[1], /^    needs: (?!.*mac-watch)/m);
  // the title the probe's run is found by
  const p = read(`.github/workflows/${PROBE}`);
  assert.equal(/^run-name: (.*)$/m.exec(p)[1].replace('${{ inputs.run }}', '7').replace('${{ inputs.attempt }}', '1'), probeTitle('7', '1'));
  assert.match(p, new RegExp(`^    runs-on: ${LABEL}$`, 'm'));
});

test('#11442 ci.yml: with no list, an empty one or a run done again, every part runs where it did; with one, only macOS\'s parts in it go to the Mac', () => {
  const ci = read('.github/workflows/ci.yml');
  const expression = /\n    runs-on: \$\{\{ (matrix\.os == .*) \}\}\n/.exec(ci)[1];
  // (GitHub's ==, && and || on these strings and numbers are JavaScript's; contains and fromJSON given)
  const runsOn = new Function('matrix', 'github', 'needs', 'contains', 'fromJSON', `return ${expression};`);
  const on = (os, shard, mac, attempt = 1) => runsOn({ os, shard }, { run_attempt: attempt }, { parts: { outputs: mac === undefined ? {} : { mac } } }, (l, x) => l.includes(x), JSON.parse);
  for (const [os, n] of Object.entries(UNIT_PARTS)) {
    for (let shard = 1; shard <= n; shard++) {
      for (const none of [undefined, '', '[]']) assert.equal(on(os, shard, none), os, `${os} ${shard}: ${none}`);
      assert.equal(on(os, shard, '[1,2,3]'), os === 'macos-latest' && shard <= 3 ? LABEL : os, `${os} ${shard}`);
      assert.equal(on(os, shard, '[1,2,3]', 2), os, `${os} ${shard}, run again`);
    }
  }
  // the list comes from the maintainer's variable alone, never from an input or an event's text
  const step = /\n      - id: mac\n([\s\S]*?)\n(?=\n|      - )/.exec(ci)[1];
  assert.match(step, /^          CI_MAC_PARTS: \$\{\{ vars\.CI_MAC_PARTS \}\}$/m);
  assert.doesNotMatch(ci, /\binputs\.|github\.event\.|github\.head_ref/);
});
