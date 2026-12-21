// The Vivado scripts' ssh (#9226): scripts/xc7-timing-vivado.mjs and xc7-vivado-compare.mjs reach the ISE runner's machine
// with the config's identity, port and sshArgs, as ISE's builds do (server/ise-ssh.js's scriptHost, batchSsh): each run
// with --collect against a stand-in ssh on the PATH that records its arguments and answers that the run is still going.
// No real ssh, no Vivado.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SSH = { host: 'vivado.example', user: 'builder', port: 2222, identity: '/keys/id_test', sshArgs: ['-o', 'StrictHostKeyChecking=accept-new'] };

for (const [script, run] of [['xc7-timing-vivado.mjs', 'silinx-xc7t-abc123'], ['xc7-vivado-compare.mjs', 'silinx-xc7v-abc123']]) {
  test(`#9226 scripts/${script}: the config's identity, port and sshArgs reach ssh`, (t) => {
    if (process.platform === 'win32') { t.skip('a shell script as the stand-in ssh'); return; }
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-9226-'));
    try {
      fs.mkdirSync(path.join(dir, 'bin'));
      fs.mkdirSync(path.join(dir, 'config'));
      fs.writeFileSync(path.join(dir, 'config', 'config.json'), JSON.stringify({ ssh: SSH }));
      const log = path.join(dir, 'ssh.log');
      // (its answer to --collect's question: 3 designs, 1 started, its container still running)
      fs.writeFileSync(path.join(dir, 'bin', 'ssh'), `#!/bin/sh\nfor a in "$@"; do printf '%s\\n' "$a" >> '${log}'; done\nprintf '3\\n1\\nrunning\\n'\n`, { mode: 0o755 });
      const env = { ...process.env, PATH: `${path.join(dir, 'bin')}${path.delimiter}${process.env.PATH}`, SILINX_CONFIG_DIR: path.join(dir, 'config') };
      delete env.SILINX_ISE_HOST;
      const r = spawnSync(process.execPath, [path.join(ROOT, 'scripts', script), '--collect', run], { env, encoding: 'utf8' });
      assert.equal(r.status, 3, r.stderr);
      assert.match(r.stdout, new RegExp(`^${run}: 1 of 3 designs started, still running`));
      const args = fs.readFileSync(log, 'utf8').trim().split('\n');
      const end = args.indexOf('--');
      assert.deepEqual(args.slice(0, end), ['-o', 'BatchMode=yes', '-p', '2222', '-i', '/keys/id_test', '-o', 'StrictHostKeyChecking=accept-new',
        '-o', 'ServerAliveInterval=30', '-o', 'ServerAliveCountMax=4', '-o', 'ConnectTimeout=30']);
      assert.equal(args[end + 1], 'builder@vivado.example');
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });
}
