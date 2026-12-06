// UI: a single device's files in its own folder (#7013, roadmap #6906's phase 3): in a project whose files are in basys2/
// (its sources in basys2/src, its constraints in basys2/constraints), New Source offers basys2/src and writes the new
// source there, the Test Bench Wizard offers basys2/sim; in English and in Portuguese. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const TOP = `library ieee; use ieee.std_logic_1164.all;
entity top is port (sw : in std_logic_vector(1 downto 0); led : out std_logic_vector(1 downto 0)); end top;
architecture rtl of top is begin led <= sw; end rtl;
`;
const UCF = 'NET "sw<0>" LOC = "P11";\nNET "sw<1>" LOC = "L3";\nNET "led<0>" LOC = "M5";\nNET "led<1>" LOC = "M11";\n';
const lang = (page, l) => page.eval(async (x) => (await import('/js/i18n.js')).setLanguage(x), l);
// the wizard's location field (its value), on its page now
const locationShown = (page) => page.eval(() => [...document.querySelectorAll('.dlg-overlay input[type=text], .dlg-overlay .form-grid select')].map((i) => i.value).find((v) => /(^|\/)(src|sim)$/.test(v)) ?? null);

uiTest('A device\'s folder: New Source and the Test Bench Wizard offer basys2/src and basys2/sim, the source written there (#7013)', E, async (page) => {
  await makeProject(env, { name: 'DevFolder', board: 'basys2', top: 'top', constraints: 'basys2/constraints/top.ucf',
    files: { 'basys2/src/top.vhd': TOP, 'basys2/constraints/top.ucf': UCF } });
  await page.openProject('DevFolder');
  try {
    for (const [l, next, cancel, title, tbTitle] of [['en', 'Next >', 'Cancel', 'Add Source', 'Test Bench Wizard'], ['pt', 'Seguinte >', 'Cancelar', 'Adicionar Fonte', 'Assistente de Bancada de Teste']]) {
      await lang(page, l);
      // New Source: a Boolean Algebra's location, basys2/src
      await page.eval(async () => { (await import('/js/new-source.js')).newSourceWizard({ type: 'tt' }); });
      await page.waitDialog(title);
      await page.dialogButton(next);
      assert.equal(await locationShown(page), 'basys2/src', `${l}: New Source's location`);
      if (l === 'en') {
        await page.fill('.dlg-overlay .wiz-main input[type=text]', 'maj3');
        await page.dialogButton(next);
        await page.dialogButton('Finish');
        await page.waitNoDialog();
        await page.waitFor(() => window.Silinx.active?.id === 'tt:basys2/src/maj3.bool.json', [], { what: 'the new source in basys2/src' });
      } else {
        await page.dialogButton(cancel);
        await page.waitNoDialog();
      }
      // the Test Bench Wizard: basys2/sim
      await page.eval(async () => { (await import('/js/tbwizard.js')).testBenchWizard({ module: 'top' }); });
      await page.waitDialog(tbTitle);
      assert.equal(await locationShown(page), 'basys2/sim', `${l}: the Test Bench Wizard's location`);
      await page.dialogButton(cancel);
      await page.waitNoDialog();
    }
  } finally {
    await lang(page, 'en');
  }
  assert.ok((await env.server.api('GET', '/api/projects/DevFolder')).fileTree.includes('basys2/src/maj3.bool.json'));
  assert.doesNotMatch(await page.consoleText(), /WARNING|ERROR/);
});
