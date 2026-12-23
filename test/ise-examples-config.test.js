// The configuration test/ise/examples.test.js builds the examples with over ssh (#1916): a folder of its own in the
// folder Docker shares on the ISE machine (SILINX_ISE_REMOTE_DIR, else the user's ssh.remoteDir), read before the test
// replaces the user's configuration; never a folder of the remote home Docker does not share ("Mounts denied").
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { iseExamplesConfig, ISE_SETTINGS, userSshKeys } from './ise-examples-config.mjs';
import { vivadoExamplesConfig } from './vivado-examples-config.mjs';
import { sshParts } from '../server/ise.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const IMAGE = 'xilinx/ise:14.7';
const HOST = { user: 'me', host: 'build-box' };
let tmp, saved;
before(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-cfg-')); saved = process.env.SILINX_CONFIG_DIR; });
after(() => {
  if (saved === undefined) delete process.env.SILINX_CONFIG_DIR; else process.env.SILINX_CONFIG_DIR = saved;
  fs.rmSync(tmp, { recursive: true, force: true });
});
function userConfig(ssh) {
  const dir = fs.mkdtempSync(path.join(tmp, 'cfg-'));
  if (ssh) fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ mode: 'ssh', ssh }));
  process.env.SILINX_CONFIG_DIR = dir;
}
const remoteDir = env => iseExamplesConfig({ host: HOST, image: IMAGE, env }).ssh.remoteDir;

test('over ssh: a folder of its own in the configured remoteDir (the folder Docker shares on the host)', () => {
  userConfig({ host: 'x', remoteDir: '/Users/Shared/silinx-ise/build' });
  assert.equal(remoteDir({}), '/Users/Shared/silinx-ise/build/silinx-examples');
  userConfig({ host: 'x', remoteDir: '~/shared/build/' });
  assert.equal(remoteDir({}), 'shared/build/silinx-examples');
});

test('SILINX_ISE_REMOTE_DIR takes precedence over the configuration', () => {
  userConfig({ host: 'x', remoteDir: '/Users/Shared/silinx-ise/build' });
  assert.equal(remoteDir({ SILINX_ISE_REMOTE_DIR: '/srv/ise/' }), '/srv/ise/silinx-examples');
});

test('no configuration, or one with no remoteDir: ~/silinx-examples', () => {
  userConfig(null);
  assert.equal(remoteDir({}), 'silinx-examples');
  userConfig({ host: 'x' });
  assert.equal(remoteDir({}), 'silinx-examples');
  fs.writeFileSync(path.join(process.env.SILINX_CONFIG_DIR, 'config.json'), '{ not json');
  assert.equal(remoteDir({}), 'silinx-examples');
});

test('the rest of the ssh configuration, and the image on this machine', () => {
  userConfig(null);
  assert.deepEqual(iseExamplesConfig({ host: HOST, image: IMAGE, env: {} }),
    { mode: 'ssh', ssh: { host: 'build-box', user: 'me', remoteDir: 'silinx-examples', image: IMAGE, settings: ISE_SETTINGS } });
  assert.equal(iseExamplesConfig({ host: { host: 'build-box' }, image: IMAGE, env: {} }).ssh.user, '');
  assert.deepEqual(iseExamplesConfig({ host: null, image: IMAGE, env: {} }),
    { mode: 'docker', docker: { image: IMAGE, platform: 'linux/amd64', settings: ISE_SETTINGS } });
});

test('another test\'s folder, language.test.js\'s (#9727): in the environment\'s or the configured remoteDir, else in the home', () => {
  const dir = env => iseExamplesConfig({ host: HOST, image: IMAGE, folder: 'silinx-language', env }).ssh.remoteDir;
  userConfig({ host: 'x', remoteDir: '/srv/b' });
  assert.equal(dir({ SILINX_ISE_REMOTE_DIR: '/srv/ise' }), '/srv/ise/silinx-language');
  assert.equal(dir({}), '/srv/b/silinx-language');
  userConfig(null);
  assert.equal(dir({}), 'silinx-language');
});

for (const name of ['examples', 'language']) test(`test/ise/${name}.test.js takes its configuration from the helper, before it replaces the user's (regression #1916)`, () => {
  const src = fs.readFileSync(path.join(ROOT, `test/ise/${name}.test.js`), 'utf8');
  assert.doesNotMatch(src, /remoteDir:\s*'/, 'no remoteDir written in the test');
  const helper = src.indexOf('iseExamplesConfig({'), redirect = src.indexOf('process.env.SILINX_CONFIG_DIR =');
  assert.ok(helper > 0 && redirect > 0, 'the helper is called and the configuration redirected');
  assert.ok(helper < redirect, 'the user\'s remoteDir is read before SILINX_CONFIG_DIR points at the test\'s configuration');
});

// (#6849) the user's identity file, sshArgs and port kept: ssh offered every key of the agent without them, and the host
// refused the builds ("Too many authentication failures")
test('the user\'s ssh identity (its ~ expanded), sshArgs and port kept, by ISE\'s and Vivado\'s configurations (regression #6849)', () => {
  const env = { HOME: '/home/me' };
  userConfig({ host: 'build-box', port: 2222, identity: '~/.ssh/ise_key', sshArgs: ['-o', 'IdentitiesOnly=yes'], remoteDir: '/srv/b' });
  const keys = { identity: '/home/me/.ssh/ise_key', sshArgs: ['-o', 'IdentitiesOnly=yes'], port: 2222 };
  assert.deepEqual(userSshKeys('build-box', env), keys);
  assert.deepEqual(iseExamplesConfig({ host: HOST, image: IMAGE, env }).ssh,
    { host: 'build-box', user: 'me', ...keys, remoteDir: '/srv/b/silinx-examples', image: IMAGE, settings: ISE_SETTINGS });
  const vivado = vivadoExamplesConfig({ host: HOST, image: 'vivado:2024', env });
  assert.deepEqual(vivado.ssh, { host: 'build-box', user: 'me', ...keys, remoteDir: '/srv/b/silinx-vivado' });
  // what ssh is given: the key, the user's arguments, the port
  const { opts, target } = sshParts({ ssh: vivado.ssh });
  assert.equal(target, 'me@build-box');
  assert.equal(opts[opts.indexOf('-i') + 1], '/home/me/.ssh/ise_key');
  assert.equal(opts[opts.indexOf('-p') + 1], '2222');
  assert.ok(opts.includes('IdentitiesOnly=yes'));
});

test('userSshKeys: an absolute identity as it is, ~ alone, another host\'s port left out, nothing configured', () => {
  const env = { HOME: '/home/me' };
  userConfig({ host: 'other-box', port: 2222, identity: '/keys/id' });
  assert.deepEqual(userSshKeys('build-box', env), { identity: '/keys/id' });
  userConfig({ host: 'build-box', identity: '~' });
  assert.deepEqual(userSshKeys('build-box', env), { identity: '/home/me' });
  userConfig({ host: 'build-box', identity: '~other/id', sshArgs: [] });
  assert.deepEqual(userSshKeys('build-box', env), { identity: '~other/id' });
  userConfig({ host: 'build-box', identity: '' });
  assert.deepEqual(userSshKeys('build-box', env), {});
  userConfig(null);
  assert.deepEqual(userSshKeys('build-box', env), {});
  fs.writeFileSync(path.join(process.env.SILINX_CONFIG_DIR, 'config.json'), '{ not json');
  assert.deepEqual(userSshKeys('build-box', env), {});
  // the image on this machine: no ssh
  assert.equal(vivadoExamplesConfig({ host: null, image: 'v', env }).ssh, undefined);
});
