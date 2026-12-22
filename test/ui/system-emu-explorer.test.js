// UI (#5484): the Explorer 16/32 in Try it, on the bench's drawing (#8503: the System Emulator's view's before). A multi-device project with a PIC24 node (its firmware made by the tests'
// assembler: the LCD's two rows written, then S3 lighting D3, RD13 to RA1, RD8's inverse on RA2; migrated onto its
// bench): the whole bench's Try it draws the board as Silinx's own (its LCD, its LEDs D3 to D10, its buttons S3 to S6, R6, the
// TC1047A); Run: the LCD shows its rows, D4 and D5 lit, S3 held down lights D3, let go turns it off; R6's slider and the
// temperature set on the board's model; no warnings. Portuguese. The uart-fpga-pic24 example emulated: the PIC24's hello
// echoed by the FPGA on the LCD, then BTN0's message; the LEDs the last byte.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { tryBenchItself, boardArtOf, clickOnBoard, aimAtPart } from './try-device.js';
import { oldSystemProject } from './old-system.js';
import { explorerHex, buttonsHex } from '../pic24-node-lib.mjs';

// (the bench's slow-down warning: whether it is said depends on the machine, a CI runner's speed; every other warning
// asserted, as test/ui/bench-firmware-trust.test.js does)
const SLOW = /^WARNING: Try it: bench: the emulation runs at [\d.]+× real time \(1 device\), slowed down to keep up$/;
let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const SYS = JSON.stringify({ format: 'silinx-system', version: 2, name: 'pic', nodes: [
  { id: 'pic', kind: 'mcu', board: 'explorer-1632', firmware: 'pic/explorer.hex', interfaces: [], x: 0, y: 0 }], links: [] }, null, 2);
// the whole bench's Try it, on its drawing (#8503: the System Emulator's view's before), once its System is read; its parts'
// ids by their nodes
const emulateBench = async (page) => {
  await page.waitFor(async () => !!(await import('/js/design-bench.js')).shownSystem()?.system, [], { what: 'the System read' });
  await tryBenchItself(page);
  return page.eval(() => Object.fromEntries(window.Silinx.active.circuitEditor.getModel().parts.map((p) => [p.label || p.id, p.id])));
};
const BAR = '.doc:not([hidden]) .circ-simbar';
const board = (page, id) => page.eval((i) => window.Silinx.active.circuitEditor.sim().boards()[i] ?? null, id);
const rows = (page, art) => page.eval((a) => [...document.querySelectorAll(`${a} .circ-exp-lcd`)].map((t) => t.textContent).join('|'), art);

