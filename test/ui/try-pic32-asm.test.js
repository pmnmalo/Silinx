// UI (#12186): a PIC32's assembly in the code editor: an Explorer 16/32's .s, its language PIC32 Assembly in the status line, its
// comments (#), registers and instructions coloured apart; its Try it: its routines, its input registers by their o32 names, Call:
// the program built by mipsel-elf-gcc in the page's worker (@silinx/mips-gcc), as its Build builds it, the routine called on the
// emulated PIC32MX, its registers, memory and pins in the panel, no line of flags, no warning; Portuguese. The package as the
// tests' shared folder keeps it (test/mips-gcc-lib.mjs), when it is there, put in the page's cache, else npm's registry's.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setupUi, uiTest } from './harness.js';
import { MIPS_GCC } from '../../core/mips-gcc-pin.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const SUB = `# twice and a LED
    .data
sum: .word 0
    .text
twice: addu $v0, $a0, $a0; sw $v0, sum
    jr $ra
lamp: li $t0, 2
    sw $t0, TRISGCLR
    sw $t0, LATGSET
    jr $ra
`;
const SHARED = path.join(process.env.SILINX_MIPS_GCC_DIR ?? path.join(os.tmpdir(), 'silinx-mips-gcc-tests', MIPS_GCC.version), 'package.tgz');
const DOC = '.doc:not([hidden])', P = `${DOC} .try-routine`;
const shown = (page) => page.eval((p) => [...document.querySelectorAll(`${p} .try-routine-line`)].map((l) => l.textContent), P);
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
async function called(page, routine, regs, first) {
  await page.fill(`${P} .try-routine-pick`, routine);
  await page.fill(`${P} .try-routine-regs`, regs);
  await page.click(`${P} .try-routine-call`);
  await page.waitFor((p, re) => new RegExp(re).test(document.querySelector(`${p} .try-routine-line`)?.textContent ?? ''), [P, first], { what: `${routine}'s results`, timeout: 240000 })
    .catch(async (e) => { throw new Error(`${e.message}\n${(await lines(page)).slice(-6).join('\n')}`); });
  return (await shown(page)).slice(1);
}

uiTest('#12186 a PIC32\'s .s in the editor: PIC32 Assembly, its colours; Try it: its routines built in the page and called, no warning; Portuguese', E, async (page) => {
  await page.waitFor(() => window.SilinxApp && window.Silinx?.startupChecked, [], { what: 'app boot' });
  if (fs.existsSync(SHARED)) await page.eval(async (url, b64) => { await (await caches.open('silinx-mips-gcc')).put(url, new Response(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)))); }, MIPS_GCC.url, fs.readFileSync(SHARED).toString('base64'));
  await page.eval(async (n, b) => (await import('/js/processor-new.js')).createProcessorProject(n, b), 'MipsTry', 'explorer-1632-pic32');
  await page.eval(async (sub) => {
    await (await import('/js/api.js')).api.writeFile('MipsTry', 'pic32/sub.s', sub);
    const { app } = await import('/js/app.js');
    await app.reloadProject();
    await app.openFile('pic32/sub.s');
  }, SUB);
  await page.waitFor((d) => /twice:/.test(document.querySelector(`${d} .cm-content`)?.textContent ?? '') && !!document.querySelector(`${d} .try-routine-btn`), [DOC], { what: 'the .s, its Try it' });
  // (its words, each a span of its own: a comment, a label, a register, an instruction after a ;)
  await page.waitFor((d) => [...document.querySelectorAll(`${d} .cm-line span`)].some((s) => s.textContent === '# twice and a LED'), [DOC], { what: 'its colours' });
  const colour = await page.eval((d) => Object.fromEntries([...document.querySelectorAll(`${d} .cm-line span`)].map((s) => [s.textContent.trim(), getComputedStyle(s).color])), DOC);
  const some = ['# twice and a LED', 'twice:', '$a0', 'sw'].map((w) => colour[w]);
  assert.ok(some.every(Boolean) && new Set(some).size >= 3, JSON.stringify(colour));
  assert.ok(await page.eval(() => document.body.innerText.includes('PIC32 Assembly')), 'its language in the status line');
  await page.click(`${DOC} .try-routine-btn`);
  await page.waitFor((p) => !!document.querySelector(`${p} .try-routine-pick option`), [P], { what: 'its panel' });
  assert.deepEqual(await page.eval((p) => [[...document.querySelectorAll(`${p} .try-routine-pick option`)].map((o) => o.value), document.querySelector(`${p} .try-routine-regs`).placeholder], P), [['twice', 'lamp'], 'a0=5 a1=0x1F']);
  assert.deepEqual(await called(page, 'twice', 'a0=21', '^twice returned after \\d+ cycle\\(s\\)\\.$'), ['Registers changed: v0 0x00000000 → 0x0000002A.', 'Memory changed: sum+0 0x00 → 0x2A.', 'Pins changed: none.']);
  assert.ok((await lines(page)).includes('Try it pic32/sub.s: twice built by mipsel-elf-gcc…'));
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  assert.deepEqual((await called(page, 'lamp', '', '^lamp retornou ao fim de \\d+ ciclo\\(s\\)\\.$')).slice(1), ['Memória alterada: nenhuma.', 'Pinos alterados: RG1 z → 1.']);
  await page.waitConsole(/^Experimentar pic32\/sub\.s: lamp construída pelo mipsel-elf-gcc…$/m);
  assert.deepEqual((await lines(page)).filter((l) => /^(WARNING|ERROR|AVISO|ERRO)/.test(l)), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 400000 });
