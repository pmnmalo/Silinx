// UI: Settings ▸ Help & Feedback (#6938): its entries, each one's dialog saying where it leads, then its GitHub page in a
// new tab (window.open stood in for): the bug report form prefilled with the version, the edition, the browser and the
// system only if the box is ticked (never the project's name or a path), the feature request form, Discussions' Q&A and
// General, the private security advisory; Cancel opens nothing; a tab the browser did not open said in the console; the
// Help menu's entries (the command palette's); in Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { VERSION_LABEL, REPOSITORY } from '../../core/version.js';
import { browserAndOs } from '../../core/feedback.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const GH = `https://github.com/${REPOSITORY}`;

// the header's Settings ▸ <sub>: its entries, or one chosen
async function feedbackMenu(page, sub, entry) {
  await page.closeMenus();
  await page.click('#settings-btn');
  await page.waitForSelector('body > .menu-popup .mi');
  const labels = await page.eval(() => [...document.querySelectorAll('body > .menu-popup:not(.sub) > .mi .lbl')].map((l) => l.textContent));
  assert.ok(labels.includes(sub), `${sub} in ${labels}`);
  await page.hover(await page.point('body > .menu-popup:not(.sub) > .mi', { index: labels.indexOf(sub) }));
  await page.waitForSelector('.menu-popup.sub .mi');
  const subs = await page.eval(() => [...document.querySelectorAll('.menu-popup.sub .mi .lbl')].map((l) => l.textContent));
  if (entry) await page.click('.menu-popup.sub .mi', { index: subs.indexOf(entry) });
  else await page.closeMenus();
  return subs;
}
// window.open stood in for: what it was asked to open (null: as a browser that blocks it)
const standIn = (page, blocked = false) => page.eval((b) => { window.__opened = []; window.open = (u, t) => { window.__opened.push([u, t]); return b ? null : {}; }; }, blocked);
const opened = (page) => page.eval(() => window.__opened);
const dialogText = (page) => page.eval(() => [...document.querySelectorAll('.dlg-overlay')].pop().querySelector('.dlg-body').innerText);