uiTest('#5484 #8503 Try it: the Explorer 16/32 drawn on the bench, its LCD\'s rows, S3 held lights D3, R6 and the temperature set; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'PicEmu', template: 'uart-fpga', files: { 'pic.sys.json': SYS, 'pic/explorer.hex': explorerHex() } });
  oldSystemProject(env, 'PicEmu');   // (a multi-device project of before format 6, its System migrated onto its bench, #7925)
  await page.openProject('PicEmu');
  const ids = await emulateBench(page);
  const art = await boardArtOf(page, 'pic');
  // its parts: 8 LEDs, 4 buttons (S3 S6 S5 S4, as on the board), R6's and the temperature's − and +, their values
  const parts = await page.eval((a) => {
    const s = document.querySelector(a);
    return { leds: [...s.querySelectorAll('.circ-bd-led')].map((e) => e.dataset.part), btns: [...s.querySelectorAll('[data-input=bd-btn]')].map((e) => e.dataset.res),
      nudges: [...s.querySelectorAll('[data-input=bd-nudge]')].map((e) => `${e.dataset.res} ${e.dataset.lever}`), vals: [...s.querySelectorAll('.circ-exp-val')].map((t) => t.textContent) };
  }, art);
  assert.deepEqual(parts, { leds: ['D3', 'D4', 'D5', 'D6', 'D7', 'D8', 'D9', 'D10'], btns: ['S3', 'S6', 'S5', 'S4'], nudges: ['R6 -1', 'R6 1', 'TC1047A -1', 'TC1047A 1'], vals: ['50 %', '25 °C'] });
  // (as the User's Guide's figure shows it, #5636: the I/O pin access headers J46 and J48 2x25, their footprints J47 and
  // J49, the Pmod footprints JA and JB (J16, J17: 2x6, not fitted), the JTAG footprint J13 (2x7), the PICkit header's
  // J14 (6), the mikroBUS sockets' 8-pin rows (J20, J21), the 25LC256 U5 and the MCP2221A U10; its silkscreen's names)
  const drawn = await page.eval((a) => {
    const s = document.querySelector(a), g = (n) => s.querySelector(`g[data-part=${n}]`);
    const count = (n) => [g(n).querySelectorAll('rect[fill="var(--exp-gold)"]').length, g(n).querySelectorAll('circle[fill="var(--exp-gold)"]').length];
    return { parts: Object.fromEntries(['J46', 'J48', 'J47', 'J49', 'J16', 'J17', 'J13', 'J14', 'J20', 'J21'].map((n) => [n, count(n)])),
      chips: ['U5', 'U10'].map((n) => !!g(n)?.querySelector('rect')), silk: [...s.querySelectorAll('text')].map((t) => t.textContent) };
  }, art);
  assert.deepEqual(drawn.parts, { J46: [50, 0], J48: [50, 0], J47: [0, 50], J49: [0, 50], J16: [0, 12], J17: [0, 12], J13: [0, 14], J14: [0, 6], J20: [16, 0], J21: [16, 0] });
  assert.deepEqual(drawn.chips, [true, true]);
  assert.deepEqual(drawn.silk.slice(0, 60), ['PICkit', 'J14', 'J15', 'LCD1', 'R6', 'J18', 'PICkit', 'on board', 'J24', 'USB', 'J32', 'Serial', 'U10', 'J12', 'PIC24FJ', '1024GB610', 'U1A',
    'U5', 'P79_EECS', 'Y2', 'Y3', 'A', 'mikroBUS', 'J20', 'Pmod', 'JA', 'J16', 'B', 'mikroBUS', 'J21', 'Pmod', 'JB', 'J17', 'EXPLORER 16/32', 'J47', 'J49', 'JTAG', 'J13', 'GND',
    'PIM Current', 'PICtail Plus', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8', 'D9', 'D10', 'JP2', 'S3', 'S6', 'S5', 'S4', 'U4', 'Temp Sensor', 'TC1047A', 'MCLR', 'S7', 'Power']);
  // (its colours the stylesheet's, #5575: the board's own, the same in the light and the dark theme; the real board's
  // green solder mask, its LCD's grey glass in a blue frame, its white silkscreen, #5579)
  const colours = () => page.eval((a) => { const s = document.querySelector(a), r = (v) => s.querySelector(`rect[fill="var(--exp-${v})"]`), t = [...s.querySelectorAll('text')].find((x) => x.textContent === 'EXPLORER 16/32');
    return [r('pcb'), r('lcd'), r('lcd-frame'), t].map((x) => getComputedStyle(x).fill); }, art);
  const BOARD = ['rgb(42, 122, 63)', 'rgb(198, 205, 189)', 'rgb(38, 49, 92)', 'rgb(242, 245, 239)'];   // (its PCB, its LCD's glass and frame, its silkscreen)
  for (const theme of ['light', 'dark']) {
    await page.eval(async (x) => (await import('/js/silinx.js')).setTheme(x), theme);
    assert.equal(await page.eval(() => document.documentElement.dataset.theme), theme);
    assert.deepEqual(await colours(), BOARD, theme);
  }
  await page.eval(async () => (await import('/js/silinx.js')).setTheme('light'));
  // Run: the LCD's rows; D4 (RD13 pulled up by S4) and D5 (RD8 floating, read 0) lit
  await page.waitFor((b) => document.querySelector(`${b} .sysemu-run`)?.textContent === '⏸ Pause', [BAR], { what: 'running once ready (#5619)', timeout: 60000 });
  await page.waitFor((a) => [...document.querySelectorAll(`${a} .circ-exp-lcd`)].map((t) => t.textContent).join('|') === 'Silinx PIC24    |Explorer 16/32  ', [art], { what: 'the LCD\'s rows', timeout: 60000 });
  await page.waitFor((i) => { const b = window.Silinx.active.circuitEditor.sim().boards()[i]; return b?.leds && b.leds.D4 > 0.9 && b.leds.D5 > 0.9 && b.leds.D3 < 0.1; }, [ids.pic], { what: 'D4 and D5 lit', timeout: 30000 });
  // S3 held down: D3 lit, the button drawn down; let go: off
  const release = await clickOnBoard(page, art, 'S3', { hold: true });
  await page.waitFor((i) => { const b = window.Silinx.active.circuitEditor.sim().boards()[i]; return b?.held?.S3 && b.leds.D3 > 0.9; }, [ids.pic], { what: 'S3 lighting D3', timeout: 30000 });
  assert.equal(await page.eval((a) => !!document.querySelector(`${a} [data-res=S3] .circ-bd-pressed`), art), true);
  if (process.env.SILINX_SHOT) await page.screenshot(process.env.SILINX_SHOT);
  await release();
  await page.waitFor((i) => { const b = window.Silinx.active.circuitEditor.sim().boards()[i]; return b && !b.held.S3 && b.leds.D3 < 0.1; }, [ids.pic], { what: 'D3 off', timeout: 30000 });
  // R6 and the temperature: on the board's model, a step at a time by their − and + (R6 down to 20 %, the temperature up to 40 °C)
  const nudge = async (res, lever, n, want) => {
    for (let k = 0; k < n; k++) {
      const before = (await board(page, ids.pic)).analog[res];
      await page.eval((a, r, l) => { const b = document.querySelector(`${a} [data-input="bd-nudge"][data-res="${r}"][data-lever="${l}"]`), c = b.getBoundingClientRect();
        b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: c.x + c.width / 2, clientY: c.y + c.height / 2, button: 0 }));
        document.querySelector('.doc:not([hidden]) svg.circ-canvas').dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); }, art, res, lever);
      await page.waitFor((i, r, v) => window.Silinx.active.circuitEditor.sim().boards()[i]?.analog?.[r] !== v, [ids.pic, res, before], { what: `${res} a step`, timeout: 30000 });
    }
    assert.equal((await board(page, ids.pic)).analog[res], want);
  };
  await nudge('R6', '-1', 6, 0.2);
  await nudge('TC1047A', '1', 15, 40);
  await page.waitFor((a) => [...document.querySelectorAll(`${a} .circ-exp-val`)].map((t) => t.textContent).join(' ') === '20 % 40 °C', [art], { what: 'their values drawn' });
  await page.click(`${BAR} .sysemu-run`);
  const lines = await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent.trim()));
  assert.ok(lines.includes('Try it: bench: pic ready, 1 board(s).'), lines.join('\n'));
  assert.deepEqual(lines.filter((l) => /^(ERROR|WARNING)/.test(l) && !SLOW.test(l)), []);
  // in Portuguese: its Try it bar
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor((b) => document.querySelector(`${b} .sysemu-run`)?.textContent === '▶ Executar', [BAR], { what: 'Portuguese' });
  assert.deepEqual(await page.eval((a) => [...document.querySelectorAll(`${a} .circ-exp-val`)].map((t) => t.textContent), art), ['20 %', '40 °C']);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
});

