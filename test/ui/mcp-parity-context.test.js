// UI: every item of the context menus and every Properties field of a device has its MCP tools or its reason in
// core/mcp-parity-context.js (#2674, #7729), as test/ui/mcp-parity.test.js does for the menu bar: the Design pane's rows'
// menus walked (their submenus too, a place's name as `*`) in its Design and Simulation views, on examples that show every
// kind of row (a single device's drawings of every kind, lock-fpga; a Library and two FPGAs, uart-two-fpga; an FPGA and a
// microcontroller, uart-fpga-pico; a Zynq's PS, regs-zynq); each device's Properties… (its fields, its interfaces'
// buttons) and the bench's part menu on its parts. An item the table does not know fails, so a new one gets its tool or
// its reason.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { CONTEXT_PARITY, PROPERTY_PARITY } from '../../core/mcp-parity-context.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const CED = '.doc:not([hidden]) .circuit-editor';

// the Design pane's rows' menus, 'Row > <kind> > <item>' (a submenu's 'Row > <kind> > <submenu> > <item>'), in the view shown
const rowItems = (page) => page.eval(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const KINDS = { project: 'Project', library: 'Library', device: 'Device', node: 'Device', m: 'Module', nf: 'File', ps: 'PS' };
  const read = (menu, trail) => {
    const out = [];
    for (const row of menu.querySelectorAll(':scope > .mi')) {
      const lbl = row.querySelector('.lbl');
      const t = lbl.hasAttribute('data-no-i18n') ? '*' : lbl.textContent.trim();   // (a name: a place's, a module's)
      if (row.getAttribute('aria-haspopup')) {
        row.dispatchEvent(new Event('mouseenter'));
        const sub = menu.querySelector(':scope > .menu-popup');
        out.push(...(sub ? read(sub, [...trail, t]) : []));
      } else out.push([...trail, t].join(' > '));
    }
    return out;
  };
  const out = [];
  for (const row of document.querySelectorAll('#hier .row')) {
    const key = row.dataset.key || '', prefix = (key.match(/^[a-z]+/i) || [key])[0];
    row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 40, clientY: 40 }));
    await sleep(50);
    const m = document.querySelector('body > .menu-popup');
    if (!m) continue;
    out.push(...read(m, ['Row', KINDS[prefix] ?? prefix]));
    m.remove();
  }
  return out;
});

// the View menu's Design or Simulation view shown
const view = (page, label) => page.eval(async (l) => {
  const v = window.Silinx.menus.find((m) => m.label === 'View');
  (typeof v.items === 'function' ? v.items() : v.items).find((i) => i?.label === l)?.action();
  await new Promise((r) => setTimeout(r, 300));
}, label);

// each device's Properties… (the bench opened, its part's side panel): its fields' labels, its interfaces' buttons; then the
// bench's part menu on each of its parts, 'Part > <item>'
const deviceItems = (page) => page.eval(async (ced) => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (f, ms = 20000) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(100)) { const v = f(); if (v) return v; } return null; };
  const fields = new Set(), parts = new Set();
  for (const row of document.querySelectorAll('#hier .row[data-key^="node:"], #hier .row[data-key="device"]')) {
    row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 40, clientY: 40 }));
    const mi = await until(() => [...document.querySelectorAll('body > .menu-popup .mi')].find((x) => x.textContent.trim() === 'Properties…'), 2000);
    if (!mi) { document.querySelector('body > .menu-popup')?.remove(); continue; }
    mi.click();
    // (its node's block: the side panel's title 'Device <name>', its fields and buttons up to the next title)
    const title = await until(() => [...document.querySelectorAll(`${ced} .circ-lib-title`)].find((t) => /^Device /.test(t.textContent.trim())));
    if (!title) continue;
    for (let el = title.nextElementSibling; el && !el.classList.contains('circ-lib-title'); el = el.nextElementSibling) {
      for (const l of [el, ...el.querySelectorAll('label.asm-field')].filter((x) => x.matches?.('label.asm-field') && x.querySelector(':scope > .circ-node-in'))) fields.add(l.querySelector('span').textContent.trim());
      for (const b of [el, ...el.querySelectorAll('button')].filter((x) => x.matches?.('button'))) fields.add(b.textContent.trim());
    }
  }
  // (the bench's part menu: a right-click on each part of its canvas, at its middle; not the Parts panel's pictures)
  const ed = document.querySelector(ced), ids = new Set();
  for (const g of [...(ed?.querySelectorAll('svg.circ-canvas [data-kind=part]') ?? [])]) {
    const r = g.getBoundingClientRect();
    if (!r.width || ids.has(g.dataset.id) || ids.size >= 40) continue;
    ids.add(g.dataset.id);
    g.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 }));
    const m = document.querySelector('body > .menu-popup');
    if (!m) continue;
    for (const x of m.querySelectorAll('.mi .lbl')) parts.add(`Part > ${x.textContent.trim()}`);
    m.remove();
  }
  return { fields: [...fields], parts: [...parts] };
}, CED);

uiTest('#7729 every context menu\'s item and every device Properties field has its MCP tools or its reason (core/mcp-parity-context.js)', E, async (page) => {
  const seen = new Set(), fields = new Set();
  for (const template of ['lock-fpga', 'uart-two-fpga', 'uart-fpga-pico', 'regs-zynq']) {
    const name = `Ctx-${template}`;
    await makeProject(env, { name, template });
    await page.openProject(name);
    for (const v of ['Simulation', 'Design']) {
      await view(page, v);
      for (const a of await rowItems(page)) seen.add(a);
    }
    const d = await deviceItems(page);
    for (const a of d.parts) seen.add(a);
    for (const f of d.fields) fields.add(f);
  }
  const unknown = [...seen].filter((a) => !CONTEXT_PARITY[a]);
  assert.deepEqual(unknown, [], `context menu items with neither a tool nor a reason in core/mcp-parity-context.js:\n${unknown.join('\n')}`);
  const unknownFields = [...fields].filter((f) => !PROPERTY_PARITY[f]);
  assert.deepEqual(unknownFields, [], `device Properties fields with no tool in core/mcp-parity-context.js:\n${unknownFields.join('\n')}`);
  // (the walk reached the project model's actions: the rows' and the parts' menus, the Properties' fields)
  for (const a of ['Row > Project > Implement Bench', 'Row > Device > Change…', 'Row > Device > Delete', 'Row > Module > Move to > *',
    'Row > Module > Move to Library', 'Row > Module > Make Local Copy > *', 'Row > Module > Remove', 'Row > Module > Eject',
    'Row > File > Set as Top Module', 'Row > PS > Compile PS Program', 'Part > Properties…', 'Part > Change…', 'Part > Delete']) assert.ok(seen.has(a), `${a} not reached (${seen.size} items)`);
  for (const f of ['Name', 'Variant', 'HDL language', 'Firmware', 'Base language', 'PS program', '+ UART']) assert.ok(fields.has(f), `${f} not reached (${[...fields].join(', ')})`);
}, { timeout: 240000 });
