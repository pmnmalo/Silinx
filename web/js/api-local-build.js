// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The bench's build plan and its Build All in the browser edition (#7988), as the local server's (server/bench-plan.js,
// server/bench-build-all.js): the plan of core/bench-plan.js read from the project's texts and this session's bitstreams,
// and a job that builds the devices not up to date in its order, one after another (a bitstream's memory at a time), with
// the same lines (core/bench-build-all.js): an FPGA device by the Silinx toolchain (web/js/api-local-device.js), a
// microcontroller's program by its toolchain in WebAssembly (web/js/bench-firmware-build.js). A device this browser cannot
// build fails, said why, and the next goes on. Stop ends the device being built and starts no other. Loaded by its first use.
import { benchFileOf } from '../../core/bench-doc.js';
import { buildByPlan, buildRunning, chosenBuilds } from '../../core/bench-build-all.js';
import { readPlan } from '../../core/bench-plan-read.js';
import { projectBenchModel } from '../../core/project-bench-model.js';
import { implementOne, systemOf } from './api-local-device.js';
import { buildDeviceProgram } from './bench-firmware-build.js';

const BITGEN = ['synth', 'translate', 'map', 'par', 'trce', 'bitgen'];
const CIRCUIT = /\.circ\.json$/i;

// the bench of the project `p` ({ json, files }) as the local server's projectSystemOf: { file, model }, or throws why
function benchOf(name, p) {
  const files = Object.keys(p.files), file = benchFileOf(files);
  const texts = Object.fromEntries(files.filter((f) => f === file || (CIRCUIT.test(f) && !f.startsWith('build/'))).map((f) => [f, p.files[f] ?? '']));
  const r = projectBenchModel(p.json, { files, texts });
  if (r.error) throw new Error(`${r.system}: ${r.error}`);
  if (!r.model || r.implicit) throw new Error(`the project '${name}' has no device on its bench: a build plan is a bench's`);
  return { file, model: r.model };
}

/**
 * The browser edition's { buildPlan(name), buildSystem(name, node) }, the local server's routes' answers. `device`:
 * web/js/api-local-device.js localNodeImplement's options (its project, its jobs, its build, its flow); `readFile(name, path)`
 * and `writeFile(name, path, text, opts)` the project's files, `buildFile(name, path)` a build's (undefined: none),
 * `running(name)` the job building the project now, or null; `tools` the microcontrollers' toolchains (a test's own).
 */
export function localBuildAll({ device, readFile, writeFile, buildFile, running = () => null, tools = {} }) {
  const planOf = (name, p, model) => readPlan(model, { files: Object.keys(p.files), read: (f) => p.files[f],
    modules: async () => (await import('../../core/rename-module.js')).projectModules({ readSources: () => device.sources(name) }, name, { all: true }),
    built: (f) => Promise.resolve(buildFile(name, f)).then((b) => b !== undefined, () => false) });

  async function buildPlan(name) {
    const p = await device.load(name);
    return planOf(name, p, benchOf(name, p).model);
  }

  async function buildSystem(name, node) {
    const p = await device.load(name), { file, model } = benchOf(name, p), plan = await planOf(name, p, model);
    const { chosen, error } = chosenBuilds(plan, name, node);
    if (error) throw new Error(error);
    const was = running(name);
    if (was) throw new Error(buildRunning(name, was.id));
    const ctl = new AbortController(), { signal } = ctl;
    const job = device.addJob({ id: device.jobId(), kind: 'build', project: name, status: 'running', lines: [], next: 0, error: null, cancel: () => ctl.abort() });
    const log = (l) => { if (!signal.aborted) { job.lines.push(l); job.next = job.lines.length; } };
    const build = async (e) => {
      if (e.build === 'silinx') {
        // (the project as it is now: a device built before may have set its firmware on the bench)
        const now = await device.load(name), sys = systemOf(name, now);
        await implementOne({ ...device, name, p: now, paths: sys.paths, steps: BITGEN, push: log, signal }, sys.nodes.find((n) => n.id === e.id));
        return null;
      }
      const r = await buildDeviceProgram({ project: name, file, node: model.nodes.find((n) => n.id === e.id), files: Object.keys(p.files), read: (f) => readFile(name, f),
        write: (...a) => writeFile(name, ...a), log, preferred: p.json.preferredLanguage ?? null, signal, tools });
      if (!r.ok) throw new Error(r.error);
      return r.hex;
    };
    // (Stop: whatever the device's build said as it ended, the run's end)
    const step = async (e) => {
      if (signal.aborted) throw new Error('cancelled by user');
      const image = await build(e);
      if (signal.aborted) throw new Error('cancelled by user');
      return image;
    };
    buildByPlan(plan, chosen, { log, build: step, isStop: () => signal.aborted })
      .then((result) => { job.result = result; job.status = 'ok'; }, (e) => {
        // (its error the run's last line, as the local server's job's, server/jobs.js)
        log(`ERROR: ${e.message}`);
        job.error = signal.aborted ? 'cancelled by user' : e.message; job.status = 'error';
      });
    return { job: job.id };
  }

  return { buildPlan, buildSystem };
}
