// UI (#9683): the browser edition with a Zynq device alone on its project's bench, on the real site
// (scripts/build-standalone.mjs): regs-zynq with its terminal taken off, its device's settings kept (#9757). Its Toolchain in Design Properties is locked to
// Silinx's; Generate Programming File builds the top Silinx writes (the PS7, the register map's slave, the counter), no
// warning, the .bit downloaded with its name, and named by the Design Summary; the top's line in Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { setupUi, uiTest, waitDownload } from './harness.js';
import { buildSite } from './site-lib.js';
import { parseBitHeader } from '../../server/programmer.js';

let env, site;
before(async () => {
  env = await setupUi({ server: false });
  if (env.skip) return;
  site = await buildSite(env.tmp);
});
after(async () => { site?.close?.(); await env?.teardown?.(); });
const E = () => (site?.skip ? { skip: site.skip } : env);
const WRITTEN = "zybo: its PL's top counter_zynq (build/zynq/zybo/counter_zynq.vhd), written by Silinx: the PS7, its M_AXI_GP0 on the registers of zybo/cnt_regs.regs.json, and counter.";

async function bitstream(page, label, end) {
  await page.setView('impl');
  const before = (await page.consoleText()).length;
  await page.treeRow('#procs', label, { dbl: true, exact: true });
  await page.waitConsole(/=== SILINX (DONE|FAILED)/, { timeout: 300000 }).catch(async (e) => { throw new Error(`${e.message}\n${(await page.consoleText()).slice(-3000)}`); });
  await page.waitFor(() => !window.Silinx.busy, [], { what: 'flow finished', timeout: 30000 });
  const log = (await page.consoleText()).slice(before);
  assert.match(log, end, log.slice(-3000));
  assert.deepEqual(log.split('\n').filter((l) => /WARNING|ERROR|AVISO|ERRO\b/.test(l)), []);
  return log;
}

uiTest('#9683 the browser edition: a Zynq alone with its register map, its toolchain locked, its bitstream from Silinx\'s top, no warning; Portuguese', E, async (page) => {
  await page.goto(site.url);
  await page.waitFor(() => window.SilinxApp && window.Silinx.devices, [], { what: 'site boot', timeout: 60000 });
  await page.menu('File', 'New Project…');
  await page.waitDialog('New Project Wizard');
  await page.click('.dlg-overlay .kind-card[data-start=multi] input');
  await page.dialogButton('Next >');
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'Alone');
  await page.fill('.dlg-overlay .wiz-main select', 'regs-zynq', { index: 0 });
  await page.dialogButton('Next >');
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project?.name === 'Alone');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor(() => !!window.SilinxApp.findDoc('circ:bench.circ.json')?.circuitEditor, [], { what: 'the bench open' });
  // (while its project is still opening, its pins moved out of the bench: saved all the same, #10155)
  assert.equal(await page.eval(async () => {
    const d = window.SilinxApp.findDoc('circ:bench.circ.json'), { cables, ...m } = d.circuitEditor.getModel();
    d.circuitEditor.applyModel({ ...m, parts: m.parts.filter((p) => p.type !== 'terminal') }, { mine: true });
    window.SilinxApp.setDirty(d, true);
    return window.SilinxApp.saveAll();
  }), true, 'the bench saved');
  await page.goto(site.url);
  await page.waitFor(() => window.SilinxApp && window.Silinx.project?.name === 'Alone' && window.Silinx.project.top === 'counter', [], { what: 'the project of one device', timeout: 30000 })
    .catch(async (e) => { throw new Error(`${e.message}: ${await page.eval(() => JSON.stringify(window.Silinx?.project))}`); });
  await page.menu('Project', 'Design Properties…');
  await page.waitDialog('Design Properties');
  const tool = await page.eval(() => {
    const s = [...document.querySelectorAll('.dlg-overlay label')].find((x) => x.textContent === 'Toolchain:').nextElementSibling;
    return [s.value, s.disabled];
  });
  assert.deepEqual(tool, ['silinx', true]);
  await page.dialogButton('Cancel');
  await page.waitNoDialog();

  const log = await bitstream(page, 'Generate Programming File', /Process "Generate Programming File" completed successfully(?! with)/);
  assert.ok(log.includes(WRITTEN), log.slice(0, 3000));
  const h = parseBitHeader(fs.readFileSync(await waitDownload(page, 'counter_zynq.bit')));
  assert.match(h.part, /7z020clg400/);
  await page.waitFor(() => document.body.textContent.includes('build/counter_zynq.bit'), [], { what: 'the bitstream in the Design Summary' });

  await page.eval(() => localStorage.setItem('silinx.lang', 'pt'));
  await page.goto(site.url);
  await page.waitFor(() => document.documentElement.lang === 'pt' && window.Silinx?.project?.name === 'Alone', [], { what: 'Portuguese', timeout: 60000 });
  const pt = await bitstream(page, 'Gerar Ficheiro de Programação', /SILINX DONE/);
  assert.ok(!pt.includes("its PL's top"), 'none left in English');
  assert.match(pt, /zybo: .*counter_zynq \(build\/zynq\/zybo\/counter_zynq\.vhd\)/);
  await page.eval(() => localStorage.removeItem('silinx.lang'));
}, { url: () => 'about:blank', timeout: 900000 });
