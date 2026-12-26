// UI (#6656, the bench-only design #6431): a board part's interfaces edited in the Circuit editor's Properties, as the
// System editor's side panel did. uart-avr's bench (bench-only), a Pico W placed on it: the Basys2's + UART, + GPIO,
// + SPI, + I²C, a GPIO's pins and direction and an SPI bus's rate changed, its I²C removed, its UART's renamed (its cable's
// end with it); the Uno's + GPIO, + SPI and + I²C, its board's UART kept (no Remove); the Pico W's MQTT removed and added
// again; a frame refused with the System's words in the console. Saved on the bench and read back; Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';
import { BENCH_PATH } from '../../core/bench-doc.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor';
const BAD_FRAME = "fpga.serial: the frame is its data bits (5 to 8), its parity (N, E, O) and its stop bits (1, 2), as 8N1, not '9X9'";

uiTest('#6656 a board part\'s interfaces in its Properties: each kind added, changed, removed, a refusal in the console, saved; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'BenchIfaces', template: 'uart-avr' });   // (its bench its System's, #6477)
  const tree = (await env.server.api('GET', '/api/projects/BenchIfaces')).fileTree;
  for (const f of tree.filter((x) => x.endsWith('.sys.json'))) await env.server.api('DELETE', `/api/projects/BenchIfaces/file?path=${encodeURIComponent(f)}`);
  // (a Pico W on the bench: its MQTT interface)
  const bench0 = JSON.parse(await readWs(env, 'BenchIfaces', BENCH_PATH));
  bench0.parts.push({ id: 'P1', type: 'pico-w', label: 'pw', x: 0, y: 60 });
  await env.server.api('PUT', `/api/projects/BenchIfaces/file?path=${encodeURIComponent(BENCH_PATH)}`, JSON.stringify(bench0, null, 2));
  await page.setViewport(1440, 900);
  await page.openProject('BenchIfaces');
  await page.eval((f) => window.SilinxApp.openFile(f), BENCH_PATH);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-canvas [data-id=M1]`), [ED], { what: 'the bench' });
  const part = (id) => page.eval((i) => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === i), id);
  const ifaces = async (id) => ((await part(id)).interfaces ?? []).map((f) => `${f.name} ${f.kind}`);
  const select = async (id, node) => {
    await page.eval((i) => window.Silinx.active.circuitEditor.select({ id: i }), id);
    await page.waitFor((ed, n) => [...document.querySelectorAll(`${ed} .circ-selection .circ-lib-title`)].some((t) => t.textContent === `Device ${n}`), [ED, node], { what: `${node}'s properties` });
  };
  // (a button in the middle of the panel, not under its sticky titles)
  const press = async (sel) => { await page.eval((s) => document.querySelector(s).scrollIntoView({ block: 'center' }), `${ED} .circ-selection ${sel}`); await page.click(`${ED} .circ-selection ${sel}`); };
  const click = async (sel, id, want) => {
    await press(sel);
    await page.waitFor(async (i, w) => JSON.stringify((window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === i).interfaces ?? []).map((f) => `${f.name} ${f.kind}`)) === JSON.stringify(w), [id, want], { what: `${sel} on ${id}` });
  };
  const set = (iface, field, value) => page.eval((ed, i, f, v) => { const el = document.querySelector(`${ed} .circ-selection .circ-iface-in[data-iface="${i}"][data-field="${f}"]`); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); }, ED, iface, field, value);
  const iface = async (id, name) => (await part(id)).interfaces.find((f) => f.name === name);

  // the Basys2: its UART (uart-avr's, on JA2 and JA3) and one of each kind added
  await select('F1', 'fpga');
  assert.deepEqual(await ifaces('F1'), ['uart uart']);
  await click('.circ-add-gpio', 'F1', ['uart uart', 'gpio1 gpio']);
  await click('.circ-add-spi', 'F1', ['uart uart', 'gpio1 gpio', 'spi1 spi']);
  await click('.circ-add-i2c', 'F1', ['uart uart', 'gpio1 gpio', 'spi1 spi', 'i2c1 i2c']);
  await click('.circ-add-uart', 'F1', ['uart uart', 'gpio1 gpio', 'spi1 spi', 'i2c1 i2c', 'uart1 uart']);
  assert.equal(await page.eval((ed) => document.querySelector(`${ed} .circ-selection .circ-add-ps-uart`), ED), null);   // (a Basys2: no PS)
  // its fields changed: a GPIO's pins and direction, an SPI bus's rate and mode, a UART's name (its cable's end with it)
  await set('gpio1', 'pins', 'JA1, JA4');
  await page.waitFor(() => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === 'F1').interfaces.find((f) => f.name === 'gpio1').pins.length === 2, [], { what: 'its pins' });
  await set('gpio1', 'dir', 'out');
  await page.waitFor(() => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === 'F1').interfaces.find((f) => f.name === 'gpio1').dir === 'out', [], { what: 'its direction' });
  await set('spi1', 'hz', '250000');
  await page.waitFor(() => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === 'F1').interfaces.find((f) => f.name === 'spi1').hz === 250000, [], { what: 'its rate' });
  await set('spi1', 'mode', '3');
  await page.waitFor(() => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === 'F1').interfaces.find((f) => f.name === 'spi1').mode === 3, [], { what: 'its mode' });
  assert.deepEqual(await iface('F1', 'gpio1'), { name: 'gpio1', kind: 'gpio', pins: ['JA1', 'JA4'], dir: 'out' });
  const cable0 = (await page.eval(() => window.Silinx.active.circuitEditor.getModel().cables ?? [])).find((c) => [c.a, c.b].includes('fpga.uart'));
  await set('uart', 'name', 'serial');
  await page.waitFor(() => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === 'F1').interfaces[0].name === 'serial', [], { what: 'its new name' });
  if (cable0) assert.ok(await page.eval((id) => { const c = window.Silinx.active.circuitEditor.getModel().cables.find((x) => x.id === id); return [c.a, c.b].includes('fpga.serial'); }, cable0.id));
  // refused: a frame that is none, the System's words in the console, the part as it was
  await set('serial', 'frame', '9X9');
  await page.waitFor((w) => window.__console().includes(w), [BAD_FRAME], { what: 'its refusal' });
  assert.equal((await iface('F1', 'serial')).frame, '8N1');
  assert.equal(await page.eval((ed) => document.querySelector(`${ed} .circ-selection .circ-iface-in[data-iface=serial][data-field=frame]`).value, ED), '8N1');
  // one removed
  await press('.circ-iface[data-iface=i2c1] ~ .asm-row .circ-remove-iface');
  await page.waitFor(() => !window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === 'F1').interfaces.some((f) => f.name === 'i2c1'), [], { what: 'its I²C removed' });
  assert.deepEqual(await ifaces('F1'), ['serial uart', 'gpio1 gpio', 'spi1 spi', 'uart1 uart']);

  // the Uno: its board's UART (no Remove), its GPIO and its buses, the master's (its board's pins)
  await select('M1', 'uno');
  assert.deepEqual(await page.eval((ed) => [...document.querySelectorAll(`${ed} .circ-selection .circ-iface`)].map((t) => [t.textContent, !!t.nextElementSibling && t.parentElement.querySelectorAll('.circ-remove-iface').length]), ED), [['UART Serial', 0]]);
  assert.deepEqual(await page.eval((ed) => [...document.querySelectorAll(`${ed} .circ-selection .circ-add-iface`)].map((b) => b.textContent), ED), ['+ GPIO', '+ SPI', '+ I²C']);
  await click('.circ-add-gpio', 'M1', ['Serial uart', 'gpio1 gpio']);
  await click('.circ-add-spi', 'M1', ['Serial uart', 'gpio1 gpio', 'SPI spi']);
  await click('.circ-add-i2c', 'M1', ['Serial uart', 'gpio1 gpio', 'SPI spi', 'Wire i2c']);
  await set('gpio1', 'pins', 'D2');
  await page.waitFor(() => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === 'M1').interfaces.find((f) => f.name === 'gpio1').pins[0] === 'D2', [], { what: 'the Uno\'s pin' });
  // (a microcontroller's SPI bus: its rate and mode alone, no signals)
  assert.deepEqual(await page.eval((ed) => [...document.querySelectorAll(`${ed} .circ-selection .circ-iface-in[data-iface=SPI]`)].map((e) => e.dataset.field), ED), ['hz', 'mode']);

  // the Pico W: its MQTT removed, then added again
  await select('P1', 'pw');
  assert.deepEqual(await page.eval((ed) => document.querySelector(`${ed} .circ-selection .circ-add-mqtt`), ED), null);
  await press('.circ-iface[data-iface=mqtt] ~ .asm-row .circ-remove-iface');
  await page.waitFor(() => !(window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === 'P1').interfaces ?? [{ kind: 'mqtt' }]).some((f) => f.kind === 'mqtt'), [], { what: 'its MQTT removed' });
  assert.deepEqual(await ifaces('P1'), ['UART0 uart', 'UART1 uart']);
  await press('.circ-add-mqtt');
  // (its board's interfaces again: none written)
  await page.waitFor(() => !('interfaces' in window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === 'P1')), [], { what: 'its MQTT again' });

  // saved on the bench, as the editor has it
  const want = Object.fromEntries(await Promise.all(['F1', 'M1', 'P1'].map(async (id) => [id, (await part(id)).interfaces ?? null])));
  let saved = null;
  for (let t = Date.now(); Date.now() - t < 15000; await new Promise((r) => setTimeout(r, 100))) {
    saved = JSON.parse(await readWs(env, 'BenchIfaces', BENCH_PATH));
    if (JSON.stringify(Object.fromEntries(['F1', 'M1', 'P1'].map((id) => [id, saved.parts.find((p) => p.id === id).interfaces ?? null]))) === JSON.stringify(want)) break;
  }
  assert.deepEqual(Object.fromEntries(['F1', 'M1', 'P1'].map((id) => [id, saved.parts.find((p) => p.id === id).interfaces ?? null])), want);
  assert.deepEqual(want.F1.map((f) => f.name), ['serial', 'gpio1', 'spi1', 'uart1']);
  assert.deepEqual(want.M1.at(-1), { name: 'Wire', kind: 'i2c', hz: 100000 });
  assert.equal(want.P1, null);

  // (an FPGA's interface's signals: a pin of its board, as a migrated bench's, or a port of its module, #6716)
  await select('F1', 'fpga').catch(() => null);
  const en = await page.eval((ed) => [...new Set([...document.querySelectorAll(`${ed} .circ-selection label span`)].map((s) => s.textContent))], ED);
  for (const s of ['TX (a pin of the board, or an output of the module)', 'RX (a pin of the board, or an input of the module)', 'SCK (a pin of the board, or an input of the module)', 'MOSI (a pin of the board, or an input)']) assert.ok(en.includes(s), `${s}: ${en.join(', ')}`);
  // (its buttons: its USB serial's Identify… and Forget, #8232, then its interfaces')
  assert.deepEqual(await page.eval((ed) => [...new Set([...document.querySelectorAll(`${ed} .circ-selection button`)].map((b) => b.textContent))], ED),
    ['Identify…', 'Forget', 'Remove Interface', '+ UART', '+ GPIO', '+ SPI', '+ I²C']);
  // in Portuguese: its labels and buttons
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await select('F1', 'fpga').catch(() => null);
    await page.waitFor((ed) => [...document.querySelectorAll(`${ed} .circ-selection label span`)].some((s) => s.textContent === 'Direção'), [ED], { what: 'Portuguese' });
    const pt = await page.eval((ed) => ({ spans: [...new Set([...document.querySelectorAll(`${ed} .circ-selection label span`)].map((s) => s.textContent))], buttons: [...new Set([...document.querySelectorAll(`${ed} .circ-selection button`)].map((b) => `${b.textContent} | ${b.title}`))] }), ED);
    for (const s of ['Nome', 'TX (um pino da placa, ou uma saída do módulo)', 'Débito (baud)', 'Trama', 'Pinos', 'Direção', 'Ritmo do SCK (Hz)', 'Modo']) assert.ok(pt.spans.includes(s), `${s}: ${pt.spans.join(', ')}`);
    // (no Try it there since #7594: the device's row's)
    // (its USB serial's Identify… and Forget first, #8232)
    assert.deepEqual(pt.buttons, ['Identificar… | Qual placa ligada é qual: cada uma dá um sinal, a escolhida é guardada', 'Esquecer | Qualquer placa do seu tipo', 'Remover Interface | Remover a interface e a sua ligação', '+ UART | Acrescentar uma interface UART: os portos TX e RX', '+ GPIO | Acrescentar fios GPIO: os portos e a direção',
      '+ SPI | Acrescentar um barramento SPI, o periférico: os seus portos SCK, MOSI, MISO e SS', '+ I²C | Acrescentar um barramento I²C, o periférico: o seu porto SCL e o seu SDA, um porto inout']);
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  // (the console's problems: the refusal alone, its exact line)
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR|AVISO|ERRO)/.test(l))), [`WARNING: bench.circ.json: ${BAD_FRAME}`]);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 180000 });
