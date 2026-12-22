// JTAG scan + SRAM programming of Xilinx FPGA boards (Spartan-3/3A/3E/6, Virtex, 7-series).
//
// Supported tools (all run locally, spawned with argument arrays):
//   openFPGALoader  openFPGALoader -c <cable> --detect
//                   openFPGALoader -c <cable> [--index-chain N] file.bit        (SRAM load only for Spartan-3E)
//                   openFPGALoader -b <board> file.bin                         (the iCE40: the board's SPI flash, #2298)
//                   openFPGALoader -b <board> -m file.bit|file.fs               (the ECP5's, the MachXO's, the Nexus's .bit, the Gowin's .fs: the FPGA's SRAM, #2298)
//                   openFPGALoader [-b <board>] -c <cable> [--probe-firmware hex] file.svf|file.rbf (an Intel FPGA's SRAM, #5379)
//                   openFPGALoader -c <cable> --fpga-part <part> -f [--verify] file.bit (a board's SPI flash behind its FPGA, through
//                                  openFPGALoader's SPI-over-JTAG bridge: the EDGE Spartan 6's, #7480)
//   xc3sprog        xc3sprog -c <cable> -j
//                   xc3sprog -c <cable> -v -p <pos> file.bit
//   djtgcfg         djtgcfg enum ; djtgcfg init -d <dev>
//                   djtgcfg prog -d <dev> -i <index> -f file.bit                (Digilent Adept 2 utilities)
//   impact          impact -batch <cmdfile>   with setMode -bs / setCable -port auto / Identify / assignFile / Program / quit
//   adepttool       python basys2_prog.py [--device N] file.bit ; python list.py
//                   (open-source driver for the Digilent Adept USB of the Basys2: github.com/mwkmwkmwk/adepttool,
//                    installed by scripts/install-adepttool.sh into ~/.silinx/adepttool)
//
// Positions: iMPACT numbers chain devices from 1; xc3sprog, djtgcfg and openFPGALoader from 0. A request's position (the
// Program view's, program_board's) is iMPACT's, its "position N"; toolPosition makes it the tool's (#4940). The boards'
// programmer defaults (core/boards.js) are already the tool's own.

import fs from 'node:fs/promises';
import fss from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runCommand } from './jobs.js';
import { loadConfig, detectIse, resolveTool, which, configDir } from './toolchain.js';
import { findBoard, resolveBoard } from './devices.js';
import { splitBitPart, familyOfPart, familyName, deviceFamily, quartusDevice } from '../packages/silinx-fpga/src/parts.js';
import { openBitInfo, latticeBitFamily, nexusBitFamily, checkOpenBitstream, idHex } from '../core/open-bitstream.js';
import { bitMadeTime } from '../core/bit-time.js';

import { TOOLS, VALUE } from './programmer-values.js';
import { oldAdepttoolWarning, unknownEndpoints } from './adepttool-usb.js';

export { TOOLS };

// ---------------------------------------------------------------------------------------------
// Bitstream header
// ---------------------------------------------------------------------------------------------

/**
 * Parse a Xilinx .bit header:
 *   u16 len(9) + 9 magic bytes, u16 (=1), then fields:
 *   'a' u16 len  design name (e.g. "top.ncd;UserID=0xFFFFFFFF")
 *   'b' u16 len  part name   (e.g. "3s500efg320")
 *   'c' u16 len  date        (e.g. "2024/01/31")
 *   'd' u16 len  time        (e.g. "12:34:56")
 *   'e' u32      raw bitstream length, followed by the data
 */
export function parseBitHeader(buf) {
  if (!Buffer.isBuffer(buf)) buf = Buffer.from(buf);
  let o = 0;
  const need = n => { if (o + n > buf.length) throw new Error('truncated .bit header'); };
  need(2);
  const l0 = buf.readUInt16BE(o); o += 2;
  if (l0 !== 9) throw new Error('not a Xilinx .bit file (bad header length)');
  need(9);
  const magic = buf.subarray(o, o + 9); o += 9;
  if (magic.toString('hex') !== '0ff00ff00ff00ff000') throw new Error('not a Xilinx .bit file (bad magic)');
  need(2);
  o += 2;                                       // u16 = 1
  const out = { designName: null, userId: null, part: null, date: null, time: null, dataLength: null, dataOffset: null };
  const str = () => { need(2); const n = buf.readUInt16BE(o); o += 2; need(n); const s = buf.subarray(o, o + n).toString('latin1').replace(/\0+$/, ''); o += n; return s; };
  while (o < buf.length) {
    const key = String.fromCharCode(buf[o]); o += 1;
    if (key === 'a') {
      const s = str();
      const [name, ...rest] = s.split(';');
      out.designName = name;
      for (const kv of rest) { const m = /^UserID=(.*)$/i.exec(kv); if (m) out.userId = m[1]; }
      out.rawDesign = s;
    } else if (key === 'b') out.part = str();
    else if (key === 'c') out.date = str();
    else if (key === 'd') out.time = str();
    else if (key === 'e') {
      need(4);
      out.dataLength = buf.readUInt32BE(o); o += 4;
      out.dataOffset = o;
      break;
    } else throw new Error(`unexpected .bit header field '${key}'`);
  }
  if (!out.part) throw new Error('.bit header has no part name');
  out.device = splitBitPart(out.part);
  return out;
}

