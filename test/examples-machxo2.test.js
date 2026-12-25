// The examples on the MachXO2's and MachXO3's boards (#6184): each example's LPF made from the board's pins (its LEDs, switches,
// buttons and display on its headers; vga on the board with its VGA on a header, the -vga board), built by the Silinx toolchain
// to its .bit through nextpnr-machxo2 and ecppack, the board's clock met; the ports the board has no pin for (the STEP-MXO2's
// sw<4..7>, isqrt's and micro80's) warned, by Silinx alone, every other example with no warning. The MachXO3L Starter Kit
// (#8958): the MachXO3LF kit's pins, its LCMXO3L-6900C.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EXAMPLES, MACHXO_TARGETS, exampleBoard, targetName, exampleProject, exampleUcf, silinxFlow } from './examples-lib.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-examples-machxo2-'));
process.env.SILINX_CONFIG_DIR = path.join(tmp, 'config');
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

// each board's device, clock (its LPF's frequency, of its period 83.333 ns; the frequency asked, as the report rounds it) and bitstream (its size: the die's, a block RAM's initial values adding to it)
const BOARD = {
  'step-mxo2': { device: 'LCMXO2-1200HC-4MG132C', lpf: '25', mhz: 25, bit: 45060, bram: { 'stopwatch-fpga': 47392, 'micro80-fpga': 48558 } },
  'machxo3-sk': { device: 'LCMXO3LF-6900C-5BG256C', lpf: '12.000048', mhz: 12, bit: 191836, bram: { 'stopwatch-fpga': 194168, 'micro80-fpga': 195334 } },
  // the MachXO3L kit (#8958): its LCMXO3L-6900C, a byte shorter
  'machxo3-sk-l': { device: 'LCMXO3L-6900C-5BG256C', lpf: '12.000048', mhz: 12, bit: 191835, bram: { 'stopwatch-fpga': 194167, 'micro80-fpga': 195333 } },
};
const boardOf = t => BOARD[[t.board.replace(/-vga$/, ''), t.variant].filter(Boolean).join('-')];
// the ports a board has no pin for: the STEP-MXO2's header has 4 of the 8 switches (isqrt's and micro80's sw<4..7> warned)
const SW = ['sw[4]', 'sw[5]', 'sw[6]', 'sw[7]'];
const NO_PIN = { 'step-mxo2': { 'isqrt-fpga': SW, 'micro80-fpga': SW, 'selftest-fpga': SW } };

test('the examples\' ports on the MachXO boards: every one with a pin but the STEP-MXO2\'s switches\' upper half; vga on the -vga board', () => {
  for (const t0 of MACHXO_TARGETS) {
    for (const name of EXAMPLES) assert.deepEqual(exampleUcf(name, exampleBoard(name, t0)).unmatched, NO_PIN[t0.board]?.[name] ? ['sw[4..]'] : [], `${name} on ${t0.board}`);
    assert.deepEqual(exampleBoard('vga-fpga', t0), { ...t0, board: `${t0.board}-vga` });
  }
});

describe('the examples on the MachXO2\'s and MachXO3\'s boards', { concurrency: 2 }, () => {
  for (const name of EXAMPLES) {
    for (const t of MACHXO_TARGETS.map(x => exampleBoard(name, x))) {
      test(`example ${name} on the ${targetName(t)}: an LPF from the board, the Silinx toolchain builds the .bit, the ports with no pin warned`, { timeout: 600000 }, async () => {
        const b = boardOf(t);
        const { dir, project } = exampleProject(name, t, tmp);
        assert.match(project.constraints, /\.lpf$/);
        const job = await silinxFlow(dir, project, ['synth', 'translate', 'par', 'bitgen']);
        const log = job.lines.join('\n');
        assert.equal(job.status, 'ok', log.slice(-3000));
        assert.match(log, new RegExp(`Device: ${b.device}: nextpnr-machxo2 and ecppack\\.`));
        assert.match(log, new RegExp(`Bitstream: build/${project.top}\\.bit \\(${b.bram[name] || b.bit} bytes, ecppack\\)`));
        const clocked = new RegExp(`FREQUENCY PORT "clk" ${b.lpf} MHZ;`).test(fs.readFileSync(path.join(dir, project.constraints), 'utf8'));
        assert.equal(clocked, name !== 'gates-fpga');
        // (vga's pixels' clock on the MachXO3 Starter Kit, made by its PLL, #10609: judged against its own 25.2 MHz)
        const [clock, mhz] = name === 'vga-fpga' && t.board.startsWith('machxo3-sk') ? ['pclk', '25\\.2'] : ['clk', b.mhz];
        if (clocked) assert.match(log, new RegExp(`Clock ${clock}: [\\d.]+ MHz \\(met, ${mhz} MHz asked\\)`));
        const no = NO_PIN[t.board]?.[name] || [];
        assert.deepEqual(job.lines.filter(l => /warning/i.test(l)), no.map(p => `WARNING:Place - the port ${p} has no pin (LOCATE in the LPF): nextpnr places it anywhere.`));
      });
    }
  }
});
