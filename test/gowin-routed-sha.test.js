// The hash of a routed design the Gowin examples' references keep (test/gowin-routed-sha.mjs, #9898): the same when the Verilog's
// lines move, another when a cell, a connection, a parameter, a place or a net changes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { routedSha } from './gowin-routed-sha.mjs';

const text = fs.readFileSync(new URL('./fixtures/gowin-pack/gates.routed.json', import.meta.url), 'utf8');
const changed = change => { const j = JSON.parse(text), m = j.modules[Object.keys(j.modules)[0]]; change(m, Object.values(m.cells)); return JSON.stringify(j); };

test('the lines of the Verilog moved, or not there: the same hash, from the text or its bytes', () => {
  assert.match(text, /"src": "[^"]*:\d+\.\d+/);
  const moved = text.replace(/("src": "[^"]*?:)(\d+)/g, (_, a, n) => a + (+n + 73));
  assert.notEqual(moved, text);
  assert.equal(routedSha(moved), routedSha(text));
  assert.equal(routedSha(Buffer.from(text)), routedSha(text));
  assert.equal(routedSha(changed((m, cells) => { for (const c of cells) delete c.attributes.src; })), routedSha(text));
});

test('anything else changed: another hash', () => {
  const was = routedSha(text), lut = cells => cells.find(c => c.type === 'LUT4' || c.parameters?.INIT);
  assert.equal(routedSha(changed(() => {})), was);
  for (const [what, change] of Object.entries({
    'a cell gone': m => { delete m.cells[Object.keys(m.cells)[0]]; },
    'a type': (m, cells) => { cells[0].type = 'OTHER'; },
    'a parameter': (m, cells) => { const c = lut(cells); c.parameters.INIT = c.parameters.INIT.replace(/[01]$/, b => 1 - b); },
    'a connection': (m, cells) => { const c = cells.find(x => Object.values(x.connections).some(b => b.length)); c.connections[Object.keys(c.connections).find(p => c.connections[p].length)] = [999999]; },
    'a place': (m, cells) => { cells.find(c => c.attributes.NEXTPNR_BEL).attributes.NEXTPNR_BEL = 'X0Y0/LUT0'; },
    'a net\'s route': m => { Object.values(m.netnames).find(n => n.attributes.ROUTING).attributes.ROUTING = ''; },
    'a net named src': m => { m.netnames.src = { hide_name: 0, bits: [1], attributes: {} }; },
  })) assert.notEqual(routedSha(changed(change)), was, what);
});
