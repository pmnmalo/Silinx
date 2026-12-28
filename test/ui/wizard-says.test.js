// UI (#11465): a wizard's page that cannot be checked says why in the wizard and stays on it: New Project's second page with
// the server not answering; Next > goes on once it answers again. Nothing left as an error nobody waited for, no warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const step = (page) => page.eval(() => document.querySelector('.dlg-overlay .wiz-side .step.cur')?.textContent);

uiTest('#11465 New Project: the list of projects cannot be read: said in the wizard, which stays on its page; Next > goes on once it can', () => env, async (page) => {
  await page.booted({ startup: true });
  await page.menu('File', 'New Project…');
  await page.waitDialog('New Project Wizard');
  await page.dialogButton('Next >');
  await page.waitForSelector('.dlg-overlay .wiz-main input[type=text]');
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'SaysWhy');
  const at = await step(page);
  await page.eval(() => {
    const was = window.fetch;
    window.__back = () => { window.fetch = was; };
    window.fetch = (u, o) => (/\/api\/projects$/.test(String(u)) ? Promise.reject(new TypeError('Failed to fetch')) : was(u, o));
  });
  await page.dialogButton('Next >');
  await page.waitFor(() => /the Silinx server is not running/.test(document.querySelector('.dlg-overlay .wiz')?.textContent), [], { what: 'the reason in the wizard' });
  assert.equal(await step(page), at);
  assert.doesNotMatch(await page.consoleText(), /ERROR|WARNING/);
  await page.eval(() => window.__back());
  await page.dialogButton('Next >');
  await page.waitFor((a) => document.querySelector('.dlg-overlay .wiz-side .step.cur')?.textContent !== a, [at], { what: 'the next page' });
  assert.doesNotMatch(await page.eval(() => document.querySelector('.dlg-overlay .wiz').textContent), /not running/);
  await page.dialogButton('Cancel');
});