/** "3s500efg320" -> { part: 'xc3s500e', package: 'fg320' }, "6slx9csg324" -> xc6slx9 / csg324. */
export { splitBitPart };

/** Compare a header to an expected device; returns a warning string or null. */
export function checkBitPart(header, device) {
  if (!header || !device?.part) return null;
  const want = `${String(device.part).toLowerCase().replace(/^xc/, '')}${String(device.package || '').toLowerCase()}`;
  const got = String(header.part).toLowerCase().replace(/^xc/, '');
  if (got === want) return null;
  // Same die, different package -> still wrong for this board.
  return `bitstream was built for '${header.part}' but the target device is '${device.part}-${device.package}'`;
}

// a bitstream for another device than the project's (or the board's) is refused, as the browser's programming
// refuses it (core/adept.js programAdept); the request's force: true programs it anyway, warned (#3040)
const mismatchRefusal = mismatch => `${mismatch}: not programmed`;

// a bitstream removed between the request's check and the job's read (a rebuild, a clean) is "not found", as one
// missing at the request, never the system's raw ENOENT (#4235)
const notFound = (bitfile, hint = '') => new Error(`bitstream not found: ${bitfile}${hint}`);
async function ifFound(bitfile, hint, read) {
  try { return await read(); } catch (e) { throw e.code === 'ENOENT' ? notFound(bitfile, hint) : e; }
}

export async function readBitInfo(file) {
  const fd = await fs.open(file, 'r');
  try {
    const { buffer, bytesRead } = await fd.read(Buffer.alloc(1024), 0, 1024, 0);
    const st = await fd.stat();
    const header = parseBitHeader(buffer.subarray(0, bytesRead));
    // (the Silinx toolchain's fixed header date: the file's own time, #7538)
    return { path: file, size: st.size, mtime: st.mtime.toISOString(), ...header, ...bitMadeTime(header, st.mtime) };
  } finally { await fd.close(); }
}

// ---------------------------------------------------------------------------------------------
// Command builders (pure; exported for tests)
// ---------------------------------------------------------------------------------------------

