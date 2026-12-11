// A project's Preferred Language, VHDL-93, VHDL-2008 or Verilog (#6147, core/preferred-language.js): its HDL in
// preferredLanguage as before, its VHDL standard per project in vhdlStandard; the badge of a VHDL source; the values a
// user or a tool gives, the old 'vhdl' read as VHDL-93.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_LANGUAGE, LANGUAGES, LANGUAGE_IDS, hdlLanguageOf, languageName, languageOf, parseLanguage, setLanguage, vhdlBadge, vhdlStandard, withLanguage,
  PROJECT_LANGUAGE, SOURCE_LANGUAGES, SOURCE_LANGUAGE_IDS, SOURCE_LANGUAGE_VALUES, asSourceChoice, drawingChoice, fileLanguage, fileStandard, hdlOf, ownLanguage,
  parseSourceLanguage, sourceLanguageIn, usesVhdl2008, withFileChoice, withFileLanguage,
  LANGUAGE_FIELDS, deviceLanguage, fieldsLanguage, hdlExtOf, languageFields, verilogStandard } from '../core/preferred-language.js';

test('#6147 #8034 the four choices, in New Project\'s and Design Properties\' order', () => {
  assert.deepEqual(LANGUAGES, [['vhdl-93', 'VHDL-93'], ['vhdl-2008', 'VHDL-2008'], ['verilog', 'Verilog'], ['systemverilog', 'SystemVerilog']]);
  assert.deepEqual(LANGUAGE_IDS, ['vhdl-93', 'vhdl-2008', 'verilog', 'systemverilog']);
  assert.deepEqual(LANGUAGE_IDS.map(languageName), ['VHDL-93', 'VHDL-2008', 'Verilog', 'SystemVerilog']);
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

// #6801: a source's language, the same four choices everywhere (Source Properties, a drawing's Properties, New Source,
// the wizards, the MCP's tools), from one list; a drawing's own language and a VHDL file's own standard
test('#6801 #8034 the five choices of a source, in their order: the project\'s first, then New Project\'s four (a drawing\'s too, #8034)', () => {
  assert.deepEqual(SOURCE_LANGUAGES, [['', 'Project Preferred Language'], ['vhdl-93', 'VHDL-93'], ['vhdl-2008', 'VHDL-2008'], ['verilog', 'Verilog'], ['systemverilog', 'SystemVerilog']]);
  assert.deepEqual(SOURCE_LANGUAGES.slice(1), LANGUAGES);
  assert.deepEqual(SOURCE_LANGUAGE_IDS, [PROJECT_LANGUAGE, ...LANGUAGE_IDS]);
  assert.deepEqual(SOURCE_LANGUAGE_VALUES, ['project', 'vhdl-93', 'vhdl-2008', 'verilog', 'systemverilog', 'vhdl']);
});

test('#6801 a source\'s language read: project or nothing the project\'s, the three, the old vhdl as VHDL-93; none else', () => {
  for (const [v, id] of [['', ''], ['project', ''], [' Project ', ''], [null, ''], [undefined, ''], ['vhdl-93', 'vhdl-93'], ['VHDL-2008', 'vhdl-2008'], ['verilog', 'verilog'], ['vhdl', 'vhdl-93']]) assert.equal(parseSourceLanguage(v), id, String(v));
  assert.equal(parseSourceLanguage('SystemVerilog'), 'systemverilog');
  for (const v of ['vhdl2008', 'sv', 'c', 93]) assert.equal(parseSourceLanguage(v), null, String(v));
});

test('#6801 a language given as before (an HDL): the project\'s when it is its HDL, else that HDL in the project\'s standard; a choice as it is', () => {
  const v93 = { preferredLanguage: 'vhdl' }, v08 = { preferredLanguage: 'vhdl', vhdlStandard: '2008' }, vl = { preferredLanguage: 'verilog', vhdlStandard: '2008' };
  for (const [pj, l, choice] of [[v93, 'vhdl', ''], [v93, 'verilog', 'verilog'], [v08, 'vhdl', ''], [vl, 'verilog', ''], [vl, 'vhdl', 'vhdl-2008'], [{ preferredLanguage: 'verilog' }, 'vhdl', 'vhdl-93'],
    [v93, '', ''], [v93, null, ''], [v93, 'vhdl-93', 'vhdl-93'], [v93, 'vhdl-2008', 'vhdl-2008'], [v08, 'project', ''], [v93, 'sv', '']]) assert.equal(asSourceChoice(pj, l), choice, `${JSON.stringify(pj)} ${l}`);
});

test('#6801 the language a choice gives: its own, else the project\'s; its HDL', () => {
  const v08 = { preferredLanguage: 'vhdl', vhdlStandard: '2008' };
  for (const [pj, c, id] of [[v08, '', 'vhdl-2008'], [{}, '', 'vhdl-93'], [{ preferredLanguage: 'verilog' }, '', 'verilog'], [v08, 'vhdl-93', 'vhdl-93'], [{}, 'vhdl-2008', 'vhdl-2008'], [v08, 'verilog', 'verilog'], [v08, 'vhdl', 'vhdl-2008']]) {
    assert.equal(sourceLanguageIn(pj, c), id, `${JSON.stringify(pj)} ${c}`);
    assert.equal(hdlOf(id), id === 'verilog' ? 'verilog' : 'vhdl');
  }
});

test('#6801 a drawing\'s own language: the three, an old vhdl in the project\'s standard, none else; and its choice now', () => {
  const pj = { preferredLanguage: 'vhdl', vhdlStandard: '2008', sourceLanguage: { 'a.sch.json': 'vhdl-93', 'b.fsm.json': 'verilog', 'c.asm.json': 'vhdl', 'd.tt.json': 'sv' } };
  assert.deepEqual(['a.sch.json', 'b.fsm.json', 'c.asm.json', 'd.tt.json', 'e.pn.json', null].map(d => ownLanguage(pj, d)), ['vhdl-93', 'verilog', 'vhdl-2008', '', '', '']);
  assert.equal(ownLanguage({ sourceLanguage: { x: 'vhdl' } }, 'x'), 'vhdl-93');
  // (its own when it is in it; the project's HDL: the project's; what its editor put it in, else)
  for (const [d, now, choice] of [['a.sch.json', 'vhdl', 'vhdl-93'], ['b.fsm.json', 'verilog', 'verilog'], ['b.fsm.json', 'vhdl', ''], ['e.pn.json', 'vhdl', ''], ['e.pn.json', 'verilog', 'verilog']]) assert.equal(drawingChoice(pj, d, now), choice, `${d} ${now}`);
  assert.equal(drawingChoice({ preferredLanguage: 'verilog', vhdlStandard: '2008' }, 'x.sch.json', 'vhdl'), 'vhdl-2008');
  assert.equal(drawingChoice({ preferredLanguage: 'verilog' }, 'x.sch.json', 'verilog'), '');
});

test('#6801 an HDL file\'s standard: its drawing\'s own, else its own (a VHDL file\'s), else the project\'s; written and taken out', () => {
  const files = [{ path: 'src/a.vhd', lang: 'vhdl', role: 'design' }, { path: 'src/b.vhd', lang: 'vhdl', role: 'design', vhdlStandard: '2008' }, { path: 'src/c.vhd', lang: 'vhdl', role: 'design', vhdlStandard: '93' }, { path: 'src/d.v', lang: 'verilog', role: 'design' }];
  const pj = { preferredLanguage: 'vhdl', files, sourceLanguage: { 'src/a.sch.json': 'vhdl-2008', 'src/c.fsm.json': 'verilog' } };
  assert.deepEqual(['src/a.vhd', 'src/b.vhd', 'src/c.vhd', 'src/none.vhd'].map(f => fileStandard(pj, f)), ['93', '2008', '93', '93']);
  assert.deepEqual(['src/a.vhd', 'src/b.vhd', 'src/c.vhd', 'src/d.v'].map(f => fileLanguage(pj, f)), ['', 'vhdl-2008', 'vhdl-93', '']);
  assert.equal(fileStandard(pj, 'src/a.vhd', 'src/a.sch.json'), '2008');
  assert.equal(fileStandard(pj, 'src/c.vhd', 'src/c.fsm.json'), '93', 'a Verilog drawing: the file\'s');
  assert.equal(fileStandard({ ...pj, vhdlStandard: '2008' }, 'src/a.vhd'), '2008');
  assert.equal(fileStandard({ ...pj, vhdlStandard: '2008' }, 'src/c.vhd'), '93');
  // written: a VHDL file's own; the project's or a Verilog file's: none
  assert.deepEqual(withFileLanguage(files[0], 'vhdl-2008'), { ...files[0], vhdlStandard: '2008' });
  assert.deepEqual(withFileLanguage(files[1], 'vhdl-93'), { ...files[1], vhdlStandard: '93' });
  assert.deepEqual(withFileLanguage(files[1], ''), { path: 'src/b.vhd', lang: 'vhdl', role: 'design' });
  assert.deepEqual(withFileLanguage(files[3], 'vhdl-2008'), files[3]);
  const next = withFileChoice(pj, 'src/a.vhd', 'vhdl-2008');
  assert.deepEqual(next.files.map(f => f.vhdlStandard ?? null), ['2008', '2008', '93', null]);
  assert.equal(pj.files[0].vhdlStandard, undefined, 'the project not changed');
});

test('#6801 a project with VHDL-2008 anywhere: its own standard, a file\'s or a drawing\'s (ISE\'s VHDL-200X)', () => {
  for (const [pj, yes] of [[{}, false], [{ vhdlStandard: '2008' }, true], [{ files: [{ path: 'a.vhd', lang: 'vhdl', vhdlStandard: '2008' }] }, true],
    [{ files: [{ path: 'a.vhd', lang: 'vhdl', vhdlStandard: '93' }], sourceLanguage: { 'x.sch.json': 'verilog', 'y.fsm.json': 'vhdl-93' } }, false],
    [{ sourceLanguage: { 'x.sch.json': 'vhdl-2008' } }, true], [{ vhdlStandard: '2008', sourceLanguage: { 'x.sch.json': 'vhdl-93' } }, true],
    [{ sourceLanguage: { 'x.sch.json': 'vhdl' } }, false], [{ vhdlStandard: '2008', preferredLanguage: 'verilog' }, true]]) assert.equal(usesVhdl2008(pj), yes, JSON.stringify(pj));
});

test('#6841 a drawing read from its HDL: VHDL-2008 when a process (all) is in it, else the previous drawing\'s; a converted drawing in the project\'s standard', async () => {
  const { sourceStandard, withProjectStandard } = await import('../core/preferred-language.js');
  assert.deepEqual(sourceStandard('vhdl', 'p : process (all) begin'), { vhdlStandard: '2008' });
  assert.deepEqual(sourceStandard('vhdl', 'p : PROCESS( ALL ) begin'), { vhdlStandard: '2008' });
  assert.deepEqual(sourceStandard('vhdl', 'p : process (a, b) begin'), {});
  assert.deepEqual(sourceStandard('vhdl', 'p : process (a, b)', { vhdlStandard: '2008' }), { vhdlStandard: '2008' });
  assert.deepEqual(sourceStandard('vhdl', 'p : process (a, b)', { lang: 'verilog', vhdlStandard: '2008' }), {});
  assert.deepEqual(sourceStandard('verilog', 'process (all)'), {});
  const m = { name: 'x', lang: 'vhdl' };
  assert.deepEqual(withProjectStandard({ preferredLanguage: 'vhdl', vhdlStandard: '2008' }, m), { ...m, vhdlStandard: '2008' });
  assert.equal(withProjectStandard({ preferredLanguage: 'vhdl' }, m), m);
  assert.equal(withProjectStandard({ preferredLanguage: 'verilog', vhdlStandard: '2008' }, m), m);
  const v = { name: 'x', lang: 'verilog' };
  assert.equal(withProjectStandard({ preferredLanguage: 'vhdl', vhdlStandard: '2008' }, v), v);
});

test('#8034 SystemVerilog: a project\'s, stored as Verilog with verilogStandard sv; set, read and taken off; its HDL Verilog, its files .sv', () => {
  const pj = withLanguage({ name: 'p', preferredLanguage: 'vhdl', vhdlStandard: '2008' }, 'systemverilog');
  assert.deepEqual(pj, { name: 'p', preferredLanguage: 'verilog', vhdlStandard: '2008', verilogStandard: 'sv' });   // (its VHDL files' standard kept, as Verilog's)
  assert.equal(languageOf(pj), 'systemverilog');
  assert.equal(verilogStandard(pj), 'sv');
  assert.equal(hdlOf('systemverilog'), 'verilog');
  assert.equal(hdlLanguageOf(pj), 'verilog');
  assert.equal(parseLanguage('SystemVerilog'), 'systemverilog');
  // (back to Verilog, or to VHDL: its Verilog standard taken off)
  assert.deepEqual(withLanguage(pj, 'verilog'), { name: 'p', preferredLanguage: 'verilog', vhdlStandard: '2008' });
  assert.deepEqual(withLanguage(pj, 'vhdl-2008'), { name: 'p', preferredLanguage: 'vhdl', vhdlStandard: '2008' });
  assert.equal(languageOf({ preferredLanguage: 'vhdl', verilogStandard: 'sv' }), 'vhdl-93');   // (a VHDL project's: none)
  const set = { preferredLanguage: 'verilog' };
  setLanguage(set, 'systemverilog');
  assert.deepEqual(set, { preferredLanguage: 'verilog', verilogStandard: 'sv' });
  setLanguage(set, 'vhdl-93');
  assert.deepEqual(set, { preferredLanguage: 'vhdl' });
  assert.deepEqual([...LANGUAGE_IDS, null].map(hdlExtOf), ['.vhd', '.vhd', '.v', '.sv', '.vhd']);
});

test('#8034 a device\'s language fields: one choice as its lang and standards, read back; none, the project\'s', () => {
  assert.deepEqual(LANGUAGE_FIELDS, ['lang', 'vhdlStandard', 'verilogStandard']);
  for (const [id, fields] of [['vhdl-93', { lang: 'vhdl' }], ['vhdl-2008', { lang: 'vhdl', vhdlStandard: '2008' }], ['verilog', { lang: 'verilog' }],
    ['systemverilog', { lang: 'verilog', verilogStandard: 'sv' }]]) {
    assert.deepEqual(languageFields(id), fields, id);
    assert.equal(fieldsLanguage(fields), id, id);
  }
  assert.equal(fieldsLanguage({}), null);
  assert.equal(fieldsLanguage({}, 'vhdl-93'), 'vhdl-93');
  assert.equal(fieldsLanguage({ lang: 'vhdl', verilogStandard: 'sv' }), 'vhdl-93');   // (a VHDL device's: none)
  const sv = { preferredLanguage: 'verilog', verilogStandard: 'sv' };
  assert.equal(deviceLanguage({}, sv), 'systemverilog');
  assert.equal(deviceLanguage({ lang: 'verilog' }, sv), 'verilog');
  assert.equal(deviceLanguage({ lang: 'verilog', verilogStandard: 'sv' }, {}), 'systemverilog');
});

// #8034 (phase 4): a drawing's SystemVerilog kept in its model (verilogStandard: 'sv', the normalizers' modelStandard), made
// by a conversion in a SystemVerilog project, read back from its HDL; its choice
test('#8034 a SystemVerilog drawing\'s model: its standard kept, its language, a conversion\'s, read back; its choice', async () => {
  const { modelStandard, isSvModel, modelLanguageId, withProjectStandard, sourceStandard, drawingChoice } = await import('../core/preferred-language.js');
  assert.deepEqual(modelStandard({ lang: 'verilog', verilogStandard: 'sv' }), { verilogStandard: 'sv' });
  assert.deepEqual(modelStandard({ lang: 'vhdl', verilogStandard: 'sv' }), {});
  assert.deepEqual(modelStandard({ lang: 'verilog', vhdlStandard: '2008' }), {});
  assert.deepEqual([isSvModel({ lang: 'verilog', verilogStandard: 'sv' }), isSvModel({ lang: 'verilog' })], [true, false]);
  assert.deepEqual([[{ verilogStandard: 'sv' }, 'verilog'], [{}, 'verilog'], [{ vhdlStandard: '2008' }, 'vhdl'], [{}, 'vhdl']].map(([m, h]) => modelLanguageId(m, h)),
    ['systemverilog', 'verilog', 'vhdl-2008', 'vhdl-93']);
  const sv = { preferredLanguage: 'verilog', verilogStandard: 'sv' };
  assert.deepEqual(withProjectStandard(sv, { lang: 'verilog' }), { lang: 'verilog', verilogStandard: 'sv' });
  assert.deepEqual(withProjectStandard({ preferredLanguage: 'verilog' }, { lang: 'verilog' }), { lang: 'verilog' });
  assert.deepEqual(sourceStandard('verilog', 'module m; always_ff @(posedge c) q <= d; endmodule'), { verilogStandard: 'sv' });
  assert.deepEqual(sourceStandard('verilog', 'module m; always @(posedge c) q <= d; endmodule'), {});
  // (a comment's or a string's word not SystemVerilog's: an FSM's "next-state logic" comment, #8034)
  assert.deepEqual(sourceStandard('verilog', '// next-state logic\nmodule m; /* output logic */ initial $display("logic"); endmodule'), {});
  assert.deepEqual(sourceStandard('verilog', '// a comment\nmodule m (output logic y); endmodule'), { verilogStandard: 'sv' });
  assert.deepEqual(sourceStandard('verilog', 'module m; endmodule', { lang: 'verilog', verilogStandard: 'sv' }), { verilogStandard: 'sv' });
  // (a SystemVerilog drawing: the project's in a SystemVerilog project, its own in another; a Verilog one its own there)
  assert.deepEqual([drawingChoice(sv, 'a.fsm.json', 'systemverilog'), drawingChoice(sv, 'a.fsm.json', 'verilog'),
    drawingChoice({ preferredLanguage: 'verilog' }, 'a.fsm.json', 'systemverilog'), drawingChoice({ preferredLanguage: 'vhdl' }, 'a.fsm.json', 'systemverilog')],
  ['', 'verilog', 'systemverilog', 'systemverilog']);
  assert.equal(drawingChoice({ ...sv, sourceLanguage: { 'a.fsm.json': 'systemverilog' } }, 'a.fsm.json', 'systemverilog'), 'systemverilog');
});
