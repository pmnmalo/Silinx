// The MCP server's board programming (#2674, #2298): Configure Target Device's Program FPGA / Program Flash, through the
// server's own function (impl-routes.js startProgramming: the project trusted, its file, its board, its device checked, then
// server/programmer.js programJob), so with the same checks and messages as the interface's. The project's file is the one
// its flow makes: a Xilinx .bit and a Lattice FPGA's .bit loaded into the FPGA's SRAM (JTAG), a Gowin's .fs into its SRAM, an
// iCE40's .bin written into the board's SPI flash. Destructive: the client asks before each call. And the rest of Configure
// Target Device (#4751): the Platform Flash PROM (program, verify, back up, erase, reload the FPGA from it), the JTAG chain's
// scan, the bitstream's header; and what Toolchain Settings found, read only (the settings themselves are the user's, in the
// interface: core/mcp-parity.js).
import { toolError, readProject, redactor, PROJECT, STR } from './mcp-util.js';
import { askedDevice, askedNode } from './mcp-node.js';
import { TOOLS } from './programmer-values.js';
import * as P from './projects.js';
import { builtTop, devicesApart, noDevice } from '../core/project-devices.js';

// (the most a programming waits: openFPGALoader writing a flash of 16 MB, iMPACT's Identify)
const TIMEOUT_MS = 600000;
// the ids of the devices the project `name`'s bench holds that Program programs (core/bench-devices.js benchProgrammable)
async function programmable(name, pj) {
  const [{ benchProgrammable }, { BENCH_PATH }] = await Promise.all([import('../core/bench-devices.js'), import('../core/bench-doc.js')]);
  const files = await P.fileTree(name), text = await P.readFile(name, BENCH_PATH).catch(() => null);
  return benchProgrammable(pj, { files, texts: text == null ? {} : { [BENCH_PATH]: text } }) ?? [];
}

// the bench's devices programmed (device: its id, or * every one; connected: its board picked by hand), program_board's result
async function programNodes(name, { node, connected, tool, position, force }, signal) {
  if (tool !== undefined || position !== undefined || force) throw toolError('device: a device of the bench is programmed with its board\'s own programmer (no tool, position or force)');
  if (connected !== undefined && node === '*') throw toolError('connected: one device\'s board (device its id, not *)');
  const { startSystemProgram } = await import('./bench-program.js');
  const job = await waited(() => startSystemProgram(name, { node, chosen: connected !== undefined ? { [node]: connected } : {} }), signal, 'programming');
  const redact = await redactor(), lines = job.lines.map(redact), ok = job.status === 'ok', r = job.result || {};
  const warnings = lines.filter(l => /^WARNING: /.test(l)).map(l => l.slice(9)), errors = lines.filter(l => /^ERROR: /.test(l)).map(l => l.slice(7));
  const devices = (r.nodes || []).map(x => ({ ...x, said: x.said.map(redact), error: x.error && redact(x.error) }));
  // (a Pico's C program, #9231: its .uf2 made, the user's to copy)
  const given = devices.filter(x => x.status === 'given').map(x => ({ device: x.id, file: x.image }));
  const head = ok && given.length && !r.programmed.length ? `Not written on the board: ${given.map(x => x.file).join(', ')} made in the project's folder, for the user to copy to the board's RPI-RP2 drive.` : ok ? `Programmed ${node === '*' ? 'every device of the bench' : node}: ${lines.filter(l => /^Program: /.test(l)).pop()?.slice(9) || ''}` : `Programming failed: ${redact(job.error || 'see the log')}`;
  return { text: [head, ...warnings.map(w => `WARNING: ${w}`), '', ...lines.slice(-40)].join('\n'), isError: !ok,
    // (each device's outcome, its board and what its programmer said, #6651: Program All's summary)
    data: { project: name, device: node, ok, programmed: r.programmed || [], given, devices, errors, warnings, log: lines },
    untrusted: 'the programmers\' log, which quotes the project\'s file names' };
}

