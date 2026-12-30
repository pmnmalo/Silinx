// Silinx - a System's nodes programmed on their boards (#5489's part 3, #5447, docs/SPECIFICATION.md): the System row's Program
// All and a node's Program Device (POST /projects/:p/program-system with { node, chosen }), and the MCP's program_board
// with node. The build plan (server/bench-plan.js) and the boards matched by their USB id (server/usb-devices.js), or
// the board the user picks (`chosen`), give the steps (core/bench-program.js), in the plan's order: the FPGA nodes
// first, each node's bitstream over JTAG by the board's programmer (server/programmer.js programJob, its board picked by
// its serial number where the tool can), then the Arduinos, each .hex by arduino-cli upload (avrdude) on its board's
// serial port; an STM32's by OpenOCD over its ST-Link (core/stm32-openocd.js, #6647); an MSP430 LaunchPad's by mspdebug
// or MSP430Flasher over its eZ-FET (server/msp430-program.js, #6648); a PIC24's by MPLAB IPE's ipecmd over its board's
// PKOB4 (server/pic24-program.js, #8492); a CircuitPython node's program
// copied to the Pico's CIRCUITPY drive (server/circuitpy-copy.js, #5697); a
// micro:bit's .hex to its MICROBIT drive (server/microbit-drive.js, #6646); a MicroPython node's program as main.py over
// its board's raw REPL, through arduino-cli's monitor (server/repl-program.js, #8945); a Raspberry Pi Pico's C program made
// a .uf2 in its folder's build/, which the user copies to its RPI-RP2 drive (#9231): `given`, no failure.
// Only on the user's action, a trusted project's; a node refused or failed is said, the next goes on; each programmer's
// own lines in the log (arduino-cli's too, #6651), then a summary a node (its board, its programmer, its outcome).
import fs from 'node:fs/promises';
import path from 'node:path';
import * as P from './projects.js';
import { createJob, getJob, runCommand } from './jobs.js';
import { loadConfig } from './toolchain.js';
import { isTrusted, untrustedMessage } from '../core/trust.js';
import { planOf, projectSystemOf } from './bench-plan.js';
import { listUsbDevices } from './usb-devices.js';
import { adapterNote, fitsUsbId, matchBoards, nodeUsbIds } from '../core/bench-usb.js';
import { withStoredBoards } from './board-serials.js';
import { programSteps, runBoards, stepLine, toolBoard, firstFoundRefusal, summaryLines, uf2Lines, givenCount } from '../core/bench-program.js';
import { nodeBoard } from '../core/bench-fpga-project.js';
import { PROGRAMMERS } from '../core/device-classes.js';
import { AVR_FQBN } from '../core/avr-compile.js';
import { deviceText } from '../core/bench-usb.js';

const running = new Map();   // project -> job id

/** The steps of Program All (`node` '*') or of a node's Program (its id), with the boards chosen by hand (`chosen`: { id:
 *  a serial number or a port }): { sys, steps, devices }; the project's System's (an STM32's step with its `tool`,
 *  OpenOCD's availability). An untrusted project's refused (#6236:
 *  the browser's Web Serial upload asks for it first). */
