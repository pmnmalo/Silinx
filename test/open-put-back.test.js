// #10610 A project of before whose opening moves its files, on the local server's store: its version kept is the project as it
// was, before anything moves, once, its description of an older format too, whether the move succeeds, fails at its first
// folder or later; and a move that fails names what could not be put back, with why, in English and in Portuguese (the
// files' move into the device's folder, the constraints files named after their tops, the description in format 6). A version
// that cannot be kept is said, and no line says that it was (#10853).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { openMigration } from '../core/project-open.js';
import { BENCH_PATH } from '../core/bench-doc.js';
import { scratchEnv } from './server-helpers.js';
import { memStorage } from './fixtures/mem-storage.js';

await scratchEnv('silinx-put-back-');
const P = await import('../server/projects.js');
const V = await import('../server/versions.js');
const { migrateOnOpen } = await import('../server/bench-migrate.js');
const EX = path.join(import.meta.dirname, '..', 'examples', 'traffic-fpga');
const filesOf = (dir) => fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile())
  .map((e) => path.relative(dir, path.join(e.parentPath, e.name)).split(path.sep).join('/')).filter((f) => f !== 'silinx.json' && !f.startsWith('.silinx/')).sort();

// traffic-fpga as a project of before: no version said, no bench, its files at its root; trusted
async function before(name) {
  const dir = P.projectDir(name);
  fs.cpSync(EX, dir, { recursive: true });
  for (const f of ['bench.circ.json', 'bench']) fs.rmSync(path.join(dir, f), { recursive: true, force: true });
  const { version, ...json } = JSON.parse(fs.readFileSync(path.join(EX, 'silinx.json'), 'utf8'));   // eslint-disable-line no-unused-vars
  fs.writeFileSync(path.join(dir, 'silinx.json'), JSON.stringify({ ...json, name }));
  await P.trustProject(name);
  return { dir, files: filesOf(dir) };
}
// the store with the nth moves refused
const refusing = (...nth) => { let n = 0; return { ...P, renameFile: async (...a) => { if (nth.includes(++n)) throw new Error('busy'); return P.renameFile(...a); } }; };
// the files of the one version kept
async function kept(dir) {
  const v = path.join(dir, '.silinx', 'versions', 'v'), all = fs.existsSync(v) ? fs.readdirSync(v) : [];
  assert.equal(all.length, 1, 'one version');
  const j = JSON.parse(fs.readFileSync(path.join(v, all[0]), 'utf8'));
  assert.equal(j.reason, 'before-migrate');
  return Object.keys(j.files).sort();
}
const NOT_MOVED = (name) => `ERROR: Project "${name}": its files not moved into its device's folder, basys2/ (busy): `;

test('#10610 the version kept of a project of an older format is the project as it was, once: moved; the first move refused; a later one', async () => {
  for (const [name, nth, moved] of [['Done', [], true], ['First', [1], false], ['Later', [3], false]]) {
    const { dir, files } = await before(name);
    const r = await migrateOnOpen(refusing(...nth), name);
    assert.equal(r.moved, moved ? `Project "${name}": its files moved into its device's folder, basys2/ (constraints, sim, src), its version before kept.` : `${NOT_MOVED(name)}left as they were, its version before kept.`);
    assert.deepEqual(await kept(dir), files, name);
    const now = filesOf(dir).filter((f) => f !== BENCH_PATH);
    if (moved) assert.ok(now.every((f) => f.startsWith('basys2/')), now.join(', ')); else assert.deepEqual(now, files);
    assert.equal((await V.serverVersions(P).list(name)).length, 1);
  }
});

test('#10610 a folder that cannot be moved back is named, with why; its files stay whole where they are; the others put back', async () => {
  const { dir, files } = await before('Stuck');
  const r = await migrateOnOpen(refusing(3, 4), 'Stuck');   // (src refused, then sim back)
  assert.equal(r.moved, `${NOT_MOVED('Stuck')}not all put back, basys2/sim → sim (busy), its version before kept.`);
  assert.deepEqual(filesOf(dir).filter((f) => f !== BENCH_PATH), files.map((f) => (f.startsWith('sim/') ? `basys2/${f}` : f)).sort());
  assert.deepEqual(await kept(dir), files);
});

