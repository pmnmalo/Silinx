#!/usr/bin/env node
// Which of CI's macOS unit parts run on the project's own Mac (#11442), chosen when the run starts, and what is done when
// that Mac goes away afterwards. ci.yml calls it, on GitHub's runners:
//
//   node scripts/ci-mac/choose.mjs parts   → mac=[1,2,…] to GITHUB_OUTPUT: the parts that go to the Mac, [] when none
//   node scripts/ci-mac/choose.mjs watch   → waits for them; cancels the run when nothing but them is left and the Mac takes none
//   (in GitHub Actions: GITHUB_TOKEN with actions: write, GITHUB_REPOSITORY, GITHUB_RUN_ID, GITHUB_RUN_ATTEMPT; CI_MAC_PARTS,
//   the repository's variable: how many parts, empty for none)
//
// A job's runner cannot be changed once the run waits for it, and GitHub keeps a job nobody takes for a day. So the Mac is
// asked first: a tiny workflow (ci-mac-probe.yml) that only it can run. Taken and passed in PROBE_MINUTES, the parts go there;
// else (off, asleep, busy, its runner too old, an error of the API) the probe is cancelled and every part goes to GitHub, as
// without a Mac. When the Mac stops in the middle: GitHub fails the part it was running a few minutes later; the parts it had
// not taken would wait for it, and `watch` cancels the run once they are all that is left. Its failed jobs run again
// (Re-run failed jobs) go to GitHub: only a run's first attempt uses the Mac (ci.yml).
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { UNIT_PARTS } from '../test-shard.mjs';

export const LABEL = 'ci-mac';
export const PROBE = 'ci-mac-probe.yml';
/** A probe's run by its title (ci-mac-probe.yml's run-name): the CI run that asks. */
export const probeTitle = (runId, attempt) => `CI Mac probe for run ${runId}, attempt ${attempt}`;
const PROBE_MINUTES = 3;
/** The Mac takes nothing for so long (its machine is made anew in a minute or two after each job): it is gone. */
export const GONE_MINUTES = 10;
/** The watch ends by itself before its job's limit, the run left as it is. */
const WATCH_MINUTES = 340;

/** The parts that go to the Mac by the variable's text: the first `n` of `total`; none for anything but a whole number. */
export function macParts(text, total = UNIT_PARTS['macos-latest']) {
  const n = /^\d+$/.test(String(text ?? '').trim()) ? Math.min(Number(text), total) : 0;
  return Array.from({ length: n }, (_, k) => k + 1);
}

