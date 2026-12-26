// Running run.sh in the toolchain's mode, out of server/ise.js: here (local), in ISE's Docker image, or on an ssh host, the
// build folder sent there and its results brought back; the other back ends' runs too (Vivado's, Quartus's).

import { spawn } from 'node:child_process';
import { runCommand, JobCancelled } from './jobs.js';
import { shQuote } from './ise-scripts.js';

/**
 * How the ISE container is isolated (#1435): it runs third-party designs through old binaries, so it gets no
 * network (the flow needs none), no capability, no way to gain privileges, and a bound on its processes. The
 * same arguments for every `docker run` of ISE: the local mode, the ssh host's (remoteFlowCommand) and the
 * scripts' (scripts/check-open-flow.mjs, scripts/gen-netlist-fixtures.mjs, test/designs-corpus/compare-ise.mjs).
 */
export const DOCKER_ISOLATION = Object.freeze(['--network', 'none', '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges', '--pids-limit', '512']);

export function runLocal(job, cfg, det, gen, steps, onLine) {
  const settings = cfg.local.settings || det.ise.settings || '';
  const env = settings ? { ISE_SETTINGS: settings } : {};
  return runCommand(job, det.helpers.bash || 'bash', ['run.sh', ...steps], { cwd: gen.buildDir, env, onLine });
}

export function runDocker(job, cfg, gen, steps, onLine) {
  const d = cfg.docker;
  // never pull: the image must be one this computer already has (Silinx never pulls images)
  const args = ['run', '--rm', '--pull=never', ...DOCKER_ISOLATION];
  if (d.memory) args.push('--memory', String(d.memory));
  if (d.platform) args.push('--platform', d.platform);
  args.push('-v', `${gen.buildDir}:/work`, '-w', '/work');
  // Linux: run as the calling user so build outputs are not owned by root (Silinx's ISE
  // image works under any UID). Docker Desktop on macOS/Windows maps ownership by itself.
  if (process.platform === 'linux' && typeof process.getuid === 'function' && !(d.extraArgs || []).some(a => String(a) === '--user' || String(a).startsWith('--user=')))
    args.push('--user', `${process.getuid()}:${process.getgid()}`);
  if (d.settings) args.push('-e', `ISE_SETTINGS=${d.settings}`);
  args.push(...(d.extraArgs || []).map(String));
  args.push(d.image, 'bash', 'run.sh', ...steps);
  return runCommand(job, d.command || 'docker', args, { onLine });
}

/** ssh target + base options. */
export function sshParts(cfg) {
  const s = cfg.ssh;
  const target = s.user ? `${s.user}@${s.host}` : s.host;
  const opts = ['-o', 'BatchMode=yes'];
  if (s.port && +s.port !== 22) opts.push('-p', String(+s.port));
  if (s.identity) opts.push('-i', s.identity);
  opts.push(...(s.sshArgs || []).map(String));
  return { target, opts };
}

/** Remote directory for a project (relative paths are relative to the remote home). */
export function remoteDirFor(cfg, projectName) {
  let base = String(cfg.ssh.remoteDir || 'silinx-build').replace(/^~\/?/, '') || 'silinx-build';
  base = base.replace(/\/+$/, '');
  // no leading '-': the folder is an argument of rm -rf on the host (#2958)
  if (!/^[\w./][\w./-]*$/.test(base) || base.split('/').includes('..')) throw new Error(`invalid ssh.remoteDir '${cfg.ssh.remoteDir}'`);
  return `${base}/${projectName}`;
}

/** Run run.sh on the ssh host: upload build/, run, download the results. cleanup: remove the
 *  remote folder afterwards (the device report job: its report is large); dockerArgs, env: remoteFlowCommand's. */
