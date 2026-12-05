// UI (#6658): a multi-device project's bench, a circuit node: its SPI parts' clock (#5384) in the Circuit editor's Properties
// (the circuit's own, nothing selected), as the System editor's node field was: set, saved, read back; empty, its default
// again; a value out of 1 Hz to 100 MHz refused, said in the console; Portuguese. A circuit of no System has no such field.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';
import { newCircuit } from '../../core/circuit.js';

let env;
// (its files in the device's folder, as the product's: #7013, #7200)
process.env.SILINX_DEVICE_FOLDERS = '1';
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor', F = 'bench/bench.circ.json';
const spiHz = (file) => JSON.parse(fs.readFileSync(file, 'utf8')).spiHz;

uiTest('#6658 a System bench\'s SPI clock in its Properties: set, saved, its default again; refused out of range; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'SpiClk', template: 'uart-avr' });
  const file = path.join(env.server.workspace, 'SpiClk', F);
  await page.openProject('SpiClk');
  await page.eval((f) => import('/js/drawings.js').then((m) => m.openCircuit(f)), F);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-spi-hz`), [ED], { what: 'its SPI clock' });
  assert.deepEqual(await page.eval((ed) => { const i = document.querySelector(`${ed} .circ-spi-hz`); return [i.closest('label').querySelector('span').textContent, i.value, i.placeholder]; }, ED), ['SPI clock (Hz)', '', '3125000']);
  const set = (v) => page.eval((ed, x) => { const i = document.querySelector(`${ed} .circ-spi-hz`); i.value = x; i.dispatchEvent(new Event('change')); }, ED, v);
  const save = () => page.eval(() => window.SilinxApp.saveAll());
  await set('1000000');
  await save();
  assert.equal(spiHz(file), 1e6);
  assert.equal(await page.eval((ed) => document.querySelector(`${ed} .circ-spi-hz`).value, ED), '1000000');
  // empty: its default again (the field written out)
  await set('');
  await save();
  assert.equal(spiHz(file), undefined);
  // out of range: refused, said; the file as it was
  await set('0');
  await page.waitConsole(/its SPI clock is a frequency from 1 Hz to 100 MHz, not '0'$/m);
  await save();
  assert.equal(spiHz(file), undefined);
  // in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-spi-hz`)?.closest('label').querySelector('span').textContent === 'Relógio SPI (Hz)', [ED], { what: 'Portuguese' });
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 180000 });

uiTest('#6658 a circuit of no System: no SPI clock in its Properties', E, async (page) => {
  await makeProject(env, { name: 'NoSpi', top: '', files: { 'xc3s250e/src/c.circ.json': JSON.stringify(newCircuit('c'), null, 2) } });
  await page.openProject('NoSpi');
  await page.eval(() => window.SilinxApp.openFile('xc3s250e/src/c.circ.json'));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-circuit input`), [ED], { what: 'its Properties' });
  assert.equal(await page.eval((ed) => document.querySelector(`${ed} .circ-spi-hz`), ED), null);
}, { timeout: 120000 });
