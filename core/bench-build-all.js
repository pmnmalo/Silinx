// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Build All's run by the bench's build plan (#5489, #7988): which devices are built, in which order, and what the run says
// of each; one rule for the local server (server/bench-build-all.js) and the browser edition (web/js/api-local-build.js),
// each building a device its own way. The devices are built one after another (one bitstream's memory at a time).
//
//   const c = chosenBuilds(plan, name, '*');                                    // { chosen: [entry] } or { error }
//   const r = await buildByPlan(plan, c.chosen, { log, build, isStop });        // { built, failed, skipped }
//
// Isomorphic ES module, no DOM.
import { needsBuild, planLine, planLines } from './bench-plan.js';

/** The entries of `plan` a build of the project `name` builds: `node` '*', those not up to date (Build All; one whose program set is not there fails, #11753); a device's id,
 *  that one, whatever its state: { chosen }, or { error } (no such device, nothing to build). */
export function chosenBuilds(plan, name, node) {
  if (!plan.nodes.length) return { error: `the bench of '${name}' has no FPGA or microcontroller to build` };
  if (node === '*') return { chosen: plan.nodes.filter((e) => needsBuild(e) || e.missing) };
  const one = plan.nodes.find((e) => e.id === node);
  if (!one) return { error: `no device '${node}' to build on the bench of '${name}' (${plan.nodes.map((e) => e.id).join(', ')})` };
  if (!one.build) return { error: `${one.id}: nothing to build: ${planLine(one).slice(one.id.length + 2)}` };
  return { chosen: [one] };
}

/** The message of a build asked for while the job `id` builds the project `name`. */
export const buildRunning = (name, id) => `a build of '${name}' is already running (job ${id}); wait for it or cancel it`;

/**
 * The entries `chosen` of `plan` built in its order, one after another, each by `build(entry)` (the image it made, when it
 * is not the entry's; a throw: it failed, said,
 * the next one goes on; one that `isStop(error)` says is the user's Stop ends the run, thrown on), the run's lines `log(line)`:
 * the plan, each device, the count. Its result { built, failed, skipped }, the devices' ids; throws when one failed.
 */
export async function buildByPlan(plan, chosen, { log, build, isStop = () => false }) {
  for (const l of planLines(plan)) log(l);
  const built = [], failed = [];
  for (const e of chosen) {
    if (!e.missing) log(`${e.id}: building (${e.state}).`);
    try {
      if (e.missing) throw new Error(e.missing);
      const image = await build(e) ?? e.image;
      built.push(e.id);
      log(`${e.id}: built, ${image}.`);
    } catch (err) {
      if (isStop(err)) throw err;
      failed.push(e.id);
      log(`ERROR: ${e.id}: ${err.message}`);
    }
  }
  const skipped = plan.nodes.filter((e) => !chosen.includes(e)).map((e) => e.id);
  const ids = (l) => (l.length ? ` (${l.join(', ')})` : '');
  log(`Build: ${built.length} device(s) built${ids(built)}, ${failed.length} failed${ids(failed)}, ${skipped.length} left as they were${ids(skipped)}.`);
  if (failed.length) throw new Error(`the device(s) ${failed.join(', ')} failed`);
  return { built, failed, skipped };
}
