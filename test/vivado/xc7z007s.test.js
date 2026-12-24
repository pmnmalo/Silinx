// The Cora Z7-07S's XC7Z007S built by AMD Vivado (#4692): Silinx builds for it with the XC7Z010's databases, its die's, on
// openXC7's comparison of the two; this check is Silinx's own: Vivado's .bit of stopwatch read with those databases and
// compared with Silinx's (xc7z007s-lib.mjs). Until it has run, no Vivado file has confirmed the part's bitstreams here.
// Opt-in, as examples.test.js (its variables): one design, minutes.
//
//   SILINX_VIVADO_TESTS=1 SILINX_ISE_HOST=user@host node --test test/vivado/xc7z007s.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { vivadoDrc, vivadoExamplesConfig, vivadoWarnings, VIVADO_WARNINGS } from '../vivado-examples-config.mjs';
import { compareBits, EXAMPLE, partIndex, partPins, partProject, TARGET } from './xc7z007s-lib.mjs';

const LOCAL = process.env.SILINX_ISE_HOST === 'local';
const HOST = LOCAL ? null : /^(?:([\w.-]+)@)?([\w.:-]+)$/.exec(process.env.SILINX_ISE_HOST || '');
const skip = process.env.SILINX_VIVADO_TESTS !== '1' ? 'set SILINX_VIVADO_TESTS=1 to run the Vivado tests' : !HOST && !LOCAL ? 'set SILINX_ISE_HOST=user@host (the machine with the Vivado Docker image), or local (the image here)' : false;

test('Vivado\'s .bit of stopwatch for the XC7Z007S: its ID code, its length, its frames and its pins those of Silinx\'s', { skip, timeout: 60 * 60000 }, async t => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-vivado-07s-'));
  try {
    // (the user's remoteDir, read before the test's own configuration replaces theirs, #1916)
    const config = vivadoExamplesConfig({ host: LOCAL ? null : { user: HOST[1], host: HOST[2] }, image: process.env.SILINX_VIVADO_IMAGE || 'xilinx/vitis-hls:2025.2' });
    process.env.SILINX_CONFIG_DIR = path.join(tmp, 'cfg');
    fs.mkdirSync(process.env.SILINX_CONFIG_DIR, { recursive: true });
    fs.writeFileSync(path.join(process.env.SILINX_CONFIG_DIR, 'config.json'), JSON.stringify(config));
    const { createJob } = await import('../../server/jobs.js');
    const { runVivado } = await import('../../server/vivado.js');
    const { resolveBoard } = await import('../../server/devices.js');
    const { run } = await import('../xc7-examples-lib.mjs');
    // Silinx's build, then Vivado's, a project folder each
    const s = partProject(path.join(tmp, 'silinx')), v = partProject(path.join(tmp, 'vivado'));
    const bitOf = ({ dir, project }) => new Uint8Array(fs.readFileSync(path.join(dir, 'build', `${project.top}.bit`)));
    const { result, error } = await run(s.dir, s.project);
    assert.equal(error, undefined, error?.message);
    const { board } = resolveBoard(TARGET.board, { variant: TARGET.variant });
    const job = createJob('xc7z007s', j => runVivado(j, { project: v.project, projectDir: v.dir, steps: ['synth', 'translate', 'map', 'par', 'trce', 'bitgen'], board }));
    while (job.status === 'running') await new Promise(r => setTimeout(r, 1000));
    assert.equal(job.status, 'ok', job.lines.filter(l => /ERROR|CRITICAL WARNING/.test(l)).join('\n'));

    const { errors, lines } = compareBits(bitOf(v), bitOf(s), partIndex(), partPins(s.dir, s.project, result));
    for (const l of lines) t.diagnostic(l);
    // the expected warnings and DRC findings, the Z7-10's (together with the comparison, so that neither hides the other)
    const { drc } = JSON.parse(fs.readFileSync(path.join(v.dir, 'build', 'reports.json'), 'utf8'));
    assert.deepEqual({ errors, warnings: vivadoWarnings(job.lines), drc: drc.rules.map(r => [r.rule, r.severity, r.description, r.checks]) },
      { errors: [], warnings: VIVADO_WARNINGS['cora-z7'][EXAMPLE], drc: vivadoDrc('cora-z7', EXAMPLE) });
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
