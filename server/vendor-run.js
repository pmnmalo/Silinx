// The run of a vendor's implementation flow (Intel Quartus Prime, AMD Vivado) inside a job, the same for both (#11032): the build
// folder written, run.sh run in the mode of Toolchain Settings (local, docker, ssh), the reports parsed into build/reports.json.
// What is a tool's own is said by its module (server/quartus.js, server/vivado.js).

import fs from 'node:fs/promises';
import path from 'node:path';
import { runDocker, runSsh } from './ise.js';
import { loadConfig, which } from './toolchain.js';
import { runCommand } from './jobs.js';
import { progressReader } from './flow-progress.js';

/** Job body of an implementation by `tool`: { project, projectDir, steps, generateOnly? }. The tool: { id (the result's toolchain, its
 *  settings' section), name, vendorName (its whole name), device (the header's last words), generate() → the build folder's description,
 *  runConfig(cfg) (as ISE's runners take it), status(cfg, helpers), clean(buildDir) (an earlier run's reports), env(cfg) (a local
 *  run's), sshOptions(cfg), collect(gen) → the reports, product (its .bit's name) }. */
export async function runVendorFlow(job, tool, { project, steps, generateOnly = false }) {
  job.log(`Silinx implementation (${tool.vendorName}): ${project.name} top=${project.top} ${tool.device}`);
  const gen = await tool.generate();
  for (const w of gen.warnings) job.log(`WARNING: ${w}`);
  job.log(`Generated ${gen.files.join(', ')} in ${gen.buildDir}`);
  const result = { buildDir: gen.buildDir, generated: gen.files, steps, warnings: gen.warnings, mode: null, reports: null, completedSteps: [], failedStep: null, toolchain: tool.id };
  if (generateOnly) { job.log(`Scripts generated only (generateOnly). Run build/run.sh on a machine with ${tool.name}.`); return result; }
  const cfg0 = await loadConfig(), cfg = tool.runConfig(cfg0);
  const helpers = { bash: which('bash'), docker: which(cfg.docker.command || 'docker'), ssh: which('ssh'), tar: which('tar') };
  const status = tool.status(cfg0, helpers);
  result.mode = cfg.mode;
  if (!status.available) {
    job.log(`${tool.name} is not available in mode '${cfg.mode}': ${status.reason}`);
    job.log(`How to fix: ${status.help}`);
    throw Object.assign(new Error(`${tool.vendorName} not available (${cfg.mode} mode): ${status.reason.replace(/\.$/, '')}. Configure it in Toolchain Settings (${tool.id} in ~/.silinx/config.json, PUT /api/toolchain), or run ${path.join(gen.buildDir, 'run.sh')} on a machine with ${tool.name}.`), { result });
  }
  job.log(`Running the ${tool.name} flow in '${cfg.mode}' mode: ${status.reason}`);
  const onLine = progressReader(job, result);
  // the reports of an earlier run are not this one's
  if (steps.includes('synth')) await tool.clean(gen.buildDir);
  let code;
  try {
    if (cfg.mode === 'local') code = await runCommand(job, helpers.bash || 'bash', ['run.sh', ...steps], { cwd: gen.buildDir, env: tool.env(cfg0), onLine });
    else if (cfg.mode === 'docker') code = await runDocker(job, cfg, gen, steps, onLine);
    else code = await runSsh(job, cfg, { helpers }, project, gen, steps, onLine, tool.sshOptions(cfg0));
  } finally {
    try {
      result.reports = await tool.collect(gen);
      await fs.writeFile(path.join(gen.buildDir, 'reports.json'), JSON.stringify(result.reports, null, 2) + '\n');
    } catch (e) { job.log(`WARNING: report parsing failed: ${e.message}`); }
  }
  if (code !== 0) throw Object.assign(new Error(`${tool.name} flow failed${result.failedStep ? ` in step '${result.failedStep}'` : ''} (exit code ${code})`), { result });
  job.log(result.reports?.bit ? `${tool.product}: ${result.reports.bit.path}` : 'Flow finished.');
  return result;
}
