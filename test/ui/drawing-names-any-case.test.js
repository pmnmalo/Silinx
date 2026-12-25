// UI (#10707): a drawing whose file's name is in capitals (OTHER.FSM.JSON, copied from another system) is a drawing as any:
// its row in the Design pane, its HDL file made from it, its editor opened by it; each kind opens in its own; no warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

uiTest('#10707 a drawing named in capitals: its row, its HDL and its editor, as in small letters', E, async (page) => {
  await makeProject(env, { name: 'Caps', template: 'traffic-fpga' });
  await page.openProject('Caps');
  // copies of the project's drawings beside them, named in capitals, as another program would leave them
  const made = await page.eval(async () => {
    const { api } = await import('/js/api.js'), out = [];
    for (const f of window.Silinx.fileTree.filter((x) => /src\/.*\.(fsm|bool)\.json$/.test(x))) {
      const kind = /\.(\w+)\.json$/.exec(f)[1], d = JSON.parse(await api.readFile('Caps', f)), to = f.replace(/[^/]+$/, `OTHER_${kind.toUpperCase()}.${kind.toUpperCase()}.JSON`);
      d.name = `other_${kind}`;
      delete d.generatedFile;
      await api.writeFile('Caps', to, JSON.stringify(d, null, 2));
      out.push(to);
    }
    await window.SilinxApp.reloadProject();
    return out;
  });
  assert.deepEqual(made.map((f) => f.split('/').pop()).sort(), ['OTHER_BOOL.BOOL.JSON', 'OTHER_FSM.FSM.JSON']);
  for (const [kind, id] of [['fsm', 'fsm'], ['bool', 'tt']]) {
    const file = made.find((f) => f.includes(`OTHER_${kind.toUpperCase()}.`));
    await page.waitFor((n) => [...document.querySelectorAll('#hier .row')].some((r) => r.textContent.includes(n)), [`other_${kind}`], { what: `the row of ${file}`, timeout: 30000 });
    // (its HDL: a file of the project, linked to it)
    await page.waitFor(async (a) => {
      const { api } = await import('/js/api.js');
      const g = JSON.parse(await api.readFile('Caps', a)).generatedFile;
      return !!g && window.Silinx.fileTree.includes(g);
    }, [file], { what: `the HDL of ${file}`, timeout: 30000 });
    await page.eval((f) => window.SilinxApp.openFile(f), file);
    await page.waitFor((w) => window.Silinx.active?.id === w, [`${id}:${file}`], { what: `the editor of ${file}`, timeout: 30000 });
  }
  assert.deepEqual(page.console.filter((c) => /^(warning|warn|error)$/.test(c.type)).map((c) => c.text), []);
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((x) => x.textContent.trim()).filter((l) => /^(WARNING|ERROR)/.test(l))), []);
});