// Identify (#8232: server/board-identify.js, the interface's Identify dialog): a device's candidate boards listed
// (identify true), one made to signal (identify N), the one picked stored on this computer (use), or forgotten (forget)
async function identifyNode(name, { node, identify, use, forget }, signal) {
  if (node === undefined || node === '*') throw toolError('device: the device whose boards to identify (its id, not *)');
  const I = await import('./board-identify.js');
  if (forget || use !== undefined) {
    if (forget && use !== undefined) throw toolError('use or forget, not both');
    let r;
    try { r = await I.rememberBoard(name, { node, serial: forget ? null : use }); } catch (e) { throw toolError(e.message); }
    return { text: r.serial ? `${node}: its board is the one with the serial number ${r.serial}, on this computer: Program takes it without asking.` : `${node}: any board of its kind (its serial number forgotten on this computer).`, data: { project: name, ...r } };
  }
  let c;
  try { c = await I.identifyCandidates(name, node); } catch (e) { throw toolError(e.message); }
  const list = c.candidates.map(x => `  ${x.number}: ${x.text}${x.of ? ` (now ${x.of}'s)` : ''}${x.sign ? `: ${x.sign}` : ''}`);
  if (identify === true) {
    const head = `${node} (${c.board}): ${c.candidates.length} connected board(s) of its kind${c.serial ? `; its own: serial ${c.serial}` : ''}${c.refused ? `. Identify cannot signal them: ${c.refused}` : '. identify N makes board N signal; use <serial> stores the one picked.'}`;
    return { text: [head, ...list].join('\n'), data: { project: name, ...c } };
  }
  const job = await waited(() => I.startIdentify(name, { node, number: identify }), signal, 'Identify');
  const redact = await redactor(), lines = job.lines.map(l => pathless(redact(l))), ok = job.status === 'ok', r = job.result || {};
  return { text: [ok ? (r.serial ? `${node}: board ${r.number} (serial ${r.serial}) signals: ${r.sign}. use '${r.serial}' stores it as ${node}'s board.`
    : `${node}: board ${r.number} (no serial number) signals: ${r.sign}. The only board of its kind: Program takes it without asking (forget clears a stored one).`) : `Identify failed: ${redact(job.error || 'see the log')}`, '', ...lines.slice(-20)].join('\n'), isError: !ok,
    data: { project: name, device: node, ok, ...r, log: lines }, untrusted: 'the programmer\'s log' };
}

// a job of the server's (impl-routes.js) started and waited for, as the interface follows it: stopped when the call is
// cancelled or after TIMEOUT_MS; a refusal to start it (an untrusted project, no file) the tool's error
async function waited(start, signal, what) {
  let job;
  try { job = await start(); } catch (e) { throw toolError(e.message); }
  const end = Date.now() + TIMEOUT_MS;
  while (job.status === 'running' && Date.now() < end && !signal?.aborted) await new Promise(r => setTimeout(r, 100));
  if (job.status === 'running') {
    const { cancelJob } = await import('./jobs.js');
    cancelJob(job.id);
    throw toolError(signal?.aborted ? `${what} was cancelled: stopped` : `${what} did not end in ${TIMEOUT_MS / 1000} s: stopped`);
  }
  return job;
}
// a file of build/ by its name (never the project folder's path)
const buildFile = f => {
  const parts = String(f || '').split(/[\\/]/), i = parts.lastIndexOf('build');
  return f ? (i >= 0 ? parts.slice(i) : ['build', parts.pop()]).join('/') : null;
};
const PROM_OPS = ['program', 'verify', 'read', 'erase', 'reconfigure'];
// a reason of Toolchain Settings' detection, a programmer's log, with no host, user or path (#4751): the owner's secrets redacted (the ISE
// machine's address), then any path left, and the Docker image's name (an account's on a registry)
const pathless = t => String(t ?? '').replace(/docker image '?[^\s',)]+'?/gi, 'its Docker image').replace(/(^|[\s'"(=])(~|\$\w+|[A-Za-z]:)?[\\/][^\s'",;)]*/g, '$1<path>');

