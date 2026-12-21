// server/ise-ssh.js (#6689): the ssh of compare-ise.mjs's trce and of check-open-flow.mjs on the ISE runner's own settings
// (sshParts: the port, the identity file, the user's sshArgs), where each script wrote its own options without the
// identity and the ISE host refused them (Permission denied (publickey…)).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { batchSsh, sshSettingsFor, scriptHost } from '../server/ise-ssh.js';
import { sshParts } from '../server/ise.js';

const KEEP = ['-o', 'ServerAliveInterval=30', '-o', 'ServerAliveCountMax=4', '-o', 'ConnectTimeout=30'];

test('#6689 batchSsh: the ISE runner\'s options (identity, port, sshArgs) then the keepalives; its target', () => {
  const cfg = { host: 'ise.example', user: 'builder', port: 2222, identity: '/home/me/.ssh/ise key', sshArgs: ['-o', 'IdentitiesOnly=yes'] };
  const b = batchSsh(cfg);
  assert.equal(b.target, 'builder@ise.example');
  assert.deepEqual(b.opts, ['-o', 'BatchMode=yes', '-p', '2222', '-i', '/home/me/.ssh/ise key', '-o', 'IdentitiesOnly=yes', ...KEEP]);
  // the same settings as ISE's builds (server/ise.js runSsh), the keepalives after them (ssh keeps an option's first value)
  assert.deepEqual(b.opts.slice(0, -KEEP.length), sshParts({ ssh: cfg }).opts);
  assert.equal(b.rsyncShell, "ssh -o BatchMode=yes -p 2222 -i '/home/me/.ssh/ise key' -o IdentitiesOnly=yes " + KEEP.join(' '));
  // none of them: the defaults (port 22 left out, no user)
  assert.deepEqual(batchSsh({ host: 'h', port: 22 }), { target: 'h', opts: ['-o', 'BatchMode=yes', ...KEEP], rsyncShell: `ssh -o BatchMode=yes ${KEEP.join(' ')}` });
  assert.deepEqual(batchSsh(undefined).opts, ['-o', 'BatchMode=yes', ...KEEP]);
});

test('#6689 sshSettingsFor: SILINX_ISE_HOST takes the config\'s port, identity and sshArgs only when it names the config\'s host', () => {
  const cfg = { host: 'ise.example', user: 'builder', port: 2222, identity: '/k', sshArgs: ['-v'], remoteDir: '/x' };
  assert.deepEqual(batchSsh(sshSettingsFor('builder@ise.example', cfg)), batchSsh(cfg));
  assert.deepEqual(batchSsh(sshSettingsFor('ise.example', cfg)).opts, batchSsh(cfg).opts);
  assert.equal(batchSsh(sshSettingsFor('ise.example', cfg)).target, 'ise.example');
  assert.deepEqual(batchSsh(sshSettingsFor('me@other.example', cfg)), { target: 'me@other.example', opts: ['-o', 'BatchMode=yes', ...KEEP], rsyncShell: `ssh -o BatchMode=yes ${KEEP.join(' ')}` });
  assert.deepEqual(batchSsh(sshSettingsFor('me@other.example', {})).opts, ['-o', 'BatchMode=yes', ...KEEP]);
});

test('#9226 scriptHost: the Vivado scripts\' host, SILINX_ISE_HOST or the config\'s, with the config\'s identity, port and sshArgs', () => {
  const cfg = { host: 'ise.example', user: 'builder', port: 2222, identity: '/k', sshArgs: ['-v'] };
  assert.deepEqual(scriptHost(undefined, cfg), { host: 'builder@ise.example', ssh: batchSsh(cfg) });
  assert.deepEqual(scriptHost('ise.example', cfg).ssh.opts, batchSsh(cfg).opts);
  // another machine: none of the config's settings; local and none: no ssh
  assert.deepEqual(scriptHost('me@other.example', cfg), { host: 'me@other.example', ssh: batchSsh({ host: 'me@other.example' }) });
  assert.deepEqual(scriptHost('local', cfg), { host: 'local', ssh: null });
  assert.deepEqual(scriptHost(undefined, {}), { host: null, ssh: null });
  assert.deepEqual(scriptHost(undefined, undefined), { host: null, ssh: null });
  assert.deepEqual(scriptHost(undefined, { host: 'h' }), { host: 'h', ssh: batchSsh({ host: 'h' }) });
});

// rsync splits -e itself: the identity file's path with a space reaches ssh as one argument
test('#6689 rsyncShell: rsync passes ssh the options as batchSsh gives them', { skip: process.platform === 'win32' ? 'no rsync' : false }, (t) => {
  if (spawnSync('rsync', ['--version']).error) { t.skip('no rsync'); return; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ise-ssh-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const log = path.join(dir, 'argv.json'), fake = path.join(dir, 'ssh');
  fs.writeFileSync(fake, `#!${process.execPath}\nrequire('fs').writeFileSync(${JSON.stringify(log)}, JSON.stringify(process.argv.slice(2))); process.exit(1);\n`, { mode: 0o755 });
  const b = batchSsh({ host: 'ise.example', user: 'builder', identity: '/home/me/.ssh/ise key' });
  fs.writeFileSync(path.join(dir, 'f'), 'x');
  spawnSync('rsync', ['-a', '-e', b.rsyncShell.replace(/^ssh /, `${fake} `), path.join(dir, 'f'), `${b.target}:/w/`], { encoding: 'utf8' });
  const argv = JSON.parse(fs.readFileSync(log, 'utf8'));
  assert.deepEqual(argv.slice(0, b.opts.length), b.opts);
  assert.ok(argv.includes('ise.example') || argv.includes('builder@ise.example'), argv.join(' '));
});

// the two scripts take their ssh and rsync options from batchSsh, none of their own (where the identity was missing)
test('#6689 compare-ise.mjs and check-open-flow.mjs: their ssh and rsync through batchSsh', () => {
  const root = path.join(import.meta.dirname, '..');
  for (const f of ['test/designs-corpus/compare-ise.mjs', 'scripts/check-open-flow.mjs']) {
    const src = fs.readFileSync(path.join(root, f), 'utf8');
    assert.match(src, /import \{ batchSsh[^}]*\} from '[./]+\/server\/ise-ssh\.js';/, f);
    assert.doesNotMatch(src, /ServerAliveInterval|'BatchMode=yes'|`ssh \$\{/, f);
    for (const m of src.matchAll(/'rsync', \['-a', '-e', ([^,]+),/g)) assert.equal(m[1], 'remoteSsh.rsyncShell', f);
    assert.ok([...src.matchAll(/'rsync', \[/g)].length >= 2, f);
  }
});
