// When a lone FPGA's netlist model is out of date in the MCP (#8118, server/own-model.js modelOutOfDate), its flow not run:
// a file newer than the netlist among those its build reads: its HDL, the Library's (lib/), its constraints, a drawing's HDL
// (made again before try_it runs, server/mcp-drawing-check.js), a drawing with no HDL file, a header, a memory image; not a
// test bench, nor its bench; another device.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';

const NET = 'build/netgen/synthesis/top_synthesis.vhd';
let tmp, P, call, modelOutOfDate, checkBeforeTool;
before(async () => {
  tmp = await scratchEnv('silinx-own-model-date-');
  P = await import('../server/projects.js');
  ({ modelOutOfDate } = await import('../server/own-model.js'));
  ({ checkBeforeTool } = await import('../server/mcp-drawing-check.js'));
  const { handle } = await import('../server/mcp.js');
  call = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })).result; assert.equal(r.isError, false, r.content[0].text); };
  await call('new_project_from_example', { name: 't', example: 'traffic-fpga' });
  const put = (f, text) => call('write_file', { project: 't', path: f, text });
  await put('lib/shared.vhd', 'library ieee;\nuse ieee.std_logic_1164.all;\nentity shared is port (a : in std_logic; y : out std_logic); end shared;\narchitecture rtl of shared is begin y <= a; end rtl;\n');
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const full = f => path.join(tmp, 'ws', 't', f);
const write = (f, text) => { fs.mkdirSync(path.dirname(full(f)), { recursive: true }); fs.writeFileSync(full(f), text); };
const at = (f, s) => { const d = new Date(Date.now() + s * 1000); fs.utimesSync(full(f), d, d); };
// every file older than the netlist
async function made() {
  write(NET, '-- netlist\n');
  for (const f of await P.fileTree('t')) at(f, -100);
  at(NET, -50);
}
const stale = async (device = null) => { const pj = await P.readProject('t'); return modelOutOfDate('t', pj, { device: device ?? pj.device }, NET); };
const listed = async re => { const f = (await P.readProject('t')).files.find(x => re.test(x.path)); assert.ok(f, String(re)); return f.path; };

test('#8118 a model up to date; out of date once a source, a Library module or the constraints are newer, or on another device', async () => {
  await made();
  assert.equal(await stale(), false);
  for (const f of [await listed(/timer\.vhd$/), await listed(/^lib\/shared\.vhd$/), (await P.readProject('t')).constraints]) {
    at(f, 0);
    assert.equal(await stale(), true, f);
    at(f, -100);
    assert.equal(await stale(), false, f);
  }
  assert.equal(await stale({ ...(await P.readProject('t')).device, speed: '-5' }), true);
});

test('#8118 a test bench or the bench newer: the model still up to date', async () => {
  await made();
  const tb = (await P.readProject('t')).files.find(f => f.role === 'sim').path;
  for (const f of [tb, 'bench.circ.json']) { at(f, 0); assert.equal(await stale(), false, f); }
});

test('#8118 a drawing changed in the project\'s folder: its HDL made again before try_it, the model out of date', async () => {
  await made();
  const hdl = await listed(/traffic\.vhd$/), fsm = hdl.replace(/\.vhd$/, '.fsm.json');
  const m = JSON.parse(fs.readFileSync(full(fsm), 'utf8'));
  assert.equal(m.generatedFile, hdl);
  m.states[1].outputs.phase = '5';
  fs.writeFileSync(full(fsm), JSON.stringify(m, null, 2));
  assert.ok((await checkBeforeTool('try_it', { project: 't' })).some(l => l.startsWith(`${hdl} updated from ${fsm}`)));
  assert.equal(await stale(), true);
  // (its layout alone: its HDL as it was, the model too)
  await made();
  m.states[1].x += 20;
  fs.writeFileSync(full(fsm), JSON.stringify(m, null, 2));
  await checkBeforeTool('try_it', { project: 't' });
  assert.equal(await stale(), false);
});

test('#8118 what the build reads beside its HDL list: a drawing with no HDL file, a header, a memory image', async () => {
  const dir = path.posix.dirname(await listed(/timer\.vhd$/));
  for (const [f, text] of [[`${dir}/extra.tt.json`, '{ "kind": "tt", "name": "extra" }'], [`${dir}/defs.vh`, '`define N 3\n'], [`${dir}/rom.mem`, '00\n']]) {
    write(f, text);
    await made();
    assert.equal(await stale(), false, f);
    at(f, 0);
    assert.equal(await stale(), true, f);
    fs.rmSync(full(f));
  }
});
