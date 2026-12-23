// UI: VHDL whose expressions have the wrong types (#9697): the editor marks it as one types, Check Syntax refuses it, in
// English and in Portuguese, with its help; in VHDL-2008 a condition of a std_logic is legal;
// corrected, no message at all.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const FILE = 'basys2/src/top.vhd';
const top = (en, sum) => `library ieee;
use ieee.std_logic_1164.all;
use ieee.numeric_std.all;
entity top is
  port (en : in std_logic; v : in std_logic_vector(3 downto 0); q : out std_logic_vector(3 downto 0));
end top;
architecture rtl of top is
begin
  process (en, v)
  begin
    if ${en} then q <= ${sum}; else q <= v; end if;
  end process;
end rtl;
`;
const GOOD = 'std_logic_vector(unsigned(v) + 1)';
const COND = "A condition is a boolean, and en is a std_logic: write en = '1'. (VHDL-2008 accepts it)";
const PLUS = "No '+' takes a std_logic_vector and an integer: convert it, as in std_logic_vector(unsigned(v) + 1).";

uiTest('VHDL of the wrong types: marked as one types, refused by Check Syntax, its help, in Portuguese, its standard (#9697)', E, async (page) => {
  await makeProject(env, { name: 'TypesPj', top: 'top', board: 'basys2', files: { [FILE]: top("en = '1'", GOOD) } });
  await page.openProject('TypesPj');
  await page.eval(f => window.SilinxApp.openFile(f), FILE);
  await page.waitFor(f => window.Silinx.active?.id === `file:${f}` && window.Silinx.active.editor, [FILE]);
  const setLang = l => page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, l);
  const setText = t => page.eval(x => { window.Silinx.active.editor.setValue(x); }, t);
  const marked = want => page.waitFor(w => JSON.stringify(window.Silinx.active.editor.diagnostics().map(d => [d.line, d.severity, d.message])) === w, [JSON.stringify(want)], { what: JSON.stringify(want) });
  const checkSyntax = async (re) => {
    await page.eval(() => { document.getElementById('console-log').replaceChildren(); });
    await page.click('.doc:not([hidden]) .editor-bar .btn', { text: 'Check Syntax' });
    await page.waitConsole(re);
  };
  await setLang('en');
  await checkSyntax(/Process "Check Syntax" completed successfully\s*$/m);   // (no warnings)

  // as one types: the condition's error, then the operator's
  await setText(top('en', GOOD));
  await marked([[11, 'error', COND]]);
  await setText(top("en = '1'", 'v + 1'));
  await marked([[11, 'error', PLUS]]);

  // Check Syntax: one error, its help
  await checkSyntax(/Process "Check Syntax" failed \(1 error\(s\)/);
  assert.ok((await page.consoleText()).includes(`ERROR:HDLCompiler - "${FILE}" Line 11: ${PLUS}`), await page.consoleText());
  await page.click('#console-errors .diag .diag-more');
  assert.match(await page.eval(() => document.querySelector('#console-errors .diag-hint').textContent), /^Explanation: Each part of a VHDL expression has a type[\s\S]*How to fix: Do what the message says/);
  await setLang('pt');
  await page.waitFor(() => /Nenhum '\+' aceita um std_logic_vector e um integer: converta, como em std_logic_vector\(unsigned\(v\) \+ 1\)\./.test(document.querySelector('#console-errors .diag')?.textContent || ''), [], { what: 'the message in Portuguese' });
  assert.match(await page.eval(() => document.querySelector('#console-errors .diag-hint').textContent), /Explicação: Cada parte de uma expressão VHDL tem um tipo/);
  await setLang('en');

  // the file in VHDL-2008: a std_logic is a condition there; what is wrong in both stays
  const standard = id => page.eval(async (x, f) => {
    const { withFileChoice } = await import('/core/preferred-language.js'), { S } = await import('/js/app.js');
    S.project = withFileChoice(S.project, f, x);
  }, id, FILE);
  await setText(top('en', GOOD));
  await checkSyntax(/Process "Check Syntax" failed \(1 error\(s\)/);
  await standard('vhdl-2008');
  await checkSyntax(/Process "Check Syntax" completed successfully\s*$/m);
  await setText(top('en', 'v + 1'));
  await checkSyntax(/Process "Check Syntax" failed \(1 error\(s\)/);
  await standard('');

  // corrected: nothing said
  await setText(top("en = '1'", GOOD));
  await checkSyntax(/Process "Check Syntax" completed successfully\s*$/m);
  await marked([]);
});
