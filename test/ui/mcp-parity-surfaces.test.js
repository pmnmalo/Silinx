// UI: every item of the editors' toolbars and ⋮ menus, of the Processes trees (their rows and their menus), of the Parts
// panel and of the Files page's menus has its MCP tools or its reason in core/mcp-parity-surfaces.js (#2674, #8616), as
// test/ui/mcp-parity.test.js does for the menu bar and test/ui/mcp-parity-context.test.js for the Design pane's rows: the
// drawings of every kind opened (lock-fpga's ASM chart, state diagram, Petri net, Boolean algebra, schematic, a source, the
// bench with a part package, the part's editor, the bench's Try it bar, ISim's after a simulation), the Processes trees of
// every row in the Design page and the Implementation tab on examples that show every kind of row (as the context menus'),
// the Files page's menus. An item the table does not know fails, so a new one gets its tool or its reason.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { setupUi, uiTest, makeProject } from './harness.js';
import { onBench, stopBench } from './try-device.js';
import { SURFACE_PARITY } from '../../core/mcp-parity-surfaces.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const MAJ3 = fs.readFileSync(new URL('../fixtures/parts/maj3.silinx-part.json', import.meta.url), 'utf8');

// the open document's toolbars (its ⋮ menu's items too, each under its section's title) and its Try it bar,
// '<editor> > <item>', '<editor> > ⋮ > [<section> >] <item>'; a button's label its text, else its name or tip, without
// its shortcut's '(…)'; the Parts panel's buttons and each part package's ⋮ menu, 'Parts > <item>'
const toolbarItems = (page, editor) => page.eval(async (ed) => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const clean = (s) => s.replace(/\s+/g, ' ').trim().replace(/\s*\([^()]*\)$/, '');
  const label = (b) => {
    const t = clean(b.querySelector(':scope > span:not(.tb-menu-tick):not([aria-hidden])')?.textContent || b.textContent || ''), tip = clean(b.getAttribute('aria-label') || b.title || '');
    return /[A-Za-z]{4}|[A-Z][a-z]|[A-Z]{2}/.test(t) || !tip ? t : tip;   // (an icon's glyph, abc, ⇆, 0x, A: its tip)
  };
  const doc = document.querySelector('.doc:not([hidden])'), out = new Set();
  for (const b of doc.querySelectorAll('[class*=toolbar] button, .try-bar button')) {
    if (!b.closest('.tb-more-menu') && !b.matches('.tb-more-btn, [aria-haspopup]')) out.add(`${ed} > ${label(b)}`);
  }
  for (const m of doc.querySelectorAll('.tb-more-menu')) {
    let sec = null;
    for (const c of m.children) {
      if (c.matches('.tb-menu-title')) sec = clean(c.textContent);
      else for (const b of c.matches('button') ? [c] : c.querySelectorAll('button')) out.add(`${ed} > ⋮ > ${sec ? `${sec} > ` : ''}${label(b)}`);
    }
  }
  for (const b of doc.querySelectorAll('.circ-pkg-tools button')) out.add(`Parts > ${label(b)}`);
  for (const b of doc.querySelectorAll('.circ-pkg-more')) {
    b.click();
    await sleep(50);
    const m = document.querySelector('body > .menu-popup');
    for (const x of m?.querySelectorAll('.mi .lbl') ?? []) out.add(`Parts > ${x.textContent.trim()}`);
    m?.remove();
  }
  return [...out];
}, editor);

// the Processes tree shown for every row of the Design pane (the Design page's, in its Implementation and Simulation
// views) and the Implementation tab's: 'Processes > <process>', a process's menu 'Processes > Menu > <item>', a
// hierarchy's row's (the project's, a device's) 'Processes > Row > <item>'
const processItems = (page) => page.eval(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  // (a popup menu's items, its submenus too, '<trail> > <item>'; a name, a place's or a module's, as `*`)
  const read = (menu, trail) => {
    const out = [];
    for (const row of menu.querySelectorAll(':scope > .mi')) {
      const lbl = row.querySelector('.lbl');
      const t = lbl.hasAttribute('data-no-i18n') ? '*' : lbl.textContent.trim();
      if (row.getAttribute('aria-haspopup')) {
        row.dispatchEvent(new Event('mouseenter'));
        const sub = menu.querySelector(':scope > .menu-popup');
        out.push(...(sub ? read(sub, [...trail, t]) : []));
      } else out.push([...trail, t].join(' > '));
    }
    return out;
  };
  const A = window.SilinxApp, out = new Set();
  const walk = async () => {
    for (const r of [...document.querySelectorAll('#procs .row, .task-sim-system .row')]) {
      const hier = r.classList.contains('proc-hier');
      const lbl = r.querySelector('.lbl');
      if (!hier) out.add(`Processes > ${lbl.hasAttribute('data-no-i18n') ? '*' : lbl.textContent.trim().replace(/^(Firmware): .*$/, '$1: *')}`);
      r.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 40, clientY: 40 }));
      await sleep(30);
      const m = document.querySelector('body > .menu-popup');
      if (!m) continue;
      for (const x of read(m, ['Processes', hier ? 'Row' : 'Menu'])) out.add(x);
      m.remove();
    }
  };
  for (const v of ['impl', 'sim']) {
    A.showLeftPage('design');
    A.setView(v);
    await sleep(300);
    for (const row of [...document.querySelectorAll('#hier .row')]) { row.click(); await sleep(80); await walk(); }
  }
  A.showLeftPage('impl');
  await sleep(500);
  await walk();
  A.showLeftPage('design');
  return [...out];
});