export async function runSsh(job, cfg, det, project, gen, steps, onLine, { cleanup = false, dockerArgs = [], env = {} } = {}) {
  const { target, opts } = sshParts(cfg);
  const rdir = remoteDirFor(cfg, project.name);
  const rq = shQuote(rdir);
  job.log(`Uploading build directory to the ssh host (${rdir})`);
  // Upload: tar | ssh "rm -rf dir && mkdir -p dir && tar -x"
  let code = await runPipe(job,
    ['tar', ['-C', gen.buildDir, '-cf', '-', '.']],
    ['ssh', [...opts, '--', target, `rm -rf ${rq} && mkdir -p ${rq} && tar -C ${rq} -xf -`]]);
  if (code !== 0) return code;
  const flow = await runCommand(job, 'ssh', [...opts, '--', target, remoteFlowCommand(cfg, rdir, steps, { dockerArgs, env })], { onLine });
  job.log(`Downloading results from the ssh host (${rdir})`);
  // Download everything except the sources we uploaded.
  code = await runPipe(job,
    ['ssh', [...opts, '--', target, `tar -C ${rq} --exclude=./src -cf - .`]],
    ['tar', ['-C', gen.buildDir, '-xf', '-']]);
  if (cleanup) await runCommand(job, 'ssh', [...opts, '--', target, `rm -rf ${rq}`]).catch(() => {});
  if (code === 0) return flow;
  // the build/ here still holds an earlier run's outputs (a .bit, the reports): a flow that ran but whose results did
  // not come back fails, never shown nor programmed as this run's (#4721); a failed flow keeps its own exit code
  if (flow !== 0) { job.log(`WARNING: downloading results from the ssh host failed (exit code ${code})`); return flow; }
  job.log(`ERROR: downloading results from the ssh host failed (exit code ${code}): the flow ran there, but its results are not here`);
  return code;
}

/**
 * The shell command that runs the flow on the ssh host, in `rdir` (relative to the remote home):
 * run.sh with the ISE installed there, or (ssh.image) inside that docker image, folder at /work. dockerArgs: the
 * container's other arguments; env: other variables of run.sh's (Vivado's, server/vivado.js).
 */
export function remoteFlowCommand(cfg, rdir, steps, { dockerArgs = [], env: vars = {} } = {}) {
  const s = cfg.ssh, rq = shQuote(rdir), args = steps.map(shQuote).join(' ');
  const more = Object.entries(vars).filter(([k]) => /^[A-Z_][A-Z0-9_]*$/.test(k));
  if (s.image) {
    // a non-interactive ssh shell may lack Docker Desktop's /usr/local/bin (macOS) on PATH
    const env = [...(s.settings ? [['ISE_SETTINGS', s.settings]] : []), ...more].map(([k, v]) => `-e ${shQuote(`${k}=${v}`)} `).join('');
    const extra = dockerArgs.map(a => `${shQuote(a)} `).join('');
    return `export PATH="$PATH:/usr/local/bin:/opt/homebrew/bin"; cd ${rq} && docker run --rm --pull=never ${DOCKER_ISOLATION.join(' ')} ${extra}-v "$PWD":/work -w /work ${env}${shQuote(s.image)} bash run.sh ${args}`;
  }
  const settings = [...(s.settings ? [['ISE_SETTINGS', s.settings]] : []), ...more].map(([k, v]) => `${k}=${shQuote(v)} `).join('');
  return `cd ${rq} && ${settings}bash run.sh ${args}`;
}

/** Run `a | b`, logging stderr of both; resolves with the first non-zero exit code. */
export function runPipe(job, [cmdA, argsA], [cmdB, argsB]) {
  return new Promise((resolve, reject) => {
    if (job.cancelled) return reject(new JobCancelled());
    job.log(`$ ${[cmdA, ...argsA].map(shQuote).join(' ')} | ${[cmdB, ...argsB].map(shQuote).join(' ')}`);
    const a = spawn(cmdA, argsA, { stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32' });
    const b = spawn(cmdB, argsB, { stdio: ['pipe', 'pipe', 'pipe'], detached: process.platform !== 'win32' });
    job.procs.add(a); job.procs.add(b);
    a.stdout.pipe(b.stdin);
    // b gone (e.g. ssh refused the connection): drain a's output and drop it, or a blocks forever
    // on a full pipe nobody reads (#499); a then ends with its own exit code
    const drainA = () => { a.stdout.unpipe(b.stdin); a.stdout.resume(); };
    b.stdin.on('error', drainA);
    b.on('exit', drainA);
    for (const s of [a.stderr, b.stderr, b.stdout]) { s.setEncoding('utf8'); s.on('data', d => job.log(d.replace(/\n$/, ''))); }
    let codes = [], failed = false;
    const done = (p, code) => {
      job.procs.delete(p);
      codes.push(code ?? 1);
      if (codes.length === 2) {
        if (job.cancelled) return reject(new JobCancelled());
        resolve(codes.find(c => c !== 0) ?? 0);
      }
    };
    for (const p of [a, b]) {
      p.on('error', e => { if (!failed) { failed = true; reject(new Error(`cannot run ${p === a ? cmdA : cmdB}: ${e.message}`)); } });
      p.on('close', c => done(p, c));
    }
  });
}