uiTest('#5484 #8503 the uart-fpga-pic24 example on the bench\'s Try it: the PIC24\'s hello echoed by the FPGA on its LCD, BTN0\'s message there next; its LEDs the last byte', E, async (page) => {
  await makeProject(env, { name: 'UartPic', template: 'uart-fpga-pic24' });
  await page.openProject('UartPic');
  const ids = await emulateBench(page);
  const art = await boardArtOf(page, 'pic'), fpga = await boardArtOf(page, 'fpga');
  await page.waitFor((b) => document.querySelector(`${b} .sysemu-run`)?.textContent === '⏸ Pause', [BAR], { what: 'running once ready (#5619)', timeout: 60000 });
  await page.waitFor((a, t) => [...document.querySelectorAll(`${a} .circ-exp-lcd`)].map((r) => r.textContent).join('|') === t, [art, 'PIC24 + FPGA    |Hi from PIC24!  '], { what: 'the echo on the LCD', timeout: 60000 });
  // BTN0 on the FPGA's board: its message on the LCD's second row (its first 16 characters), LF on the LEDs (D4, D6)
  // (held down until it is there, as the guide says of a run far slower than real time: a click is held a second of the
  // user's time at most, #5849, which on a slow runner is less than its debouncer's 20 ms of the board's time, #9207)
  const letGo = await clickOnBoard(page, fpga, 'btn0', { hold: true });
  await page.waitFor((a, t) => [...document.querySelectorAll(`${a} .circ-exp-lcd`)].map((r) => r.textContent).join('|') === t, [art, 'PIC24 + FPGA    |Hello from Silin'], { what: 'BTN0\'s message on the LCD', timeout: 60000 });
  await letGo();
  await page.waitFor((i) => { const b = window.Silinx.active.circuitEditor.sim().boards()[i]; return b?.leds && Object.entries(b.leds).filter(([, v]) => v > 0.5).map(([d]) => d).join() === 'D4,D6'; }, [ids.pic], { what: 'LF on the LEDs', timeout: 30000 });
  await page.click(`${BAR} .sysemu-run`);
  const lines = await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent.trim()));
  assert.ok(lines.includes('Try it: bench: pic, fpga ready, 2 board(s).'), lines.join('\n'));
  assert.deepEqual(lines.filter((l) => /^(ERROR|WARNING)/.test(l) && !SLOW.test(l)), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
});

