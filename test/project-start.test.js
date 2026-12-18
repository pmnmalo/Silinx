// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What a new project starts with (#6906's phase 2; #7925 A3: no mode nor profile, core/project-start.js): a circuit, a
// single device or multi-device (#7892: no kind of project); multi-device not in a release (#5202); a start that is none,
// or not in this build, refused with its message.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { STARTS, START_IDS, startById, startOn, startRefusal, requestStart, noDeviceStart, multiStart } from '../core/project-start.js';
import { setBuildChannel, SYSTEMS_OFF } from '../core/build-channel.js';
import { newProjectJson } from '../core/project-defaults.js';
import { noDevice } from '../core/project-devices.js';

after(() => setBuildChannel('dev'));

test('#7925 the starts: circuit, single, multi, each its card\'s name and words', () => {
  assert.deepEqual(START_IDS, ['circuit', 'single', 'multi']);
  assert.deepEqual(STARTS.map((s) => [s.id, s.label, s.short]), [
    ['circuit', 'Circuit', 'no device'],
    ['single', 'Single device', 'one device, the default'],
    ['multi', 'Multi-device', 'devices linked'],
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

test('startRefusal: no such start, or multi-device in a release, refused; the project each start makes', () => {
  setBuildChannel('dev');
  assert.deepEqual(START_IDS.map(startRefusal), [null, null, null]);
  // (the project each makes: a circuit no device on its bench, a multi-device one its bench empty till its devices are placed)
  assert.deepEqual(START_IDS.map((start) => newProjectJson('p', { start }).onBench), [[], undefined, []]);
  assert.deepEqual([null, 'single', 'circuit', 'multi'].map((start) => [noDevice(newProjectJson('p', { start })), noDeviceStart(start), multiStart(start)]),
    [[false, false, false], [false, false, false], [true, true, false], [true, false, true]]);   // (multi-device: its bench empty till its devices are placed)
  assert.equal(startRefusal('board'), 'no start \'board\' (the starts: circuit, single, multi)');
  assert.equal(startRefusal(undefined), 'no start \'undefined\' (the starts: circuit, single, multi)');
  for (const old of ['design', 'fpga', 'system', 'embedded', 'logic']) assert.equal(startRefusal(old), `no start '${old}' (the starts: circuit, single, multi)`, `${old}: a kind of before, no start`);
  setBuildChannel('release');
  assert.deepEqual([startRefusal('multi'), startRefusal('circuit')], [SYSTEMS_OFF, null]);
  setBuildChannel('dev');
});

// #7892: a request to make a project asks its start alone; kind, its older name (#8645), no longer taken: POST
// /api/projects and the browser edition's store read it so (requestStart)
test('#7892 requestStart: start; kind no longer taken; no such start refused', () => {
  assert.deepEqual(['circuit', 'single', 'multi'].map((start) => requestStart({ start })), [{ start: 'circuit' }, { start: 'single' }, { start: 'multi' }]);
  assert.deepEqual([requestStart(), requestStart({}), requestStart({ start: null, kind: null }), requestStart({ start: '' })], [{ start: null }, { start: null }, { start: null }, { start: null }]);
  const KIND = { error: 'kind: no longer taken: give start (circuit, single, multi)' };
  for (const kind of ['design', 'system', 'fpga', 'logic']) assert.deepEqual(requestStart({ kind }), KIND, kind);
  assert.deepEqual(requestStart({ start: 'circuit', kind: 'design' }), KIND);
  assert.deepEqual(requestStart({ start: 'board' }), { error: "no start 'board' (the starts: circuit, single, multi)" });
  setBuildChannel('release');
  try { assert.deepEqual(requestStart({ start: 'multi' }), { error: SYSTEMS_OFF }); } finally { setBuildChannel('dev'); }
});

test('#7892 no kind of project left: its names gone from project-start.js, its cards and starts no kind', async () => {
  const S = await import('../core/project-start.js');
  for (const n of ['DESIGN_KIND', 'SYSTEM_KIND', 'newSystemKind', 'newFpgaKind', 'startKind', 'requestKind']) assert.equal(n in S, false, n);
  for (const s of STARTS) assert.equal('kind' in s, false, s.id);
});

test('#7892 core/project-kind.js moved: its names in project-start.js (a new project\'s rules) and project-devices.js (a bench with no device), devicesInFoldersOf in devices-in-folders.js, the module gone; New Project\'s modules renamed', async () => {
  const fs = await import('node:fs');
  const S = await import('../core/project-start.js'), D = await import('../core/project-devices.js');
  for (const n of ['SYSTEM_EXAMPLES', 'offeredExamples', 'createRefusal', 'boardRefusal', 'asSystemProject', 'circuitExample', 'asDesignProject']) assert.equal(n in S, true, n);
  for (const n of ['systemOnBench', 'ownBench', 'DESIGN_ONLY_MESSAGES']) assert.equal(n in D, true, n);
  assert.equal(typeof (await import('../core/devices-in-folders.js')).devicesInFoldersOf, 'function');
  for (const f of ['core/project-kind.js', 'web/js/project-kind-step.js', 'web/js/project-kind-ui.js', 'web/js/project-kind-flag.js']) assert.equal(fs.existsSync(new URL(`../${f}`, import.meta.url)), false, f);
  for (const f of ['web/js/project-start-step.js', 'web/js/project-start-ui.js', 'web/js/project-device-flag.js']) assert.equal(fs.existsSync(new URL(`../${f}`, import.meta.url)), true, f);
});
