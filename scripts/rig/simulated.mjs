// The test rig's simulated boards (#1830): boards with no hardware, for a dry run and for tests. The
// boards are behind the programs Silinx runs, not in its place: the USB listing and arduino-cli (config.json's paths:
// this computer's own arduino-cli is then never looked for, #1830) are scripts/rig/sim-tool.mjs, so that Program All and the serial session are
// the ones a real board has. A simulated board holds what it was programmed with and runs that on Silinx's emulator.
//
//   const sim = simulatedRig(dir, [{ id: 'uno-1', board: 'arduino-uno', fault: 'wrong' }]);
//   sim.rig (a description's { boards, wires }), sim.env (the variables of a run on it), sim.read(id) (what a board holds)
//
// Faults: 'wrong' (it runs, and answers other bytes), 'silent' (programmed, it answers nothing), 'absent' (not
// connected), 'hang' (its programming never ends).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MCU_USB } from '../../core/bench-usb.js';

const TOOL = path.join(path.dirname(fileURLToPath(import.meta.url)), 'sim-tool.mjs');
const FAULTS = ['wrong', 'silent', 'absent', 'hang'];
// the boards that can be simulated: those programmed and read through arduino-cli alone. Another's programmer (OpenOCD, a
// JTAG cable's, a drive's copy) is the computer's own, which a dry run never starts: a real board could be on it
const SIMULATED = ['arduino-uno', 'arduino-nano', 'pico', 'pico2', 'esp32-devkitc', 'esp32-devkit-v1', 'esp32-s3-devkitc', 'esp32-c3-devkitm', 'xiao-esp32c3', 'xiao-esp32s3', 'esp32c3-supermini', 'nano-esp32', 'd1-mini', 'nodemcu-v1', 'nano-33-ble'];

// the FPGA boards that can: programmed by djtgcfg, their serial numbers read by adepttool's Python, both stand-ins too
const ADEPT = ['basys2', 'nexys2'];

const sh = (s) => `'${s.replaceAll("'", "'\\''")}'`;

/** A simulated rig made in the folder `dir` (its own configuration folder): { rig, env, read }. */
export function simulatedRig(dir, boards) {
  if (process.platform === 'win32') throw new Error('the simulated boards are POSIX scripts: not on Windows');
  const cfg = path.join(dir, 'cfg'), bin = path.join(dir, 'bin'), state = path.join(dir, 'boards');
  for (const d of [cfg, bin, state]) fs.mkdirSync(d, { recursive: true });
  const made = boards.map((b, i) => {
    const adept = ADEPT.includes(b.board);
    if (!adept && !SIMULATED.includes(b.board)) throw new Error(`${b.id}: no simulated ${b.board} (${[...SIMULATED, ...ADEPT].join(', ')})`);
    if (b.fault && !FAULTS.includes(b.fault)) throw new Error(`${b.id}: no fault '${b.fault}' (${FAULTS.join(', ')})`);
    if (adept) return { id: b.id, board: b.board, fault: b.fault ?? null, adept, vendor: '1443', product: '0007', serial: `SIMULATED${i + 1}` };
    const { vendor, product } = MCU_USB[b.board][0];
    return { id: b.id, board: b.board, fault: b.fault ?? null, vendor, product, serial: `SIMULATED${i + 1}`, port: `/dev/simulated-${b.id}` };
  });
  for (const b of made) fs.writeFileSync(path.join(state, `${b.id}.json`), JSON.stringify(b));
  for (const name of ['usb-devices', 'arduino-cli', 'djtgcfg', 'python']) fs.writeFileSync(path.join(bin, name), `#!/bin/sh\nexec ${sh(process.execPath)} ${sh(TOOL)} ${name} ${sh(state)} "$@"\n`, { mode: 0o755 });
  // (adepttool's folder: its programming script's name alone, nothing in it to run)
  fs.writeFileSync(path.join(bin, 'basys2_prog.py'), '');
  fs.writeFileSync(path.join(cfg, 'config.json'), JSON.stringify({ mode: 'docker', legacy: { toolchain: 'silinx', programmer: {} }, paths: { 'usb-devices': path.join(bin, 'usb-devices'), 'arduino-cli': path.join(bin, 'arduino-cli'), djtgcfg: path.join(bin, 'djtgcfg'), adepttool: bin, adepttoolPython: path.join(bin, 'python') } }));
  return {
    rig: { boards: made.map(({ id, board, serial }) => ({ id, board, serial, bootMs: 0 })), wires: [] },
    env: { SILINX_CONFIG_DIR: cfg },
    read: (id) => JSON.parse(fs.readFileSync(path.join(state, `${id}.json`), 'utf8')),
  };
}
