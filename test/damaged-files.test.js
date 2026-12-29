// #11552 A file of the configuration folder that cannot be read (config.json, the records of server/config-records.js):
// damaged, it is kept beside under another name, once, and the console says it as a project opens; the next change writes a new
// one, never over the only copy. The trust records' stay at their place till then: nothing is trusted again for their absence.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, POSIX_ONLY } from './server-helpers.js';
import { t, setLanguage } from '../web/js/i18n.js';

let P, T, D, B, M, TS;
const dir = () => process.env.SILINX_CONFIG_DIR, at = f => path.join(dir(), f), DAMAGED = '{"projects": [';
const kept = f => fs.readdirSync(dir()).filter(n => n.startsWith(`${f}.damaged-`));
const lines = async name => ((await M.migrateOnOpen(P, name))?.moved ?? '').split('\n').filter(l => /Silinx's (file|settings)/.test(l));
before(async () => {
  await scratchEnv('silinx-damaged-');
  P = await import('../server/projects.js');
  T = await import('../server/toolchain.js');
  D = await import('../server/board-serials.js');
  B = await import('../server/damaged-files.js');
  M = await import('../server/bench-migrate.js');
  TS = await import('../server/trust-store.js');
  await P.createProject({ name: 'A', template: 'gates-fpga' });
});

test('#11552 nothing damaged, or no file yet: nothing said, nothing kept', async () => {
  await T.saveConfig({ docker: { image: 'mine' } });
  assert.deepEqual(await lines('A'), []);
  assert.deepEqual(fs.readdirSync(dir()).filter(n => n.includes('.damaged-')), []);
});

test('#11552 the settings damaged: said as a project opens, once; the file kept beside when they are saved', async () => {
  fs.writeFileSync(at('config.json'), '{"docker": {"image": "mi');
  const [line, ...more] = await lines('A'), [name] = kept('config.json');
  assert.deepEqual([line, more], [`WARNING: Silinx's settings could not be read (config.json: damaged): their defaults are used. The file was kept as ${name}, beside it.`, []]);
  assert.equal(fs.readFileSync(at('config.json'), 'utf8'), '{"docker": {"image": "mi', 'at its place till it is written');
  await T.saveConfig({ docker: { image: 'new' } });
  assert.equal((await T.loadConfig()).docker.image, 'new');
  assert.deepEqual([kept('config.json').length, fs.readFileSync(at(name), 'utf8')], [1, '{"docker": {"image": "mi']);
  assert.deepEqual(await lines('A'), []);
});

test('#11552 empty, or no object: damaged too; kept by the save itself when no project was opened, and said at the next opening', async () => {
  for (const text of ['', '[1]']) {
    fs.writeFileSync(at('board-serials.json'), text);
    const was = kept('board-serials.json').length;
    await D.setLocalSerial({ id: 'p' }, 'A', 'fpga', `S${was}`);
    assert.equal(kept('board-serials.json').length, was + 1);
    const said = await lines('A');
    assert.equal(said.length, 1);
    assert.match(said[0], /^WARNING: Silinx's file board-serials\.json could not be read \(damaged\): what it held is not known\. It was kept as board-serials\.json\.damaged-\S+, beside it\.$/);
  }
  assert.deepEqual(D.localSerials({ id: 'p' }, 'A'), { fpga: 'S1' });
});

test('#11552 the trust records damaged: no project trusted, the file at its place, so that none is trusted for its absence', async () => {
  fs.writeFileSync(at('trusted-projects.json'), DAMAGED);
  assert.equal((await lines('A')).length, 1);
  assert.deepEqual([fs.readFileSync(at('trusted-projects.json'), 'utf8'), TS.hasRecords(), (await P.readProject('A')).trusted], [DAMAGED, true, false]);
  await P.trustProject('A');
  assert.notEqual((await P.readProject('A')).trusted, false);
  assert.equal(fs.readFileSync(at(kept('trusted-projects.json')[0]), 'utf8'), DAMAGED);
});

test('#11552 a damaged file that cannot be kept is not written over: the change is refused', { skip: POSIX_ONLY || process.getuid?.() === 0 }, async () => {
  fs.writeFileSync(at('board-serials.json'), DAMAGED);
  fs.chmodSync(dir(), 0o500);
  try { assert.throws(() => B.keepDamaged(at('board-serials.json')), { code: 'EACCES' }); } finally { fs.chmodSync(dir(), 0o700); }
  assert.equal(fs.readFileSync(at('board-serials.json'), 'utf8'), DAMAGED);
});

test('#11552 the lines in Portuguese', () => {
  globalThis.document ??= { documentElement: {}, querySelectorAll: () => [], body: null };
  setLanguage('pt');
  try {
    assert.equal(t("WARNING: Silinx's settings could not be read (config.json: damaged): their defaults are used. The file was kept as config.json.damaged-1, beside it."),
      'WARNING: as definições do Silinx não puderam ser lidas (config.json: danificado): são usadas as de origem. O ficheiro foi guardado como config.json.damaged-1, ao lado.');
    assert.equal(t("WARNING: Silinx's file backups.json could not be read (EACCES): what it held is not known. It was kept as backups.json.damaged-1, beside it."),
      'WARNING: o ficheiro backups.json do Silinx não pôde ser lido (EACCES): o que guardava não é conhecido. Foi guardado como backups.json.damaged-1, ao lado.');
  } finally { setLanguage('en'); }
});
