// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Identify's microcontroller signs on the local server (#8232, phase 2; what each shows: core/identify-mcu.js). An
// Arduino's reset by its serial port's DTR: its port opened and closed (macOS, Linux: opening it raises DTR, closing it
// drops it; Windows: .NET's SerialPort with DtrEnable, by PowerShell), or config.json's paths['serial-reset'] (a command
// given the port: the tests' stand-in). An STM32 board's LED blinked by the user's OpenOCD (its script in the
// configuration folder, ~/.silinx/identify/openocd-<board>/), its lines read back as the run's. A PIC24 board's reset by
// the user's MPLAB IPE (ipecmd) over its PKOB4, picked by its serial number (#8492, server/pic24-program.js).
import fs from 'node:fs/promises';
import fsc from 'node:fs';
import path from 'node:path';
import { capture, runCommand } from './jobs.js';
import { configDir, loadConfig } from './toolchain.js';
import { mcuIdentifyHow, stm32IdentifyScript } from '../core/identify-mcu.js';
import { stm32OpenocdLines } from '../core/stm32-openocd.js';

/** Why the microcontroller node `n`'s boards cannot signal on this computer (no OpenOCD, no ipecmd), or null. */
export async function mcuToolRefusal(n) {
  if (mcuIdentifyHow(n.board) === 'ipecmd') {
    const tool = await (await import('./pic24-program.js')).detectIpecmd();
    return tool.available ? null : `its sign needs MPLAB IPE on the local server: ${tool.reason}`;
  }
  if (mcuIdentifyHow(n.board) !== 'openocd') return null;
  const { detectOpenocd } = await import('./zynq-ps-run.js');
  const tool = await detectOpenocd();
  return tool.available ? null : `its sign needs OpenOCD on the local server: ${tool.reason}`;
}

// an Arduino's serial port `port` opened and closed: its DTR raised then dropped, its board reset
async function dtrReset(port) {
  const cfg = await loadConfig();
  const stand = cfg?.paths?.['serial-reset'];
  if (stand) {
    const r = await capture(String(stand), [port], { timeoutMs: 10000 });
    if (r.code !== 0) throw new Error(`${port}: ${(r.error || r.out || '').trim() || `exit code ${r.code}`}`);
    return;
  }
  if (process.platform === 'win32') {
    const name = port.replace(/[^\w]/g, '');
    const r = await capture('powershell', ['-NoProfile', '-Command', `$p = New-Object System.IO.Ports.SerialPort ${name}; $p.DtrEnable = $true; $p.Open(); Start-Sleep -Milliseconds 250; $p.Close()`], { timeoutMs: 15000 });
    if (r.code !== 0) throw new Error(`${port}: ${(r.error || r.out || '').trim().split(/\r?\n/)[0] || `exit code ${r.code}`} (is it open in another program, a Serial Monitor?)`);
    return;
  }
  let fd;
  try {
    fd = await fs.open(port, fsc.constants.O_RDWR | fsc.constants.O_NOCTTY | fsc.constants.O_NONBLOCK);
  } catch (e) {
    throw new Error(`${port}: ${e.code === 'EBUSY' ? 'open in another program (a Serial Monitor?)' : e.message}`);
  }
  await new Promise(r => setTimeout(r, 250));
  await fd.close();
}

/** The job `j`'s sign of candidate `cand` ({ number, device, text }) of the microcontroller node `n`. */
export async function signalMcu(j, n, cand) {
  const how = mcuIdentifyHow(n.board);
  if (how === 'reset') {
    if (!cand.device.port) throw new Error(`the board ${cand.text} has no serial port found (the ports are arduino-cli's board list's: is arduino-cli installed?)`);
    await dtrReset(cand.device.port);
    j.log(`Identify ${n.id}: ${cand.device.port} reset (its DTR).`);
    return;
  }
  if (how === 'ipecmd') {
    if (!cand.device.serial) throw new Error(`the board ${cand.text} gives no serial number: ipecmd cannot pick its PKOB4`);
    const dir = path.join(configDir(), 'identify', `ipecmd-${n.board}`);
    await fs.mkdir(dir, { recursive: true });
    await (await import('./pic24-program.js')).identifyPic24(j, n, cand.device.serial, dir);
    j.log(`Identify ${n.id}: its PKOB4 (serial ${cand.device.serial}) held its PIC24 in reset, then released it.`);
    return;
  }
  if (how !== 'openocd') throw new Error(`no Identify sign for the board ${n.board}`);
  const { detectOpenocd } = await import('./zynq-ps-run.js');
  const tool = await detectOpenocd();
  if (!tool.available) throw new Error(`its sign needs OpenOCD on the local server: ${tool.reason}`);
  const dir = path.join(configDir(), 'identify', `openocd-${n.board}`);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'identify.tcl'), stm32IdentifyScript({ board: n.board, serial: cand.device.serial, n: cand.number }));
  const text = [];
  const quiet = { get cancelled() { return j.cancelled; }, procs: j.procs, log: () => {} };
  const code = await runCommand(quiet, tool.path, ['-f', 'identify.tcl'], { cwd: dir, echo: false, onLine: l => text.push(l) });
  j.checkCancelled();
  const out = stm32OpenocdLines(text.join('\n'));
  for (const l of out.lines) j.log(l);
  for (const e of out.errors) j.log(`ERROR (OpenOCD): ${e}`);
  if (code !== 0) throw new Error(`OpenOCD did not make it signal (exit code ${code})${out.errors.length ? `: ${out.errors[0]}` : ''}`);
}