uiTest('#6938 Settings ▸ Help & Feedback: each channel\'s dialog, then its GitHub page; a bug report prefilled with nothing personal', E, async (page) => {
  await makeProject(env, { name: 'SecretCourseWork', template: 'empty', board: 'basys2-250' });
  await page.openProject('SecretCourseWork');
  await standIn(page);
  assert.deepEqual(await feedbackMenu(page, 'Help & Feedback'), ['Report a Bug…', 'Request a Feature…', 'Ask a Question…', 'Send Feedback…', 'Report a Security Problem…']);
  // Report a Bug…: what it is, public, the values it fills in shown, ticked
  await feedbackMenu(page, 'Help & Feedback', 'Report a Bug…');
  await page.waitDialog('Report a Bug');
  const { browser, os } = browserAndOs(await page.eval(() => navigator.userAgent));
  assert.notEqual(browser, 'unknown');
  const text = await dialogText(page);
  assert.match(text, /describe it in a new issue on GitHub/);
  assert.match(text, /What you write there is public/);
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.feedback-env tr')].map((r) => [...r.cells].map((c) => c.textContent))),
    [['Version', VERSION_LABEL], ['Edition', 'local server'], ['Browser and system', `${browser} on ${os}`]]);
  assert.equal(await page.eval(() => document.querySelector('.feedback-include').checked), true);
  await page.dialogButton('Open GitHub');
  await page.waitNoDialog();
  const [[url, target]] = await opened(page);
  assert.equal(target, '_blank');
  assert.equal(url, `${GH}/issues/new?template=bug_report.yml&${new URLSearchParams({ version: VERSION_LABEL, edition: 'local server', browser: `${browser} on ${os}` })}`);
  assert.deepEqual([...new URL(url).searchParams.keys()], ['template', 'version', 'edition', 'browser']);
  assert.doesNotMatch(decodeURIComponent(url), /SecretCourseWork|Mozilla|AppleWebKit/, 'no project, no whole user agent');
  if (env.server?.workspace) assert.ok(!decodeURIComponent(url).includes(env.server.workspace), 'no path');
  // … the box unticked: the form alone
  await standIn(page);
  await feedbackMenu(page, 'Help & Feedback', 'Report a Bug…');
  await page.waitDialog('Report a Bug');
  await page.click('.feedback-include');
  await page.dialogButton('Open GitHub');
  assert.deepEqual(await opened(page), [[`${GH}/issues/new?template=bug_report.yml`, '_blank']]);
  // the others: their pages, no prefill; the security one private
  const OTHERS = [['Request a Feature…', 'Request a Feature', `${GH}/issues/new?template=feature_request.yml`, /public/],
    ['Ask a Question…', 'Ask a Question', `${GH}/discussions/new?category=q-a`, /GitHub Discussions/],
    ['Send Feedback…', 'Send Feedback', `${GH}/discussions/new?category=general`, /GitHub Discussions/],
    ['Report a Security Problem…', 'Report a Security Problem', `${GH}/security/advisories/new`, /privately.*never in a public issue[\s\S]*Only you and the developers see the report/]];
  for (const [entry, title, page2, said] of OTHERS) {
    await standIn(page);
    await feedbackMenu(page, 'Help & Feedback', entry);
    await page.waitDialog(title);
    assert.match(await dialogText(page), said, title);
    assert.equal(await page.eval(() => document.querySelector('.feedback-env')), null, `${title}: nothing filled in`);
    await page.dialogButton('Open GitHub');
    await page.waitNoDialog();
    assert.deepEqual(await opened(page), [[page2, '_blank']], title);
  }
  // Cancel: nothing opened
  await standIn(page);
  await feedbackMenu(page, 'Help & Feedback', 'Send Feedback…');
  await page.waitDialog('Send Feedback');
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  assert.deepEqual(await opened(page), []);
  // a tab the browser did not open: its address in the console, as an error
  await standIn(page, true);
  await feedbackMenu(page, 'Help & Feedback', 'Ask a Question…');
  await page.waitDialog('Ask a Question');
  await page.dialogButton('Open GitHub');
  await page.waitConsole(/ERROR: Ask a Question: The browser did not open a new tab \(pop-ups blocked\?\): open https:\/\/github\.com\/\S+\/discussions\/new\?category=q-a/);
  // the Help menu's entries (the command palette's), the same dialogs
  await standIn(page);
  await page.menu('Help', 'Request a Feature…');
  await page.waitDialog('Request a Feature');
  await page.dialogButton('Open GitHub');
  assert.deepEqual(await opened(page), [[`${GH}/issues/new?template=feature_request.yml`, '_blank']]);
});

uiTest('#6938 Help & Feedback in Portuguese: the entries, a dialog, its button, the console\'s error', E, async (page) => {
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.waitFor(() => document.getElementById('settings-btn').title === 'Definições', [], { what: 'Portuguese' });
    assert.deepEqual(await feedbackMenu(page, 'Ajuda e Comentários'), ['Reportar um Erro…', 'Pedir uma Funcionalidade…', 'Fazer uma Pergunta…', 'Enviar Comentários…', 'Reportar um Problema de Segurança…']);
    await standIn(page);
    await feedbackMenu(page, 'Ajuda e Comentários', 'Reportar um Erro…');
    await page.waitDialog('Reportar um Erro');
    const text = await dialogText(page);
    assert.match(text, /Algo não funciona como devia/);
    assert.match(text, /Preencher a versão, a edição, o navegador e o sistema/);
    assert.match(text, /Nada mais é enviado/);
    assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.feedback-env tr')].map((r) => r.cells[0].textContent)), ['Versão', 'Edição', 'Navegador e sistema']);
    // (the values as they are, not translated)
    assert.equal(await page.eval(() => document.querySelectorAll('.feedback-env tr')[1].cells[1].textContent), 'local server');
    await page.dialogButton('Abrir o GitHub');
    await page.waitNoDialog();
    assert.match((await opened(page))[0][0], /\/issues\/new\?template=bug_report\.yml&version=/);
    await standIn(page, true);
    await feedbackMenu(page, 'Ajuda e Comentários', 'Reportar um Problema de Segurança…');
    await page.waitDialog('Reportar um Problema de Segurança');
    assert.match(await dialogText(page), /nunca num issue público[\s\S]*Só o próprio e os programadores veem o relatório/);
    await page.dialogButton('Abrir o GitHub');
    await page.waitConsole(/ERROR: Reportar um Problema de Segurança: O navegador não abriu um novo separador \(pop-ups bloqueados\?\): abra https:\/\/github\.com\/\S+\/security\/advisories\/new/);
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
});
