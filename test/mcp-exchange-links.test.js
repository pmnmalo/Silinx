// The exchange folder's symbolic links (server/mcp-transfer.js exchangePath, writeExchange): a file the MCP server's
// tools write there is a new one (`wx`), or a replace's new file renamed over it, never written through a link; a link
// as the file itself, or one on the way that leads nowhere, refused whatever it names, for each tool that writes there:
// pnml export, export_part of a part package and of a KiCad library. A link inside the folder that leads into it still
// works (mcp-transfer.test.js).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';

let tmp, ex, away;
const FIX = new URL('./fixtures/parts/maj3.silinx-part.json', import.meta.url);
before(async () => {
  tmp = fs.realpathSync(await scratchEnv('silinx-mcp-exchange-links-'));
  ex = path.join(tmp, 'exchange');
  away = path.join(tmp, 'home');
  process.env.SILINX_MCP_FOLDER = ex;
  fs.mkdirSync(ex, { recursive: true });
  fs.mkdirSync(away);
  fs.writeFileSync(path.join(ex, 'maj3.silinx-part.json'), fs.readFileSync(FIX, 'utf8'));
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const { writeExchange } = await import('../server/mcp-transfer.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const fails = async (name, args, message) => { const r = await call(name, args); assert.equal(r.isError, true, r.text); assert.equal(r.text, `${name}: ${message}`); };
const LINK = f => `file: '${f}' is a symbolic link, which no tool follows in the exchange folder`;
// a link in the exchange folder to a hidden file outside that does not exist (a shell's start-up file)
const dangling = (rel, target = '.zshenv') => { fs.mkdirSync(path.dirname(path.join(ex, rel)), { recursive: true }); fs.symlinkSync(path.join(away, target), path.join(ex, rel)); };
const nothingOutside = () => assert.deepEqual(fs.readdirSync(away), []);

test('a dangling link in the exchange folder: no tool writes through it (pnml export, export_part of a package and of a KiCad library)', { skip: process.platform === 'win32' && 'symbolic links need privileges on Windows' }, async () => {
  await ok('new_project_from_example', { name: 'l', example: 'lock-fpga' });
  await ok('import_part', { project: 'l', file: 'maj3.silinx-part.json' });
  dangling('course/net.pnml');
  for (const replace of [false, true]) await fails('pnml', { action: 'export', project: 'l', path: 'basys2/src/alarm.pn.json', file: 'course/net.pnml', replace }, LINK('course/net.pnml'));
  dangling('course/p.silinx-part.json');
  for (const replace of [false, true]) await fails('export_part', { file: 'course/p.silinx-part.json', part: 'maj3', project: 'l', replace }, LINK('course/p.silinx-part.json'));
  dangling('lib.kicad_sym', '.config');
  for (const replace of [false, true]) await fails('export_part', { file: 'lib.kicad_sym', ics: ['7400'], replace }, LINK('lib.kicad_sym'));
  nothingOutside();
  // a dangling link on the way to the file: refused too
  fs.symlinkSync(path.join(away, '.local'), path.join(ex, 'gone'));
  await fails('export_part', { file: 'gone/p.silinx-part.json', part: 'maj3', project: 'l' }, LINK('gone/p.silinx-part.json'));
  nothingOutside();
});

test('a link to a file in the exchange folder: refused as the file written, never written through', { skip: process.platform === 'win32' && 'symbolic links need privileges on Windows' }, async () => {
  fs.writeFileSync(path.join(ex, 'real.kicad_sym'), 'kept');
  fs.symlinkSync(path.join(ex, 'real.kicad_sym'), path.join(ex, 'alias.kicad_sym'));
  await fails('export_part', { file: 'alias.kicad_sym', ics: ['7400'], replace: true }, LINK('alias.kicad_sym'));
  assert.equal(fs.readFileSync(path.join(ex, 'real.kicad_sym'), 'utf8'), 'kept');
  // the file itself is written, and replaced
  await ok('export_part', { file: 'real.kicad_sym', ics: ['7400'], replace: true });
  assert.match(fs.readFileSync(path.join(ex, 'real.kicad_sym'), 'utf8'), /^\(kicad_symbol_lib/);
});

test('writeExchange: a new file only, or a replace that renames a new file over it (a link put there replaced, its target untouched)', { skip: process.platform === 'win32' && 'symbolic links need privileges on Windows' }, async () => {
  const f = path.join(ex, 'w.txt'), target = path.join(away, 'target.txt');
  await writeExchange(f, 'one');
  await assert.rejects(writeExchange(f, 'two', { taken: 'there already' }), { message: 'there already' });
  assert.equal(fs.readFileSync(f, 'utf8'), 'one');
  // a link put there after the checks: wx does not follow it; a replace renames over the link itself
  fs.symlinkSync(target, path.join(ex, 'late.txt'));
  await assert.rejects(writeExchange(path.join(ex, 'late.txt'), 'x', { taken: 'there already' }), { message: 'there already' });
  assert.equal(fs.existsSync(target), false);
  await writeExchange(path.join(ex, 'late.txt'), 'y', { replace: true });
  assert.equal(fs.lstatSync(path.join(ex, 'late.txt')).isSymbolicLink(), false);
  assert.equal(fs.readFileSync(path.join(ex, 'late.txt'), 'utf8'), 'y');
  assert.equal(fs.existsSync(target), false);
  assert.deepEqual(fs.readdirSync(ex).filter(n => n.endsWith('.tmp')), []);
});
