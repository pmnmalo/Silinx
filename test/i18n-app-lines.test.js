// The console's lines the application makes away from the call that says them (#9860): a constant (the browser edition's
// storage: web/js/storage-choice.js, storage-persist.js), or a function of core/ (a project made from an example in
// another language, core/example-language.js; its bench, core/chip-bench.js). The scans of the calls' own texts
// (web-i18n.test.js, web-i18n-made.test.js) do not read them: here each is made by its function, then translated.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { OFFER, KEPT, copyQuestion, deleteQuestion, keptLine, deletedLine } from '../web/js/storage-choice.js';
import { REFUSED } from '../web/js/storage-persist.js';
import { chipBench, chipBenchLine } from '../core/chip-bench.js';
import { boardBenchLine } from '../core/board-example-bench.js';
import { exampleInLanguage } from '../core/example-language.js';
import { fpgaBenchPart } from '../core/project-bench.js';
import { scratchEnv } from './server-helpers.js';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: k => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true });
const { t, lateDictionaries } = await import('../web/js/i18n.js');
await lateDictionaries;
const WEB = path.join(import.meta.dirname, '..', 'web', 'js');

test('#9860 the browser edition\'s storage: the offer, its answers, the projects copied or moved, the refusal', () => {
  assert.equal(t(OFFER), 'Este navegador pode guardar os projetos numa pasta no disco, onde não se perdem ao limpar os dados do navegador: escolha uma pasta de trabalho, ou mantenha-os no armazenamento deste navegador.');
  assert.equal(t(KEPT), 'Os projetos ficam no armazenamento deste navegador (Ficheiro > Abrir Pasta de Trabalho… guarda-os numa pasta no disco).');
  assert.equal(t(REFUSED), 'O navegador não tornou o seu armazenamento persistente: pode apagar os projetos lá guardados quando faltar espaço no disco (Ficheiro > Exportar Projeto (.zip)… guarda uma cópia).');
  assert.equal(t(keptLine(['a', 'LAB 2'])), 'Mantido(s) também 2 projeto(s) no armazenamento deste navegador: a, LAB 2.');
  assert.equal(t(deletedLine(['a'], 'Work')), 'Apagado(s) 1 projeto(s) do armazenamento deste navegador: a (agora na pasta \'Work\').');
  for (const q of [copyQuestion(['a', 'b'], 'Work'), deleteQuestion(['a'], 'Work')]) assert.notEqual(t(q), q);
  assert.equal(t('Copied 2 project(s) from the browser\'s storage into the folder \'Work\': a, b.'), 'Copiado(s) 2 projeto(s) do armazenamento do navegador para a pasta \'Work\': a, b.');
  assert.equal(t('No project copied into the folder \'Work\'.'), 'Nenhum projeto copiado para a pasta \'Work\'.');
  assert.equal(t('Projects are now kept in this browser\'s storage.'), 'Os projetos ficam agora no armazenamento deste navegador.');
  assert.equal(t('Projects are now kept in the folder \'Work\' on the disk: each project is a folder in the format of the full Silinx application.'),
    'Os projetos ficam agora na pasta \'Work\' no disco: cada projeto é uma pasta no formato da aplicação Silinx completa.');
});

