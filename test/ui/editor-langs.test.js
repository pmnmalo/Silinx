// UI (#6407): every text source in the editor with its language (core/editor-langs.js, web/js/editor-modes.js): an AVR's
// assembly (Silinx's assembler's .asm, avr-gcc's .S), an Arduino's sketch, a PIC24's assembly, a Zynq PS's ARM assembly,
// Python, the families' constraints (XDC, PCF, LPF, CST, CCF), TOML, JSON, CSV and a Makefile: its tokens highlighted, its
// name in the status line (Portuguese too), Toggle Comment with its comments, Python's 4 spaces; a firmware's .hex plain
// text. No error and no warning in the console.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

async function open(page, path) {
  await page.eval((f) => window.SilinxApp.openFile(f), path);
  await page.waitFor((f) => window.Silinx.active?.id === `file:${f}` && window.Silinx.active.editor, [path], { what: path });
}
// the status line's language (its last field)
const langName = (page) => page.eval(() => [...document.querySelectorAll('.doc:not([hidden]) .doc-status .ds-f')].at(-1)?.textContent);
// the highlighted words: { text: its class } (tok-keyword, tok-comment…)
const tokens = (page) => page.eval(() => Object.fromEntries([...document.querySelectorAll('.doc:not([hidden]) .cm-content [class*="tok-"]')]
  .map((e) => [e.textContent.trim(), [...e.classList].find((c) => c.startsWith('tok-'))])));
// open `path`, wait for its language's name and for its tokens (its highlighting loaded): each of `want`'s, its class
async function check(page, path, name, want) {
  await open(page, path);
  await page.waitFor((n) => [...document.querySelectorAll('.doc:not([hidden]) .doc-status .ds-f')].at(-1)?.textContent === n, [name], { what: `${path}: ${name}` });
  await page.waitFor((w) => {
    const got = Object.fromEntries([...document.querySelectorAll('.doc:not([hidden]) .cm-content [class*="tok-"]')].map((e) => [e.textContent.trim(), [...e.classList].find((c) => c.startsWith('tok-'))]));
    return Object.entries(w).every(([t, c]) => got[t] === c);
  }, [want], { what: `${path}'s tokens`, timeout: 8000 }).catch(async (e) => { throw new Error(`${e.message}: ${JSON.stringify(await tokens(page))}`); });
}
// the editor's language (its Lezer grammar's name, once loaded: cpp, python, json)
const grammar = (page, name) => page.waitFor(async (n) => { const { language } = await import('@codemirror/language'); return window.Silinx.active.editor.view.state.facet(language)?.name === n; }, [name], { what: `the ${name} grammar` });
const warnings = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /(WARNING|ERROR)/.test(l)));
const text = (page) => page.eval(() => window.Silinx.active.editor.getValue());

const AVR_ASM = '.include "m328Pdef.inc"\nreset: ldi r16, 0x20 ; the LED\n  out DDRB, r16\n';
const AVR_S = '#include <avr/io.h>\n/* the timer */\n.global TIMER1_COMPA_vect\nTIMER1_COMPA_vect:\n  reti ; done\n';
const SKETCH = '#include <Arduino.h>\nvoid setup() { pinMode(13, OUTPUT); } // once\n';

uiTest('#6407 an Arduino\'s assembly (.asm, .S) and sketch: their tokens, their names; Toggle Comment; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'AvrLangs', template: 'uart-avr', files: { 'uno/blink.asm': AVR_ASM, 'uno/isr.S': AVR_S, 'uno/blink.ino': SKETCH, 'uno/blink.hex': ':00000001FF\n' } });
  await page.openProject('AvrLangs');
  await page.showMessages();
  await check(page, 'uno/blink.asm', 'AVR Assembly', { '.include': 'tok-meta', '"m328Pdef.inc"': 'tok-string', 'reset:': 'tok-def', ldi: 'tok-keyword', r16: 'tok-builtin', '0x20': 'tok-number', '; the LED': 'tok-comment', out: 'tok-keyword' });
  // (its comment: avrasm2's ';')
  await page.eval(() => { const e = window.Silinx.active.editor; e.setCursor({ line: 2, ch: 0 }); e.exec('toggleComment'); });
  assert.equal((await text(page)).split('\n')[2], '  ; out DDRB, r16');
  await check(page, 'uno/isr.S', 'AVR Assembly (GNU)', { '#include': 'tok-meta', '/* the timer */': 'tok-comment', '.global': 'tok-meta', 'TIMER1_COMPA_vect:': 'tok-def', reti: 'tok-keyword', '; done': 'tok-comment' });
  await check(page, 'uno/blink.ino', 'Arduino', { '<Arduino.h>': 'tok-string', setup: 'tok-def', void: 'tok-type', 13: 'tok-number', '// once': 'tok-comment' });
  await grammar(page, 'cpp');
  await page.eval(() => { const e = window.Silinx.active.editor; e.setCursor({ line: 1, ch: 0 }); e.exec('toggleComment'); });
  assert.equal((await text(page)).split('\n')[1], '// void setup() { pinMode(13, OUTPUT); } // once');
  // (a firmware: plain text)
  await open(page, 'uno/blink.hex');
  assert.equal(await langName(page), 'Text');
  assert.deepEqual(await tokens(page), {});
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await open(page, 'uno/blink.asm');
  await page.waitFor(() => [...document.querySelectorAll('.doc:not([hidden]) .doc-status .ds-f')].at(-1)?.textContent === 'Assembly AVR', [], { what: 'Assembly AVR' });
  await open(page, 'uno/blink.hex');
  await page.waitFor(() => [...document.querySelectorAll('.doc:not([hidden]) .doc-status .ds-f')].at(-1)?.textContent === 'Texto', [], { what: 'Texto' });
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(await warnings(page), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});

