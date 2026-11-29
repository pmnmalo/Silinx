// A project's Preferred Language, VHDL-93, VHDL-2008 or Verilog (#6147, core/preferred-language.js): its HDL in
// preferredLanguage as before, its VHDL standard per project in vhdlStandard; the badge of a VHDL source; the values a
// user or a tool gives, the old 'vhdl' read as VHDL-93.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_LANGUAGE, LANGUAGES, LANGUAGE_IDS, hdlLanguageOf, languageName, languageOf, parseLanguage, setLanguage, vhdlBadge, vhdlStandard, withLanguage } from '../core/preferred-language.js';

test('#6147 the three choices, in New Project\'s and Design Properties\' order', () => {
  assert.deepEqual(LANGUAGES, [['vhdl-93', 'VHDL-93'], ['vhdl-2008', 'VHDL-2008'], ['verilog', 'Verilog']]);
  assert.deepEqual(LANGUAGE_IDS, ['vhdl-93', 'vhdl-2008', 'verilog']);
  assert.deepEqual(LANGUAGE_IDS.map(languageName), ['VHDL-93', 'VHDL-2008', 'Verilog']);
  assert.equal(languageName('vhdl'), null);
});

test('#6147 a project\'s language and VHDL standard: a project of before, none, VHDL-93; its badge', () => {
  for (const [pj, id, std, badge] of [
    [{}, 'vhdl-93', '93', 'VHDL-93'], [null, 'vhdl-93', '93', 'VHDL-93'], [{ preferredLanguage: 'vhdl' }, 'vhdl-93', '93', 'VHDL-93'],
    [{ preferredLanguage: 'vhdl', vhdlStandard: '2008' }, 'vhdl-2008', '2008', 'VHDL-2008'],
    [{ preferredLanguage: 'verilog' }, 'verilog', '93', 'VHDL-93'],
    // (a Verilog project keeps its VHDL standard: a VHDL source added to it has it)
    [{ preferredLanguage: 'verilog', vhdlStandard: '2008' }, 'verilog', '2008', 'VHDL-2008'],
    // (anything else is VHDL-93)
    [{ preferredLanguage: 'vhdl', vhdlStandard: '2019' }, 'vhdl-93', '93', 'VHDL-93'],
  ]) {
    assert.equal(languageOf(pj), id, JSON.stringify(pj));
    assert.equal(vhdlStandard(pj), std);
    assert.equal(vhdlBadge(pj), badge);
  }
});

test('#6147 the values read: the three, the old vhdl as VHDL-93, any letter case and spaces; none else', () => {
  for (const [v, id] of [['vhdl-93', 'vhdl-93'], ['VHDL-2008', 'vhdl-2008'], [' Verilog ', 'verilog'], ['vhdl', 'vhdl-93'], ['VHDL', 'vhdl-93']]) assert.equal(parseLanguage(v), id, v);
  for (const v of ['vhdl-2019', 'vhdl2008', 'sv', '', null, undefined, 93]) assert.equal(parseLanguage(v), null, String(v));
});

test('#6147 a project given a language: its HDL and its standard; the project not changed (withLanguage), changed in place (setLanguage)', () => {
  const pj = { name: 'p', preferredLanguage: 'vhdl', impl: { optLevel: 1 } };
  assert.deepEqual(withLanguage(pj, 'vhdl-2008'), { name: 'p', preferredLanguage: 'vhdl', impl: { optLevel: 1 }, vhdlStandard: '2008' });
  assert.deepEqual(pj, { name: 'p', preferredLanguage: 'vhdl', impl: { optLevel: 1 } });
  assert.deepEqual(withLanguage({ ...pj, vhdlStandard: '2008' }, 'vhdl-93'), pj);
  assert.deepEqual(withLanguage({ ...pj, vhdlStandard: '2008' }, 'verilog'), { ...pj, preferredLanguage: 'verilog', vhdlStandard: '2008' });
  const q = { preferredLanguage: 'vhdl', vhdlStandard: '2008' };
  assert.equal(setLanguage(q, 'vhdl-93'), q);
  assert.deepEqual(q, { preferredLanguage: 'vhdl' });
  setLanguage(q, 'vhdl-2008');
  assert.deepEqual(q, { preferredLanguage: 'vhdl', vhdlStandard: '2008' });
  setLanguage(q, 'verilog');
  assert.deepEqual(q, { preferredLanguage: 'verilog', vhdlStandard: '2008' });
});

test('#6416 the default Preferred Language VHDL-93: a project with none, or with an unknown HDL, reads VHDL', () => {
  assert.equal(DEFAULT_LANGUAGE, 'vhdl-93');
  assert.ok(LANGUAGE_IDS.includes(DEFAULT_LANGUAGE));
  for (const [pj, hdl] of [[{}, 'vhdl'], [null, 'vhdl'], [undefined, 'vhdl'], [{ preferredLanguage: 'vhdl' }, 'vhdl'], [{ preferredLanguage: 'verilog' }, 'verilog'],
    [{ preferredLanguage: 'vhdl', vhdlStandard: '2008' }, 'vhdl'], [{ preferredLanguage: 'systemverilog' }, 'vhdl'], [{ preferredLanguage: '' }, 'vhdl']]) assert.equal(hdlLanguageOf(pj), hdl, JSON.stringify(pj));
  assert.equal(languageOf({ preferredLanguage: 'systemverilog' }), DEFAULT_LANGUAGE);
});