export async function programPlan(name, { node = '*', chosen = {} } = {}) {
  const pj = await P.readProject(name);
  if (!isTrusted(pj)) throw new P.HttpError(403, untrustedMessage(name, 'programming the boards', pj));
  const sys = await projectSystemOf(name);
  const plan = await planOf(name, sys.model, sys.files);
  if (node !== '*' && !plan.nodes.some(e => e.id === node)) throw new P.HttpError(400, `no device '${node}' to program on the bench of '${name}' (${plan.nodes.map(e => e.id).join(', ') || 'none'})`);
  if (!plan.nodes.length) throw new P.HttpError(400, `the bench of '${name}' has no FPGA or microcontroller to program`);
  const devices = await listUsbDevices();
  // (this computer's serial numbers of its devices in place of the project's, #8232)
  const steps = programSteps(plan, matchBoards(await withStoredBoards(sys.model, pj, name), devices, { node }), devices, { node, chosen });
  // (an STM32's: whether this computer's OpenOCD programs it, `tool`; else the page offers the browser, #6647)
  if (steps.some(x => x.programmer === 'stlink' && !x.refused)) {
    const t = await (await import('./zynq-ps-run.js')).detectOpenocd();
    for (const x of steps) if (x.programmer === 'stlink') x.tool = { name: 'OpenOCD', available: t.available, reason: t.reason };
  }
  // (an MSP430 LaunchPad's: whether this computer's mspdebug or MSP430Flasher programs it, #6648)
  if (steps.some(x => x.programmer === 'mspdebug' && !x.refused)) {
    const t = await (await import('./msp430-program.js')).detectMsp430Programmer();
    for (const x of steps) if (x.programmer === 'mspdebug') x.tool = { name: t.name, available: t.available, reason: t.reason };
  }
  // (a PIC24's: whether this computer's MPLAB IPE (ipecmd) programs it, #8492)
  if (steps.some(x => x.programmer === 'pickit' && !x.refused)) {
    const t = await (await import('./pic24-program.js')).detectIpecmd();
    for (const x of steps) if (x.programmer === 'pickit') x.tool = { name: 'ipecmd', available: t.available, reason: t.reason };
  }
  // (a board Silinx does not program, the GateMate's: said as Configure Target Device says it, #9909)
  const fpgas = steps.filter(x => x.programmer === 'jtag' && (x.device || x.choose));
  if (fpgas.length) {
    const { notProgrammed } = await import('./impl-routes.js');
    for (const x of fpgas) {
      const n = sys.model.nodes.find(y => y.id === x.id), why = notProgrammed(nodeBoard(n)?.device, n.board, x.image);
      if (why) Object.assign(x, { refused: why, choose: false, device: null });
    }
  }
  // (a programmer that picks no board by its serial number, several of the node's kind connected: refused, and none asked
  // for, never the first one found, #9287)
  for (const x of steps) {
    if ((!x.device && !x.choose) || !['jtag', 'mspdebug'].includes(x.programmer)) continue;
    const n = sys.model.nodes.find(y => y.id === x.id), ids = nodeUsbIds(n), jtag = x.programmer === 'jtag';
    const tool = jtag ? await fpgaToolOf(n) : (x.tool ?? await (await import('./msp430-program.js')).detectMsp430Programmer()).name;
    const boards = x.device ? [x.device] : devices.filter(d => ids.some(id => fitsUsbId(d, id)));
    if (!tool || (jtag && boards.some(d => toolBoard(tool, d)))) continue;
    const why = firstFoundRefusal(tool, ids, devices);
    if (why) Object.assign(x, { refused: why, choose: false });
  }
  return { sys, devices, steps };
}

/** The connected board of the FPGA `node` of the bench, as adepttool picks it (its index), for its logic analyzer (#11281): the one
 *  its USB id says, as Program finds it; refused, said why, when it is not found or not told apart. */
export async function adeptBoardOf(name, node) {
  const { model } = await projectSystemOf(name), n = model.nodes.find(x => x.id === node), devices = await listUsbDevices();
  const m = matchBoards(await withStoredBoards(model, await P.readProject(name), name), devices, { node }).nodes.find(x => x.id === node);
  if (!m?.device) throw new P.HttpError(400, m?.message || `${node}: no board for it`);
  const pick = toolBoard('adepttool', m.device), why = pick ? null : firstFoundRefusal('adepttool', nodeUsbIds(n), devices);
  if (why) throw new P.HttpError(400, `${node}: ${why}`);
  return Number(pick?.device ?? 0);
}

// the FPGA programmer of the node `n`'s board on this computer
async function fpgaToolOf(n) {
  const { resolveOptions } = await import('./programmer.js');
  return resolveOptions({}, await loadConfig(), n.board).tool;
}

