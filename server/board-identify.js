// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Identify (#8232): which physical board is which, among the connected boards of a device's kind. The candidates (the
// connected boards its USB ids fit, numbered 1, 2… in the listing's order, each with the device it is matched to now), a
// candidate's sign (an FPGA board loaded with Silinx's identifying design, core/identify-design.js: its LEDs blinking
// its number in binary, its display showing "b N"; built once by the Silinx toolchain, kept in the configuration folder,
// ~/.silinx/identify/<board>-<part><package>-<N>/), and the board the user picks stored as the device's on this computer
// (server/board-serials.js: Remember; Forget). Only on the user's action, a trusted project's: the FPGA's SRAM is loaded,
// never its PROM or flash. A microcontroller board's sign (#8232's phase 2: core/identify-mcu.js, server/board-identify-mcu.js):
// an Arduino reset, an STM32 board's LED blinked by OpenOCD; its flash never written.
import fs from 'node:fs/promises';
import fss from 'node:fs';
import path from 'node:path';
import * as P from './projects.js';
import { createJob } from './jobs.js';
import { configDir, loadConfig } from './toolchain.js';
import { isTrusted, untrustedMessage } from '../core/trust.js';
import { projectSystemOf } from './system-plan.js';
import { listUsbDevices } from './usb-devices.js';
import { localSerials, setLocalSerial } from './board-serials.js';
import { matchBoards, nodeUsbIds, withSerials, deviceText } from '../core/system-usb.js';
import { toolBoard } from '../core/system-program.js';
import { nodeBoard } from '../core/system-node.js';
import { mcuBoard } from '../core/system-doc.js';
import { resolveBoard } from './devices.js';
import { identifyDesign, identifyRefusal, identifySign } from '../core/identify-design.js';
import { mcuIdentifyHow, mcuIdentifyRefusal, mcuIdentifySign } from '../core/identify-mcu.js';
import { mcuToolRefusal, signalMcu } from './board-identify-mcu.js';
import { boardConstraintsFile } from '../core/board-constraints.js';
import { constraintsExtOf } from '../packages/silinx-fpga/src/parts.js';
import { usbError } from '../core/usb-id.js';
import { NODE_FIELDS } from '../core/bench-node.js';

const fits = (d, id) => d.vendor === id.vendor && (!id.product || d.product === id.product);

// the project's System, this computer's serial numbers in it, and its node `id` (an FPGA's or a microcontroller's)
async function systemNode(name, id) {
  const sys = await projectSystemOf(name);
  if (!isTrusted(sys.pj)) throw new P.HttpError(403, untrustedMessage(name, 'programming the boards', sys.pj));
  const model = withSerials(sys.model, localSerials(sys.pj, name));
  const nodes = model.nodes.filter(n => NODE_FIELDS[n.kind]?.includes('usb'));
  const n = nodes.find(x => x.id === id);
  if (!n) throw new P.HttpError(400, `no device '${id}' with a board in the project '${name}' (${nodes.map(x => x.id).join(', ') || 'none'})`);
  return { ...sys, model, n };
}

// the FPGA programmer that would program the node `n`'s board, and why Identify cannot use it, or null
async function fpgaTool(n) {
  const { resolveOptions } = await import('./programmer.js');
  const tool = resolveOptions({}, await loadConfig(), n.board).tool;
  const ok = toolBoard(tool, { serial: 'x' });
  return { tool, why: ok ? null : `${tool} cannot pick a board by its serial number: Identify needs djtgcfg (Digilent Adept) or openFPGALoader (the board's programming tool)` };
}

/**
 * The candidates of the device `node` of the project `name`: { node, board, serial (its own now, this computer's or the
 * project's, or null), how ('fpga', 'reset': an Arduino's, 'openocd': an STM32's LED, or null), refused (why it cannot
 * signal, or null), candidates: [{ number, device, text, of (the device it
 * is matched to now, or null), sign (what it shows when it signals) }] }.
 */
export async function identifyCandidates(name, node) {
  const { model, n } = await systemNode(name, node);
  const devices = await listUsbDevices();
  const ids = nodeUsbIds(n);
  const match = matchBoards(model, devices);
  const of = d => match.nodes.find(r => r.device === d)?.id ?? null;
  const mine = devices.filter(d => ids.some(id => fits(d, id)));
  let refused = null, resolved = null, how;
  if (!mcuBoard(n.board)) {
    how = 'fpga';
    resolved = resolveBoard(n.board, { variant: n.variant, part: nodeBoard(n)?.device?.part });
    refused = identifyRefusal(resolved) || (await fpgaTool(n)).why;
  } else {
    how = mcuIdentifyHow(n.board);
    refused = mcuIdentifyRefusal(n.board) || await mcuToolRefusal(n);
  }
  const sign = i => (refused ? null : resolved ? identifySign(resolved, i) : mcuIdentifySign(n.board, i));
  const candidates = mine.map((d, i) => ({ number: i + 1, device: d, text: deviceText(d), of: of(d), sign: sign(i + 1) }));
  return { node: n.id, board: nodeBoard(n)?.name || mcuBoard(n.board)?.name || n.board, serial: n.usb?.serial ?? null, how, refused, candidates };
}

