// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// A device renamed inside a sub-circuit of the bench (#11363): its board's serial number and its build are kept by its name and
// its part, its placements' ids with it, so that the device given its old name has neither. Two boards of one kind (stand-ins: no USB,
// nothing programmed) in a circuit placed on the bench, one renamed and the other given its name, the two exchanged, what was kept
// before with no part too; a Library circuit placed twice, a placement renamed. In the local server and in the browser edition.
import { test, after } from 'node:test';
import { registerHooks } from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { memStorage } from './fixtures/mem-storage.js';
import { deviceParts, namesChanged } from '../core/device-identity.js';
import { boardLines, matchBoards } from '../core/bench-usb.js';

const tmp = await scratchEnv('silinx-sub-circuit-rename-');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const P = await import('../server/projects.js');
const { localSerials, setLocalSerial, withStoredBoards } = await import('../server/board-serials.js');
const { boardSerials } = await import('../server/board-identify.js');
const { projectSystemOf, readBuildPlan, takeBuildRecord } = await import('../server/bench-plan.js');

const BENCH = 'bench.circ.json', PAIR = 'src/pair.circ.json', KIT = 'lib/kit.circ.json', BOARD = 'fpga-icebreaker';
const USB = ['AAA', 'BBB'].map(serial => ({ vendor: '0403', product: '6010', serial, name: 'iCEBreaker V1.0e' }));
const said = 'USB 0403:6010, serial AAA (iCEBreaker V1.0e); USB 0403:6010, serial BBB (iCEBreaker V1.0e)';
const part = (id, label, type = BOARD) => ({ id, type, x: 0, y: 0, label });
const circ = (name, ...parts) => JSON.stringify({ format: 'silinx-circuit', version: 1, name, lang: 'verilog', ports: [], parts, wires: [] });
const bench = circ('bench', part('U1', 'U1', 'module:pair')), pair = (a, b) => circ('pair', part('F1', a), part('F2', b));
const asks = id => `WARNING: ${id}: the bench's devices were renamed since its board was stored (connected: ${said}): identify it, or give its board's serial number again`;
async function boards(name) {
  const m = matchBoards(await withStoredBoards((await projectSystemOf(name)).model, await P.readProject(name), name), USB);
  return { boards: Object.fromEntries(m.nodes.map(n => [n.id, n.device?.serial ?? null])), warnings: boardLines(m, USB).filter(l => /^WARNING/.test(l)) };
}

for (const [what, a, b] of [['one takes the other\'s name', 'x', 'd1'], ['the names exchanged', 'd2', 'd1']]) for (const old of [false, true]) {
  test(`${what}${old ? ', kept before with no part' : ''}: no other's board nor build; the names back, each its own`, async () => {
    const name = `p${a}${old ? 'old' : ''}`;
    await P.createProject({ name });
    await P.writeFile(name, PAIR, pair('d1', 'd2'));
    await P.writeFile(name, BENCH, bench);
    const pj = await P.readProject(name), parts = deviceParts(bench, { [PAIR]: pair('d1', 'd2') });
    assert.deepEqual(parts, { d1: 'U1/F1', d2: 'U1/F2' });
    const model = (await projectSystemOf(name)).model, records = {};
    for (const [id, serial] of [['d1', 'AAA'], ['d2', 'BBB']]) {
      await setLocalSerial(pj, name, id, serial, old ? null : parts[id]);
      const { part: p, ...r } = await takeBuildRecord(name, model.nodes.find(n => n.id === id), []);
      assert.equal(p, parts[id]);
      records[id] = JSON.stringify(old ? r : { ...r, part: p });
      await P.writeFile(name, `build/nodes/${id}/built-from.json`, records[id]);
    }
    assert.deepEqual(await boards(name), { boards: { d1: 'AAA', d2: 'BBB' }, warnings: [] });
    await P.writeFile(name, PAIR, pair(a, b));
    assert.deepEqual(await boards(name), { boards: { [a]: null, [b]: null }, warnings: [asks(a), asks(b)] });
    assert.deepEqual(await boardSerials(name), { serials: {}, ask: [a, b] });
    const kept = async id => JSON.parse(await P.readFile(name, `build/nodes/${id}/built-from.json`)).part;
    assert.deepEqual([await kept('d1'), await kept('d2')], ['U1/F1', 'U1/F2']);
    assert.notEqual((await readBuildPlan(name)).nodes.find(n => n.id === b).state, 'up to date');
    await P.writeFile(name, PAIR, pair('d1', 'd2'));
    assert.deepEqual(await boards(name), { boards: { d1: 'AAA', d2: 'BBB' }, warnings: [] });
  });
}

