// UI (#11484): the console lays its lines out once a frame, however many come, not once a line: the layouts counted, 100
// lines written in one go, on a console of 3000. It still follows its end, a full one (5000 lines) and a cleared one too, and
// stays where it is when the user has scrolled up, before the lines or while they come.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });

const fill = (page, n) => page.eval(async (n) => {
  const c = await import('/js/console.js'), el = document.getElementById('console-log');
  c.clearConsole();
  c.log(Array.from({ length: n }, (_, i) => `line ${i}`).join('\n'), '', { src: 'app' });
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  return el.childElementCount;
}, n);
// what: before / during the lines, the user scrolls up; clear: the console cleared between them
const write = (page, n, { up = null, clear = false } = {}) => page.eval(async (n, up, clear) => {
  const c = await import('/js/console.js'), el = document.getElementById('console-log');
  if (up === 'before') el.scrollTop = 100;
  for (let i = 0; i < n; i++) {
    c.log(`more ${i}`, '', { src: 'app' });
    if (i === n >> 1 && up === 'during') el.scrollTop = 100;
    if (i === n >> 1 && clear) c.clearConsole();
  }
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  return { lines: el.childElementCount, atEnd: el.scrollTop + el.clientHeight >= el.scrollHeight - 4, scrolls: el.scrollHeight > el.clientHeight, top: el.scrollTop, last: el.lastElementChild.textContent };
}, n, up, clear);
const layouts = async (page) => (await page.send('Performance.getMetrics')).metrics.find((m) => m.name === 'LayoutCount').value;

uiTest('#11484 100 lines at once: a few layouts, not one a line; the console at its end', () => env, async (page) => {
  await makeProject(env, { name: 'Layouts', template: 'blinky-fpga' });
  await page.booted();
  await page.openProject('Layouts');
  assert.equal(await fill(page, 3000), 3000);
  await page.send('Performance.enable');
  const was = await layouts(page);
  const r = await write(page, 100);
  const made = await layouts(page) - was;
  assert.deepEqual([r.lines, r.atEnd, r.scrolls, r.last], [3100, true, true, 'more 99']);
  assert.ok(made < 20, `${made} layouts for 100 lines`);
});

uiTest('#11484 the console follows its end, full or cleared, and stays put when the user has scrolled up', () => env, async (page) => {
  await makeProject(env, { name: 'Follows', template: 'blinky-fpga' });
  await page.booted();
  await page.openProject('Follows');
  await fill(page, 500);
  const before = await write(page, 50, { up: 'before' });
  assert.deepEqual([before.top, before.lines], [100, 550]);
  await fill(page, 500);
  const during = await write(page, 50, { up: 'during' });
  assert.deepEqual([during.top, during.lines], [100, 550]);
  // (the line before them hidden by the filter: Simulation's, under Implementation)
  await fill(page, 500);
  await page.eval(async () => {
    document.querySelector('#mc-filters .filt[data-src="impl"]').click();
    (await import('/js/console.js')).log('hidden', '', { src: 'sim' });
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  });
  assert.equal(await page.eval(() => document.getElementById('console-log').lastElementChild.offsetHeight), 0);
  const hidden = await write(page, 50, { up: 'during' });
  assert.deepEqual([hidden.top, hidden.lines], [100, 551]);
  await page.eval(() => document.querySelector('#mc-filters .filt[data-src="all"]').click());
  await fill(page, 500);
  const cleared = await write(page, 400, { clear: true });
  assert.deepEqual([cleared.atEnd, cleared.scrolls, cleared.last], [true, true, 'more 399']);
  assert.equal(await fill(page, 5000), 5000);
  const full = await write(page, 50);
  assert.deepEqual([full.lines, full.atEnd, full.last], [5000, true, 'more 49']);
  // (a tab behind draws no frame: more than the console keeps, in one go)
  const many = await write(page, 1500);
  assert.deepEqual([many.lines, many.atEnd, many.last], [5000, true, 'more 1499']);
  assert.doesNotMatch(await page.consoleText(), /ERROR|WARNING/);
});