/** iMPACT batch script. `bitfile` + `position` (1-based) => program, otherwise scan only. */
export function impactScript({ bitfile, position = 1, cable = 'auto' } = {}) {
  const port = !cable || cable === 'auto' ? 'auto' : cable;   // e.g. auto, usb21, parport0
  if (!/^[\w]+$/.test(port)) throw new Error(`invalid iMPACT cable port '${cable}'`);
  const lines = ['setMode -bs', `setCable -port ${port}`, 'Identify -inferir', 'identifyMPM'];
  if (bitfile) {
    if (/["\r\n]/.test(bitfile)) throw new Error('bitfile path contains unsupported characters');
    const p = parseInt(position, 10) || 1;
    lines.push(`assignFile -p ${p} -file "${bitfile}"`, `Program -p ${p}`);
  }
  lines.push('closeCable', 'quit');
  return lines.join('\n') + '\n';
}

/**
 * Build the command(s) for a scan or program operation.
 * @returns {Array<{cmd:string,args:string[],impactScript?:string}>}
 */
export function buildCommands(op, { tool, cable, device, position, bitfile, fpgaBoard, target, ftdiSerial, probeFirmware }) {
  const pos = position === undefined || position === null || position === '' ? null : parseInt(position, 10);
  if (pos !== null && (!Number.isInteger(pos) || pos < 0 || pos > 31)) throw new Error(`invalid chain position '${position}'`);
  const prog = op === 'program';
  if (prog && !bitfile) throw new Error('no bitstream file');
  switch (tool) {
    case 'openFPGALoader': {
      // (-b: openFPGALoader's board, its cable and pins: the iCE40's ice40_generic, #2298)
      // (--ftdi-serial: the board of a System's node, by its serial number, among several, #5489)
      // (--probe-firmware: the USB-Blaster II's FX2 firmware, Quartus's blaster_6810.hex, #5379)
      const base = [...(fpgaBoard ? ['-b', fpgaBoard] : []), ...(cable ? ['-c', cable] : []), ...(ftdiSerial ? ['--ftdi-serial', ftdiSerial] : []),
        ...(probeFirmware ? ['--probe-firmware', probeFirmware] : [])];
      if (!prog) return [{ cmd: tool, args: [...base, '--detect'] }];
      // (an open family's file, target: an iCE40's .bin to its SPI flash; an ECP5's .bit, a Gowin's .fs to its SRAM, -m: never
      // its flash; no JTAG chain, the board's)
      if (target) return [{ cmd: tool, args: [...base, ...(target === 'sram' ? ['-m'] : []), bitfile] }];
      const idx = pos !== null ? ['--index-chain', String(pos)] : [];
      return [{ cmd: tool, args: [...base, ...idx, bitfile] }];
    }
    case 'xc3sprog': {
      if (!cable) throw new Error('xc3sprog needs a cable (-c), e.g. xpc, jtaghs1, jtaghs2, ftdi, pp');
      if (!prog) return [{ cmd: tool, args: ['-c', cable, '-j'] }];
      if (bitfile.includes(':')) throw new Error('xc3sprog cannot handle bitstream paths containing ":"');
      return [{ cmd: tool, args: ['-c', cable, '-v', '-p', String(pos ?? 0), bitfile] }];
    }
    case 'djtgcfg': {
      if (!prog) {
        const cmds = [{ cmd: tool, args: ['enum'] }];
        if (device) cmds.push({ cmd: tool, args: ['init', '-d', device] });
        return cmds;
      }
      if (!device) throw new Error('djtgcfg needs a device name (-d), e.g. Nexys2 or Basys2 (see `djtgcfg enum`)');
      return [{ cmd: tool, args: ['prog', '-d', device, '-i', String(pos ?? 0), '-f', bitfile] }];
    }
    case 'impact':
      return [{ cmd: tool, args: ['-batch'], impactScript: impactScript({ bitfile: prog ? bitfile : null, position: pos ?? 1, cable }) }];
    case 'adepttool':
      if (!prog) return [{ cmd: tool, script: 'list.py', args: [] }];
      // --device is the USB board index (not the JTAG position: the FPGA is found in the chain).
      return [{ cmd: tool, script: 'basys2_prog.py', args: ['--device', String(parseInt(device, 10) || 0), bitfile] }];
    default:
      throw new Error(`unknown programming tool '${tool}' (valid: ${TOOLS.join(', ')})`);
  }
}

// ---------------------------------------------------------------------------------------------
// Option resolution
// ---------------------------------------------------------------------------------------------

/** A request's chain position (iMPACT's numbering, 1-based: the Program view's "position N", program_board's) as the
 *  tool's: iMPACT's as it is, openFPGALoader's --index-chain, xc3sprog's -p and djtgcfg's -i counted from 0 (#4940);
 *  none given: null. */
export function toolPosition(tool, position) {
  if (position === undefined || position === null || position === '') return null;
  const p = parseInt(position, 10);
  if (!Number.isInteger(p) || p < 1 || p > 32) throw Object.assign(new Error(`invalid chain position '${position}'`), { status: 400 });
  return tool === 'impact' ? p : p - 1;
}

/**
 * Merge request options with the project's programmer, the board's defaults and the old global one.
 * Precedence: explicit request > the project's (project.programmer, #6800) > board programmer defaults > config.legacy.programmer
 * (the global one of before #6800, a project with none of its own's).
 */
export function resolveOptions(req, cfg, boardId, own = req.own) {
  // a cable or a device the page names is a value of the tool's option, never an option of its own (#1236)
  for (const k of ['cable', 'device', 'fpgaBoard', 'ftdiSerial'])
    if (req[k] != null && req[k] !== '' && !VALUE.test(String(req[k]))) throw Object.assign(new Error(`invalid ${k} '${req[k]}'`), { status: 400 });
  // (the project's too: its file may come from anyone)
  if (own && (own.tool && !TOOLS.includes(own.tool) || own.cable && !VALUE.test(String(own.cable)))) throw Object.assign(new Error(`invalid programmer of the project: ${own.tool && !TOOLS.includes(own.tool) ? `tool '${own.tool}'` : `cable '${own.cable}'`}`), { status: 400 });
  const b = boardId ? findBoard(boardId) : null;
  const legacy = own ? null : cfg?.legacy?.programmer;
  let tool = req.tool || own?.tool || (b?.programmer?.preferred) || legacy?.tool || 'openFPGALoader';
  // Board default not installed: fall back to another installed tool that can use the board's own USB.
  if (!req.tool && !own?.tool && b?.programmer?.tools && !toolAvailable(tool, cfg)) {
    const alt = Object.keys(b.programmer.tools).find(t => t !== tool && toolAvailable(t, cfg) && b.programmer.tools[t].onboard === true);
    if (alt) tool = alt;
  }
  if (!TOOLS.includes(tool)) throw Object.assign(new Error(`unknown programming tool '${tool}'`), { status: 400 });
  const bd = b?.programmer?.tools?.[tool] || {};
  const sameTool = (req.tool || own?.tool || b?.programmer?.preferred) === (b?.programmer?.preferred);
  // (the project's cable: with its tool, or the board's default tool when it names none)
  const ownCable = own?.cable && (!own.tool || own.tool === tool) ? own.cable : '';
  return {
    tool,
    cable: req.cable || ownCable || bd.cable || (legacy?.tool === tool ? legacy.cable : '') || (tool === 'impact' ? 'auto' : ''),
    device: req.device || bd.device || '',
    fpgaBoard: req.fpgaBoard || bd.board || '',
    ftdiSerial: req.ftdiSerial || '',
    position: toolPosition(tool, req.position) ?? bd.position ?? (tool === 'impact' ? 1 : 0),
    board: b?.id || null,
    note: bd.note || null,
    // (a board whose USB writes its flash alone: the OrangeCrab's DFU bootloader, #6639)
    ...(bd.target ? { target: bd.target } : {}),
    verified: bd.verified !== false,
    fromBoard: !!b && sameTool,
  };
}

// ---------------------------------------------------------------------------------------------
// Job bodies
// ---------------------------------------------------------------------------------------------

const XCF_PROG = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'xcf_prog.py');
const PROM_OPS = ['program', 'verify', 'erase', 'read', 'reconfigure'];

// The flash's image: there, a Xilinx bitstream, built for the project's device (another refused unless force), its name
// a PROM bitstream's (StartUpClk:Cclk), else warned
async function checkPromImage(job, req) {
  const hint = ' (run Generate Programming File first)';
  if (!req.bitfile || !fss.existsSync(req.bitfile)) throw notFound(req.bitfile, hint);
  const info = await ifFound(req.bitfile, hint, () => readBitInfo(req.bitfile));
  job.log(`PROM image ${req.bitfile}: design ${info.designName}, part ${info.part}, built ${info.date} ${info.time}`);
  const mismatch = checkBitPart(info, req.expectDevice);
  if (mismatch && !req.force) throw new Error(mismatchRefusal(mismatch));
  if (mismatch) job.log(`WARNING: ${mismatch}`);
  if (!/_prom\.bit$/i.test(req.bitfile)) job.log('WARNING: this does not look like a PROM bitstream (built with StartUpClk:Cclk); a JTAG-clock bitstream will not boot from flash.');
}

/** A board's SPI flash that openFPGALoader writes through the FPGA (its SPI-over-JTAG bridge for the part, the board's
 *  programmer.tools.openFPGALoader.spiFlash, #7480): { fpgaPart, part }, or null. */
export function spiFlashOf(board) {
  const sf = board?.programmer?.tools?.openFPGALoader?.spiFlash;
  return sf ? { fpgaPart: sf.fpgaPart, part: board.flash?.part || 'SPI flash' } : null;
}

const SOJ_MISSING = 'ERROR: openFPGALoader\'s spiOverJtag bitstreams were not found: install openFPGALoader (make install), or set OPENFPGALOADER_SOJ_DIR to its spiOverJtag/ folder before starting Silinx.';

// The SPI flash written (op program, verified unless verify false): openFPGALoader -c <cable> --fpga-part <part> -f
// [--verify] <top>_prom.bit; the other operations are not openFPGALoader's here, refused with what it does
async function spiFlashJob(job, req, sf, cfg) {
  const op = req.op, verify = req.verify !== false;
  if (op !== 'program') throw new Error(`the board's ${sf.part} SPI flash is written by openFPGALoader: program only (verified unless verify false), not ${op}`);
  await checkPromImage(job, req);
  const o = resolveOptions({ tool: 'openFPGALoader' }, cfg, req.board);
  await refuseSeveral(o, cfg, req);
  const c = { cmd: 'openFPGALoader', args: [...(o.cable ? ['-c', o.cable] : []), '--fpga-part', sf.fpgaPart, '-f', ...(verify ? ['--verify'] : []), req.bitfile] };
  job.log(`SPI flash ${sf.part}: program${verify ? ' + verify' : ''} with openFPGALoader${o.cable ? ` cable=${o.cable}` : ''} (its SPI-over-JTAG bridge for the ${sf.fpgaPart})`);
  const start = job.lines.length;
  const code = await execTool(job, c, cfg);
  const commands = [{ cmd: c.cmd, args: c.args, code }];
  // (its bridge's bitstreams not found: openFPGALoader built and not installed, #7922)
  if (job.lines.slice(start).some(l => /fail to open .*spiOverJtag_[^/\\]*\.bit\.gz/i.test(l))) job.log(SOJ_MISSING);
  if (code !== 0) throw Object.assign(new Error(`openFPGALoader exited with code ${code}`), { result: { op, commands } });
  job.log(`SPI flash ${op} finished.`);
  return { op, outfile: null, flash: sf.part, commands };
}

/**
 * Platform Flash (XCF0xS) operations through the board's Adept USB (adepttool + scripts/xcf_prog.py).
 * req: { op, bitfile?, outfile?, verify?, reconfigure?, device?, board?, expectDevice?, force? }
 */
export async function promJob(job, req) {
  const cfg = await loadConfig();
  const op = req.op;
  if (!PROM_OPS.includes(op)) throw new Error(`unknown PROM operation '${op}' (valid: ${PROM_OPS.join(', ')})`);
  // (a board's SPI flash behind its FPGA, openFPGALoader's: the EDGE Spartan 6's, #7480)
  const sf = spiFlashOf(req.board ? findBoard(req.board) : null);
  if (sf) return spiFlashJob(job, req, sf, cfg);
  if (!adepttoolPaths(cfg).ok) throw new Error('PROM programming uses adepttool, which is not installed: run scripts/install-adepttool.sh');
  const args = ['--device', String(parseInt(req.device, 10) || 0), op];
  if (op === 'program' || op === 'verify') {
    await checkPromImage(job, req);
    args.push(req.bitfile);
    if (op === 'program' && req.verify === false) args.push('--no-verify');
  } else if (op === 'read') {
    if (!req.outfile) throw new Error('no output file for the PROM backup');
    await fs.mkdir(path.dirname(req.outfile), { recursive: true });
    args.push(req.outfile);
  }
  if (op === 'program' && req.reconfigure) args.push('--reconfigure');
  await refuseSeveral({ tool: 'adepttool' }, cfg, req, 'use');
  job.log(`Platform Flash: ${op}${req.reconfigure && op === 'program' ? ' + reload FPGA from PROM' : ''}`);
  const start = job.lines.length;
  const code = await runAdepttool(job, { script: XCF_PROG, args }, cfg, req.board);
  const log = job.lines.slice(start).join('\n');
  let fail = code !== 0 ? `xcf_prog exited with code ${code}` : null;
  if (!fail && (op === 'verify' || (op === 'program' && req.verify !== false)) && !/verify OK/.test(log)) fail = 'verification did not complete';
  if (!fail && /STATUS: the PROM is erased/.test(log)) fail = 'the PROM is erased: nothing to load (Program PROM first)';
  if (!fail && (op === 'reconfigure' || (op === 'program' && req.reconfigure)) && !/STATUS: DONE/.test(log)) fail = 'the FPGA did not load from the PROM (mode jumper on ROM? PROM bitstream with StartUpClk:Cclk?)';
  if (fail) throw Object.assign(new Error(fail), { result: { op, code } });
  job.log(`Platform Flash ${op} finished.`);
  return { op, outfile: req.outfile || null };
}

// adepttool: a Python script run with its own virtualenv (libusb from Homebrew on macOS).
export function adepttoolPaths(cfg) {
  const root = cfg?.paths?.adepttool || path.join(configDirFor(), 'adepttool');
  const src = fss.existsSync(path.join(root, 'src', 'basys2_prog.py')) ? path.join(root, 'src') : root;
  const py = cfg?.paths?.adepttoolPython || path.join(root, 'venv', 'bin', 'python');
  const ok = fss.existsSync(path.join(src, 'basys2_prog.py')) && fss.existsSync(py);
  return { root, src, py, ok };
}
function configDirFor() { return configDir(); }

/** The environment adepttool's Python runs in (the programmer's and the logic analyzer's, #4772): its modules on PYTHONPATH,
 *  Homebrew's libusb found (DYLD_FALLBACK_LIBRARY_PATH, its folders that exist). a: adepttoolPaths'. */
export function adepttoolEnv(a) {
  const libdirs = ['/opt/homebrew/lib', '/usr/local/lib'].filter(d => fss.existsSync(d));
  return { ...process.env, PYTHONPATH: a.src, DYLD_FALLBACK_LIBRARY_PATH: [process.env.DYLD_FALLBACK_LIBRARY_PATH, ...libdirs].filter(Boolean).join(':') };
}

export function toolAvailable(name, cfg) {
  if (name === 'adepttool') return adepttoolPaths(cfg).ok;
  return !!resolveTool(name, cfg, detectIse(cfg));
}

// an adepttool script run by its virtualenv's Python, no shell: a PROM's job calls it directly, never through execTool's
// iMPACT wrapper (#4992)
async function runAdepttool(job, c, cfg, board) {
  const a = adepttoolPaths(cfg);
  if (!a.ok) throw new Error(`adepttool is not installed (expected ${path.join(a.src, 'basys2_prog.py')} and ${a.py}). Run scripts/install-adepttool.sh.`);
  const env = adepttoolEnv(a);
  const script = path.isAbsolute(c.script) ? c.script : path.join(a.src, c.script);
  const old = oldAdepttoolWarning(a.src, board), start = job.lines.length;
  if (old) job.log(old);
  const code = await runCommand(job, a.py, [script, ...c.args], { cwd: a.src, env });
  const unknown = unknownEndpoints(job.lines.slice(start).join('\n'));   // (#9550)
  if (unknown) throw Object.assign(new Error(unknown), { result: { code } });
  return code;
}

// iMPACT's wrapper when impact is not on PATH: ISE's settings ($1) sourced, then impact run with the rest
export const IMPACT_WRAPPER = '. "$1" >/dev/null 2>&1; shift; exec impact "$@"\n';

async function execTool(job, c, cfg, board = null) {
  if (c.cmd === 'adepttool') return runAdepttool(job, c, cfg, board);
  const ise = detectIse(cfg);
  const bin = resolveTool(c.cmd, cfg, ise);
  let cmd = bin, args = c.args, cleanup = null;
  if (c.impactScript) {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'silinx-impact-'));
    const file = path.join(dir, 'impact.cmd');
    await fs.writeFile(file, c.impactScript);
    job.log('iMPACT batch script:');
    for (const l of c.impactScript.trimEnd().split('\n')) job.log(`  ${l}`);
    args = [...args, file];
    cleanup = () => fs.rm(dir, { recursive: true, force: true });
    if (!bin) {
      // Not on PATH: source settings64.sh in a bash wrapper, a script file of the temp folder (never bash -c, #8802),
      // the values passed as its positional arguments.
      const settings = cfg.local?.settings || ise.settings;
      if (!settings || !which('bash')) throw new Error('iMPACT not found: install ISE 14.7 / LabTools locally (programming needs local USB access), or put impact on PATH.');
      const wrapper = path.join(dir, 'impact.sh');
      await fs.writeFile(wrapper, IMPACT_WRAPPER);
      cmd = which('bash');
      args = [wrapper, settings, ...args];
      // cwd = temp dir so impact's _impact.log / cmd output stays out of the project.
      try { return await runCommand(job, cmd, args, { cwd: dir }); } finally { await cleanup(); }
    }
    try { return await runCommand(job, cmd, args, { cwd: dir }); } finally { await cleanup(); }
  }
  if (!bin) throw new Error(`${c.cmd} not found on PATH${cfg.paths?.[c.cmd] ? ` (configured path ${cfg.paths[c.cmd]} is not executable)` : ''}. Install it or set its path in the toolchain settings.`);
  return runCommand(job, cmd, args);
}

