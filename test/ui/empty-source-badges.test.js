// UI (#7839): every source New Source makes, empty (its Finish, no wizard), is its module from the start: its row in the
// Design pane shows its target language's badge (an FPGA's HDL, here the project's Verilog; a microcontroller's C), its
// file made from it (a drawing's on disk; a C or C++ function's HDL, Silinx HLS's, in memory), its title its generated
// file's, never "Not made". No warnings in the page's console.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';
import { pickSourceType } from './new-source-helpers.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

// Add Source ▸ `type`, its name typed, Finish (its one panel, #7615)
async function create(page, type, name) {
  await page.menu('Project', 'Add Source…');
  await page.waitDialog('Add Source');
  await pickSourceType(page, type);
  await page.fill('.dlg-overlay .wiz-main input[type=text]', name);
  await page.dialogButton('Finish');
  await page.waitNoDialog();
}
// the Design pane's row `key`: its badges (the base starred) and its last badge's title
const row = (page, key) => page.eval((k) => {
  const r = document.querySelector(`#hier .row[data-key="${k}"]`);
  const b = r ? [...r.querySelectorAll('.badge')] : [];
  return r ? { badges: b.map((x) => `${x.textContent}${x.classList.contains('base') ? '*' : ''}`), title: b.at(-1)?.title ?? null } : null;
}, key);
const waitBadges = (page, key, want) => page.waitFor((k, w) => {
  const r = document.querySelector(`#hier .row[data-key="${k}"]`);
  return r && JSON.stringify([...r.querySelectorAll('.badge')].map((x) => `${x.textContent}${x.classList.contains('base') ? '*' : ''}`)) === JSON.stringify(w);
}, [key, want], { what: `${key}: ${want}` });

uiTest('#7839 every empty source of an FPGA\'s New Source: its row\'s language badge from the start, its HDL made', E, async (page) => {
  await makeProject(env, { name: 'EmptyEvery', preferredLanguage: 'verilog' });
  await page.openProject('EmptyEvery');
  // [type, name, its row's badges, its generated file (null: a C function's HDL, in memory), the language badge's title]
  // (an FPGA's types: no circuit, #8042)
  const KINDS = [
    ['Schematic', 'e_sch', ['Schematic*', 'Verilog'], 'e_sch.v', 'Generated from the schematic'],
    ['Finite State Machine (FSM)', 'e_fsm', ['FSM*', 'Schematic', 'Verilog'], 'e_fsm.v', 'Generated from the state diagram'],
    ['Algorithmic State Machine (ASM)', 'e_asm', ['ASM*', 'Verilog'], 'e_asm.v', 'Generated from the state machine'],
    ['Petri Net', 'e_pn', ['Petri*', 'FSM', 'Verilog'], 'e_pn.v', 'Generated from the Petri net'],
    ['Boolean Algebra', 'e_bool', ['Algebra*', 'Schematic', 'Verilog'], 'e_bool.v', null],
    ['Register Map', 'e_regs', ['Registers*', 'Verilog'], 'e_regs.v', null],
    ['C Function (HLS)', 'e_c', ['C*', 'Verilog'], null, null],
    ['C++ Function (HLS)', 'e_cpp', ['C++*', 'Verilog'], null, null],
  ];
  for (const [type, name, badges, file, title] of KINDS) {
    await create(page, type, name);
    await waitBadges(page, `m:${name}`, badges);
    const r = await row(page, `m:${name}`);
    assert.doesNotMatch(r.title ?? '', /^Not made/, name);
    if (title) assert.equal(r.title, title, name);
    if (file) assert.match(fs.readFileSync(path.join(env.server.workspace, 'EmptyEvery', 'xc3s250e/src', file), 'utf8'), new RegExp(`^module ${name}\\b`, 'm'), name);
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 300000 });

uiTest('#7839 every empty drawing of a microcontroller\'s New Source: its [C] badge from the start, its C made', E, async (page) => {
  await makeProject(env, { name: 'EmptyUno', template: 'clock-arduino' });
  await page.openProject('EmptyUno');
  for (const [type, name, ext, badge, noun] of [['Finite State Machine (FSM)', 'e_fsm', 'fsm.json', 'FSM*', 'state diagram'], ['Algorithmic State Machine (ASM)', 'e_asm', 'asm.json', 'ASM*', 'state machine'],
    ['Petri Net', 'e_pn', 'pn.json', 'Petri*', 'Petri net'], ['Boolean Algebra', 'e_bool', 'bool.json', 'Algebra*', null]]) {
    await create(page, type, name);
    const key = `cpu:uno/${name}.${ext}`;
    await waitBadges(page, key, [badge, 'C']);
    const r = await row(page, key);
    assert.doesNotMatch(r.title, /^Not made/, name);
    if (noun) assert.equal(r.title, `Generated from the ${noun}`, name);
    assert.match(fs.readFileSync(path.join(env.server.workspace, 'EmptyUno', `uno/${name}.c`), 'utf8'), new RegExp(`^void ${name}_init\\(void\\) \\{$`, 'm'), name);
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 300000 });

// #7842: an STM32's and an MSP430's drawings have their C too, and a dsPIC33's (#11169) and a PIC32's (#12185) (once "not made yet", their rows with no language badge): the
// [C] badge from the start, its C on the board's registers, no warning in Silinx's console
uiTest('#7842 #11169 #12185 every empty drawing of an STM32\'s, an MSP430\'s, a dsPIC33\'s and a PIC32\'s New Source: its [C] badge from the start, its C made, no warning', E, async (page) => {
  for (const [template, dir, inc] of [['traffic-nucleo', 'nucleo', '#include "stm32.h"'], ['traffic-g2et', 'g2et', '#include <msp430.h>'], ['traffic-dspic33', 'dspic', '#include <xc.h>'], ['traffic-pic32', 'pic32', '#include <xc.h>']]) {
    const pj = `Empty_${dir}`;
    await makeProject(env, { name: pj, template });
    await page.openProject(pj);
    for (const [type, name, ext, badge] of [['Finite State Machine (FSM)', 'e_fsm', 'fsm.json', 'FSM*'], ['Algorithmic State Machine (ASM)', 'e_asm', 'asm.json', 'ASM*'],
      ['Petri Net', 'e_pn', 'pn.json', 'Petri*'], ['Boolean Algebra', 'e_bool', 'bool.json', 'Algebra*']]) {
      await create(page, type, name);
      const key = `cpu:${dir}/${name}.${ext}`;
      await waitBadges(page, key, [badge, 'C']);
      assert.doesNotMatch((await row(page, key)).title, /^Not made/, `${dir} ${name}`);
      const c = fs.readFileSync(path.join(env.server.workspace, pj, `${dir}/${name}.c`), 'utf8');
      assert.match(c, new RegExp(`^void ${name}_init\\(void\\) \\{$`, 'm'), `${dir} ${name}`);
      assert.ok(c.split('\n').includes(inc), `${dir} ${name}: ${inc}`);
    }
    assert.doesNotMatch(await page.consoleText(), /WARNING|ERROR|not made/, dir);
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 300000 });