test('a Library circuit placed twice: a placement given the other\'s name', async () => {
  const name = 'kits', placed = (a, b) => circ('bench', part('U1', a, 'module:kit'), part('U2', b, 'module:kit'));
  await P.createProject({ name });
  await P.writeFile(name, KIT, circ('kit', part('F1', 'fpga')));
  await P.writeFile(name, BENCH, placed('one', 'two'));
  const names = Object.keys(deviceParts(placed('one', 'two'), { [KIT]: circ('kit', part('F1', 'fpga')) })), pj = await P.readProject(name);
  assert.equal(names.length, 2);
  await setLocalSerial(pj, name, names[0], 'AAA');
  await setLocalSerial(pj, name, names[1], 'BBB');
  assert.deepEqual(await boards(name), { boards: { [names[0]]: 'AAA', [names[1]]: 'BBB' }, warnings: [] });
  await P.writeFile(name, BENCH, placed('two', 'one'));
  const now = await boards(name);
  assert.deepEqual(now.boards, { [names[0]]: null, [names[1]]: null });
  assert.deepEqual(now.warnings.sort(), names.map(asks).sort());
  assert.deepEqual(localSerials(pj, name), { [names[0]]: 'AAA', [names[1]]: 'BBB' });
});

test('the browser edition: the names exchanged in the sub-circuit', async () => {
  registerHooks({ resolve: (s, c, next) => (s === 'silinx-examples' ? { url: 'data:text/javascript,export default {}', shortCircuit: true }
    : next(/^\/(core|packages)\//.test(s) ? new URL(`..${s}`, import.meta.url).href : s, c)) });
  globalThis.localStorage = memStorage();
  const { api } = await import('../web/js/api-local.js');
  await api.createProject({ name: 'B' });
  await api.writeFile('B', PAIR, pair('d1', 'd2'));
  await api.writeFile('B', BENCH, bench);
  localStorage.setItem('silinx.boardSerials', JSON.stringify({ B: { d1: 'AAA', d2: 'BBB' } }));   // (kept before: no part)
  assert.deepEqual(await api.boardSerials('B'), { serials: { d1: 'AAA', d2: 'BBB' }, ask: [] });
  await api.writeFile('B', PAIR, pair('d2', 'd1'));
  assert.deepEqual(await api.boardSerials('B'), { serials: {}, ask: ['d2', 'd1'] });
  await api.writeFile('B', PAIR, pair('d1', 'd2'));
  assert.deepEqual(await api.boardSerials('B'), { serials: { d1: 'AAA', d2: 'BBB' }, ask: [] });
});

test('which writes of a circuit name its devices in another way', () => {
  assert.equal(namesChanged(pair('d1', 'd2'), pair('d2', 'd1')), true);
  assert.equal(namesChanged(bench, circ('bench', part('U1', 'left', 'module:pair'))), true);
  assert.equal(namesChanged(pair('d1', 'd2'), circ('pair', part('F2', 'd2'), { ...part('F1', 'd1'), x: 40 }, part('L', 'lamp', 'led'))), false);
  for (const [a, b] of [[null, pair('d1', 'd2')], ['{', pair('d1', 'd2')], [pair('d1', 'd2'), '{'], ['{}', '{}']]) assert.equal(namesChanged(a, b), false);
});
