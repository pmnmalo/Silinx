// The MCP's import_project finds the project's format in its files (#8837, core/project-software.js detectProject, as
// Import Project…'s window does): a folder and a .zip of each kind (Silinx, Xilinx ISE imported; AMD Vivado, Intel
// Quartus refused, not yet), none refused with what it looks for, a silinx.json taken over a .xise (the import too), an
// explicit format winning, two ISE projects side by side refused.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';

let tmp;
before(async () => {
  tmp = fs.realpathSync(await scratchEnv('silinx-mcp-import-detect-'));
  fs.mkdirSync(path.join(tmp, 'exchange'));
  process.env.SILINX_MCP_FOLDER = path.join(tmp, 'exchange');
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const { createZip, readZip } = await import('../core/zip.js');
const { NODE_CODEC } = await import('../server/impl-routes.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const fails = async (name, args, message) => { const r = await call(name, args); assert.equal(r.isError, true, r.text); assert.equal(r.text, `${name}: ${message}`); };
const out = (f) => path.join(tmp, 'exchange', f);
const LOOK = 'silinx.json (Silinx), a .xise (Xilinx ISE), a .xpr (AMD Vivado), a .qpf or .qsf (Intel Quartus)';

// a zip's entries written as a folder of the exchange folder, and as a zip
async function both(base, entries) {
  for (const e of entries) {
    fs.mkdirSync(path.dirname(out(`${base}/${e.path}`)), { recursive: true });
    fs.writeFileSync(out(`${base}/${e.path}`), e.data);
  }
  fs.writeFileSync(out(`${base}.zip`), await createZip(entries, NODE_CODEC));
}
const unzipped = async (f) => (await readZip(fs.readFileSync(f), NODE_CODEC)).map((e) => ({ path: e.path, data: e.data }));

let silinx, ise, ready;
// (once: the example exported as both)
const setup = () => (ready ??= (async () => {
  await ok('new_project_from_example', { name: 'gates', example: 'gates-fpga' });
  await ok('export_project', { project: 'gates', kind: 'silinx', path: out('src-silinx.zip') });
  await ok('export_project', { project: 'gates', kind: 'xilinx', path: out('src-ise.zip') });
  silinx = await unzipped(out('src-silinx.zip'));
  ise = await unzipped(out('src-ise.zip'));
})());

test('#8837 a Silinx project and a Xilinx ISE project, each from its folder and its .zip: found, imported, the format said', async () => {
  await setup();
  await both('s', silinx);
  await both('x', ise);
  for (const [from, kind, found] of [['s', 'silinx', 'Silinx project: silinx.json'], ['s.zip', 'silinx', 'Silinx project: silinx.json'],
    ['x', 'xilinx', 'Xilinx ISE project: gates.xise'], ['x.zip', 'xilinx', 'Xilinx ISE project: gates.xise']]) {
    const name = `p_${from.replace('.', '_')}`;
    const r = await ok('import_project', { name, from: out(from) });
    assert.deepEqual([r.data.kind, r.data.found, r.data.warnings], [kind, found, []], from);
    assert.match(r.text, new RegExp(`^Imported the ${kind === 'silinx' ? 'Silinx' : 'Xilinx ISE'} project as '${name}': `));
  }
});

test('#8837 AMD Vivado and Intel Quartus projects, folder and .zip: refused, not yet; none: what it looks for', async () => {
  await setup();
  const top = { path: 'top.v', data: 'module top; endmodule\n' };
  await both('v', [{ path: 'v.xpr', data: '<Project/>' }, top]);
  await both('q', [{ path: 'q.qpf', data: 'PROJECT_REVISION = "q"\n' }, { path: 'q.qsf', data: 'set_global_assignment -name TOP_LEVEL_ENTITY top\n' }, top]);
  await both('n', [top, { path: 'readme.txt', data: 'notes\n' }]);
  for (const from of ['v', 'v.zip']) await fails('import_project', { name: 'v1', from: out(from) }, 'Silinx does not read or write an AMD Vivado project (.xpr) yet.');
  for (const from of ['q', 'q.zip']) await fails('import_project', { name: 'q1', from: out(from) }, 'Silinx does not read or write an Intel Quartus project (.qpf, .qsf) yet.');
  for (const from of ['n', 'n.zip']) await fails('import_project', { name: 'n1', from: out(from) }, `No project found: Silinx looks for ${LOOK}.`);
  for (const n of ['v1', 'q1', 'n1']) assert.equal(fs.existsSync(path.join(process.env.SILINX_WORKSPACE, n)), false, `no project ${n}`);
});

test('#8837 a silinx.json and a .xise: the Silinx project taken, and said (the import too); format: xilinx the ISE project', async () => {
  await setup();
  const xise = ise.find((e) => e.path === 'gates.xise');
  await both('sx', [...silinx, xise]);
  for (const from of ['sx', 'sx.zip']) {
    const name = `sx_${from.length}`;
    const r = await ok('import_project', { name, from: out(from) });
    assert.deepEqual([r.data.kind, r.data.found], ['silinx', 'Silinx project: silinx.json (silinx.json taken over gates.xise)'], from);
    // (the Silinx project's own: its drawings kept, the .xise not imported)
    const pj = JSON.parse(fs.readFileSync(path.join(process.env.SILINX_WORKSPACE, name, 'silinx.json'), 'utf8'));
    assert.equal(pj.files.length, JSON.parse(Buffer.from(silinx.find((e) => e.path === 'silinx.json').data).toString()).files.length);
    assert.equal(fs.existsSync(path.join(process.env.SILINX_WORKSPACE, name, 'gates.xise')), false);
  }
  const r = await ok('import_project', { name: 'sx_ise', from: out('sx.zip'), format: 'xilinx' });
  assert.deepEqual([r.data.kind, r.data.found], ['xilinx', 'Xilinx ISE project: gates.xise (gates.xise taken over silinx.json)']);
  await fails('import_project', { name: 'x_s', from: out('x.zip'), format: 'silinx' }, 'No Silinx project found: no silinx.json in it.');
  await fails('import_project', { name: 'x_s', from: out('x/gates.xise'), format: 'silinx' }, `from: '<exchange folder>/x/gates.xise' is a Xilinx ISE project's .xise, not a Silinx project`);
});

test('#8837 two ISE projects side by side: refused, which one said to choose; its .xise chosen, imported', async () => {
  await setup();
  const xise = ise.find((e) => e.path === 'gates.xise');
  await both('two', [...ise, { path: 'other.xise', data: xise.data }]);
  for (const from of ['two', 'two.zip']) await fails('import_project', { name: 't1', from: out(from) }, '2 Xilinx ISE projects side by side (gates.xise, other.xise): choose one, its .xise with its sources, or a folder that holds only it.');
  const r = await ok('import_project', { name: 't_other', from: out('two/other.xise') });
  assert.deepEqual([r.data.kind, r.data.found], ['xilinx', 'Xilinx ISE project: other.xise']);
});

// #8849: the three shapes. A: a silinx.json describing its own files, a .xise beside it, a Silinx project (the .xise taken
// only if its description lists it); B: a .xise with a silinx.json of settings only (no file list), the ISE project with
// the settings merged; C: a silinx.json or a .xise alone. ISE's own outputs never imported, whichever the format.
const pjOf = (name) => JSON.parse(fs.readFileSync(path.join(process.env.SILINX_WORKSPACE, name, 'silinx.json'), 'utf8'));
const has = (name, f) => fs.existsSync(path.join(process.env.SILINX_WORKSPACE, name, f));
const OUTPUTS = [{ path: 'top.ngc', data: 'netlist' }, { path: '_xmsgs/xst.xmsgs', data: 'x' }, { path: 'top.syr', data: 'report' }];

test('#8849 B: a .xise with a silinx.json of settings, folder and .zip: the ISE project, the settings merged, ISE\'s outputs left out', async () => {
  await setup();
  const settings = { name: 'Orig', board: 'basys2', stimuli: { clk: 'clock' }, preferredLanguage: 'vhdl', impl: { optLevel: 2 } };
  await both('b', [...ise, { path: 'silinx.json', data: JSON.stringify(settings) }, ...OUTPUTS]);
  for (const from of ['b', 'b.zip']) {
    const name = `b_${from.length}`;
    const r = await ok('import_project', { name, from: out(from) });
    assert.deepEqual([r.data.kind, r.data.found, r.data.warnings], ['xilinx', 'Xilinx ISE project: gates.xise (silinx.json\'s settings with it)', []], from);
    const pj = pjOf(name);
    assert.deepEqual([pj.board, pj.stimuli, pj.impl.optLevel], ['basys2', { clk: 'clock' }, 2], `${from}: the settings merged`);
    for (const o of OUTPUTS) assert.equal(has(name, o.path), false, `${from}: ${o.path} left out`);
  }
});

test('#8849 A: a Silinx project with a .xise beside it, folder and .zip: the Silinx project, the .xise taken only if listed, ISE\'s outputs left out', async () => {
  await setup();
  const xise = ise.find((e) => e.path === 'gates.xise');
  const desc = JSON.parse(Buffer.from(silinx.find((e) => e.path === 'silinx.json').data).toString());
  const listing = { ...desc, files: [...desc.files, { path: 'gates.xise', lang: 'other', role: 'other' }] };
  await both('a1', [...silinx, xise, ...OUTPUTS]);
  await both('a2', [...silinx.filter((e) => e.path !== 'silinx.json'), { path: 'silinx.json', data: JSON.stringify(listing) }, xise]);
  for (const from of ['a1', 'a1.zip', 'a2', 'a2.zip']) {
    const name = `a_${from.replace('.', '_')}`;
    const r = await ok('import_project', { name, from: out(from) });
    assert.deepEqual([r.data.kind, r.data.found], ['silinx', 'Silinx project: silinx.json (silinx.json taken over gates.xise)'], from);
    assert.equal(has(name, 'gates.xise'), from.startsWith('a2'), `${from}: the .xise ${from.startsWith('a2') ? 'listed, imported' : 'not listed, left out'}`);
    for (const o of OUTPUTS) assert.equal(has(name, o.path), false, `${from}: ${o.path} left out`);
  }
});

test('#8849 C: a silinx.json of settings alone is a Silinx project; a .xise alone an ISE one; format: xilinx on A merges the silinx.json\'s settings', async () => {
  await setup();
  await both('c', [{ path: 'silinx.json', data: JSON.stringify({ board: 'basys2' }) }, { path: 'src/top.vhd', data: 'entity top is end;\n' }]);
  for (const from of ['c', 'c.zip']) {
    const r = await ok('import_project', { name: `c_${from.length}`, from: out(from) });
    assert.deepEqual([r.data.kind, r.data.found], ['silinx', 'Silinx project: silinx.json'], from);
  }
  // (the ISE project, the Silinx project's settings with it: its board, which an ISE project alone has not)
  await both('ax', [...silinx, ise.find((e) => e.path === 'gates.xise'), ...ise.filter((e) => e.path !== 'gates.xise' && !silinx.some((s) => s.path === e.path))]);
  for (const from of ['ax', 'ax.zip']) {
    const name = `ax_${from.length}`;
    const r = await ok('import_project', { name, from: out(from), format: 'xilinx' });
    assert.equal(r.data.kind, 'xilinx', from);
    assert.equal(r.data.board, 'basys2', `${from}: the board merged`);
  }
  assert.equal((await ok('import_project', { name: 'x_alone', from: out('x.zip') })).data.board, null);
});
