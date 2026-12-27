// Silinx - the logic analyzer on the board, from the application's server (#3176): a capture run (core/ila-link.js
// runCapture) through the board's Digilent Adept USB with adepttool (scripts/ila-scan.py, kept open for the whole run:
// one line of scans in, one of words out), the core's spec as Implement made it (the project's capture settings on its
// design: core/ila-insert.js planInsertion), the capture saved as build/capture.json (each probe's samples by its path,
// the trigger's sample), what the interface's waveform viewer and the MCP tool read.
//
//   const link = await boardLink(spec, { cfg, device })   link.scan(words), link.close()
//   const r = await captureProject(name, { arm, timeoutMs, device, log, link })   { capture, file, spec, probes }
import { spawn } from 'node:child_process';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import * as P from './projects.js';
import { writeOwn } from './own-files.js';
import { loadConfig } from './toolchain.js';
import { adepttoolEnv, adepttoolPaths } from './programmer.js';
import { oldAdepttoolWarning } from './adepttool-usb.js';
import { isTrusted, untrustedMessage } from '../core/trust.js';

const ILA_SCAN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'ila-scan.py');
const CAPTURE_FILE = 'build/capture.json';
/** Where the last capture is: a device alone's; the bench's device `node`'s, in its own build folder (#11281). */
const captureFile = (node = null) => (node == null ? CAPTURE_FILE : `build/nodes/${node}/capture.json`);
/** The project a capture is of: `pj` itself, or the bench's device `node` as it is built (its module the top, its settings). */
export async function captureProjectOf(name, pj, node = null) {
  if (node == null) return pj;
  const { nodeBuild } = await import('./bench-implement.js'), b = await nodeBuild(name, node);
  if (!b.module) throw new P.HttpError(400, `${node}: an FPGA with no module`);
  return { ...b.project, boardVariant: b.variant };
}
/** The sources the capture's design is elaborated from: a device's own modules (#10562), the bench's device `node`'s those of its build. */
export async function captureSources(name, pj, node = null) {
  const { viewSourcesOf } = await import('./mcp-util.js');
  const D = await import('../core/device-sources.js');
  if (node == null) return D.nodeSources(pj, await viewSourcesOf(name, pj, false));
  return D.deviceSources((await viewSourcesOf(name, await P.readProject(name), false)).filter(s => D.inBuildOf(s.path, node)), node);
}

/** The link through adepttool (its Python and modules: cfg's paths, as the programmer's). */
export async function boardLink(spec, { cfg = null, device = 0 } = {}) {
  const { planCapture } = await import('../core/ila.js');
  const a = adepttoolPaths(cfg ?? await loadConfig());
  if (!a.ok) throw new Error('The capture reads the board through adepttool, which is not installed: run scripts/install-adepttool.sh.');
  const env = adepttoolEnv(a);
  const child = spawn(a.py, [ILA_SCAN, '--bits', String(planCapture(spec).regBits), '--device', String(device)], { cwd: a.src, env, stdio: ['pipe', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', d => { stderr += d; });
  const lines = readline.createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  const next = async () => {
    const { value, done } = await lines.next();
    if (done) throw new Error(`the board's scans stopped${stderr.trim() ? `: ${stderr.trim().split('\n').pop()}` : ''}`);
    const msg = JSON.parse(value);
    if (msg.error) throw new Error(msg.error);
    return msg;
  };
  try {
    const ready = await next();
    return {
      product: ready.product, fpga: ready.fpga,
      async scan(words) {
        child.stdin.write(`${JSON.stringify({ scan: words.map(w => BigInt(w).toString(16)) })}\n`);
        return (await next()).words.map(w => BigInt(`0x${w}`));
      },
      async close() {
        if (child.exitCode === null) child.stdin.end(`${JSON.stringify({ close: true })}\n`);
        await new Promise(r => (child.exitCode !== null ? r() : child.once('exit', r)));
      },
    };
  } catch (e) { child.kill(); throw e; }
}

/** The capture core's spec of a project: its capture settings on its design, as Implement inserts it. */
async function captureSpecOf(name, pj, node) {
  const { compile, elaborate } = await import('../core/compile.js');
  const { primitiveSources } = await import('../core/unisim.js');
  const { planInsertion } = await import('../core/ila-insert.js');
  const { findPart } = await import('./devices.js');
  if (!pj.capture) throw new Error(`${node == null ? `the project '${name}'` : `the device ${node}`} has no capture (capture_settings sets one, then Implement and program the board)`);
  if (!pj.top) throw new Error(`the project '${name}' has no top module`);
  const srcs = await captureSources(name, pj, node);
  const lib = compile([...primitiveSources(srcs), ...srcs]);
  const design = elaborate(lib, pj.top);
  const family = findPart(pj.device?.part)?.family || 'spartan3e';
  const ins = planInsertion(design, pj.capture, { family });
  if (ins.errors.length) throw new Error(`the capture no longer fits the design: ${ins.errors.join(' ')}`);
  return { spec: ins.spec, probes: ins.probes };
}

/**
 * A capture of a project's design on its board: arm (unless arm is false), wait for the trigger (timeoutMs), read it,
 * save it (captureFile's). node: a bench's device's, on its own board. link: one given (the tests'), else boardLink's. Returns { capture, file, spec, probes }.
 */
export async function captureProject(name, { arm = true, timeoutMs = 10000, node = null, device = null, log = () => {}, link = null } = {}) {
  const { runCapture, captureRecord, captureLinkError } = await import('../core/ila-link.js');
  const { captureClockText } = await import('../core/ila-insert.js');
  const pj = await captureProjectOf(name, await P.readProject(name), node), file = captureFile(node);
  const { spec, probes } = await captureSpecOf(name, pj, node);
  const own = !link;
  if (own && captureLinkError(spec.family)) throw new Error(captureLinkError(spec.family));
  // (the cable's tool runs on the board as the programming does: a project the user trusts only, #6921)
  if (!isTrusted(pj)) throw new P.HttpError(403, untrustedMessage(name, 'the logic analyzer\'s capture', pj));
  if (own) {
    const old = oldAdepttoolWarning(adepttoolPaths(await loadConfig()).src, pj.board);
    if (old) log(old);
  }
  // (a bench's device's: the board its USB id says, #11281)
  link ||= await boardLink(spec, { device: device ?? (node == null ? 0 : await (await import('./bench-program.js')).adeptBoardOf(name, node)) });
  let cap;
  try { cap = await runCapture(link, spec, { arm, timeoutMs, log }); } finally { if (own) await link.close(); }
  const capture = captureRecord({ top: pj.top, clock: captureClockText(pj.capture), spec, probes, cap });
  await writeOwn(P.projectDir(name), file, `${JSON.stringify(capture, null, 1)}\n`);   // (no link followed, #6931)
  return { capture, file, spec, probes };
}
