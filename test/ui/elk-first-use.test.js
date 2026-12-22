// UI: ELK, the schematics' layout library (1.6 MB), loaded at its first use and not with the page (#9577, web/js/elk.js):
// none asked for by a start and an open project; Convert to Schematic waits for it, and so does Rearrange Schematic, its
// script fetched once: the drawings those ELK lays out in Node (the MCP server's way), not the columns drawn without it.
// No warning.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import ELK from 'elkjs/lib/elk.bundled.js';
import { setupUi, uiTest, makeProject } from './harness.js';
import { convertModuleToSchematic } from '../../core/hdl-to-sch.js';
import { beautifySheet } from '../../core/schbeautify-sheet.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const FILE = 'xc3s250e/src/gates.vhd';
const TEXT = `library ieee;
use ieee.std_logic_1164.all;

entity gates is
  port (a, b, c, d, e : in std_logic; y, z : out std_logic);
end gates;

architecture rtl of gates is
  signal p, q, r : std_logic;
begin
  p <= a and b;
  q <= c or d;
  r <= p xor q;
  y <= r and e;
  z <= q or e;
end rtl;
`;
const elk = new ELK(), layout = (g) => elk.layout(g);
const placed = (doc) => ({ symbols: doc.symbols.map((s) => [s.type, s.x, s.y]), ports: doc.ports.map((p) => [p.name, p.x, p.y]), wires: doc.wires.map((w) => w.points) });
// (the browser's list of resources holds 250, fewer than the page's modules: emptied once the project is open)
const fetched = (page) => page.eval(() => performance.getEntriesByType('resource').map((r) => new URL(r.name).pathname).filter((p) => p.startsWith('/vendor/elk/')));

const TIDY = 'xc3s250e/src/tidy.sch.json';
const ED = '.doc:not([hidden]) .sch-editor';

uiTest('#9577 ELK is loaded by the first drawing laid out, once: Convert to Schematic and Rearrange Schematic drawn with it', E, async (page) => {
  const convert = (opts) => convertModuleToSchematic({ sources: [{ path: FILE, text: TEXT, lang: 'vhdl', role: 'design' }], module: 'gates', exists: () => false, ...opts });
  const withElk = (await convert({ layout })).doc, columns = { ...(await convert({})).doc, name: 'tidy' };
  delete columns.generatedFile;   // (gates.vhd's: tidy is a drawing of its own)
  assert.notDeepEqual(placed(withElk), placed(columns), 'the two layouts differ: the test tells them apart');
  await makeProject(env, { name: 'ElkPj', files: { [FILE]: TEXT, [TIDY]: JSON.stringify(columns) } });
  await page.openProject('ElkPj');
  assert.deepEqual(await page.eval(() => [typeof window.ELK, document.querySelectorAll('script[src*="elk"]').length]), ['undefined', 0], 'not at start-up');
  await page.eval(() => performance.clearResourceTimings());

  const shown = () => page.eval(() => window.Silinx.active.schEditor.getDoc());
  await page.eval(async () => { await (await import('/js/drawings.js')).convertToSchematic('gates'); });
  await page.waitFor(() => window.Silinx.active?.id === 'sch:xc3s250e/src/gates.sch.json' && window.Silinx.active.schEditor?.getDoc().symbols.length === 5, [], { what: 'converted' });
  assert.deepEqual(placed(await shown()), placed(withElk));
  assert.deepEqual(await fetched(page), ['/vendor/elk/elk.bundled.js']);

  // a drawing laid out in columns, rearranged
  const tidied = structuredClone(columns);
  await beautifySheet(tidied, { modules: {}, layout });
  await page.eval((f) => window.SilinxApp.openSch(f), TIDY);
  await page.waitFor((f) => window.Silinx.active?.id === `sch:${f}` && window.Silinx.active.schEditor?.getDoc().symbols.length === 5, [TIDY], { what: 'the columns open' });
  assert.deepEqual(placed(await shown()).symbols, placed(columns).symbols);
  await page.click(`${ED} .se-btn[data-act=more]`);
  await page.click(`${ED} .se-toolbar [data-act=relayout]`);
  await page.waitFor((was) => JSON.stringify(window.Silinx.active.schEditor.getDoc().symbols.map((s) => [s.type, s.x, s.y])) !== was, [JSON.stringify(placed(columns).symbols)], { what: 'laid out again' });
  assert.deepEqual(placed(await shown()), placed(tidied));
  assert.deepEqual(await fetched(page), ['/vendor/elk/elk.bundled.js'], 'once');
  assert.doesNotMatch(await page.consoleText(), /WARNING|ERROR/);
});
