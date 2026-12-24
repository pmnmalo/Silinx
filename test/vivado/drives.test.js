// The drives of LVCMOS33 (4, 8, 12, 16 mA) and LVTTL (4, 8, 12, 16, 24) in a bitstream of AMD Vivado's (#9385): each
// output's drive feature the one nextpnr's fork writes for it (drives-lib.mjs). nextpnr's fork and openXC7's nextpnr-xilinx
// differ on LVCMOS33 at 16 mA and LVTTL at 12, which Project X-Ray's own bitstreams do not have: Vivado's says which is right.
// Opt-in, as examples.test.js (its variables), and before it in the run: one small design, minutes.
//
//   SILINX_VIVADO_TESTS=1 SILINX_ISE_HOST=user@host node --test test/vivado/drives.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { bitIndexXc7 } from '../../packages/silinx-fpga/src/fpga/xc7/readback.js';
import { XC7_DB_DIR } from '../../packages/silinx-fpga/src/fpga/xc7/bitdb-node.js';
import { vivadoExamplesConfig, vivadoWarnings } from '../vivado-examples-config.mjs';
import { DRIVES_WARNINGS, drivesProject, readDrives } from './drives-lib.mjs';

const LOCAL = process.env.SILINX_ISE_HOST === 'local';
const HOST = LOCAL ? null : /^(?:([\w.-]+)@)?([\w.:-]+)$/.exec(process.env.SILINX_ISE_HOST || '');
const skip = process.env.SILINX_VIVADO_TESTS !== '1' ? 'set SILINX_VIVADO_TESTS=1 to run the Vivado tests' : !HOST && !LOCAL ? 'set SILINX_ISE_HOST=user@host (the machine with the Vivado Docker image), or local (the image here)' : false;

test('Vivado\'s bitstream drives LVCMOS33 and LVTTL at each strength with the features nextpnr\'s fork writes', { skip, timeout: 60 * 60000 }, async t => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-vivado-drives-'));
  try {
    // (the user's remoteDir, read before the test's own configuration replaces theirs, #1916)
    const config = vivadoExamplesConfig({ host: LOCAL ? null : { user: HOST[1], host: HOST[2] }, image: process.env.SILINX_VIVADO_IMAGE || 'xilinx/vitis-hls:2025.2' });
    process.env.SILINX_CONFIG_DIR = path.join(tmp, 'cfg');
    fs.mkdirSync(process.env.SILINX_CONFIG_DIR, { recursive: true });
    fs.writeFileSync(path.join(process.env.SILINX_CONFIG_DIR, 'config.json'), JSON.stringify(config));
    const { createJob } = await import('../../server/jobs.js');
    const { runVivado } = await import('../../server/vivado.js');
    const { resolveBoard } = await import('../../server/devices.js');
    const { board, device } = resolveBoard('basys3');
    const { dir, project } = drivesProject(tmp, device);
    const job = createJob('drives', j => runVivado(j, { project, projectDir: dir, steps: ['synth', 'translate', 'map', 'par', 'bitgen'], board }));
    while (job.status === 'running') await new Promise(r => setTimeout(r, 1000));
    assert.equal(job.status, 'ok', job.lines.filter(l => /ERROR|CRITICAL WARNING/.test(l)).join('\n'));

    const index = bitIndexXc7(JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(XC7_DB_DIR, 'xc7a35tcpg236-1.json.gz'))).toString('utf8')));
    const { lines, different } = readDrives(new Uint8Array(fs.readFileSync(path.join(dir, 'build', 'drives.bit'))), index);
    for (const l of lines) t.diagnostic(l);
    assert.equal(different.length, 0, `Vivado's drive is another than nextpnr's fork's on ${different.length} of ${lines.length} outputs:\n${different.join('\n')}`);
    // the expected warnings, DRC clean (after the drives, so that neither hides them, and together, so that neither hides the other)
    const { drc } = JSON.parse(fs.readFileSync(path.join(dir, 'build', 'reports.json'), 'utf8'));
    assert.deepEqual({ warnings: vivadoWarnings(job.lines), drc: drc.rules }, { warnings: DRIVES_WARNINGS, drc: [] });
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
