// A truth table of too many values (more than 2^21 in all, outputs × 2^inputs, #11424) is refused before any of its columns is
// filled (#11803): a file of a few KB that names 1000 outputs took 2 GB of memory to be refused. Each way in is run in a process
// of its own with a small heap, where filling the columns ends it: a drawing's HDL, the editor's document and its changes, Try it,
// a virtual chip, the reactive model, live sharing, and the MCP's tools. What the table keeps meanwhile: the rows its file gives.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { normalizeTable, normColumn, shapeTable, validateTable } from '../core/logic.js';
import { deleteColumn } from '../core/logic-columns.js';

const names = (c, n) => Array.from({ length: n }, (_, i) => `${c}${i}`);
const table = (nIn, nOut, rows = {}) => ({ version: 1, name: 'big', inputs: names('a', nIn), outputs: names('o', nOut), table: rows, exprs: {}, form: 'sop', lang: 'vhdl' });
const over = (n) => `the truth table has ${n} values (outputs × 2^inputs), more than the limit of 2097152`;
const HEAD = `const names = ${names}; const table = ${table};\nconst core = (f) => import(new URL('core/' + f, ${JSON.stringify(new URL('../', import.meta.url).href)}).href);\n`;

/** What `code` (a module's text, given table() and core(file)) says in a process with a heap of `mb` MB. */
function small(mb, code, env = {}) {
  const r = spawnSync(process.execPath, [`--max-old-space-size=${mb}`, '--input-type=module', '-e', `${HEAD}const said = await (async () => { ${code} })();\nprocess.stdout.write('\\n@' + JSON.stringify(said));`],
    { encoding: 'utf8', timeout: 120000, maxBuffer: 1 << 26, env: { ...process.env, ...env } });
  assert.equal(r.status, 0, `ended: ${r.signal ?? r.status} ${/FATAL ERROR.*/.exec(r.stderr)?.[0] ?? r.stderr.slice(-600)}`);
  return JSON.parse(r.stdout.slice(r.stdout.lastIndexOf('\n@') + 2));
}

test('#11803 a drawing\'s HDL of a table of too many values: refused in a heap of 64 MB, of 65,536,000 values and of 100 times more', () => {
  const code = (n) => `return (await core('view-hdl.js')).viewHdl('src/big.bool.json', JSON.stringify(table(16, ${n}))).errors;`;
  assert.deepEqual(small(64, code(1000)), [`src/big.bool.json: ${over(65536000)}`]);
  assert.deepEqual(small(64, code(100000)), [`src/big.bool.json: ${over(6553600000)}`]);
});

test('#11803 the other ways in: the editor\'s document and its changes, Try it, a virtual chip, the reactive model, live sharing', () => {
  const r = small(96, `
    const L = await core('logic.js'), C = await core('logic-columns.js'), Y = await import(${JSON.stringify(import.meta.resolve('yjs'))}), M = await core('collab-model.js');
    const m = table(16, 1000, { o0: '01-1' }), refused = (f) => { try { f(); return null; } catch (e) { return e.message; } };
    const doc = L.normalizeTable(m), shared = new Y.Doc();
    M.putDrawing(shared, 'src/big.bool.json', doc);
    const back = M.drawingModel(shared, 'src/big.bool.json').model;
    return {
      errors: L.validateTable(doc).map((e) => e.message), saved: JSON.stringify(doc).length < 100000,
      moved: refused(() => L.moveColumn(doc, 'outputs', 0, 5)), added: refused(() => C.insertColumn(doc, 'outputs', 0)),
      two: L.shapeTable(doc, doc.inputs.slice(0, 2), ['o0', 'o1']).table,
      tried: (await core('table-try.js')).prepareTableTry(m).errors, chip: (await core('circuit-live-model.js')).tableChipModel(m).reason,
      reactive: (await core('reactive-from.js')).tableToReactive(m).errors, shared: [back.outputs.length, back.table.o0, back.table.o1],
    };`);
  const e = over(65536000);
  assert.deepEqual({ ...r, tried: undefined, chip: undefined, reactive: undefined }, { errors: [e], saved: true, moved: e, added: over(1001 * 65536), two: { o0: '0000', o1: '0000' },
    tried: undefined, chip: undefined, reactive: undefined, shared: [1000, '01X1', ''] });
  for (const s of [r.tried, r.chip, r.reactive].map((x) => JSON.stringify(x))) assert.ok(s.includes(e), s);
});

test('#11803 the MCP\'s tools: a table of 65,536,000 values in a project refused in a heap of 200 MB, its file as it was', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-table-values-'));
  fs.mkdirSync(path.join(dir, 'cfg'));
  try {
    const r = small(200, `
      const at = (f) => new URL(f, ${JSON.stringify(new URL('../', import.meta.url).href)}).href;
      const server = await import(at('server/mcp.js')), P = await import(at('server/projects.js')), { call: tool } = (await import(at('test/mcp-tools.js'))).mcpTools(server.handle);
      const call = async (...a) => { const r = await tool(...a); return [r.isError, r.text]; };
      const made = await call('new_project_from_example', { name: 'big', example: 'traffic-fpga' }), path = 'basys2/src/lamps.bool.json', text = JSON.stringify(table(16, 1000));
      await P.writeFile('big', path, text);
      return { made: made[0], logic: await call('set_output_logic', { project: 'big', path, output: 'o0', form: 'pos' }), results: await call('related_view', { project: 'big', path, view: 'results' }),
        schematic: await call('related_view', { project: 'big', path, view: 'schematic' }), kept: await P.readFile('big', path) === text };`,
    { SILINX_WORKSPACE: path.join(dir, 'ws'), SILINX_CONFIG_DIR: path.join(dir, 'cfg') });
    assert.equal(r.made, false);
    assert.deepEqual(r.logic, [true, `set_output_logic: basys2/src/lamps.bool.json: ${over(65536000)}`]);
    for (const x of [r.results, r.schematic]) { assert.equal(x[0], true); assert.ok(x[1].endsWith(over(65536000)), x[1]); }
    assert.equal(r.kept, true);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('#11803 a table of too many values keeps the rows its file gives, the others read as 0 once it is small enough again; one within the limit is filled as before', () => {
  const big = normalizeTable(table(10, 2049, { o0: '1-0z1', o1: '1'.repeat(1030) }));
  assert.deepEqual([big.table.o0, big.table.o1.length, big.table.o2], ['1X001', 1024, '']);
  assert.deepEqual(normalizeTable(big), big);
  const cut = deleteColumn(big, 'outputs', 2048);
  assert.deepEqual(validateTable(cut), []);
  assert.deepEqual([cut.table.o0, cut.table.o1, cut.table.o2], ['1X001'.padEnd(1024, '0'), '1'.repeat(1024), '0'.repeat(1024)]);
  assert.deepEqual(shapeTable(big, big.inputs, ['o0']).table, { o0: '1X001'.padEnd(1024, '0') });
  // (the column's text as it was read before: a character of no value 0, - as X, the letter case ignored, cut to its rows)
  const before = (col, n) => { const s = String(col ?? '').toUpperCase().replace(/-/g, 'X'); let out = ''; for (let r = 0; r < 1 << n; r++) out += '10X'.includes(s[r] || ' ') ? s[r] : '0'; return out; };
  for (const col of [undefined, null, '', 'x-1', '10', '1011010111', 'aß1\u{1F600}1', 101, '1 1\n1']) for (const n of [1, 2, 3, 5]) assert.equal(normColumn(col, n), before(col, n), `${col} ${n}`);
});