// a Zynq board's PS program loaded over JTAG and started: program_board ps's result
async function runPsProgram(name, { node, tool, position, connected }, signal) {
  if (tool !== undefined || position !== undefined || connected !== undefined) throw toolError('ps: a PS program is loaded by OpenOCD over the board\'s JTAG (no tool, position or connected)');
  const { startPsRun } = await import('./zynq-ps-run.js');
  const job = await waited(() => startPsRun(name, node === undefined ? {} : { node }), signal, 'the PS program\'s run');
  const redact = await redactor(), lines = job.lines.map(redact), ok = job.status === 'ok';
  const head = ok ? `Started the PS program${node ? ` of ${node}` : ''} (${job.result?.elf}).` : `The PS program was not started: ${redact(job.error || 'see the log')}`;
  return { text: [head, ...lines].join('\n'), isError: !ok, data: { ok, lines, ...(job.result || {}) } };
}

const TOOLCHAIN_NAMES = { silinx: 'the Silinx toolchain', vivado: 'AMD Vivado', quartus: 'Intel Quartus Prime' };

// a project's device's toolchains (#6800: Toolchain Settings' This project): the ones offered, its own and whether it runs
// (the Silinx toolchain's by the device's status, the others' by this computer's), its programmer and the ones it may have
async function projectToolchainInfo(name, pj, t, F, D, st) {
  const { oneFpga, psTopped, systemOnBench } = await import('../core/project-devices.js');
  if (!pj.device?.part || !oneFpga(pj) || systemOnBench(pj)) throw toolError(`the project '${name}' has no FPGA of its own: no toolchain`);
  const offered = F.toolchainsFor(pj.device);
  const toolchain = F.projectToolchain(pj);
  const open = toolchain === 'silinx' ? (await import('./open-flow.js')).openStatus(pj.device) : null;
  const run = open ? st.clean({ available: open.available, reason: open.reason }) : { vivado: st.vivado, quartus: st.quartus }[toolchain];
  const board = pj.board ? D.resolveBoard(pj.board)?.board || null : null;
  return { name, device: pj.device.part, toolchains: psTopped(pj) ? ['silinx'] : offered.locked ? [offered.only || offered.ids[0]] : offered.ids, toolchain, own: !!pj.synthTool,
    available: !!run?.available, reason: run?.reason || '', programmer: { tool: pj.programmer?.tool || null, cable: pj.programmer?.cable || null }, programmers: F.programmersFor(board, pj.device) };
}

function toolchainLines(supported, own) {
  const lines = Object.entries(supported).filter(([, f]) => f.length).map(([id, f]) => `${TOOLCHAIN_NAMES[id]} implements: ${f.join(', ')}.`);
  if (own) lines.push(`${own.name} (${own.device}): toolchain ${TOOLCHAIN_NAMES[own.toolchain]}${own.own ? '' : ' (none of its own: its device\'s)'}, ${own.available ? 'available' : 'not available'}${own.reason ? `: ${own.reason}` : ''}; offered: ${own.toolchains.map(id => TOOLCHAIN_NAMES[id]).join(', ')}.`,
    `${own.name}: programmer ${own.programmer.tool || 'the board\'s default'}${own.programmer.cable ? `, cable ${own.programmer.cable}` : ''} (${own.programmers.join(', ') || 'none'}).`);
  return lines;
}

