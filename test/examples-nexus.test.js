// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The examples on the Lattice Nexus's board (#9212): each example's PDC made from the CrossLink-NX Evaluation Board's pins (its
// LEDs, switches and buttons on its Raspberry Pi header JP5, its display and UART on its Pmods; vga on the -vga board, its VGA
// on PMOD0 and PMOD1), built by the Silinx toolchain to its .bit through nextpnr-nexus and prjoxide, the board's 12 MHz met,
// every example with no warning.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EXAMPLES, NEXUS_TARGETS, exampleBoard, targetName, exampleProject, exampleUcf, silinxFlow } from './examples-lib.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-examples-nexus-'));
process.env.SILINX_CONFIG_DIR = path.join(tmp, 'config');
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

// the board's device, its clock's period (12 MHz) and its bitstream's size (the LIFCL-40's, a block RAM's initial values adding
// to it: stopwatch's and micro80's)
const BOARD = { 'crosslink-nx-evn': { device: 'LIFCL-40-9BG400C', period: '83.333', mhz: 12, bit: 807832, bram: { 'stopwatch-fpga': 810415, 'micro80-fpga': 812998 } } };

test('the examples\' ports on the CrossLink-NX Evaluation Board: every one with a pin; vga on the -vga board', () => {
  for (const t0 of NEXUS_TARGETS) {
    for (const name of EXAMPLES) assert.deepEqual(exampleUcf(name, exampleBoard(name, t0)).unmatched, [], `${name} on ${t0.board}`);
    assert.deepEqual(exampleBoard('vga-fpga', t0), { ...t0, board: `${t0.board}-vga` });
  }
});

describe('the examples on the Lattice Nexus\'s board', { concurrency: 2 }, () => {
  for (const name of EXAMPLES) {
    for (const t of NEXUS_TARGETS.map(x => exampleBoard(name, x))) {
      test(`example ${name} on the ${targetName(t)}: a PDC from the board, the Silinx toolchain builds the .bit, no warning`, { timeout: 900000 }, async () => {
        const b = BOARD[t.board.replace(/-vga$/, '')];
        const { dir, project } = exampleProject(name, t, tmp);
        assert.match(project.constraints, /\.pdc$/);
        const job = await silinxFlow(dir, project, ['synth', 'translate', 'par', 'bitgen']);
        const log = job.lines.join('\n');
        assert.equal(job.status, 'ok', log.slice(-3000));
        assert.match(log, new RegExp(`Device: ${b.device}: nextpnr-nexus and prjoxide\\.`));
        assert.match(log, new RegExp(`Bitstream: build/${project.top}\\.bit \\(${b.bram[name] || b.bit} bytes, prjoxide\\)`));
        const clocked = new RegExp(`create_clock -name \\{clk\\} -period ${b.period} `).test(fs.readFileSync(path.join(dir, project.constraints), 'utf8'));
        assert.equal(clocked, name !== 'gates-fpga');
        if (clocked) assert.match(log, new RegExp(`Clock clk: [\\d.]+ MHz \\(met, ${b.mhz} MHz asked\\)`));
        assert.deepEqual(job.lines.filter(l => /warning/i.test(l)), []);
      });
    }
  }
});