// (#5618) each button pressed with the mouse where it is drawn on the bench (a real press: whatever is on top of it gets it),
// held, then let go: the PIC24 reads it (its firmware lights the button's LED while its pin is 0), in the light and the dark theme
uiTest('#5618 #8503 regression: the Explorer 16/32\'s buttons S3 to S6 clicked on the bench, then held and let go, with the mouse where they are drawn: the PIC24 reads each; light and dark', E, async (page) => {
  await makeProject(env, { name: 'PicBtn', template: 'uart-fpga', files: { 'pic.sys.json': SYS.replace('pic/explorer.hex', 'pic/buttons.hex'), 'pic/buttons.hex': buttonsHex() } });
  oldSystemProject(env, 'PicBtn');   // (a multi-device project of before format 6, its System migrated onto its bench, #7925)
  await page.openProject('PicBtn');
  const ids = await emulateBench(page);
  const art = await boardArtOf(page, 'pic');
  await page.waitFor((b) => document.querySelector(`${b} .sysemu-run`)?.textContent === '⏸ Pause', [BAR], { what: 'running once ready (#5619)', timeout: 60000 });
  await page.waitFor(() => window.Silinx.active.circuitEditor.sim().time > 20e6, [], { what: 'running', timeout: 60000 });
  const LED = { S3: 'D3', S4: 'D4', S6: 'D6', S5: 'D7' };
  const leds = () => page.eval((i) => window.Silinx.active.circuitEditor.sim().boards()[i]?.leds ?? {}, ids.pic);
  // (none of them lit; D10 is S5's pin, RA7, an input here: its pull-up)
  const l0 = await leds();
  assert.deepEqual(Object.values(LED).filter((d) => l0[d] > 0.5), [], 'no button\'s LED lit');
  for (const theme of ['light', 'dark']) {
    await page.eval(async (x) => (await import('/js/silinx.js')).setTheme(x), theme);
    for (const [s, d] of Object.entries(LED)) {
      // (its centre, and what the page has there: the button itself)
      const at = await aimAtPart(page, art, s);
      assert.equal(await page.eval((x, y) => document.elementFromPoint(x, y)?.closest('[data-input=bd-btn]')?.dataset.res ?? null, at.x, at.y), s, `${theme}: ${s} on top at its place`);
      await page.mouse('mouseMoved', at.x, at.y);
      // a click (pressed and let go at once): held down until the PIC24 had it, its LED lit a while, then off (on the old
      // code both reached the worker before its next run: the PIC24 never saw it, #5618); its LED sampled every 5 ms
      await page.eval((i, x) => { window.__lit = 0; window.__sample = setInterval(() => { const b = window.Silinx.active.circuitEditor.sim().boards()[i]; window.__lit = Math.max(window.__lit, b?.leds?.[x] ?? 0); }, 5); }, ids.pic, d);
      await page.mouse('mousePressed', at.x, at.y);
      await page.mouse('mouseReleased', at.x, at.y);
      await page.waitFor(() => window.__lit > 0.5, [], { what: `${theme}: ${s} clicked, ${d} lit`, timeout: 10000 });
      await page.waitFor((i, x) => { const b = window.Silinx.active.circuitEditor.sim().boards()[i]; return b?.leds && !b.held[x[0]] && b.leds[x[1]] < 0.1; }, [ids.pic, [s, d]], { what: `${theme}: ${s} clicked, ${d} off again`, timeout: 30000 });
      await page.eval(() => clearInterval(window.__sample));
      // held down, then let go
      await page.mouse('mousePressed', at.x, at.y);
      await page.waitFor((i, x) => { const b = window.Silinx.active.circuitEditor.sim().boards()[i]; return b?.held?.[x[0]] && b.leds[x[1]] > 0.9; }, [ids.pic, [s, d]], { what: `${theme}: ${s} held, ${d} lit`, timeout: 30000 });
      assert.equal(await page.eval((a, p) => !!document.querySelector(`${a} [data-res=${p}] .circ-bd-pressed`), art, s), true, `${s} drawn down`);
      // (#5880: S5 holds RA7, D10's pin too, at 0: D10 off, drawn off; lit again by RA7's pull-up once let go)
      if (s === 'S5') await page.waitFor((i, a) => window.Silinx.active.circuitEditor.sim().boards()[i]?.leds.D10 < 0.1 && !document.querySelector(`${a} .circ-bd-led[data-part=D10]`).classList.contains('circ-bd-on'), [ids.pic, art], { what: `${theme}: S5 held, D10 off`, timeout: 30000 });
      await page.mouse('mouseReleased', at.x, at.y);
      if (s === 'S5') await page.waitFor((i) => window.Silinx.active.circuitEditor.sim().boards()[i]?.leds.D10 === 1, [ids.pic], { what: `${theme}: S5 let go, D10 lit by the pull-up`, timeout: 30000 });
      await page.waitFor((i, x) => { const b = window.Silinx.active.circuitEditor.sim().boards()[i]; return b?.leds && !b.held[x[0]] && b.leds[x[1]] < 0.1; }, [ids.pic, [s, d]], { what: `${theme}: ${s} let go, ${d} off`, timeout: 30000 });
    }
  }
  await page.eval(async () => (await import('/js/silinx.js')).setTheme('light'));
  const lines = await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent.trim()));
  assert.deepEqual(lines.filter((l) => /^(ERROR|WARNING)/.test(l) && !SLOW.test(l)), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
});
