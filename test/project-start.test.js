// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What a new project starts with (#6906's phase 2; #7925 A3: no mode nor profile, core/project-start.js): a circuit, a
// single device or multi-device, each the kind New Project makes of it; multi-device not in a release (#5202); a start
// that is none, or not in this build, refused with its message.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { STARTS, START_IDS, startById, startOn, startKind, requestKind, DESIGN_KIND, SYSTEM_KIND } from '../core/project-start.js';
import { setBuildChannel, SYSTEMS_OFF } from '../core/build-channel.js';
import { newProjectJson } from '../core/project-defaults.js';
import { noDevice } from '../core/project-devices.js';

after(() => setBuildChannel('dev'));

test('#7925 the starts: circuit, single, multi, each its card\'s name, words and kind', () => {
  assert.deepEqual(START_IDS, ['circuit', 'single', 'multi']);
  assert.deepEqual(STARTS.map((s) => [s.id, s.label, s.kind, s.short]), [
    ['circuit', 'Circuit', DESIGN_KIND, 'no device'],
    ['single', 'Single device', 'fpga', 'one device, the default'],
    ['multi', 'Multi-device', SYSTEM_KIND, 'devices linked'],
  ]);
  for (const s of STARTS) assert.ok(s.about.length > 40, s.id);
  assert.ok(Object.isFrozen(STARTS));
  assert.equal(startById('single'), STARTS[1]);
  for (const id of ['board', 'system', 'mode', '', null, undefined]) assert.equal(startById(id), null, String(id));
});

test('#5202 startOn: every start in the development build; multi-device not in a release', () => {
  setBuildChannel('dev');
  assert.deepEqual(START_IDS.map(startOn), [true, true, true]);
  setBuildChannel('release');
  assert.deepEqual(START_IDS.map(startOn), [true, true, false]);
  assert.deepEqual(['board', 'system', null].map(startOn), [false, false, false]);
  setBuildChannel('dev');
});

test('startKind: the kind New Project makes; no such start, or multi-device in a release, refused', () => {
  setBuildChannel('dev');
  assert.deepEqual(START_IDS.map(startKind), [{ kind: 'design' }, { kind: 'fpga' }, { kind: 'system' }]);
  // (the project each makes: a circuit no device on its bench, a multi-device one its bench empty till its devices are placed)
  assert.deepEqual(START_IDS.map((id) => newProjectJson('p', { kind: startKind(id).kind }).onBench), [[], undefined, []]);
  assert.equal(noDevice(newProjectJson('p', { kind: startKind('circuit').kind })), true);
  assert.deepEqual(startKind('board'), { error: 'no start \'board\' (the starts: circuit, single, multi)' });
  assert.deepEqual(startKind(undefined), { error: 'no start \'undefined\' (the starts: circuit, single, multi)' });
  setBuildChannel('release');
  assert.deepEqual(startKind('multi'), { error: SYSTEMS_OFF });
  assert.deepEqual(startKind('circuit'), { kind: 'design' });
  assert.deepEqual(startKind('nope'), { error: 'no start \'nope\' (the starts: circuit, single, multi)' });
  setBuildChannel('dev');
});

// #8645 (the maintainer's decision): a request to make a project asks its start, or kind, the start's older name, never
// both; POST /api/projects and the browser edition's store read it so (requestKind)
test('#8645 requestKind: start, or kind its older name; both, or no such start, refused', () => {
  assert.deepEqual(['circuit', 'single', 'multi'].map((start) => requestKind({ start })), [{ kind: DESIGN_KIND }, { kind: 'fpga' }, { kind: SYSTEM_KIND }]);
  assert.deepEqual(['design', 'system', 'fpga', 'logic'].map((kind) => requestKind({ kind })), [{ kind: 'design' }, { kind: 'system' }, { kind: 'fpga' }, { kind: 'logic' }]);
  assert.deepEqual([requestKind(), requestKind({}), requestKind({ start: null, kind: null }), requestKind({ start: '' })], [{ kind: null }, { kind: null }, { kind: null }, { kind: null }]);
  assert.deepEqual(requestKind({ start: 'circuit', kind: 'design' }), { error: 'start and kind: give start alone (kind is its older name)' });
  assert.deepEqual(requestKind({ start: 'board' }), { error: "no start 'board' (the starts: circuit, single, multi)" });
  setBuildChannel('release');
  try { assert.deepEqual(requestKind({ start: 'multi' }), { error: SYSTEMS_OFF }); } finally { setBuildChannel('dev'); }
});

test('#7892 core/project-kind.js moved: its names in project-start.js (a new project\'s rules) and project-devices.js (a bench with no device), devicesInFoldersOf in devices-in-folders.js, the module gone; New Project\'s modules renamed', async () => {
  const fs = await import('node:fs');
  const S = await import('../core/project-start.js'), D = await import('../core/project-devices.js');
  for (const n of ['DESIGN_KIND', 'SYSTEM_KIND', 'SYSTEM_EXAMPLES', 'offeredExamples', 'newSystemKind', 'newFpgaKind', 'createRefusal', 'boardRefusal', 'asSystemProject', 'circuitExample', 'asDesignProject']) assert.equal(n in S, true, n);
  for (const n of ['systemOnBench', 'ownBench', 'DESIGN_ONLY_MESSAGES']) assert.equal(n in D, true, n);
  assert.equal(typeof (await import('../core/devices-in-folders.js')).devicesInFoldersOf, 'function');
  for (const f of ['core/project-kind.js', 'web/js/project-kind-step.js', 'web/js/project-kind-ui.js', 'web/js/project-kind-flag.js']) assert.equal(fs.existsSync(new URL(`../${f}`, import.meta.url)), false, f);
  for (const f of ['web/js/project-start-step.js', 'web/js/project-start-ui.js', 'web/js/project-device-flag.js']) assert.equal(fs.existsSync(new URL(`../${f}`, import.meta.url)), true, f);
});
