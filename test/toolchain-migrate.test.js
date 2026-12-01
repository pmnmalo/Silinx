// The settings of before #6800 in their new form (server/toolchain.js migrateConfig): mode is how ISE runs on this computer
// (local, docker, ssh), and what the old global mode chose (the Silinx toolchain or ISE), with the old global programmer, is
// legacy, the defaults of the projects with none of their own; a change asked in the old form (PUT /api/toolchain) the same.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';

let tmp, tc;
const NO_PROGRAMMER = { tool: '', cable: '' };
before(async () => {
  tmp = await scratchEnv('silinx-toolchain-migrate-');
  tc = await import('../server/toolchain.js');
});
after(() => fs.rm(tmp, { recursive: true, force: true }));

test('migrateConfig: each old mode, the old programmer, a file already in the new form', () => {
  const m = tc.migrateConfig;
  assert.deepEqual(m({ mode: 'silinx' }), { legacy: { toolchain: 'silinx', programmer: NO_PROGRAMMER } });
  // (before #28 the Silinx toolchain was 'open'; open.iseMode the ISE that built device descriptions)
  assert.deepEqual(m({ mode: 'open', open: { iseMode: 'ssh' } }), { mode: 'ssh', legacy: { toolchain: 'silinx', programmer: NO_PROGRAMMER } });
  assert.deepEqual(m({ mode: 'silinx', open: { iseMode: 'cloud' } }), { legacy: { toolchain: 'silinx', programmer: NO_PROGRAMMER } });
  for (const mode of ['local', 'docker', 'ssh']) assert.deepEqual(m({ mode, open: { iseMode: 'local' } }), { mode, legacy: { toolchain: 'ise', programmer: NO_PROGRAMMER } }, mode);
  assert.deepEqual(m({ mode: 'docker', programmer: { tool: 'impact', cable: 'usb21', device: 'xc3s500e' } }),
    { mode: 'docker', programmer: { device: 'xc3s500e' }, legacy: { toolchain: 'ise', programmer: { tool: 'impact', cable: 'usb21' } } });
  // (no mode: the default of before, the Silinx toolchain)
  assert.deepEqual(m({ docker: { image: 'x/ise:14.7' } }), { docker: { image: 'x/ise:14.7' }, legacy: { toolchain: 'silinx', programmer: NO_PROGRAMMER } });
  // a file in the new form: as it is
  const now = { mode: 'ssh', legacy: { toolchain: 'silinx', programmer: { tool: 'djtgcfg', cable: '' } } };
  assert.deepEqual(m(now), now);
  for (const x of [null, [], 'text']) assert.equal(m(x), x);
});

test('loadConfig and saveConfig: an old file read in the new form, written in it at the next save', async () => {
  const file = path.join(process.env.SILINX_CONFIG_DIR, 'config.json');
  await fs.writeFile(file, JSON.stringify({ mode: 'silinx', open: { iseMode: 'ssh' }, programmer: { tool: 'xc3sprog', cable: 'ftdi' }, ssh: { host: 'box' } }));
  let cfg = await tc.loadConfig();
  assert.deepEqual([cfg.mode, cfg.legacy, cfg.open, cfg.programmer, cfg.ssh.host], ['ssh', { toolchain: 'silinx', programmer: { tool: 'xc3sprog', cable: 'ftdi' } }, undefined, undefined, 'box']);
  cfg = await tc.saveConfig({ docker: { image: 'my/ise:14.7' } });
  const saved = JSON.parse(await fs.readFile(file, 'utf8'));
  assert.deepEqual([saved.mode, saved.legacy, 'open' in saved, saved.docker.image], ['ssh', { toolchain: 'silinx', programmer: { tool: 'xc3sprog', cable: 'ftdi' } }, false, 'my/ise:14.7']);
  // the new form's change: how ISE runs, the projects' default kept as it is given
  cfg = await tc.saveConfig({ mode: 'local', legacy: { toolchain: 'silinx' } });
  assert.deepEqual([cfg.mode, cfg.legacy.toolchain], ['local', 'silinx']);
  // the old form's: an ISE mode is the ISE toolchain too; silinx keeps how ISE runs; programmer is legacy's
  cfg = await tc.saveConfig({ mode: 'docker' });
  assert.deepEqual([cfg.mode, cfg.legacy.toolchain], ['docker', 'ise']);
  cfg = await tc.saveConfig({ mode: 'silinx' });
  assert.deepEqual([cfg.mode, cfg.legacy.toolchain], ['docker', 'silinx']);
  cfg = await tc.saveConfig({ programmer: { tool: 'djtgcfg' } }, { fromApi: true });
  assert.deepEqual(cfg.legacy.programmer, { tool: 'djtgcfg', cable: 'ftdi' });
  await assert.rejects(tc.saveConfig({ mode: 'open', legacy: { toolchain: 'quartus' } }), e => e.status === 400 && e.message === "invalid legacy.toolchain 'quartus' (silinx|ise)");
  await assert.rejects(tc.saveConfig({ legacy: { nope: 1 } }, { fromApi: true }), e => e.status === 400 && e.message === 'unknown setting: legacy.nope');
  // a new installation: the Silinx toolchain the projects', ISE in Docker
  await fs.rm(file);
  assert.deepEqual([(await tc.loadConfig()).mode, (await tc.loadConfig()).legacy], ['docker', { toolchain: 'silinx', programmer: NO_PROGRAMMER }]);
  assert.equal(tc.iseModeOf(await tc.loadConfig()), 'docker');
});