uiTest('#6407 a PIC24\'s assembly (.s): xc16-as\'s tokens, its name', E, async (page) => {
  await makeProject(env, { name: 'PicLangs', template: 'blinky-pic24', files: { 'pic/blink.s': '  mov #0x8030, W0 ; T1CON\nloop: bra loop\n' } });
  await page.openProject('PicLangs');
  await page.showMessages();
  await check(page, 'pic/blink.s', 'PIC24 Assembly', { mov: 'tok-keyword', '0x8030': 'tok-number', W0: 'tok-builtin', '; T1CON': 'tok-comment', 'loop:': 'tok-def', bra: 'tok-keyword' });
  assert.deepEqual(await warnings(page), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});

const FILES = {
  'zybo/ps/start.S': '.text\n_start:\n  b _start @ forever\n',
  'zybo/extra.xdc': '# the clock\nset_property -dict { PACKAGE_PIN K17 IOSTANDARD LVCMOS33 } [get_ports clk]\n',
  'main.py': 'import time\ndef blink(n):\n    # wait\n    time.sleep(0.5)\n',
  'top.pcf': 'set_io clk 35 # 12 MHz\n',
  'top.lpf': 'LOCATE COMP "clk" SITE "G2";\nIOBUF PORT "clk" IO_TYPE=LVCMOS33;\n',
  'top.cst': 'IO_LOC "clk" 52; // the clock\n',
  'top.ccf': 'Net "clk" Loc = "IO_SB_A8"; # the clock\n',
  'settings.toml': '# the web API\nCIRCUITPY_WEB_API_PORT = 80\n',
  'data.json': '{ "name": "x", "n": 3 }\n',
  'log.csv': 't,v\n0,"a"\n',
  Makefile: '# build\nall:\n\techo done\n',
};

uiTest('#6407 a Zynq PS\'s ARM assembly, Python, the constraints of the families, TOML, JSON, CSV, a Makefile; Python\'s 4 spaces', E, async (page) => {
  await makeProject(env, { name: 'MoreLangs', template: 'uart-zynq', files: FILES });
  await page.openProject('MoreLangs');
  await page.showMessages();
  await check(page, 'zybo/ps/start.S', 'ARM Assembly', { '@ forever': 'tok-comment' });
  await check(page, 'zybo/extra.xdc', 'XDC', { '# the clock': 'tok-comment' });
  await check(page, 'main.py', 'Python', { import: 'tok-keyword', def: 'tok-keyword', blink: 'tok-def', '# wait': 'tok-comment', '0.5': 'tok-number' });
  await grammar(page, 'python');
  // (Toggle Comment's '#'; Tab: Python's 4 spaces)
  await page.eval(() => { const e = window.Silinx.active.editor; e.setCursor({ line: 0, ch: 0 }); e.exec('toggleComment'); });
  assert.equal((await text(page)).split('\n')[0], '# import time');
  await page.eval(() => { window.Silinx.active.editor.setCursor({ line: 4, ch: 0 }); window.Silinx.active.editor.focus(); });
  await page.key('Tab');
  assert.equal((await text(page)).split('\n')[4], '    ');
  await check(page, 'top.pcf', 'PCF', { set_io: 'tok-keyword', 35: 'tok-number', '# 12 MHz': 'tok-comment' });
  await check(page, 'top.lpf', 'LPF', { LOCATE: 'tok-keyword', COMP: 'tok-keyword', '"clk"': 'tok-string', IO_TYPE: 'tok-builtin' });
  await check(page, 'top.cst', 'CST', { IO_LOC: 'tok-keyword', 52: 'tok-number', '// the clock': 'tok-comment' });
  await check(page, 'top.ccf', 'CCF', { Net: 'tok-keyword', '"IO_SB_A8"': 'tok-string', '# the clock': 'tok-comment' });
  await check(page, 'settings.toml', 'TOML', { '# the web API': 'tok-comment', 80: 'tok-number' });
  await check(page, 'data.json', 'JSON', { '"name"': 'tok-def', '"x"': 'tok-string', 3: 'tok-number' });
  await grammar(page, 'json');
  await check(page, 'log.csv', 'CSV', { ',': 'tok-meta', '"a"': 'tok-string', 0: 'tok-number' });
  await check(page, 'Makefile', 'Makefile', { '# build': 'tok-comment' });
  assert.deepEqual(await warnings(page), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});
