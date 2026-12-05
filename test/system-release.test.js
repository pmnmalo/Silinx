// Systems off in a release until it is stable (#5202, core/build-channel.js): one switch, by the build's channel. In
// 'release': New Project's kind and the System example refused with one message (the server's and the browser
// edition's stores, the MCP server's new_project and new_project_from_example), the example not offered (/templates,
// list_examples), the MCP's System tools (check_system, simulate of a System) refused (edit_system gone, #6590); in 'dev' as before.
// The channel: the environment's (SILINX_CHANNEL; the tests' 'dev'), else the build's (scripts/build-info.mjs); the
// local server's page told by /build-channel.js.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv, startApp } from './server-helpers.js';
// (its files in the device's folder, as the product's: #7013, #7200)
process.env.SILINX_DEVICE_FOLDERS = '1';
import { EDIT_SYSTEM_GONE } from '../server/mcp-system.js';
import { unlabelled } from './mcp-label.js';
import { buildChannel, setBuildChannel, systemsOn, channelFromEnv, SYSTEMS_IN_RELEASE, SYSTEMS_OFF, TEACHING_SHOWN, teachingOn, setTeaching } from '../core/build-channel.js';
import { createRefusal, offeredExamples, SYSTEM_EXAMPLES } from '../core/project-kind.js';
import { EXAMPLE_ORDER, CIRCUIT_ORDER, PROCESSOR_ORDER } from '../core/examples.js';
// (the examples a release offers: the FPGA ones, then the Circuit versions, #5757)
const OFFERED = [...EXAMPLE_ORDER, ...CIRCUIT_ORDER];