// a project's io whose writes are refused by `bad(what, how many before it)`
function refusingIo(texts, version, bad) {
  const files = { ...texts }, counts = {};
  const step = (what) => { counts[what] = (counts[what] ?? 0) + 1; if (bad(what, counts[what])) throw new Error('disk full'); };
  return { name: 'P', project: { name: 'P', version, board: 'basys2', top: 'top' }, files: Object.keys(files), version: async () => version, older: async () => false,
    read: async (f) => { if (!(f in files)) throw new Error('none'); return files[f]; }, keepVersion: async () => {},
    writeProject: async () => step('silinx.json'), writeFile: async (f, t) => { step(f); files[f] = t; }, deleteFile: async () => {},
    renameFile: async (a, b) => { step(`${a} → ${b}`); files[b] = files[a]; delete files[a]; } };
}
const device = (label, more) => ({ id: label, type: 'fpga-basys2', label, x: 0, y: 0, ...more });
const benchText = (...parts) => JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'bench', parts, wires: [] });

test('#10610 the constraints files: a name and the bench that cannot be put back are named', async () => {
  const at = 'basys2/constraints/top.ucf', to = 'basys2/constraints/stopwatch.ucf';
  const texts = { [BENCH_PATH]: benchText(device('basys2', { module: 'stopwatch', constraints: at })), [at]: 'NET\n' };
  const r = await openMigration(refusingIo(texts, 6, (what) => what === BENCH_PATH || what === `${to} → ${at}`));
  assert.equal(r.moved, `ERROR: Project "P": its constraints files not named after their tops (disk full): not all put back, ${to} → ${at} (disk full), bench.circ.json (disk full), its version before kept.`);
});

test('#10610 the description in format 6: a bench that cannot be put back is named', async () => {
  const texts = { [BENCH_PATH]: benchText(device('basys2')), 'basys2/src/top.vhd': 'x' };
  const r = await openMigration(refusingIo(texts, 5, (what, n) => what === 'silinx.json' || (what === BENCH_PATH && n === 2)));
  assert.equal(r.moved, 'ERROR: Project "P": its description not written in format 6 (disk full): not all put back, bench.circ.json (disk full), its version before kept.');
});

const NOT_KEPT = (name, why) => `WARNING: Project "${name}": its version before this opening's changes could not be kept (${why}).`;

test('#10853 the version before that cannot be kept: said with why, no line saying it was, the project moved, or put back, all the same', async () => {
  for (const [name, nth, rest] of [['NoV', [], 'Project "NoV": its files moved into its device\'s folder, basys2/ (constraints, sim, src)'], ['NoVBack', [1], `${NOT_MOVED('NoVBack')}left as they were`]]) {
    const { dir } = await before(name);
    // (a file where the versions' texts go)
    fs.mkdirSync(path.join(dir, '.silinx', 'versions'), { recursive: true });
    fs.writeFileSync(path.join(dir, '.silinx', 'versions', 'texts'), '');
    const [first, ...lines] = (await migrateOnOpen(refusing(...nth), name)).moved.split('\n');
    const why = first.slice(NOT_KEPT(name, '').indexOf('()') + 1, -2);
    assert.equal(first, NOT_KEPT(name, why));
    assert.match(why, /^E[A-Z]+: /);
    assert.deepEqual(lines, [`${rest}, its version before not kept.`]);
    assert.deepEqual(await V.serverVersions(P).list(name), []);
  }
});

