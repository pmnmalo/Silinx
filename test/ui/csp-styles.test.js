// UI: the pages' style sheets under the narrower Content-Security-Policy (#6926, server/csp.js): no inline <style> is
// applied but the page's own (by hash), so the application's style sheets built at run time are constructed and adopted
// (web/js/adopt-style.js), CodeMirror's too (web/js/style-mod-adopted.js, by the import map's scope); style="…"
// attributes stay allowed. An HDL editor, Try it's panel (on the bench's drawing, #8372), a drawing's comparison and a print view: each styled, no
// <style> element in the page, no violation of the policy; a <style> injected into the page is not applied. Trusted
// Types are enforced (#7168): h()'s HTML goes through the policy silinx (no report), a raw string sink is refused.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { tryOwnOnBench, stopBench } from './try-device.js';
import { capturePrints, confirmPrint, printed } from './print-helpers.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

// every violation of the page's policies from its start (enforced and reported), as { directive, disposition, sample }
const RECORD = `window.__csp = []; document.addEventListener('securitypolicyviolation', (e) => window.__csp.push({ directive: e.effectiveDirective, disposition: e.disposition, sample: e.sample }));`;
const violations = (page, disposition) => page.eval((d) => window.__csp.filter((v) => v.disposition === d), disposition);

uiTest('#6926 style sheets: CodeMirror, Try it, a comparison and a print view styled by adopted sheets, no <style>, no violation; an injected one not applied', E, async (page) => {
  await makeProject(env, { name: 'CspSt', template: 'blinky-fpga' });
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: RECORD });
  await page.reload();
  await page.openProject('CspSt');
  const top = await page.eval(() => window.Silinx.project.top);
  // an HDL editor: CodeMirror's base theme applied (its gutters a flex box, its content's caret colour), from a sheet
  await page.eval(() => window.SilinxApp.openFile('basys2/src/knight.vhd'));
  await page.waitFor(() => document.querySelector('.doc:not([hidden]) .cm-editor .cm-gutters'), [], { what: 'the HDL editor' });
  const cm = await page.eval(() => ({
    gutters: getComputedStyle(document.querySelector('.doc:not([hidden]) .cm-gutters')).display,
    scroller: getComputedStyle(document.querySelector('.doc:not([hidden]) .cm-scroller')).display,
    adopted: document.adoptedStyleSheets.some((s) => [...s.cssRules].some((r) => /\.cm-gutters/.test(r.selectorText || ''))),
  }));
  assert.deepEqual(cm, { gutters: 'flex', scroller: 'flex', adopted: true });
  // Try it's own style (its FPGA's box in its panel, web/js/emulator-style.js's sheet, built at run time)
  await tryOwnOnBench(page);
  assert.deepEqual(await page.eval(() => {
    const h = document.querySelector('.doc:not([hidden]) .try-panel .sysemu-fpga h4');
    return [getComputedStyle(h).fontSize, document.adoptedStyleSheets.some((s) => [...s.cssRules].some((r) => r.selectorText === '.emu-box h4'))];
  }), ['12px', true]);
  await stopBench(page);
  // a drawing's comparison: its marks' sheet adopted while it is open, removed with it
  const marks = () => page.eval(() => document.adoptedStyleSheets.filter((s) => [...s.cssRules].some((r) => /^\.diff-(before|after) /.test(r.selectorText || ''))).length);
  const fsm = JSON.stringify({ format: 'silinx-fsm', version: 1, name: 'm', states: [{ id: 's0', name: 's0', x: 0, y: 0 }], transitions: [] });
  const fsm2 = JSON.stringify({ format: 'silinx-fsm', version: 1, name: 'm', states: [{ id: 's0', name: 's0', x: 0, y: 0 }, { id: 's1', name: 's1', x: 200, y: 0 }], transitions: [] });
  await page.eval(async (a, b) => (await import('/js/drawing-diff-view.js')).openCompare('basys2/src/m.fsm.json', { text: a, label: 'before' }, { text: b, label: 'after' }), fsm, fsm2);
  await page.waitFor(() => document.querySelector('.doc:not([hidden]) .diff-split'), [], { what: 'the comparison' });
  assert.equal(await marks(), 1);
  await page.eval(() => window.SilinxApp.closeDoc(window.Silinx.active));
  assert.equal(await marks(), 0);
  // a print view: its page's sheets adopted (its @page among them), none a <style>
  await capturePrints(page);
  await page.eval(() => window.SilinxApp.openSummary());
  await page.waitFor(() => window.Silinx.active?.id === 'summary' && document.querySelector('.doc:not([hidden]) table'), [], { what: 'the Design Summary' });
  await page.waitFor(() => !document.querySelector('#toolbar .tb-btn[data-cmd=print]').disabled, [], { what: 'Print enabled' });
  await page.click('#toolbar .tb-btn[data-cmd=print]');
  await confirmPrint(page);
  assert.match(await printed(page, 1), /@page \{ size: A4 portrait; margin: 10mm; \}/);
  // no <style> element anywhere, no style sheet refused
  assert.equal(await page.eval(() => document.querySelectorAll('style').length), 0);
  assert.deepEqual((await violations(page, 'enforce')).filter((v) => v.directive.startsWith('style-src')), []);
  // a <style> injected into the page: refused, not applied (and reported); a style="…" attribute applied
  page.allowErrors.push(/^console\.error: Content-Security-Policy violation: style-src-elem blocked inline$/);
  const injected = await page.eval(async () => {
    const box = document.createElement('div');
    box.innerHTML = __tt.html('<style>.csp-probe { width: 123px; }</style><p class="csp-probe" style="height: 45px">x</p>');
    document.body.append(box);
    await new Promise((r) => setTimeout(r, 100));
    const p = box.querySelector('p'), out = { width: getComputedStyle(p).width, height: getComputedStyle(p).height };
    box.remove();
    return out;
  });
  assert.notEqual(injected.width, '123px');
  assert.equal(injected.height, '45px');
  assert.deepEqual((await violations(page, 'enforce')).map((v) => v.directive), ['style-src-elem']);
});

uiTest('#6926 #7168 Trusted Types enforced: h()\'s HTML through the policy silinx, a raw string sink refused and reported', E, async (page) => {
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: RECORD });
  await page.reload();
  page.allowErrors.push(/Content-Security-Policy violation: require-trusted-types-for/);
  const got = await page.eval(async () => {
    const { h } = await import('/js/dom.js');
    const a = h('div', { html: '<b>a-6926</b>' });
    const b = document.createElement('div');
    let raw = 'written';
    try { b.innerHTML = '<i>b-6926</i>'; } catch (e) { raw = e.name; }
    await new Promise((r) => setTimeout(r, 100));
    // (each report by its sample, the sink and the start of its value: the application's other sinks report too)
    const of = (t) => window.__csp.filter((v) => (v.sample || '').includes(t)).map((v) => `${v.disposition} ${v.directive}`);
    return { a: a.innerHTML, b: b.innerHTML, thrown: raw, policy: of('a-6926'), raw: of('b-6926') };
  });
  assert.deepEqual(got, { a: '<b>a-6926</b>', b: '', thrown: 'TypeError', policy: [], raw: ['enforce require-trusted-types-for'] });
}, { skip: process.env.SILINX_UI_BROWSER && process.env.SILINX_UI_BROWSER !== 'chrome' && process.env.SILINX_UI_BROWSER !== 'chromium' ? 'Trusted Types: Chrome\'s' : undefined });
