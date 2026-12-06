// UI (#7537): Check for Updates when the repository's Latest release is another of its releases, a package's
// (micropython-wasm-v1.29.0-1): Silinx's own newest vX.Y.Z from the list of releases, not the package's; none in the
// list: said so; in Portuguese that line. GitHub's answers stubbed in the page.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest } from './harness.js';
import { REPOSITORY, VERSION } from '../../core/version.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const MICRO = { tag_name: 'micropython-wasm-v1.29.0-1', name: 'micropython-wasm-v1.29.0-1', html_url: `https://github.com/${REPOSITORY}/releases/tag/micropython-wasm-v1.29.0-1` };
const own = (v, more = {}) => ({ tag_name: `v${v}`, name: `v${v}`, html_url: `https://github.com/${REPOSITORY}/releases/tag/v${v}`, published_at: '2026-12-01T00:00:00Z', assets: [], ...more });
// GitHub's Latest: the MicroPython build; its list of releases: `list`
const stub = (page, list) => page.eval((micro, l) => {
  window.__ghCalls = [];
  window.__origFetch ||= window.fetch;
  window.fetch = (u, o) => {
    if (!/^https?:/.test(String(u)) || String(u).startsWith(location.origin)) return window.__origFetch(u, o);
    window.__ghCalls.push(String(u));
    if (!String(u).includes('api.github.com')) return Promise.reject(new Error('unexpected fetch'));
    const body = /\/releases\/latest$/.test(String(u)) ? micro : l;
    return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } }));
  };
}, MICRO, list);
const dlgText = (page) => page.eval(() => [...document.querySelectorAll('.dlg-overlay')].pop()?.innerText || '');
async function check(page, re) {
  await page.menu(await page.eval(async () => (await import('/js/i18n.js')).t('Help')), await page.eval(async () => (await import('/js/i18n.js')).t('Check for Updates…')));
  await page.waitFor((r) => new RegExp(r).test([...document.querySelectorAll('.dlg-overlay')].pop()?.innerText || ''), [re.source], { what: String(re) });
  const t = await dlgText(page);
  await page.key('Escape');
  await page.waitNoDialog();
  return t;
}

uiTest('#7537 Check for Updates: the Latest a package\'s release, Silinx\'s own newest from the list; none, said so; Portuguese', E, async (page) => {
  // (a newer Silinx in the list, packages' releases newer than it, a draft and a prerelease newer still)
  await stub(page, [MICRO, own('99.4.0', { draft: true }), own('99.3.0', { prerelease: true }), { tag_name: 'silinx-fpga-v99.9.0' }, own('99.2.0'), own(VERSION)]);
  const t = await check(page, /A new version is available: Silinx 99\.2\.0/);
  assert.doesNotMatch(t, /micropython/);
  assert.deepEqual((await page.eval(() => window.__ghCalls)).slice(0, 2), [`https://api.github.com/repos/${REPOSITORY}/releases/latest`, `https://api.github.com/repos/${REPOSITORY}/releases?per_page=100`]);
  // (Silinx's own the newest: up to date, the line naming it)
  await stub(page, [MICRO, own(VERSION), own('1.0.0')]);
  const up = await check(page, /is up to date/);
  assert.match(up, new RegExp(`Latest release on GitHub: ${VERSION.replace(/\./g, '\\.')}`));
  // (no Silinx release in the list: said so)
  await stub(page, [MICRO]);
  await check(page, /Could not check for updates: no Silinx release found on GitHub\./);
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await check(page, /Não foi possível procurar atualizações: nenhuma versão do Silinx no GitHub\./);
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});
