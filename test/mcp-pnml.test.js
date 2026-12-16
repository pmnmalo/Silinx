// The MCP server's PNML (#8613, server/mcp-pnml.js: the Petri net editor's ⋮ ▸ PNML ⇩ and PNML ⇧): lock-fpga's alarm net
// exported into the exchange folder as the editor's toPnml writes it, imported back in place of another net (its name,
// language and generated file kept, its HDL made again, a version kept first), a DTD and the wrong kinds of file refused
// through the import gate, a file there already kept unless replace; each refusal with its reason.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { normalizePetri, toPnml } from '../core/petri.js';

let tmp, ex;
before(async () => {
  tmp = fs.realpathSync(await scratchEnv('silinx-mcp-pnml-'));
  ex = path.join(tmp, 'exchange');
  process.env.SILINX_MCP_FOLDER = ex;
  fs.mkdirSync(ex, { recursive: true });
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (args) => { const r = await call('pnml', args); assert.equal(r.isError, false, r.text); return r; };
const fails = async (args, message) => { const r = await call('pnml', args); assert.equal(r.isError, true, r.text); assert.equal(r.text, `pnml: ${message}`); };
const ALARM = 'basys2/src/alarm.pn.json';
const read = (f) => fs.readFileSync(path.join(P.projectDir('l'), f), 'utf8');

test('#8613 pnml export: the net as the editor\'s PNML ⇩ writes it, into the exchange folder; a file there kept unless replace', async () => {
  await call('new_project_from_example', { name: 'l', example: 'lock-fpga' });
  const net = normalizePetri(JSON.parse(read(ALARM)));
  const r = await ok({ action: 'export', project: 'l', path: ALARM });
  assert.equal(r.text, 'alarm.pnml written: the PNML of basys2/src/alarm.pn.json (4 place(s), 5 transition(s), 10 arc(s))');
  assert.equal(fs.readFileSync(path.join(ex, 'alarm.pnml'), 'utf8'), toPnml(net));
  assert.deepEqual({ ...r.data, untrusted: undefined }, { untrusted: undefined, project: 'l', path: ALARM, file: 'alarm.pnml', bytes: Buffer.byteLength(toPnml(net)) });
  await fails({ action: 'export', project: 'l', path: ALARM }, 'file: \'alarm.pnml\' is in the exchange folder already (replace: true replaces it)');
  await ok({ action: 'export', project: 'l', path: ALARM, replace: true });
  await ok({ action: 'export', project: 'l', path: ALARM, file: 'copy.xml' });
  await fails({ action: 'export', project: 'l', path: ALARM, file: 'net.txt' }, 'file: \'net.txt\' is no PNML file (.pnml or .xml)');
  await fails({ action: 'export', project: 'l', path: ALARM, file: '../out.pnml' }, 'file: \'../out.pnml\' is outside the exchange folder (SILINX_MCP_FOLDER sets another)');
  await fails({ action: 'export', project: 'l', path: 'basys2/src/lock.fsm.json' }, 'basys2/src/lock.fsm.json: not a Petri net (.pn.json)');
  await fails({ action: 'export', project: 'l', path: 'basys2/src/none.pn.json' }, 'no file \'basys2/src/none.pn.json\' in the project \'l\'');
});

test('#8613 pnml import: a PNML net in place of the net, its name, language and generated file kept, its HDL made again, a version first', async () => {
  // (another net of the project, new, its HDL in Verilog: the alarm's PNML read into it)
  assert.equal((await call('new_source', { project: 'l', type: 'petri', name: 'other', language: 'verilog' })).isError, false);
  const gen = JSON.parse(read('basys2/src/other.pn.json')).generatedFile;
  const before = (await call('versions', { action: 'list', project: 'l' })).data.versions.length;
  const r = await ok({ action: 'import', project: 'l', path: 'basys2/src/other.pn.json', file: 'alarm.pnml' });
  assert.match(r.text, /^basys2\/src\/other\.pn\.json replaced by the PNML net of alarm\.pnml: 4 place\(s\), 5 transition\(s\), 10 arc\(s\)/);
  const got = normalizePetri(JSON.parse(read('basys2/src/other.pn.json'))), alarm = normalizePetri(JSON.parse(read(ALARM)));
  assert.equal(got.name, 'other');
  assert.equal(got.lang, 'verilog');
  assert.equal(got.generatedFile, gen);
  assert.deepEqual(got.places.map((p) => [p.name, p.tokens]), alarm.places.map((p) => [p.name, p.tokens]));
  assert.deepEqual(got.transitions.map((t) => t.name), alarm.transitions.map((t) => t.name));
  assert.equal(r.data.places, 4);
  assert.equal(r.data.hdl.file, 'basys2/src/other.v');
  assert.match(read('basys2/src/other.v'), /module other[\s\S]*alarmed/);   // (its HDL the alarm's places now)
  // (a version kept before it, as import_source's: before an import)
  const v = (await call('versions', { action: 'list', project: 'l' })).data.versions;
  assert.equal(v.length, before + 1);
  assert.equal(v[0].reason, 'before-import');
});

test('#8613 pnml import refused: no file, a DTD and the wrong kind through the import gate, not a net; nothing written', async () => {
  const was = read(ALARM);
  fs.writeFileSync(path.join(ex, 'evil.pnml'), '<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a "b">]><pnml/>');
  fs.writeFileSync(path.join(ex, 'net.txt'), '<pnml/>');
  await fails({ action: 'import', project: 'l', path: ALARM, file: 'evil.pnml' }, 'PNML: evil.pnml: XML with a DTD (<!DOCTYPE>): external entities and entity expansion are not accepted');
  await fails({ action: 'import', project: 'l', path: ALARM, file: 'net.txt' }, 'PNML: net.txt: not a PNML file (.pnml or .xml)');
  await fails({ action: 'import', project: 'l', path: ALARM, file: 'none.pnml' }, 'file: no file \'none.pnml\' in the exchange folder');
  await fails({ action: 'import', project: 'l', path: 'basys2/src/lock.fsm.json', file: 'alarm.pnml' }, 'basys2/src/lock.fsm.json: not a Petri net (.pn.json)');
  assert.equal(read(ALARM), was);
});