/** Job body for POST /jtag/scan. */
export async function scanJob(job, req) {
  const cfg = await loadConfig();
  const o = resolveOptions(req, cfg, req.board);
  job.log(`JTAG scan with ${o.tool}${o.cable ? ` (cable ${o.cable})` : ''}${o.device ? ` (device ${o.device})` : ''}`);
  if (o.note) job.log(`NOTE: ${o.note}`);
  const out = [];
  const lines = [];
  const start = job.lines.length;
  for (const c of buildCommands('scan', o)) {
    const code = await execTool(job, c, cfg, o.board);
    out.push({ cmd: c.cmd, args: c.args, code });
    if (code !== 0) throw Object.assign(new Error(`${c.cmd} exited with code ${code}`), { result: { options: o, commands: out } });
  }
  lines.push(...job.lines.slice(start));
  return { options: o, commands: out, devices: parseScanOutput(o.tool, lines) };
}

/** Best-effort extraction of detected chain devices from tool output. */
export function parseScanOutput(tool, lines) {
  const devs = [];
  for (const l of lines) {
    let m;
    if (tool === 'xc3sprog' && (m = /JTAG loc\.:\s*(\d+)\s+IDCODE:\s*(0x[0-9a-f]+)\s+Desc:\s*(\S+)/i.exec(l))) devs.push({ position: +m[1], idcode: m[2], name: m[3] });
    else if (tool === 'openFPGALoader' && (m = /idcode\s+(0x[0-9a-f]+)/i.exec(l))) devs.push({ idcode: m[1] });
    else if (tool === 'openFPGALoader' && (m = /model\s+(\S+)/i.exec(l)) && devs.length) devs[devs.length - 1].name = m[1];
    else if (tool === 'impact' && (m = /^'(\d+)':\s*:?\s*Manufacturer's ID\s*=\s*([^,]+),\s*Version\s*:\s*(\d+)/i.exec(l))) devs.push({ position: +m[1], name: m[2].trim(), version: +m[3] });
    else if (tool === 'impact' && (m = /INFO:iMPACT:1777 - Reading .*?\/(\w+)\.bsd/i.exec(l))) devs.push({ name: m[1] });
    else if (tool === 'adepttool' && (m = /JTAG IDCODE\s+([0-9a-f]{8})\s+\[(\w+)\]/i.exec(l))) devs.push({ position: devs.length, idcode: `0x${m[1]}`, name: m[2] });
    else if (tool === 'djtgcfg' && (m = /Device:\s*(\S+)/.exec(l))) devs.push({ adeptDevice: m[1] });
    else if (tool === 'djtgcfg' && (m = /Device\s+(\d+):\s*(\S+)/.exec(l))) devs.push({ position: +m[1], name: m[2] });
  }
  return devs;
}

// The open families' files (#2298): the iCE40's .bin (no header to read), written into the board's SPI flash, which the FPGA
// then loads (and at every power-up); the ECP5's, the MachXO2's and MachXO3's (#6200), the Nexus's (#9212) .bit and the Gowin's .fs, read (core/open-bitstream.js: their device checked
// as a Xilinx header's) and loaded into the FPGA's SRAM; an Intel FPGA's .svf (Quartus's, #5379, the MAX 10's), played over JTAG into its
// SRAM; its .rbf (the Cyclone IV's and V's) shifted into it. openFPGALoader's, with the board's -b, and its cable's -c.
const OPEN_FILES = {
  ice40: { what: "an iCE40's .bin", kind: "a .bin is an iCE40's configuration", target: 'flash', mode: 'SPI flash, non-volatile' },
  ecp5: { what: "an ECP5's .bit", kind: "this .bit is an ECP5's configuration", target: 'sram', mode: 'SRAM, volatile' },
  machxo2: { what: "a MachXO2's .bit", kind: "this .bit is a MachXO2's configuration", target: 'sram', mode: 'SRAM, volatile' },
  machxo3: { what: "a MachXO3's .bit", kind: "this .bit is a MachXO3's configuration", target: 'sram', mode: 'SRAM, volatile' },
  crosslinknx: { what: "a CrossLink-NX's .bit", kind: "this .bit is a CrossLink-NX's configuration", target: 'sram', mode: 'SRAM, volatile' },
  certusnx: { what: "a Certus-NX's .bit", kind: "this .bit is a Certus-NX's configuration", target: 'sram', mode: 'SRAM, volatile' },
  gowin: { what: "a Gowin's .fs", kind: "a .fs is a Gowin's configuration", target: 'sram', mode: 'SRAM, volatile' },
  intel: { what: "an Intel FPGA's {ext}", kind: "a {ext} is an Intel FPGA's configuration", target: 'jtag', mode: 'SRAM, volatile' },
};
/** The open family a file is programmed as: by its extension (.bin, .fs, an Intel FPGA's .svf), a .bit by the project's device
 *  (a Lattice .bit's: the ECP5's, the MachXO2's and MachXO3's, #6200, the Nexus's, #9212); null: a Xilinx .bit. */
export function openFamilyOf(bitfile, device) {
  if (/\.bin$/i.test(bitfile)) return 'ice40';
  if (/\.fs$/i.test(bitfile)) return 'gowin';
  if (/\.(svf|rbf)$/i.test(bitfile)) return 'intel';
  return latticeBitFamily(deviceFamily(device)) ? deviceFamily(device) : null;
}

// (no board picked, and several connected that the programmer would take the first of: any of them could be written, #9212, #9356)
async function refuseSeveral(o, cfg, req, act) {
  const why = await (await import('./several-boards.js')).severalBoardsRefusal(o, { board: req.board ? findBoard(req.board) : null, device: req.device, act }, cfg);
  if (why) throw new Error(why);
}

async function programOpen(job, o, cfg, req, family) {
  const bitfile = req.bitfile, size = (await ifFound(bitfile, '', () => fs.stat(bitfile))).size, ext = path.extname(bitfile).toLowerCase();
  const F = Object.fromEntries(Object.entries(OPEN_FILES[family]).map(([k, v]) => [k, v.replace('{ext}', ext)]));
  if (o.tool !== 'openFPGALoader') throw new Error(`${F.what} is programmed with openFPGALoader, not ${o.tool}`);
  const warnings = [], warn = w => { warnings.push(w); job.log(`WARNING: ${w}`); };
  if (family === 'ice40' || family === 'intel') job.log(`Configuration file ${bitfile} (${size} bytes, ${F.what})`);
  else {
    let info;
    const text = await ifFound(bitfile, '', () => fs.readFile(bitfile, latticeBitFamily(family) ? null : 'latin1'));
    // (a Nexus's .bit cut short or damaged: refused before the board is touched, forced or not, #9212)
    try { info = openBitInfo(family, text); if (nexusBitFamily(family)) (await import('../core/nexus-bitstream.js')).checkNexusBit(text); } catch (e) { throw new Error(`${bitfile}: ${e.message}`); }
    job.log(`Bitstream ${bitfile} (${size} bytes, ${F.what}${info.part ? `: part ${info.part}` : ''}${info.idcode != null ? `, IDCODE ${idHex(info.idcode)}` : ''})`);
    const mismatch = checkOpenBitstream(family, info, req.expectDevice);
    if (mismatch && !req.force) throw new Error(mismatchRefusal(mismatch));
    if (mismatch) warn(mismatch);
  }
  // (a file of a family for a device of another: the request's own file, a .bin or a .fs; warned)
  const own = family === 'intel' ? quartusDevice(req.expectDevice) : deviceFamily(req.expectDevice) === family;
  if (req.expectDevice?.part && !own) warn(`${F.kind}, but the target device is '${req.expectDevice.part}'`);
  // (the USB-Blaster II: its FX2's firmware, a local Quartus's, given to openFPGALoader; none found, said, #5379)
  if (family === 'intel' && /blasterII$/i.test(o.cable || '') && !o.probeFirmware) {
    const { blasterFirmware } = await import('./quartus.js');
    o.probeFirmware = blasterFirmware(cfg);
    if (!o.probeFirmware) job.log('NOTE: the USB-Blaster II\'s firmware (Quartus\'s blaster_6810.hex) was not found with a local Quartus: openFPGALoader loads it only if it was built with its folder (BLASTERII_PATH), or once Quartus\'s driver has.');
  }
  await refuseSeveral(o, cfg, req);
  if (o.note) job.log(`NOTE: ${o.note}`);
  if (!o.verified) job.log(`NOTE: the ${o.tool} defaults for this board are not verified on real hardware.`);
  // (the board's own target: the OrangeCrab's .bit written into its SPI flash by its DFU bootloader, #6639)
  const target = o.target || F.target, mode = target === F.target ? F.mode : 'SPI flash, non-volatile';
  job.log(`Programming (${mode}) with ${o.tool}${o.fpgaBoard ? ` board=${o.fpgaBoard}` : ''}${o.cable ? ` cable=${o.cable}` : ''}`);
  const commands = [];
  for (const c of buildCommands('program', { ...o, bitfile, target })) {
    const code = await execTool(job, c, cfg);
    commands.push({ cmd: c.cmd, args: c.args, code });
    if (code !== 0) throw Object.assign(new Error(`${c.cmd} exited with code ${code}`), { result: { options: o, bitfile, warnings, commands } });
  }
  job.log('Programming finished.');
  return { options: o, bitfile, size, family, target, warnings, commands };
}

/**
 * Job body for POST /program.
 * @param {object} req  { tool?, cable?, device?, position? (iMPACT's, 1-based), board?, bitfile (absolute), expectDevice?, force? }
 */
export async function programJob(job, req) {
  const cfg = await loadConfig();
  const o = resolveOptions(req, cfg, req.board);
  const bitfile = req.bitfile;
  if (!bitfile || !fss.existsSync(bitfile)) throw notFound(bitfile);
  const open = openFamilyOf(bitfile, req.expectDevice);
  if (open) return programOpen(job, o, cfg, req, open);
  const info = await ifFound(bitfile, '', () => readBitInfo(bitfile));
  job.log(`Bitstream ${bitfile}`);
  job.log(`  design ${info.designName}  part ${info.part}  built ${info.date} ${info.time}  (${info.dataLength} bytes of configuration data)`);
  const warnings = [];
  const mismatch = checkBitPart(info, req.expectDevice);
  if (mismatch && !req.force) throw new Error(mismatchRefusal(mismatch));
  if (mismatch) { warnings.push(mismatch); job.log(`WARNING: ${mismatch}`); }
  const bp = splitBitPart(info.part);
  if (!bp || !familyOfPart(bp.part)) { const w = `unrecognised part '${info.part}' in the bitstream header`; warnings.push(w); job.log(`WARNING: ${w}`); }
  else job.log(`  device family: ${familyName(familyOfPart(bp.part))}`);
  if (/StartUpClk:Cclk|-g StartUpClk:CCLK/i.test(info.rawDesign || '')) { /* not encoded in header; nothing to check */ }
  // (#4683: a Zynq-7000's chain, TDI first, the ARM DAP then the PL's TAP: openFPGALoader numbers it from TDI, its index 0
  // the DAP; it picks the chain's one FPGA itself, so no --index-chain: neither its default 0 nor the interface's position)
  if (o.tool === 'openFPGALoader' && bp && familyOfPart(bp.part) === 'zynq') o.position = null;
  await refuseSeveral(o, cfg, req);
  if (o.note) job.log(`NOTE: ${o.note}`);
  if (!o.verified) job.log(`NOTE: the ${o.tool} defaults for this board are not verified on real hardware.`);
  job.log(`Programming (SRAM, volatile) with ${o.tool}${o.cable ? ` cable=${o.cable}` : ''}${o.device ? ` device=${o.device}` : ''} position=${o.position ?? 'the chain\'s FPGA'}`);

  const commands = [];
  let failText = null;
  const start = job.lines.length;
  for (const c of buildCommands('program', { ...o, bitfile })) {
    const code = await execTool(job, c, cfg, o.board);
    commands.push({ cmd: c.cmd, args: c.args, code });
    if (code !== 0) failText = `${c.cmd} exited with code ${code}`;
  }
  const log = job.lines.slice(start).join('\n');
  // iMPACT often exits 0 even when programming fails: check its messages.
  if (!failText && o.tool === 'impact' && !/Programmed successfully/i.test(log)) failText = 'iMPACT did not report "Programmed successfully"';
  if (!failText && /ERROR:iMPACT/i.test(log)) failText = 'iMPACT reported an error';
  // adepttool exits 0 even when configuration fails: the last STATUS line must show DONE.
  if (!failText && o.tool === 'adepttool') {
    const st = log.match(/STATUS: .*$/gm);
    if (!st || !/\bDONE\b/.test(st[st.length - 1])) failText = 'the FPGA did not assert DONE (configuration failed)';
  }
  const result = { options: o, bitfile, bitinfo: info, warnings, commands };
  if (failText) throw Object.assign(new Error(failText), { result });
  job.log('Programming finished.');
  return result;
}

/** Board/device helper used by the routes: expected device for a project or board. */
export function expectedDevice(project, boardId) {
  if (project?.device?.part) return project.device;
  const r = boardId ? resolveBoard(boardId) : null;
  return r?.device || null;
}