// an FPGA node's bitstream over JTAG, on its board (`r`: its outcome, its programmer's name set before it runs, #6651)
async function programFpga(j, name, n, s, r) {
  const { programJob } = await import('./programmer.js');
  const board = nodeBoard(n);
  const tool = await fpgaToolOf(n);
  r.programmer = tool;
  const pick = toolBoard(tool, s.device);
  if (!pick) j.log(`NOTE: ${n.id}: ${tool} cannot pick a board by its serial number: it programs the first ${board.name} it finds.`);
  await programJob(j, { board: n.board, bitfile: P.safeJoin(P.projectDir(name), s.image), expectDevice: board.device, ...(pick || {}) });
  return tool;
}

// an Arduino's .hex by arduino-cli upload (avrdude) on its board's serial port, verified
async function uploadMcu(j, name, n, s) {
  const { detectAvrCompiler } = await import('./avr-compile.js');
  const tool = await detectAvrCompiler();
  if (!tool.available) throw new Error(`its upload needs arduino-cli on the local server: ${tool.reason}`);
  // (a damaged .hex never written: the simulation's and Web Serial's own check, #9288)
  const { readFirmware } = await import('../core/avr-firmware.js');
  const { avrFlash } = await import('../core/avr-chips.js');
  const fw = readFirmware(s.image, await P.readFileBytes(name, s.image), avrFlash(n.board));
  if (fw.error) throw new Error(fw.error);
  if (adapterNote(n)) j.log(`NOTE: ${n.id}: ${adapterNote(n)}.`);
  const args = ['upload', '--fqbn', AVR_FQBN[n.board], '--port', s.device.port, '--input-file', P.safeJoin(P.projectDir(name), s.image), '--verify'];
  const text = [];
  const quiet = { get cancelled() { return j.cancelled; }, procs: j.procs, log: () => {} };
  // (what it says in the log as it says it, #6651: avrdude's verify, or why it failed)
  const code = await runCommand(quiet, tool.path, args, { echo: false, onLine: l => { text.push(l); if (l.trim()) j.log(l.replace(/^(ERROR|WARNING)\b/, '$1 (arduino-cli)')); } });
  j.checkCancelled();
  if (code !== 0) throw new Error(`arduino-cli upload failed (exit code ${code}): ${text.filter(l => l.trim()).slice(-3).join(' ').slice(0, 300) || 'no message'}`);
  return 'arduino-cli upload';
}

// an STM32's firmware by the user's OpenOCD over the board's ST-Link (#6647: core/stm32-openocd.js), its script in
// build/nodes/<id>/openocd/, its board's ST-Link picked by its serial number when the USB listing gives one; OpenOCD's
// own lines in the log, its errors said
async function programStlink(j, name, n, s) {
  const { detectOpenocd } = await import('./zynq-ps-run.js');
  const tool = await detectOpenocd();
  if (!tool.available) throw new Error(`its programming needs OpenOCD on the local server: ${tool.reason}; or program it from the browser, over WebUSB`);
  const { stm32OpenocdScript, stm32OpenocdLines } = await import('../core/stm32-openocd.js');
  const dir = P.safeJoin(P.projectDir(name), path.join('build', 'nodes', n.id, 'openocd'));
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'program.tcl'), stm32OpenocdScript({ board: n.board, image: P.safeJoin(P.projectDir(name), s.image), serial: s.device?.serial ?? null }));
  const text = [];
  const quiet = { get cancelled() { return j.cancelled; }, procs: j.procs, log: () => {} };
  const code = await runCommand(quiet, tool.path, ['-f', 'program.tcl'], { cwd: dir, echo: false, onLine: l => text.push(l) });
  j.checkCancelled();
  const out = stm32OpenocdLines(text.join('\n'));
  for (const l of out.lines) j.log(l);
  for (const e of out.errors) j.log(`ERROR (OpenOCD): ${e}`);
  if (code !== 0 || !out.ok) throw new Error(`OpenOCD did not program it (exit code ${code})${out.errors.length ? `: ${out.errors[0]}` : ''}`);
  return 'OpenOCD (ST-Link)';
}