/** GitHub's API for a repository: call(method, path, body) → the answer's JSON, null when it has none; an Error for an error's answer. */
export function api({ repo, token, fetch = globalThis.fetch }) {
  return async (method, path, body) => {
    const r = await fetch(`https://api.github.com/repos/${repo}/actions/${path}`, {
      method, headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' }, ...(body && { body: JSON.stringify(body) }) });
    if (!r.ok) throw new Error(`GitHub API: ${method} ${path.split('?')[0]}: ${r.status} ${r.statusText}`);
    const text = await r.text();
    return text ? JSON.parse(text) : null;
  };
}

const sleeping = ms => new Promise(res => setTimeout(res, ms));

/** Whether the Mac took the probe, and passed it, in PROBE_MINUTES; the probe cancelled when not. `call`, `sleep`, `now`: injected for the tests. */
export async function probe({ call, runId, attempt, sleep = sleeping, now = Date.now, log = console.log }) {
  const title = probeTitle(runId, attempt), end = now() + PROBE_MINUTES * 60000;
  await call('POST', `workflows/${PROBE}/dispatches`, { ref: 'main', inputs: { run: String(runId), attempt: String(attempt) } });
  let run = null;
  do {
    await sleep(10000);
    // (an error of the API while it is asked again: the next time, the limit the same)
    try { run = (await call('GET', `workflows/${PROBE}/runs?event=workflow_dispatch&per_page=20`)).workflow_runs.find(r => r.display_title === title) ?? run; } catch (e) { log(e.message); }
    if (run?.status === 'completed') { log(`the Mac's probe: ${run.conclusion}`); return run.conclusion === 'success'; }
  } while (now() < end);
  log(`the Mac did not run its probe in ${PROBE_MINUTES} minutes (${run?.status ?? 'its run not listed'})`);
  if (run) await call('POST', `runs/${run.id}/cancel`).catch(e => log(e.message));   // (over since: nothing to cancel)
  return false;
}

/** The parts for the Mac: the variable's, when it takes the probe; none otherwise, whatever goes wrong. */
export async function choose({ text, log = console.log, ...asked }) {
  const parts = macParts(text);
  if (!parts.length) { log(`no part for the Mac (CI_MAC_PARTS: ${JSON.stringify(text ?? '')})`); return []; }
  try {
    if (await probe({ log, ...asked })) return parts;
  } catch (e) { log(e.message); }
  log('::warning::The CI Mac did not answer: every macOS part runs on GitHub (#11442)');
  return [];
}

/** What a run's jobs say: 'over' (no part left for the Mac), 'left' (only parts the Mac has not taken), 'going' (anything else). */
export function state(jobs, self) {
  const open = jobs.filter(j => j.status !== 'completed' && j.name !== self);
  const waits = j => j.labels.includes(LABEL) && j.status !== 'in_progress';
  if (!open.some(j => j.labels.includes(LABEL))) return 'over';
  return open.every(waits) ? 'left' : 'going';
}

/** Waits for the run's parts on the Mac: 'over', or 'cancelled' when nothing else was left for GONE_MINUTES and it took none. */
export async function watch({ call, runId, attempt, self, sleep = sleeping, now = Date.now, log = console.log }) {
  const end = now() + WATCH_MINUTES * 60000;
  let since = null;
  while (now() < end) {
    let s = null;
    try {
      const jobs = [];
      for (let page = 1; ; page++) {
        const r = await call('GET', `runs/${runId}/attempts/${attempt}/jobs?per_page=100&page=${page}`);
        jobs.push(...r.jobs);
        if (!r.jobs.length || jobs.length >= r.total_count) break;
      }
      s = state(jobs, self);
    } catch (e) { log(e.message); }   // (asked again: nothing is decided on an error)
    if (s === 'over') return s;
    if (s === 'left') since ??= now();
    else if (s) since = null;
    if (s && since !== null && now() - since >= GONE_MINUTES * 60000) {
      log(`::warning::The CI Mac took none of its parts for ${GONE_MINUTES} minutes and the rest is over: the run is cancelled. Re-run failed jobs runs them on GitHub (#11442)`);
      await call('POST', `runs/${runId}/cancel`);
      return 'cancelled';
    }
    await sleep(60000);
  }
  log(`the Mac's parts are not over after ${WATCH_MINUTES} minutes`);
  return 'given up';
}

async function main() {
  const { GITHUB_TOKEN: token, GITHUB_REPOSITORY: repo, GITHUB_RUN_ID: runId, GITHUB_RUN_ATTEMPT: attempt, GITHUB_OUTPUT, CI_MAC_PARTS: text, SELF: self } = process.env;
  const what = process.argv[2];
  if (!['parts', 'watch'].includes(what) || !repo || !runId) { console.error('usage: choose.mjs parts | watch (in GitHub Actions)'); process.exit(2); }
  const call = api({ repo, token });
  if (what === 'watch') { console.log(await watch({ call, runId, attempt, self })); return; }
  const mac = await choose({ text, call, runId, attempt });
  console.log(`the macOS parts on the Mac: ${mac.join(', ') || 'none'}`);
  if (GITHUB_OUTPUT) fs.appendFileSync(GITHUB_OUTPUT, `mac=${JSON.stringify(mac)}\n`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main().catch(e => { console.error(e.message); process.exit(1); });