test('#9860 the storage\'s lines are written as the application\'s, the ones drawn in its language (log alone draws a line as it is)', () => {
  const src = f => fs.readFileSync(path.join(WEB, f), 'utf8');
  assert.match(src('app.js'), /persistBrowserStorage\(st, appLog\)/);
  assert.match(src('storage-offer.js'), /import \{ appLog as log \} from '\.\/console\.js'/);
  assert.match(src('project.js'), /\n {2}appLog\(line\(st\), 'ok'\)/);
  assert.match(src('project.js'), /\n {2}appLog\(r\.copied\.length \? `Copied /);
});

test('#9860 a project made from an example in another language: its lines, a name in capitals too', async () => {
  const tmp = await scratchEnv('silinx-app-lines-');
  after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const P = await import('../server/projects.js');
  for (const name of ['gates1', 'LAB1']) {
    await P.createProject({ name, template: 'gates-fpga', board: 'nexys2' });
    const { lines } = await exampleInLanguage(P, name, 'verilog', { example: 'gates-fpga' });
    assert.deepEqual(lines.map(t), [
      `${name}: feito a partir do exemplo gates-fpga em Verilog, a Linguagem Preferida do projeto (a do exemplo: VHDL-2008); 1 desenho(s) gerado(s) de novo nela.`,
      `${name}: o seu HDL escrito à mão fica como o exemplo o tem: nexys2/sim/tb_gates.vhd em VHDL-2008; as fontes novas são em Verilog.`,
      'nexys2/src/gates.sch.json: o seu HDL é agora em Verilog, nexys2/src/gates.v (nexys2/src/gates.vhd removido)']);
  }
  // (files by hand in two languages, none drawn again)
  assert.equal(t('b: its HDL written by hand stays as the example has it: a.v, b.v in Verilog; c.vhd in VHDL-2008; new sources are VHDL-93.'),
    'b: o seu HDL escrito à mão fica como o exemplo o tem: a.v, b.v em Verilog; c.vhd em VHDL-2008; as fontes novas são em VHDL-93.');
  assert.equal(t('b: made from the example uart-fpga in Verilog, the project\'s Preferred Language (the example\'s own: VHDL-2008).'),
    'b: feito a partir do exemplo uart-fpga em Verilog, a Linguagem Preferida do projeto (a do exemplo: VHDL-2008).');
});

test('#9860 an example\'s bench on a chip with no board: all wired, its pins chosen, not wired for each reason', () => {
  const said = (m, constraints) => [`lab1: ${chipBenchLine(m, constraints)}.`, `LAB1: ${chipBenchLine(m, constraints)}.`].map(t);
  const bench = (chip, ports, locs) => JSON.parse(chipBench({ top: 'top', preferredLanguage: 'vhdl' }, chip, ports, locs).text);
  const names = rest => [`lab1: ${rest}`, `LAB1: ${rest}`];
  const led = [{ name: 'led', dir: 'out', width: 1, msb: null, lsb: null }], pq = fpgaBenchPart(null, { part: 'xc3s250e', package: 'pq208' });
  const head = (chip, n) => `a sua bancada bench.circ.json: o ${chip} e, à sua volta, ${n} componente(s) nas suas portas, como uma placa os daria`;
  const chosen = chip => `; os seus pinos escolhidos pelo Silinx entre os pinos de E/S livres do ${chip} (os do exemplo são os do dispositivo da sua própria placa), escritos nas suas restrições: mude-os no Planeamento de Pinos de E/S.`;
  const place = '; coloque-as no Planeamento de Pinos de E/S e ligue-as depois aos pinos do chip';
  const wired = bench(pq, led, { assignments: { led: { loc: 'P2' } } }), bare = bench(pq, led, { assignments: { led: { loc: 'M5' } } });
  assert.deepEqual(said(wired), names(`${head('XC3S250E PQ208', 1)}.`));
  assert.deepEqual(said(wired, '# Pins chosen by Silinx for top'), names(head('XC3S250E PQ208', 1) + chosen('XC3S250E PQ208')));
  assert.deepEqual(said(bare), names(`${head('XC3S250E PQ208', 1)}; não ligadas, as suas restrições não as põem em nenhum pino do XC3S250E PQ208 (os pinos de um exemplo são os do dispositivo da sua própria placa): led${place}.`));
  // (each source of the pins Silinx knows)
  const line = chipBenchLine(bare, '# Pins chosen by Silinx for top'), by = /\((its package file's|its device description's|those the .+? wires)\) all taken/;
  assert.match(line, by);
  for (const [en, pt] of [['its package file\'s', 'do seu ficheiro de encapsulamento'], ['its device description\'s', 'da sua descrição de dispositivo'], ['those the Papilio One wires', 'os que a Papilio One liga']]) {
    const out = t(`lab1: ${line.replace(by, `(${en}) all taken`)}.`);
    assert.match(out, new RegExp(`; não ligadas, os \\d+ pino\\(s\\) que o Silinx conhece do XC3S250E PQ208 \\(${pt}\\) todos ocupados: led; coloque-as `));
    assert.ok(out.endsWith(chosen('XC3S250E PQ208')), out);
  }
});

test('#10324 an example\'s bench on a board that lacks some of what it uses: each kind of part, one alone, all', () => {
  const said = (...labels) => t(`LAB1: ${boardBenchLine({ parts: [{ id: 'F1', type: 'fpga-tangnano9k' }, ...labels.map((label, i) => ({ id: `X${i}`, type: 'led', label }))] })}.`);
  const head = 'LAB1: a sua bancada bench.circ.json: a Sipeed Tang Nano 9K e, ligado aos pinos dos seus conectores, o que o exemplo usa e a placa não tem: ';
  assert.equal(said('sw[0]', 'btn1', 'led[0]', 'digit0'), `${head}interruptores, botões, LEDs, um mostrador de 7 segmentos.`);
  assert.equal(said('led4'), `${head}LEDs.`);
  // (made again on a board that has them all)
  assert.equal(t('its bench bench.circ.json: the Digilent Basys 3 alone, which has all the example uses.'), 'a sua bancada bench.circ.json: só a Digilent Basys 3, que tem tudo o que o exemplo usa.');
});
