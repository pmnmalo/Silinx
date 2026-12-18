// UI (#8654): a register map of the bench (a Circuit project's: no HDL file, #8645) tried in its editor. Try it opens its
// panel below the table (the Properties collapsed and disabled): the registers at their resets, the outputs; Write duty
// 0xa5 and go 1 (its strobe pulsed), count's input set to 0x123, a Read of count: each step's line in the console, the
// registers and outputs as they follow; a value too wide said as an error; Reset; an edit of the map ends it, the
// Properties as they were. In Portuguese: its labels and its console's lines.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { normalizeRegmap, writeRegmap } from '../../core/regmap.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .regmap-editor';
const FILE = 'src/pwm_regs.regs.json';
const MAP = normalizeRegmap({ name: 'pwm_regs', bus: 'spi', registers: [
  { name: 'duty', addr: 0, width: 8, access: 'rw', reset: 5 }, { name: 'count', addr: 1, width: 12, access: 'ro' },
  { name: 'go', addr: 3, width: 1, access: 'wo', strobe: true }] });

const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent.trim()));
const waitLine = (page, text) => page.waitFor((x) => [...document.querySelectorAll('#console-log .ln')].some((l) => l.textContent.trim().endsWith(x)), [text], { what: text });
// the panel: its registers' values (an input's its value), its outputs, whether it is shown
const panel = (page) => page.eval((ed) => {
  const p = document.querySelector(`${ed} .regs-try-panel`);
  return { shown: !p.hidden, regs: [...p.querySelectorAll('.regs-try-row')].map((r) => `${r.dataset.name}=${r.querySelector('.regs-try-input')?.value ?? r.querySelector('.regs-try-v').textContent}`),
    outs: p.querySelector('.regs-try-outs').textContent, folded: document.querySelector(ed).classList.contains('props-folded'), off: document.querySelector(`${ed} .regs-side`).inert };
}, ED);
const set = (page, cls, value) => page.eval((ed, cls, value) => { const el = document.querySelector(`${ed} .${cls}`); el.value = value; el.dispatchEvent(new Event('change', { bubbles: true })); }, ED, cls, value);
const transact = async (page, op, reg, value) => {
  await set(page, 'regs-try-op', op);
  await set(page, 'regs-try-reg', reg);
  if (value != null) await page.fill(`${ED} .regs-try-value`, value);
  await page.click(`${ED} .regs-try-step`);
};

uiTest('#8654 a bench register map tried: its transactions stepped, its registers and outputs, its console lines; an edit ends it; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'RegTry', start: 'circuit', top: '', files: { [FILE]: writeRegmap(MAP) } });
  await page.openProject('RegTry');
  await page.eval((f) => window.SilinxApp.openFile(f), FILE);
  await page.waitFor((ed) => document.querySelector(`${ed} .regs-row`), [ED], { what: 'the register map editor' });
  assert.equal(await page.eval((ed) => document.querySelector(`${ed} .regs-try`).textContent, ED), 'Try it');
  assert.equal((await panel(page)).shown, false);
  await page.click(`${ED} .regs-try`);
  await waitLine(page, 'Try it: pwm_regs on SPI from its reset');
  assert.deepEqual(await panel(page), { shown: true, regs: ['duty=0x05', 'count=0x0000', 'go=0x00'], outs: 'duty=5  go=0  go_wr=0', folded: true, off: true });
  assert.deepEqual(await page.eval((ed) => [...document.querySelectorAll(`${ed} .regs-try-panel .try-row > b`)].map((b) => b.textContent), ED), ['Registers:', 'Transaction:', 'Outputs:']);
  // written, a strobe pulsed, an input set, read
  await transact(page, 'write', 'duty', '0xa5');
  await waitLine(page, 'Try it: pwm_regs: write duty = 0xa5; SPI: MOSI 0x00 0xa5');
  await transact(page, 'write', 'go', '1');
  await waitLine(page, 'Try it: pwm_regs: write go = 0x01; SPI: MOSI 0x03 0x01; go_wr pulsed');
  assert.deepEqual((await panel(page)).outs, 'duty=165  go=1  go_wr=1');
  await set(page, 'regs-try-input', '0x123');
  await waitLine(page, 'Try it: pwm_regs: set count = 0x0123 (its input)');
  await transact(page, 'read', 'count');
  await waitLine(page, 'Try it: pwm_regs: read count → 0x0123; SPI: MOSI 0x81 0x00 0x00; MISO -- 0x23 0x01');
  assert.deepEqual(await panel(page), { shown: true, regs: ['duty=0xa5', 'count=0x0123', 'go=0x01'], outs: 'duty=165  go=1  go_wr=0', folded: true, off: true });
  // a value too wide: said, nothing changed
  await transact(page, 'write', 'go', '2');
  await waitLine(page, 'Try it: pwm_regs: go: \'2\' does not fit its 1 bit(s)');
  assert.deepEqual((await panel(page)).regs, ['duty=0xa5', 'count=0x0123', 'go=0x01']);
  // Reset: every register at its reset again
  await page.click(`${ED} .regs-try-reset`);
  await page.waitFor((ed) => document.querySelector(`${ed} .regs-try-row[data-name="duty"] .regs-try-v`)?.textContent === '0x05', [ED], { what: 'the reset' });
  // an edit of the map ends it: the Properties as they were
  await page.eval((ed) => { const el = document.querySelector(`${ed} .regs-row[data-name="duty"] .regs-reset`); el.value = '7'; el.dispatchEvent(new Event('change', { bubbles: true })); }, ED);
  const after = await panel(page);
  assert.deepEqual([after.shown, after.folded, after.off], [false, false, false]);
  // in Portuguese: its labels, its lines
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor((ed) => document.querySelector(`${ed} .regs-try`)?.textContent === 'Experimentar', [ED], { what: 'Portuguese' });
  await page.click(`${ED} .regs-try`);
  await waitLine(page, 'Experimentar: pwm_regs em SPI a partir do reset');
  assert.deepEqual(await page.eval((ed) => [...document.querySelectorAll(`${ed} .regs-try-panel .try-row > b`)].map((b) => b.textContent), ED), ['Registos:', 'Transação:', 'Saídas:']);
  assert.deepEqual(await page.eval((ed) => [...document.querySelectorAll(`${ed} .regs-try-op option`)].map((o) => o.textContent), ED), ['Escrever', 'Ler']);
  await transact(page, 'write', 'go', '1');
  await waitLine(page, 'Experimentar: pwm_regs: escrita go = 0x01; SPI: MOSI 0x03 0x01; go_wr pulsado(s)');
  await page.click(`${ED} .regs-try-panel .try-close`);
  assert.equal((await panel(page)).shown, false);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.ok((await lines(page)).length > 0);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
});