export const BOARD_TOOLS = [
  {
    name: 'program_board', title: 'Program the board',
    description: 'Program the project\'s board (Configure Target Device) with the file run_process bitstream made: a .bit into the FPGA\'s SRAM (Spartan-3E / 6, 7-series, ECP5, MachXO, Nexus), a Gowin\'s .fs into its SRAM, an iCE40\'s .bin into the board\'s SPI flash, by its programmer (openFPGALoader, djtgcfg, adepttool, xc3sprog, iMPACT: tool). Another device\'s file is refused unless force. device: a device of the bench, each on its board by USB id (Program All / Program Device), an FPGA over JTAG, an MCU by its tool (arduino-cli upload, OpenOCD, mspdebug or MSP430Flasher, MPLAB IPE\'s ipecmd); a Pico\'s C program a .uf2 the user copies (data.given); each device\'s outcome (data.devices). A trusted project only.',
    inputSchema: { type: 'object', properties: {
      project: PROJECT,
      tool: { type: 'string', enum: TOOLS, description: 'The programmer (default: the board\'s, else Toolchain Settings\').' },
      position: { type: 'integer', minimum: 1, maximum: 32, description: 'The FPGA\'s position in the JTAG chain, iMPACT\'s numbering from 1 (the Program view\'s "position N"), whatever the programmer (default: the board\'s FPGA). A Spartan-3E / 6 or 7-series .bit only.' },
      force: { type: 'boolean', description: 'Program a bitstream built for another device than the project\'s anyway (default false), warned.' },
      device: STR('A device of the bench (* every one, Program All). With none and several on the bench, which one is asked; the one alone is programmed.'),
      connected: STR('Its board by hand: a serial number or port.'),
      ps: { type: 'boolean', description: 'A Zynq\'s PS program (run_process ps\'s ELF) loaded over JTAG and started by OpenOCD (device: a device of the bench).' },
      identify: { type: ['boolean', 'integer'], description: 'Identify (device): true lists the connected boards of its kind, numbered; N makes board N signal (an FPGA\'s LEDs blink N in binary, its display "b N"; an Arduino or an Explorer 16/32 reset; an STM32\'s LED blinking N times). No flash written.' },
      use: STR('The board with this serial number stored as the device\'s, on this computer: Program takes it without asking (Identify\'s This One, Use This Board).'),
      forget: { type: 'boolean', description: 'The device\'s stored serial number forgotten on this computer: any board of its kind.' },
    }, required: ['project'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    async run({ project: name, tool, position, force = false, device: node, connected, ps, identify, use, forget }, { signal } = {}) {
      // (Identify, #8232: a device's boards told apart, the one picked stored on this computer)
      if (identify !== undefined && identify !== false || use !== undefined || forget) {
        if (tool !== undefined || position !== undefined || force || connected !== undefined || ps) throw toolError('identify, use and forget take device alone (no tool, position, force, connected or ps)');
        if (identify !== undefined && identify !== false && (use !== undefined || forget)) throw toolError('identify, or use / forget: one at a time');
        return identifyNode(name, { node, identify, use, forget }, signal);
      }
      // (a Zynq board's PS program loaded and started by OpenOCD, #4687: server/zynq-ps-run.js, Run PS Program)
      if (ps) return runPsProgram(name, { node, tool, position, connected }, signal);
      // (a device of the bench, or every one, on its board, #5489, #5447: server/bench-program.js, Program All / Program Device)
      if (node !== undefined) return programNodes(name, { node, connected, tool, position, force }, signal);
      const pj = await readProject(name);
      // (no device chosen, its devices each in its folder (#7925, the maintainer's decision): the one alone programmed, several
      // asked for (device), never one of them taken on its own; * every one, Program All, the explicit choice)
      const ids = (pj.top || !builtTop(pj)) && devicesApart(pj) ? await programmable(name, pj) : null;
      if (ids && ids.length === 1) return programNodes(name, { node: ids[0], connected, tool, position, force }, signal);
      if (ids) throw toolError(ids.length ? `device: which device to program: ${ids.join(', ')} (or * every one, Program All)` : `the project '${name}' has no device to program on its bench`);
      if (noDevice(pj)) throw toolError(`the project '${name}' has no device on its bench: place a board or a device on it, then program it`);
      if (connected !== undefined) throw toolError('connected: the board of a device of the bench (device)');
      if (!builtTop(pj)) throw toolError(`'${name}' has no top module: set_top first`);
      const { startProgramming } = await import('./impl-routes.js');
      const job = await waited(() => startProgramming({ project: name, ...(tool && { tool }), ...(position != null && { position }), force }), signal, 'programming');
      const redact = await redactor(), lines = job.lines.map(redact), ok = job.status === 'ok', r = job.result || {};
      const warnings = r.warnings || [], file = r.bitfile ? `build/${r.bitfile.split(/[\\/]/).pop()}` : null;
      const head = ok ? `Programmed the board${pj.board ? ` (${pj.board})` : ''} with ${file}${r.target === 'flash' ? ' (its SPI flash)' : ''}.` : `Programming failed: ${redact(job.error || 'see the log')}`;
      return { text: [head, ...warnings.map(w => `WARNING: ${w}`), '', ...lines.slice(-40)].join('\n'), isError: !ok,
        data: { project: name, board: pj.board || null, ok, file, tool: r.options?.tool || null, target: r.target || 'sram', warnings, commands: r.commands || [], log: lines },
        untrusted: 'the programmer\'s log, which quotes the project\'s file names' };
    },
  },
  {
    name: 'program_prom', title: 'Program, verify, back up or erase the PROM',
    description: 'The board\'s Platform Flash PROM (the Basys2\'s XCF02S, the Nexys2\'s XCF04S), through adepttool and the board\'s USB, or the EDGE Spartan 6\'s SPI flash through openFPGALoader (program only, #7480): op program (the PROM erased and the project\'s build/<top>_prom.bit written, run_process bitstream first; verified unless verify false; the FPGA then loaded from it with reconfigure), verify (its contents against that file), read (a backup into build/prom-backup/), erase (the board then boots no design from flash), reconfigure (the FPGA loaded from the PROM: the mode jumper on ROM). Another device\'s file is refused unless force. A trusted project only. Returns the log.',
    inputSchema: { type: 'object', properties: {
      project: PROJECT,
      op: { type: 'string', enum: PROM_OPS, description: 'What to do: program, verify, read (a backup), erase, reconfigure.' },
      verify: { type: 'boolean', description: 'program: verify the PROM after writing it (default true).' },
      reconfigure: { type: 'boolean', description: 'program: load the FPGA from the PROM afterwards (default false).' },
      force: { type: 'boolean', description: 'program / verify: a file built for another device than the project\'s anyway (default false), warned.' },
    }, required: ['project', 'op'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
    async run({ project: name, op, verify = true, reconfigure = false, force = false }, { signal } = {}) {
      await readProject(name);
      const { startProm } = await import('./impl-routes.js');
      const job = await waited(() => startProm({ project: name, op, verify, reconfigure, force }), signal, `the PROM's ${op}`);
      // (the log's commands with no path of this computer's: the programmer's, its scripts')
      const redact = await redactor(), lines = job.lines.map(l => pathless(redact(l))), ok = job.status === 'ok', backup = buildFile(job.result?.outfile);
      const flash = job.result?.flash;
      const done = { program: flash ? `The SPI flash (${flash}) programmed${verify ? ' and verified' : ''}.` : `The PROM programmed${verify ? ' and verified' : ''}${reconfigure ? '; FPGA loaded from the PROM (DONE)' : ''}.`, verify: 'The PROM verified: contents match.',
        read: `PROM backup saved in ${backup}.`, erase: 'The PROM erased.', reconfigure: 'FPGA loaded from the PROM (DONE).' }[op];
      return { text: [ok ? done : `The PROM's ${op} failed: ${redact(job.error || 'see the log')}`, '', ...lines.slice(-40)].join('\n'), isError: !ok,
        data: { project: name, op, ok, ...(op === 'read' && ok ? { backup } : {}), log: lines },
        untrusted: 'the programmer\'s log, which quotes the project\'s file names' };
    },
  },
  {
    name: 'jtag_scan', title: 'Scan the JTAG chain',
    description: 'The devices of the board\'s JTAG chain (Configure Target Device\'s Initialize Chain, iMPACT\'s window): the FPGA and its PROM, by their IDCODE and name, through the board\'s programmer (openFPGALoader, Digilent\'s djtgcfg, adepttool, xc3sprog or iMPACT; tool to choose another). Nothing is written. The board: the project\'s, or board.',
    inputSchema: { type: 'object', properties: {
      project: { ...PROJECT, description: 'A project whose board is scanned (or board).' },
      board: STR('A board\'s id (list_devices), when no project is given.'),
      tool: { type: 'string', enum: TOOLS, description: 'The programmer (default: the board\'s, else Toolchain Settings\').' },
      cable: { type: 'string', description: 'The programmer\'s cable (its own name: digilent_hs2, nexys2, usb21…; default: the board\'s).' },
    }, additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    async run({ project: name, board, tool, cable }, { signal } = {}) {
      const pj = name ? await readProject(name) : null;
      const { startScan } = await import('./impl-routes.js');
      const job = await waited(() => startScan({ board: board || pj?.board || undefined, tool, cable }), signal, 'the scan');
      const redact = await redactor(), lines = job.lines.map(l => pathless(redact(l))), ok = job.status === 'ok', devices = job.result?.devices || [];
      const head = !ok ? `The scan failed: ${redact(job.error || 'see the log')}` : devices.length
        ? `${devices.length} device(s) in the JTAG chain: ${devices.map(d => [d.name, d.idcode].filter(Boolean).join(' ') || d.adeptDevice).join(', ')}.` : 'No device found in the JTAG chain (the board connected and on?).';
      return { text: [head, '', ...lines.slice(-40)].join('\n'), isError: !ok,
        data: { ok, board: board || pj?.board || null, tool: job.result?.options?.tool || tool || null, devices, log: lines } };
    },
  },
  {
    name: 'bitstream_info', title: 'The bitstream\'s header',
    description: 'The project\'s programming file, as Configure Target Device shows it: a Xilinx .bit\'s header (the design, the part and when it was built, warned when the part is not the project\'s device), an iCE40\'s .bin, a Lattice .bit or a Gowin\'s .fs by its size; none when run_process bitstream has not made it.',
    inputSchema: { type: 'object', properties: { project: PROJECT, node: STR('The FPGA, of several on the bench.') }, required: ['project'], additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    async run({ project: name, node: asked }) {
      const { node, ...own } = await askedDevice(name, await readProject(name), asked);
      const { bitInfo } = await import('./impl-routes.js');
      const b = await bitInfo(name, own), file = buildFile(b.path), open = b.available && b.part === undefined;   // (an open family's: no header)
      const text = b.reason ? `No bitstream: ${b.reason}.` : !b.available ? `No bitstream yet${file ? ` (${file})` : ''}: run_process bitstream${node ? ` with node ${node}` : ''} first.${b.error ? ` ${b.error}` : ''}`
        : open ? `Bitstream ${file}: ${b.size} bytes.`
          : `Bitstream ${file}: design ${b.designName || ''}, part ${b.part || ''}, built ${b.date || ''} ${b.time || ''}.${b.warning ? `\nWARNING: ${b.warning}` : ''}`;
      return { text, data: { project: name, ...(node ? { node } : {}), available: !!b.available, file, ...(b.available && !open ? { design: b.designName || null, part: b.part || null, date: b.date || null, time: b.time || null, warning: b.warning || null } : {}),
        ...(open ? { size: b.size } : {}) }, untrusted: 'the bitstream\'s header, which names the design' };
    },
  },
  {
    name: 'toolchain_info', title: 'What Toolchain Settings found',
    description: 'Toolchain Settings\' state, read only: the Silinx toolchain\'s; how Xilinx ISE runs (local, docker, ssh: no toolchain, a device\'s description and iMPACT), whether ISE 14.7, Vivado, arduino-cli, XC16, arm-none-eabi-gcc, OpenOCD and MPLAB IPE can run, and why not; the families each toolchain implements; with project, its device\'s toolchains, its own and whether it runs, its programmer (#6800: set_design_properties toolchain, set_process_properties programmer_tool). No host, user or path is shown; how ISE runs is changed only in the interface (Toolchain Settings, the gear in the toolbar): this computer\'s.',
    inputSchema: { type: 'object', properties: { project: { ...PROJECT, description: 'A project: its device\'s toolchains and programmer.' }, node: STR('With project: the FPGA, of several on its bench.') }, additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    async run({ project, node } = {}) {
      if (node !== undefined && !project) throw toolError('node: a device of a project\'s bench: give project');
      const pj0 = project ? await readProject(project) : null, at = node === undefined ? undefined : await askedNode(project, pj0, node);
      const pj = at === undefined ? pj0 : (await askedDevice(project, pj0, at)).project;
      const { detectToolchain } = await import('./toolchain.js');
      const t = await detectToolchain(), redact = await redactor();
      const clean = st => ({ mode: st?.mode ?? null, available: !!st?.available,
        // (ssh's reason names its host and user: said without them)
        reason: st?.mode === 'ssh' && st.available ? 'a remote host over ssh' : pathless(redact(st?.reason || '')) });
      const ise = clean(t.ise), vivado = clean(t.vivado), silinx = clean(t.silinx);
      // (an Arduino node's compiler, #5503: its version and its AVR core's)
      // (#5934: Silinx's avr-gcc, or the arduino-cli config.json names)
      const a = await (await import('./avr-compile.js')).sketchCompiler();
      const arduino = { compiler: a.kind, available: a.available, version: a.version ?? null, core: a.core ?? null, reason: pathless(redact(a.reason)) };
      // (an Arduino node's assembly program's, #5933: Silinx's own assembler, always there)
      const avrAsm = { available: true, builtin: true };
      // (a PIC24 node's, #5482: this computer's XC16 or the ISE machine's image, which one and why not the other)
      const x = await (await import('./xc16-compile.js')).detectXc16();
      const said = r => pathless(redact(r));
      const WHERE = { local: 'on this computer', ssh: 'on the ISE machine', docker: 'in this computer\'s Docker', silinx: 'built in (#7813)' };
      const xc16 = { available: x.available, via: x.via, version: x.version, reason: said(x.reason), local: said(x.local.reason), remote: said(x.remote.reason) };
      // (a Zynq board's PS program's, #4687: this computer's arm-none-eabi-gcc or the ISE machine's image, as XC16's)
      const g = await (await import('./zynq-ps-compile.js')).detectArmGcc();
      // (… and its run's, #4687: OpenOCD)
      const o = await (await import('./zynq-ps-run.js')).detectOpenocd();
      const openocd = { available: o.available, version: o.version, reason: said(o.reason) };
      // (an MSP430 LaunchPad's Program, #6648: mspdebug or MSP430Flasher)
      const m = await (await import('./msp430-program.js')).detectMsp430Programmer();
      const msp430Programmer = { available: m.available, name: m.name, reason: said(m.reason) };
      // (a PIC24's Program and Identify, #8492: MPLAB IPE's ipecmd)
      const ip = await (await import('./pic24-program.js')).detectIpecmd();
      const ipecmd = { available: ip.available, reason: said(ip.reason) };
      const armGcc = { available: g.available, via: g.via, version: g.version, reason: said(g.reason), local: said(g.local.reason), remote: said(g.remote.reason) };
      // (#6800: how ISE runs, the families each toolchain implements, the project's device's toolchains and programmer)
      const iseRun = clean(t.iseRun);
      const F = await import('../core/family-profile.js'), D = await import('./devices.js');
      const supported = F.supportedFamilies({ families: D.FAMILIES, parts: D.PARTS });
      const own = pj ? await projectToolchainInfo(at === undefined ? project : `${project}: ${at}`, pj, t, F, D, { clean, quartus: clean(t.quartus), vivado, iseRun }) : null;
      // (#6940: the Silinx toolchain first, ISE no toolchain: how it runs, for a device's description and iMPACT)
      return { text: [`Toolchain: ${silinx.reason}.`,
        `Xilinx ISE (a device's description, iMPACT; no toolchain): mode ${iseRun.mode}, ${iseRun.available ? 'available' : 'not available'}: ${iseRun.reason}.`,
        `AMD Vivado: ${vivado.available ? 'available' : 'not available'}${vivado.reason ? `: ${vivado.reason}` : ''}.`,
        `Arduino (Build): ${arduino.available ? 'available' : 'not available'}: ${arduino.reason}.`,
        `Arduino assembly (Build of an .asm): available: Silinx's AVR assembler, built in.`,
        `XC16${xc16.version ? ` ${xc16.version}` : ''} (a PIC24's Build): ${xc16.available ? `available, ${WHERE[xc16.via]}` : 'not available'}: ${xc16.reason}.`,
        `PIC24 assembly (Build of a .s / .asm): available: silinx-pic24's assembler, built in.`,
        `arm-none-eabi-gcc${armGcc.version ? ` ${armGcc.version}` : ''} (a Zynq's Compile PS Program): ${armGcc.available ? `available, ${WHERE[armGcc.via]}` : 'not available'}: ${armGcc.reason}.`,
        `OpenOCD${openocd.version ? ` ${openocd.version}` : ''} (a Zynq's Run PS Program): ${openocd.available ? 'available' : 'not available'}: ${openocd.reason}.`,
        `mspdebug / MSP430Flasher (an MSP430 LaunchPad's Program): ${msp430Programmer.available ? 'available' : 'not available'}: ${msp430Programmer.reason}.`,
        `MPLAB IPE's ipecmd (a PIC24's Program and Identify): ${ipecmd.available ? 'available' : 'not available'}: ${ipecmd.reason}.`,
        ...toolchainLines(supported, own)].join('\n'), data: { silinx, ise, vivado, arduino, avrAsm, xc16, pic24Asm: { available: true, builtin: true }, armGcc, openocd, msp430Programmer, ipecmd, iseRun, supported, ...(own ? { project: own } : {}) } };
    },
  },
  {
    name: 'serial_terminal', title: 'A real board\'s serial terminal',
    description: 'A real board\'s USB serial port, as a bench\'s terminal\'s Real Board: send text, read the answer for listen_ms (default 2000). The port: given, or a device\'s board by USB id (a terminal: its cable\'s board; a trusted project\'s), at its UART\'s baud and frame. Through arduino-cli\'s monitor.',
    inputSchema: { type: 'object', properties: {
      project: PROJECT, device: STR('A device of the bench (its label).'), port: STR('A port address (COM3).'), baud: { type: 'integer', minimum: 1 }, frame: { type: 'string', pattern: '^[5-8][NEOneo][12]$' },
      send: STR('Text sent (\\n: Enter).'), send_after_ms: { type: 'integer', minimum: 0, maximum: 30000 }, listen_ms: { type: 'integer', minimum: 0, maximum: 30000 },
    }, additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    async run({ project, device: node, port, baud, frame, send = '', send_after_ms: after = 0, listen_ms: listen = 2000 }) {
      const { serialPortOf, serialSession } = await import('./serial-monitor.js');
      let at, r;
      try { at = await serialPortOf({ project, node, port, baud, frame }); } catch (e) { throw toolError(e.message.replace(/^node:/, 'device:')); }
      try { r = await serialSession({ port: at.port, link: at.link, send: [...Buffer.from(send, 'utf8')], sendAfterMs: after, listenMs: listen }); } catch (e) { throw toolError(e.message); }
      const head = `Serial port ${at.port}${at.node ? ` (the board of ${at.node})` : ''} at ${at.link.baud} baud, ${at.link.frame}: ${r.bytes.length} byte(s) received in ${listen} ms, ${r.sent} sent.`;
      return { text: [head, '', r.text].join('\n'),
        data: { port: at.port, device: at.node, baud: at.link.baud, frame: at.link.frame, sent: r.sent, received: r.bytes.length, text: r.text, warnings: [] },
        untrusted: 'what the board sent on its serial port' };
    },
  },
];
