// A project's profile (#5440, roadmap #5416's phase 4: core/project-profile.js): the profiles; a project's profile read
// from silinx.json (a description of before: its kind); written as its profile whichever it is, never a kind (#5907); no
// profile change of its own and no node kind refused by one since #6906 (no project modes).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import * as profileModule from '../core/project-profile.js';
import { PROFILES, profileOf, withProfile } from '../core/project-profile.js';
import { existsSync } from 'node:fs';
import { isSystemProject } from '../core/project-kind.js';
import { noDevice } from '../core/project-devices.js';
import { setBuildChannel } from '../core/build-channel.js';
import { newProjectJson, projectJsonText } from '../core/project-defaults.js';
import { DOCUMENTS } from '../core/doc-envelope.js';

setBuildChannel('dev');
after(() => setBuildChannel('dev'));
const IDS = ['logic', 'fpga', 'embedded', 'system'];
const FPGA = { name: 'p', board: 'basys2', device: { part: 'xc3s250e' }, top: 'blink', constraints: 'constraints/top.ucf', files: [{ path: 'src/blink.vhd', role: 'design' }] };
const LOGIC = { name: 'd', kind: 'design', board: null, constraints: null, top: 'adder', files: [{ path: 'src/adder.sch.json', role: 'design' }] };
test('#5440 the profiles: each the node kinds it allows, each containing the one before', () => {
  assert.deepEqual(PROFILES.map(p => [p.id, p.label]), [['logic', 'Digital Logic'], ['fpga', 'FPGA'], ['embedded', 'Embedded / SoC'], ['system', 'System']]);
  for (let i = 1; i < PROFILES.length; i++) assert.ok(PROFILES[i - 1].nodes.every(k => PROFILES[i].nodes.includes(k)), PROFILES[i].id);
  assert.deepEqual(PROFILES.map(p => p.nodes.length), [2, 3, 4, 6]);
});

test('#5440 a project\'s profile read from today\'s silinx.json; written only when changed, an FPGA or design project\'s as before', () => {
  assert.deepEqual([profileOf({}), profileOf({ kind: 'design' }), profileOf({ kind: 'system' }), profileOf({ profile: 'embedded' }), profileOf({ kind: 'codesign' }), profileOf({ profile: 'x' }), profileOf(null)],
    ['fpga', 'logic', 'system', 'embedded', 'fpga', 'fpga', 'fpga']);
  assert.deepEqual([noDevice({ kind: 'design' }), isSystemProject({ profile: 'embedded' }), isSystemProject({ kind: 'system' }), isSystemProject({ profile: 'fpga' })], [true, true, true, false]);
  // (written as kept, #5907: its profile whichever it is, never a kind; and back: the same bytes)
  assert.deepEqual([withProfile(FPGA, 'logic').profile, 'kind' in withProfile(LOGIC, 'logic'), withProfile(FPGA, 'embedded').profile, withProfile(LOGIC, 'fpga').profile], ['logic', false, 'embedded', 'fpga']);
  // (an FPGA project back from any profile; a design project kept a design project: its fields in their places)
  for (const to of IDS) assert.equal(projectJsonText('p', withProfile(withProfile(FPGA, to), 'fpga')), projectJsonText('p', FPGA), to);
  assert.equal(projectJsonText('d', withProfile(LOGIC, 'logic')), projectJsonText('d', LOGIC));
  // (a new project's: its profile, #5907; no kind; today's format, 3 since #7191, #7251)
  const V = DOCUMENTS.find(d => d.type === 'project').version;
  assert.ok(V >= 3, `${V}`);
  assert.deepEqual(['design', 'logic', 'embedded', 'system', undefined].map(k => newProjectJson('n', { kind: k })).map(j => [j.profile, 'kind' in j, j.version]),
    [['logic', false, V], ['logic', false, V], ['embedded', false, V], ['system', false, V], ['fpga', false, V]]);
});

test('#5910 #6906 the System profile allows the MQTT broker; no profile change nor node kind refused by a profile any more', () => {
  assert.deepEqual(PROFILES.at(-1).nodes, ['design', 'circuit', 'fpga', 'mcu', 'terminal', 'broker']);
  // (no node kind refused by a profile, #6906's phase 4: nodeKindRefusal, systemRuleProfile gone; no profile change of its
  // own, its part 2: the MCP's set_design_properties profile logic or fpga only, a multi-device project's its bench's)
  for (const name of ['nodeKindRefusal', 'systemRuleProfile', 'profileRefusal', 'profileChangedText', 'narrows', 'offeredProfiles', 'profileOn']) assert.equal(profileModule[name], undefined, name);
  assert.equal(existsSync(new URL('../core/profile-change.js', import.meta.url)), false);
});
