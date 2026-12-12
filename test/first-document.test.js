// The document a new project made from an example opens on (#6786, core/first-document.js): its bench, or its top's
// circuit, or a Circuit project's first circuit; none for an example with none. Every example, and the MCP's
// new_project_from_example saying it (its `opens`).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, ROOT } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';
import { firstDocument, opensText } from '../core/first-document.js';
import { noDevice } from '../core/project-devices.js';
import { withBenchDevices } from '../core/bench-shape.js';
import { missingBench } from '../core/project-bench.js';


let tmp;
before(async () => { tmp = await scratchEnv('silinx-first-document-'); });
after(() => tmp && fs.rmSync(tmp, { recursive: true, force: true }));

test('the top\'s circuit first, then the bench (a System\'s, a single device project\'s, one of before; every project\'s, #6834), then a Circuit project\'s first', () => {
  assert.equal(firstDocument(['bench.circ.json', 'src/top.circ.json', 'src/top.vhd'], { top: 'top' }), 'src/top.circ.json');
  assert.equal(firstDocument(['bench.circ.json', 'src/sync.circ.json', 'src/safe.sch'], { top: 'safe', circuitProject: true }), 'bench.circ.json');
  assert.equal(firstDocument(['bench.circ.json', 'src/top.vhd'], { top: 'bench' }), 'bench.circ.json');
  assert.equal(firstDocument(['uno/clock.ino', 'shield/shield.circ.json'], { top: '' }), 'shield/shield.circ.json');
  assert.equal(firstDocument(['old.sys.json', 'bench.circ.json'], {}), 'bench.circ.json');   // (a System document's project: its bench)
  assert.equal(firstDocument(['src/b.circ.json', 'src/top.circ.json'], { top: 'top' }), 'src/top.circ.json');
  assert.equal(firstDocument(['src/sync.circ.json', 'src/safe.sch'], { top: 'safe' }), null);   // (an FPGA project's: only its top's)
  assert.equal(firstDocument(['src/sync.circ.json', 'src/safe.sch'], { top: 'safe', circuitProject: true }), 'src/sync.circ.json');
  assert.equal(firstDocument(['src/top.vhd', 'src/top.ucf'], { top: 'top' }), null);
  assert.equal(firstDocument(), null);
  assert.deepEqual([opensText('bench.circ.json'), opensText(null)], [' New Project opens it on bench.circ.json.', '']);
});

// each example's: its bench when it has one, its circuit when it is its top's or a Circuit project's, else none
const EXPECTED = { 'lock-circuit': 'src/sync.circ.json', 'lock-fpga': null, 'gates-fpga': null, 'blinky-fpga': null, 'blinky-circuit': null };
test('every example: its bench, its circuit, or none (an FPGA example\'s Design Summary)', () => {
  const EX = path.join(ROOT, 'examples');
  let benches = 0;
  for (const name of fs.readdirSync(EX).sort()) {
    const dir = path.join(EX, name), raw = JSON.parse(fs.readFileSync(path.join(dir, 'silinx.json'), 'utf8'));
    const files = fs.readdirSync(dir, { recursive: true }).map((f) => String(f).split(path.sep).join('/'));
    const bench = ['bench/bench.circ.json', 'shield/shield.circ.json'].find((f) => files.includes(f)) ?? null;
    // (read with its bench's devices, else those of the bench it gets when it opens, #7925: not its kind)
    const pj = withBenchDevices(raw, bench ? fs.readFileSync(path.join(dir, bench), 'utf8') : missingBench(raw, files)?.text ?? null);
    const got = firstDocument(files, { top: pj.top, circuitProject: noDevice(pj) });
    if (bench) { assert.equal(got, bench, name); benches++; } else if (name in EXPECTED) assert.equal(got, EXPECTED[name], name);
    else assert.equal(got, null, name);
  }
  assert.ok(benches >= 33, `${benches} examples with a bench`);
});

const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}

test('new_project_from_example says the document New Project opens it on: a System\'s bench, a single device project\'s, a Circuit project\'s (breadboard-circuit: the breadboard example\'s circuit, #8041), else its bench (#6834)', async () => {
  const cases = [[{ name: 'f1', example: 'adc-pmod' }, 'bench.circ.json'], [{ name: 'f2', example: 'clock-arduino' }, 'bench.circ.json'],
    [{ name: 'f3', example: 'breadboard-circuit' }, 'bench.circ.json'], [{ name: 'f4', example: 'lock-circuit' }, 'bench.circ.json'],
    [{ name: 'f5', example: 'blinky-fpga' }, 'bench.circ.json']];
  for (const [args, opens] of cases) {
    const r = await call('new_project_from_example', args);
    assert.equal(r.isError, false, r.text);
    assert.equal(r.data.opens, opens, args.example);
    const line = r.text.split('\n')[0];
    if (opens) assert.ok(line.includes(`. New Project opens it on ${opens}.`), line);
    else assert.doesNotMatch(line, /opens it on/);
  }
});