test('#10853 the browser edition: the same, a version its storage has no room for', async () => {
  const { browserStore, projectOps } = await import('../web/js/project-store.js');
  const { version, ...json } = JSON.parse(fs.readFileSync(path.join(EX, 'silinx.json'), 'utf8'));   // eslint-disable-line no-unused-vars
  const files = Object.fromEntries(filesOf(EX).filter((f) => f !== BENCH_PATH).map((f) => [f, fs.readFileSync(path.join(EX, f), 'utf8')]));
  const store = browserStore(memStorage()), tried = [];
  await store.create('Br', { ...json, name: 'Br' }, files);
  const ops = projectOps(() => store, {}, { beforeMigrate: async (name) => { tried.push(name); throw new Error('no room'); } });
  assert.equal((await ops.project('Br')).moved, `${NOT_KEPT('Br', 'no room')}\nProject "Br": its files moved into its device's folder, basys2/ (constraints, sim, src), its version before not kept.`);
  assert.deepEqual(tried, ['Br'], 'tried once');
  assert.equal((await ops.project('Br')).moved, undefined);
});

test('#10853 a single device\'s settings put on its bench\'s part, an older description: its version kept before, once, by the opening, which knows whether it was', async () => {
  const bench = JSON.stringify({ format: 'silinx-circuit', parts: [{ id: 'fpga', type: 'fpga-basys2', label: 'basys2', x: 0, y: 0 }], wires: [] });
  for (const [r, last] of [[{ id: '1' }, 'kept'], [{ error: 'disk full' }, 'not kept']]) {
    const io = refusingIo({ [BENCH_PATH]: bench }, 4, () => false), log = [];
    io.keepVersion = async () => { log.push('version'); return r; };
    io.writeProject = async (j, o) => { log.push(o?.kept ? 'silinx.json' : 'silinx.json, its own version'); };
    const { moved } = await openMigration(io);
    assert.deepEqual(log.slice(0, 2), ['version', 'silinx.json']);
    assert.ok(moved.endsWith(`its version before ${last}.`), moved);
    assert.equal(moved.startsWith(NOT_KEPT('P', 'disk full')), last === 'not kept');
  }
});

test('#10610 the lines in Portuguese', async () => {
  globalThis.localStorage ??= memStorage();
  localStorage.setItem('silinx.lang', 'pt');
  const { t: pt, lateDictionaries } = await import('../web/js/i18n.js');
  await lateDictionaries;
  const rest = 'not all put back, basys2/sim → sim (busy), its version before kept.', said = 'nem tudo foi reposto, basys2/sim → sim (busy), guardada antes a sua versão.';
  for (const [en, out] of [
    [`${NOT_MOVED('P')}${rest}`, `ERROR: Projeto "P": os seus ficheiros não foram movidos para a pasta do seu dispositivo, basys2/ (busy): ${said}`],
    [`Project "P": its constraints files not named after their tops (busy): ${rest}`, `Projeto "P": os seus ficheiros de restrições não ficaram com o nome dos seus topos (busy): ${said}`],
    [`ERROR: Project "P": its description not written in format 6 (busy): ${rest}`, `ERROR: Projeto "P": a sua descrição não foi escrita no formato 6 (busy): ${said}`],
    // (no version kept, #10853: any of those lines)
    [`${NOT_MOVED('P')}left as they were, its version before not kept.`, 'ERROR: Projeto "P": os seus ficheiros não foram movidos para a pasta do seu dispositivo, basys2/ (busy): ficaram como estavam, sem ficar guardada antes a sua versão.'],
    ['Project "P": the modules its devices list moved into its Library, lib/ (a), its version before not kept.', 'Projeto "P": os módulos que os seus dispositivos listam foram movidos para a sua Biblioteca, lib/ (a), sem ficar guardada antes a sua versão.'],
    [NOT_KEPT('P', 'disk full').replace('WARNING: ', ''), 'Projeto "P": a sua versão anterior às alterações desta abertura não pôde ser guardada (disk full).'],
    ['Project "P": src/a.vhd, src/b.vhd changed outside Silinx or with no silinx-sync line: not removed from the bench, which has no HDL (#8219), its text being in no version.',
      'Projeto "P": src/a.vhd, src/b.vhd alterado fora do Silinx ou sem linha silinx-sync: não retirado da bancada, que não tem HDL (#8219), por o seu texto não estar em nenhuma versão.'],
  ]) assert.equal(pt(en), out);
});