// a CircuitPython node's program as code.py, and its folder's other .py files, onto the Pico's CIRCUITPY drive (#5697)
async function copyCircuitpy(j, name, n, s, drivesOf) {
  const { circuitpyDrives, copyToDrive, copyHint } = await import('./circuitpy-copy.js');
  const { relInNode } = await import('../core/bench-layout.js');
  // (another code.py of its folder not written over its program)
  const others = (s.sources || []).filter(f => f !== s.image && relInNode(f, n.id) !== 'code.py');
  const drives = circuitpyDrives();
  if (drives.length !== 1) throw new Error(`${drives.length ? `${drives.length} CIRCUITPY drives mounted (${drives.join(', ')}): connect only the device's Pico` : 'no CIRCUITPY drive mounted'}: ${copyHint(s.image, others)}`);
  const taken = drivesOf.take(s.id, drives[0], drives[0]);   // (another device's of the run, #11752)
  if (taken) throw new Error(taken);
  const files = [];
  for (const f of others) files.push({ name: relInNode(f, n.id), data: await P.readFileBytes(name, f) });
  const wrote = copyToDrive(drives[0], { program: { data: await P.readFileBytes(name, s.image) }, files });
  j.log(`${s.id}: ${wrote.join(', ')} written on ${drives[0]}: CircuitPython runs code.py again.`);
  return 'a copy to CIRCUITPY';
}

// a micro:bit node's .hex onto its MICROBIT drive (#6646): DAPLink flashes it and the micro:bit starts its program
async function copyMicrobit(j, name, n, s, drivesOf) {
  const { microbitDrives, copyHexToDrive, microbitHint } = await import('./microbit-drive.js');
  const drives = microbitDrives();
  if (drives.length !== 1) throw new Error(`${drives.length ? `${drives.length} MICROBIT drives mounted (${drives.join(', ')}): connect only the device's micro:bit` : 'no MICROBIT drive mounted'}: ${microbitHint(s.image)}`);
  const taken = drivesOf.take(s.id, drives[0], drives[0]);   // (another device's of the run, #11752)
  if (taken) throw new Error(taken);
  const to = copyHexToDrive(drives[0], s.image.split('/').pop(), await P.readFileBytes(name, s.image));
  j.log(`${s.id}: ${s.image} written on ${drives[0]} (${to.split(/[\\/]/).pop()}): the micro:bit writes it into its flash and starts its program again.`);
  return 'a copy to MICROBIT';
}

// a Raspberry Pi Pico's C program as its .uf2, written in its folder's build/ (#9231): the user copies it to the board's drive
async function makeUf2(j, name, s) {
  const { rp2040HexUf2 } = await import('../core/rp2040-compile.js');
  const r = rp2040HexUf2(s.image, await P.readFile(name, s.image));
  if (r.error) throw new Error(r.error);
  await P.writeAtomic(P.safeJoin(P.projectDir(name), s.uf2), r.uf2, P.projectDir(name));   // (recorded: the server's own, never told as another program's, #10113)
  for (const l of uf2Lines(s.id, s.uf2, r.blocks)) j.log(l);
}

// the job `j` whose lines are also kept in `said` (a node's programmer's, #6651: what it said, in Program All's result)
const teed = (j, said) => new Proxy(j, { get: (t, k) => (k === 'log' ? (l, ...a) => { said.push(l); return t.log(l, ...a); } : typeof t[k] === 'function' ? t[k].bind(t) : t[k]) });

/**
 * A job programming the System of the project `name`: every node (`node` '*', Program All) or the node `node`, on its
 * board (`chosen`: the boards picked by hand), each in turn, then the summary (a line a node). Its result: { programmed:
 * [ids], failed: [ids], refused: [ids], given: [ids] (a Pico's .uf2 made, #9231), nodes: [{ id, status ('programmed' | 'failed' | 'refused' | 'given'), image, programmer,
 * board, said (what its programmer printed), error }] (#6651) }; the job fails when a node failed or was refused, its
 * result kept.
 */
export async function startSystemProgram(name, { node = '*', chosen = {} } = {}) {
  let { sys, steps } = await programPlan(name, { node, chosen });
  const was = getJob(running.get(name.toLowerCase()));
  if (was?.status === 'running') throw new P.HttpError(409, `the boards of '${name}' are already being programmed (job ${was.id}); wait for it or cancel it`);
  const job = createJob('program', async j => {
    // (its microcontrollers' firmware built first when not built or out of date, #7787: the plan then read again)
    const first = await (await import('./firmware-first.js')).buildFirmwareFirst(name, sys.model, node === '*' ? null : [node], { run: false });
    for (const l of first.lines) j.log(l);
    if (first.error) throw new Error(first.error);
    if (first.lines.length) ({ sys, steps } = await programPlan(name, { node, chosen }));
    j.log('Program plan (the FPGA devices first, then the microcontrollers):');
    for (const s of steps) j.log(`  ${stepLine(s)}`);
    const programmed = [], failed = [], refused = [], given = [], nodes = [], drives = runBoards();
    for (const s of steps) {
      // (each node's outcome, its board and what its programmer said, #6651: the summary's, the result's `nodes`)
      const r = { id: s.id, status: null, image: s.image ?? null, programmer: null, board: s.device ? deviceText(s.device) : null, said: [], error: null };
      nodes.push(r);
      if (s.refused) { refused.push(s.id); Object.assign(r, { status: 'refused', error: s.refused }); j.log(`ERROR: ${s.id}: not programmed: ${s.refused}`); continue; }
      if (s.warning) j.log(`WARNING: ${s.id}: ${s.warning}`);
      const n = sys.model.nodes.find(x => x.id === s.id);
      if (s.programmer !== 'uf2') j.log(`${s.id}: programming ${s.image}.`);
      try {
        const t = teed(j, r.said);
        if (s.programmer === 'uf2') { await makeUf2(t, name, s); given.push(s.id); Object.assign(r, { status: 'given', image: s.uf2 }); continue; }
        r.programmer = s.kind === 'fpga' ? await programFpga(t, name, n, s, r) : s.programmer === 'circuitpy' ? await copyCircuitpy(t, name, n, s, drives)
          : s.programmer === 'microbit' ? await copyMicrobit(t, name, n, s, drives) : s.programmer === 'stlink' ? await programStlink(t, name, n, s)
            : s.programmer === 'mspdebug' ? await (await import('./msp430-program.js')).programMsp430(t, name, n, s)
              : s.programmer === 'pickit' ? await (await import('./pic24-program.js')).programPic24(t, name, n, s)
                : s.programmer === 'repl' ? await (await import('./repl-program.js')).programRepl(t, name, n, s) : await uploadMcu(t, name, n, s);
        programmed.push(s.id);
        r.status = 'programmed';
        j.log(`${s.id}: programmed.`);
      } catch (e) {
        if (e?.name === 'JobCancelled') throw e;
        failed.push(s.id);
        Object.assign(r, { status: 'failed', error: e.message, programmer: r.programmer ?? PROGRAMMERS[s.programmer]?.tool ?? s.programmer });
        j.log(`ERROR: ${s.id}: ${e.message}`);
      }
    }
    for (const l of summaryLines(nodes)) j.log(l);
    j.log(`Program: ${programmed.length} device(s) programmed${programmed.length ? ` (${programmed.join(', ')})` : ''}, ${failed.length} failed${failed.length ? ` (${failed.join(', ')})` : ''}, ${refused.length} not programmed${refused.length ? ` (${refused.join(', ')})` : ''}${givenCount(given)}.`);
    const result = { programmed, failed, refused, given, nodes };
    // (a node not programmed: the job fails, its result kept, #6651: what each programmer said)
    if (failed.length || refused.length) throw Object.assign(new Error(`the device(s) ${[...failed, ...refused].join(', ')} not programmed`), { result });
    return result;
  }, { meta: { project: name, node } });
  running.set(name.toLowerCase(), job.id);
  return job;
}