// the identifying bitstream of candidate `number` on the board `resolved`: built once by the Silinx toolchain (its lines
// the job's), kept in the configuration folder; its path
async function identifyBitstream(j, resolved, number) {
  const dev = resolved.device;
  const dir = path.join(configDir(), 'identify', `${resolved.board.id}-${dev.part}${dev.package}-${number}`.toLowerCase().replace(/[^a-z0-9.-]/g, '_'));
  const bit = path.join(dir, 'build', 'identify.bit');
  if (fss.existsSync(bit)) { j.log(`Identify: Silinx's identifying design for the ${resolved.board.name}, candidate ${number}, built before (${bit}).`); return bit; }
  const d = identifyDesign(resolved, number);
  if (d.error) throw new Error(d.error);
  const board = { ...resolved.board, device: dev, resources: resolved.resources };
  const constraints = `constraints/identify${constraintsExtOf(dev)}`;
  await fs.mkdir(path.join(dir, 'src'), { recursive: true });
  await fs.mkdir(path.join(dir, 'constraints'), { recursive: true });
  await fs.writeFile(path.join(dir, d.path), d.text);
  await fs.writeFile(path.join(dir, constraints), boardConstraintsFile(d.top, d.ports, board).text);
  const project = { name: `identify-${number}`, device: dev, board: resolved.board.id, top: d.top, files: [{ path: d.path, lang: d.lang, role: 'design' }], constraints, impl: {} };
  j.log(`Identify: building Silinx's identifying design for the ${resolved.board.name}, candidate ${number} (${d.sign}), with the Silinx toolchain.`);
  const { runOpenImplementation } = await import('./open-flow.js');
  const r = await runOpenImplementation(j, { project, projectDir: dir });
  const out = r.reports?.bit?.path || bit;
  if (!fss.existsSync(out)) throw new Error('the Silinx toolchain made no bitstream of the identifying design');
  return out;
}

/** The job making the candidate whose serial number is `serial` (or numbered `number`) of the device `node` signal: an
 *  FPGA board loaded with the identifying design (its SRAM), an Arduino reset, an STM32 board's LED blinked. Refused
 *  (400) when the device's kind cannot signal. */
export async function startIdentify(name, { node, serial = null, number = null } = {}) {
  const c = await identifyCandidates(name, node);
  if (c.refused) throw new P.HttpError(400, `${node}: ${c.refused}`);
  const cand = c.candidates.find(x => (serial != null ? x.device.serial === serial : x.number === number));
  if (!cand) throw new P.HttpError(400, `${node}: no connected ${c.board} ${serial != null ? `with the serial number ${serial}` : `numbered ${number}`} (${c.candidates.map(x => `${x.number}: ${x.text}`).join('; ') || 'none connected'})`);
  if (!cand.device.serial) throw new P.HttpError(400, `${node}: the board ${cand.text} has no serial number: its programmer cannot pick it among the others`);
  const { model } = await systemNode(name, node);
  const n = model.nodes.find(x => x.id === node);
  return createJob('identify', async j => {
    if (c.how !== 'fpga') {
      j.log(`Identify ${node}: candidate ${cand.number}, ${cand.text}: ${cand.sign}.`);
      await signalMcu(j, n, cand);
      j.log(`Identify ${node}: candidate ${cand.number} (serial ${cand.device.serial}) shows ${cand.sign}.`);
      return { node, number: cand.number, serial: cand.device.serial, sign: cand.sign };
    }
    const resolved = resolveBoard(n.board, { variant: n.variant, part: nodeBoard(n)?.device?.part });
    j.log(`Identify ${node}: candidate ${cand.number}, ${cand.text}: ${cand.sign}.`);
    const bit = await identifyBitstream(j, resolved, cand.number);
    const { programJob } = await import('./programmer.js');
    const { tool } = await fpgaTool(n);
    await programJob(j, { board: n.board, bitfile: bit, expectDevice: resolved.device, ...toolBoard(tool, cand.device) });
    j.log(`Identify ${node}: candidate ${cand.number} (serial ${cand.device.serial}) shows ${cand.sign}; its FPGA holds Silinx's identifying design until it is programmed again.`);
    return { node, number: cand.number, serial: cand.device.serial, sign: cand.sign };
  }, { meta: { project: name, node } });
}

/** The device `node`'s board stored on this computer: `serial` (Remember: its programming takes that board without
 *  asking), or null (Forget: any board of its kind; the project's own serial number ignored too). -> { node, serial }. */
export async function rememberBoard(name, { node, serial }) {
  const { pj } = await systemNode(name, node);
  if (serial != null) {
    const why = usbError({ serial });
    if (why) throw new P.HttpError(400, `${node}: ${why}`);
  }
  await setLocalSerial(pj, name, node, serial == null ? null : String(serial).trim());
  return { node, serial: serial == null ? null : String(serial).trim() };
}

/** This computer's serial numbers of the project `name`'s devices: { serials: { node id: serial, or null: forgotten } }. */
export async function boardSerials(name) {
  const pj = await P.readProject(name);
  return { serials: localSerials(pj, name) };
}