let tmp, app;
before(async () => { tmp = await scratchEnv('silinx-system-release-'); app = await startApp(); });
after(async () => { setBuildChannel('dev'); await app?.close(); fs.rmSync(tmp, { recursive: true, force: true }); });
const { handle } = await import('../server/mcp.js');
const { channelScript } = await import('../server/build-channel.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const OFF = 'Systems are not in this release yet: it is in the development build (the site\'s dev/) until it is stable.';

test('#5202 the switch: off in a release, on in the development build; the channel the environment\'s, else the build\'s', () => {
  assert.equal(SYSTEMS_IN_RELEASE, false);
  assert.equal(SYSTEMS_OFF, OFF);
  assert.equal(buildChannel(), 'dev', 'the tests\' channel (node --test)');
  assert.equal(systemsOn(), true);
  setBuildChannel('release');
  assert.deepEqual([buildChannel(), systemsOn(), channelScript()], ['release', false, 'globalThis.SILINX_CHANNEL = "release";\n']);
  setBuildChannel('dev');
  assert.deepEqual([systemsOn(), channelScript()], [true, 'globalThis.SILINX_CHANNEL = "dev";\n']);
  assert.throws(() => setBuildChannel('beta'), /^Error: no build channel 'beta' \(dev, release\)$/);
  assert.equal(buildChannel(), 'dev');
  // the environment's: SILINX_CHANNEL, else the tests' (node --test), else none (the build's)
  assert.equal(channelFromEnv({ SILINX_CHANNEL: 'release', NODE_TEST_CONTEXT: 'child-v8' }), 'release');
  assert.equal(channelFromEnv({ SILINX_CHANNEL: 'dev' }), 'dev');
  assert.equal(channelFromEnv({ NODE_TEST_CONTEXT: 'child-v8' }), 'dev');
  assert.equal(channelFromEnv({ SILINX_CHANNEL: 'beta' }), null);
  assert.equal(channelFromEnv({}), null);
});

test('#7391 the Teaching tab\'s switch: hidden in every build until it is mature, the development build\'s too; setTeaching for its tests', () => {
  assert.equal(TEACHING_SHOWN, false);
  assert.equal(buildChannel(), 'dev');
  assert.equal(teachingOn(), false, 'the development build');
  setBuildChannel('release');
  try { assert.equal(teachingOn(), false, 'a release'); } finally { setBuildChannel('dev'); }
  setTeaching(true);
  try { assert.equal(teachingOn(), true); } finally { setTeaching(false); }
  assert.equal(teachingOn(), false);
});

test('#5202 the kinds\' rules and the examples offered, in each channel', () => {
  const all = [...EXAMPLE_ORDER, ...PROCESSOR_ORDER, ...SYSTEM_EXAMPLES];
  assert.deepEqual([createRefusal('system'), createRefusal(null, 'uart-avr'), createRefusal(null, 'blinky-pic24'), offeredExamples(all)], [null, null, null, all]);
  setBuildChannel('release');
  try {
    // (a processor board's example too, #5874: its machinery a System's)
    assert.deepEqual([createRefusal('system'), createRefusal('system', 'uart-avr'), createRefusal(null, 'uart-avr'), createRefusal(null, 'blinky-pic24')], [OFF, OFF, OFF, OFF]);
    assert.deepEqual([createRefusal(null, 'uart'), createRefusal('design'), createRefusal(null)], [null, null, null], 'the other kinds as before');
    assert.deepEqual(offeredExamples(all), EXAMPLE_ORDER);
  } finally { setBuildChannel('dev'); }
});

test('#5202 the local server in a release: /templates without the System example, a multi-device project refused; its page told the channel', async () => {
  assert.deepEqual((await app.call('GET', '/templates')).body, [...OFFERED, ...PROCESSOR_ORDER, ...SYSTEM_EXAMPLES]);
  const page = await fetch(`${app.origin}/build-channel.js`);
  assert.deepEqual([page.status, page.headers.get('content-type'), await page.text()], [200, 'text/javascript; charset=utf-8', 'globalThis.SILINX_CHANNEL = "dev";\n']);
  setBuildChannel('release');
  try {
    assert.deepEqual((await app.call('GET', '/templates')).body, OFFERED);
    for (const body of [{ name: 'Cd', kind: 'system' }, { name: 'Cd', template: 'uart-avr' }]) {
      const r = await app.call('POST', '/projects', body);
      assert.deepEqual([r.status, r.body.error], [400, OFF], JSON.stringify(body));
    }
    assert.equal(await (await fetch(`${app.origin}/build-channel.js`)).text(), 'globalThis.SILINX_CHANNEL = "release";\n');
  } finally { setBuildChannel('dev'); }
});

test('#5202 the MCP server in a release: new_project kind system, the System example, check_system, simulate of a System refused (edit_system gone); as before in the development build', async () => {
  const made = await call('new_project_from_example', { name: 'ua', example: 'uart-avr' });
  assert.equal(made.isError, false, made.text);
  setBuildChannel('release');
  try {
    const refused = async (name, args) => { const r = await call(name, args); assert.deepEqual([r.isError, r.text], [true, `${name}: ${OFF}`], name); };
    await refused('new_project', { name: 'c1', profile: 'system' });
    await refused('new_project_from_example', { name: 'c2', example: 'uart-avr' });
    await refused('check_drawing', { project: 'ua', file: 'bench/bench.circ.json' });
    // (edit_system gone, #6590: its error, in a release too)
    const gone = await call('edit_system', { project: 'ua', file: 'bench/bench.circ.json', edits: [{ action: 'remove_link', link: 'serial' }] });
    assert.deepEqual([gone.isError, gone.text], [true, `edit_system: ${EDIT_SYSTEM_GONE}`]);
    await refused('simulate', { project: 'ua' });
    await refused('simulate', { project: 'ua', top: 'bench/bench.circ.json' });
    const ex = await call('list_examples');
    assert.deepEqual(ex.data.examples.map(e => e.name), OFFERED);
    assert.doesNotMatch(ex.text, /uart-avr|multi-device project/);
    // (the boards as a circuit's parts, #5215: not listed, not placed)
    const parts = await call('circuit_parts');
    assert.equal(parts.data.parts.some((p) => p.kind === 'board'), false);
    assert.equal((await call('circuit_parts', { type: 'arduino-uno' })).isError, true);
    // (the other projects as before)
    assert.equal((await call('new_project', { name: 'f1' })).isError, false);
    assert.equal((await call('new_source', { project: 'f1', type: 'circuit', name: 'c' })).isError, false);
    const added = await call('edit_circuit', { project: 'f1', path: 'xc3s250e/src/c.circ.json', operations: [{ op: 'add', type: 'arduino-uno', at: [0, 30] }] });
    assert.deepEqual([added.isError, added.text.includes(`arduino-uno: ${OFF}`)], [true, true], added.text);
  } finally { setBuildChannel('dev'); }
  const c = await call('check_drawing', { project: 'ua', file: 'bench/bench.circ.json' });
  assert.equal(c.isError, false, c.text);
  assert.equal(c.text.split('\n').at(-1), 'Process "Check Bench" of bench.circ.json completed successfully with 1 warning(s).');
});