// the Files page's menus, each file's (in the project or not), 'Files > <item>', and each folder's, 'Files > Folder > <item>'
const fileItems = (page) => page.eval(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  // (a popup menu's items, its submenus too, '<trail> > <item>'; a name, a place's or a module's, as `*`)
  const read = (menu, trail) => {
    const out = [];
    for (const row of menu.querySelectorAll(':scope > .mi')) {
      const lbl = row.querySelector('.lbl');
      const t = lbl.hasAttribute('data-no-i18n') ? '*' : lbl.textContent.trim();
      if (row.getAttribute('aria-haspopup')) {
        row.dispatchEvent(new Event('mouseenter'));
        const sub = menu.querySelector(':scope > .menu-popup');
        out.push(...(sub ? read(sub, [...trail, t]) : []));
      } else out.push([...trail, t].join(' > '));
    }
    return out;
  };
  const A = window.SilinxApp, out = new Set();
  A.showLeftPage('files');
  await sleep(500);
  for (const r of [...document.querySelectorAll('#files-page tr:not(:first-child)')]) {
    r.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 40, clientY: 40 }));
    await sleep(30);
    const m = document.querySelector('body > .menu-popup');
    if (!m) continue;
    for (const x of read(m, r.classList.contains('folder-row') ? ['Files', 'Folder'] : ['Files'])) out.add(x);
    m.remove();
  }
  A.showLeftPage('design');
  return [...out];
});

const known = (seen, what) => {
  const unknown = [...seen].filter((a) => !SURFACE_PARITY[a]);
  assert.deepEqual(unknown, [], `${what} with neither a tool nor a reason in core/mcp-parity-surfaces.js:\n${unknown.join('\n')}`);
};

uiTest('#8616 every item of the editors\' toolbars and ⋮ menus, the Parts panel\'s, has its MCP tools or its reason', E, async (page) => {
  await makeProject(env, { name: 'Bars', template: 'lock-fpga', files: { 'parts/maj3.silinx-part.json': MAJ3 } });
  await page.setViewport(1440, 900);
  await page.openProject('Bars');
  const seen = new Set();
  const D = '.doc:not([hidden])';
  for (const [file, editor, sel] of [['basys2/src/timer.asm.json', 'ASM', '.asm-chart-toolbar'], ['basys2/src/lock.fsm.json', 'FSM', '.fsm-toolbar'],
    ['basys2/src/alarm.pn.json', 'Petri net', '.pn-toolbar'], ['basys2/src/digit_ok.bool.json', 'Truth table', '.tt-toolbar'],
    ['basys2/src/sync.sch.json', 'Schematic', '.se-toolbar'], ['basys2/src/top.vhd', 'Text', '.tb-more-menu'],
    ['bench.circ.json', 'Circuit', '.circ-pkg-more'], ['parts/maj3.silinx-part.json', 'Part', '.asm-toolbar']]) {
    await page.eval((p) => window.SilinxApp.openFile(p), file);
    await page.waitFor((s) => document.querySelector(s), [`${D} ${sel}`], { what: `${editor}'s toolbar` });
    for (const a of await toolbarItems(page, editor)) seen.add(a);
  }
  // (the bench's Try it bar, its run started as Try it starts it on the bench)
  await page.eval(async () => (await import('/js/circuit-try-bench.js')).tryOnBench());
  await onBench(page, { what: 'the bench\'s Try it' });
  await page.waitFor((d) => [...document.querySelectorAll(`${d} .try-bar button`)].some((b) => b.getClientRects().length), [D], { what: 'the bench\'s Try it bar', timeout: 60000 });
  for (const a of await toolbarItems(page, 'Circuit')) seen.add(a);
  await stopBench(page);
  // (ISim's, after the test bench's behavioural simulation)
  await page.setView('sim');
  await page.treeRow('#hier', 'tb_lock');
  await page.treeRow('#procs', 'Simulate Behavioral Model', { dbl: true, exact: true });
  await page.waitFor(() => document.querySelector('.doc:not([hidden]) .isim-toolbar'), [], { what: 'ISim', timeout: 120000 });
  for (const a of await toolbarItems(page, 'ISim')) seen.add(a);
  known(seen, 'toolbar and ⋮ menu items');
  // (the walk reached the gaps of #8613, #8614: the Petri net's ⋮, the truth table's, the ASM chart's)
  for (const a of ['Petri net > ⋮ > ∑ Analysis', 'Petri net > ⋮ > PNML ⇩', 'Petri net > ⋮ > PNML ⇧', 'Truth table > ⋮ > Algebra from Module…',
    'ASM > ⋮ > Arrange', 'ASM > ⋮ > Encoding > One-hot', 'FSM > ⋮ > Arrange', 'Circuit > ⋮ > Wires > Curved', 'Parts > Edit Part…',
    'Part > Try it', 'ISim > Run All', 'ISim > ⋮ > Save Wave Configuration…']) assert.ok(seen.has(a), `${a} not reached (${seen.size} items)`);
}, { timeout: 300000 });

uiTest('#8616 every item of the Processes trees and the Files page\'s menus has its MCP tools or its reason', E, async (page) => {
  const seen = new Set();
  for (const template of ['lock-fpga', 'uart-two-fpga', 'uart-fpga-pico', 'regs-zynq']) {
    const name = `Procs-${template}`;
    await makeProject(env, { name, template });
    await page.openProject(name);
    for (const a of await processItems(page)) seen.add(a);
    for (const a of await fileItems(page)) seen.add(a);
  }
  known(seen, 'Processes and Files items');
  for (const a of ['Processes > Implement Design', 'Processes > Simulate Behavioral Model', 'Processes > Build Plan', 'Processes > Connected Boards',
    'Processes > Program All', 'Processes > Menu > Process Properties…', 'Files > Open']) assert.ok(seen.has(a), `${a} not reached (${seen.size} items)`);
}, { timeout: 300000 });
