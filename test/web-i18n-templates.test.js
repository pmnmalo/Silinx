// web/js's messages written as template literals (#8959): every toast, console line, dialog and label built with
// ${…} has a Portuguese translation, its holes filled with sample values (a name, a number, a ternary's strings, a
// constant's value); one the samples miss is on the reviewed list below, with the values that reach its translation,
// or with the reason it has none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const WEB = path.join(ROOT, 'web', 'js');
Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
const { lateDictionaries, t } = await import('../web/js/i18n.js');
await lateDictionaries;

// a template literal (no nested backtick) given to a message's function, or a label's, title's, text's field
const TEMPLATE = /\b(?:(?:log(?:Error|Warning|Info)|message|appLog|uiLog|say|note|flash|toast|command(?:Error|Warning|Info)|confirmDlg|promptDlg)\(\s*(?:'[^'$`]*',\s*)?|(?:label|title|text|placeholder|'aria-label'): )`((?:[^`\\$]|\\.|\$\{(?:[^{}`]|\{[^{}`]*\})*\})*)`/g;
const HOLE = /\$\{((?:[^{}`]|\{[^{}`]*\})*)\}/g;
// a template's text as it is shown: its escapes read, the console's severity tag left out
const shown = (s) => s.replace(/\\n/g, '\n').replace(/\\(['"`\\])/g, '$1').replace(/^(?:ERROR|WARNING|INFO): ?/, '');

// the sources' string constants (PRODUCT…): a hole that names one, its value
const CONSTS = new Map();
for (const dir of [WEB, path.join(ROOT, 'core')]) for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.js'))) {
  for (const m of fs.readFileSync(path.join(dir, f), 'utf8').matchAll(/\bconst ([A-Z][A-Z0-9_]+) = '([^'\\]*)'/g)) if (!CONSTS.has(m[1])) CONSTS.set(m[1], m[2]);
}
// a hole's sample values: a constant's, a ternary's two strings, else a name, a number, a board, a module
function holeValues(e) {
  if (CONSTS.has(e.trim())) return [CONSTS.get(e.trim())];
  const m = /\?\s*'([^']*)'\s*:\s*'([^']*)'\s*$/.exec(e);
  return m ? [m[1], m[2]] : ['x', '1', 'basys2', 'Top'];
}
// the texts a template gives with the holes' values (`values`: one per hole; else every sample, at most 400)
function filled(tpl, values) {
  const parts = tpl.split(HOLE);   // (text, hole, text, hole…)
  let out = [parts[0]];
  for (let i = 1; i < parts.length; i += 2) {
    const vs = values ? [values[(i - 1) / 2]] : holeValues(parts[i]), next = [];
    for (const o of out) for (const v of vs) next.push(o + v + parts[i + 1]);
    out = next.slice(0, 400);
  }
  return out.map(shown);
}
const translated = (s) => t(s) !== s;

/** The templates of web/js's sources with words of their own: [{ file, line, tpl }]. */
function templatesOf(src, file) {
  const out = [];
  for (const m of src.matchAll(TEMPLATE)) {
    const tpl = m[1];
    if (!tpl.includes('${')) continue;
    if (!/[a-z]{3}/i.test(tpl.replace(HOLE, '').replace(/\b[A-Z0-9_]+\b/g, ''))) continue;   // (names and codes only)
    out.push({ file, line: src.slice(0, m.index).split('\n').length, tpl });
  }
  return out;
}
const sourceTemplates = () => fs.readdirSync(WEB).filter((x) => x.endsWith('.js') && !/^(i18n.*|schematic-demo-data|icons)\.js$/.test(x))
  .flatMap((f) => templatesOf(fs.readFileSync(path.join(WEB, f), 'utf8'), f));

const TRASH = '\\n(They are moved to the workspace\'s .trash folder, from where you can move them back.)';
// the templates the samples miss, by their file and their text's start: the values that reach the translation, or the
// reason there is none
const REVIEWED = {
  'text-doc.js: Open ${viewTitle(sch)}': ['Schematic'],
  'app.js: Browser edition: projects are stored ${where}. Imp': ['in this browser (File > Export Project (.zip)… to keep a copy)'],
  'asm-sim.js: The reset (active-${M().reset.active}, ${M().reset': ['high', 'synchronous'],
  'bench-implement-tree.js: Firmware: ${given.split(\'/\').pop()}': 'the same in Portuguese: Firmware and a file\'s name',
  'circuit-part-packages.js: ${part.id} ${had ? \'replaced in\' : \'added to\'} you': ['X1', 'added to', '', '74HC00', 'Quad NAND', '4 gates', ''],
  'circuit-part-packages.js: ${f.name} exported: the part ${p.part.id} (${p.par': ['x.silinx-part.json', 'X1', '74HC00'],
  'circuit-part-packages.js: Remove ${type} from the project? A circuit that us': ['parts/X1.silinx-part.json'],
  'circuit-part-packages.js: ${type} removed.': ['parts/X1.silinx-part.json'],
  'design-cpu.js: Generated from the ${noun}': ['schematic'],
  'device-remove-ui.js: Delete: ${gone}.': ['fpga: its cables deleted with it: serial'],
  'device-remove-ui.js: Delete: ${removedText(x)}.': ['uno: its sources a.c leave the project; its folder uno/ stays on the disk and in the Files view (Add to Project, or a device named uno placed again, brings them back)'],
  'emulator-icebreaker.js: Button ${k + 1}': 'the board\'s silkscreen, as the real board has it (#5636)',
  'files-page.js: Delete the folder \'${dir}\' and the ${files.length}': ['src', '2', TRASH, 'a.vhd', ''],
  'impact.js: ${title} failed: ${r.error || \'see log\'}': ['Programming FPGA', 'see log'],
  'impact.js: ${title} failed: ${e.message}': ['Programming FPGA', 'x'],
  'implement.js: ${SIM_MODEL_NAMES[step]} simulation model: ${rel} ': ['Post-Synthesis', 'gates_synthesis.vhd'],
  'print.js: ${filename}.png: ${p.width} × ${p.height} px': 'the same in Portuguese: a file\'s name and its size',
  'processes.js: Simulate ${name} Model': ['Post-Synthesis'],
  'sch-live-inputs.js:  (${inp.width} bits)': 'marked data-no-i18n: the width beside an input\'s name, as the editors write a bus\'s',
  'sch-modsym.js: The symbol is out of date: ${why}.': ['module \'m\' changed its ports (added a, b; removed c; direction changed d)'],
  'sch-props.js: WARNING: the I/O marker ${p.name} is not renamed: ': ['a', '\'b\' is already the name of another I/O marker: an I/O marker is a port of the module, drawn once; to use b in other places, give those wires the net name b. Choose another name.'],
  'timing-paths.js: slack ${ns(p.slack)}': ['1.234 ns'],
  'translation.js: Translated to ${label(lang)} (read-only)': ['VHDL'],
  'truthtable.js: kmap:${n}': 'a note\'s key, never shown',
  'tt-col-menu.js: Rename ${what}…': ['Input'],
  'tt-col-menu.js: Delete ${what}': ['Output'],
  'netlist-sources.js: WARNING: the ${name.toLowerCase()} model is older ': ['post-synthesis', 'Generate Post-Synthesis Simulation Model'],
  'netlist-sources.js: Generate and ${action}': ['Simulate'],
  'viewers.js: ERROR: ${kindName} schematic of ${inst.module}: ${': ['RTL', 'gates', 'x'],
  'wizards.js: WARNING:${d.tool} - "${d.file}" Line ${d.line}: ${': 'a tool\'s diagnostic in its own form (XST\'s WARNING:Xst - "file" Line n), as the Console shows the tools\' lines',
};
const keyOf = ({ file, tpl }) => `${file}: ${tpl.slice(0, 50)}`;

test('#8959 every message template of web/js has a Portuguese translation, or is reviewed with the reason it has none', () => {
  const all = sourceTemplates();
  assert.ok(all.length > 400, `${all.length} templates found`);
  const missing = all.filter((x) => !REVIEWED[keyOf(x)] && !filled(x.tpl).some(translated)).map((x) => `${x.file}:${x.line}: ${x.tpl}`);
  assert.deepEqual(missing, []);
  // the reviewed: still in the sources; their values reach a translation
  const keys = new Set(all.map(keyOf));
  assert.deepEqual(Object.keys(REVIEWED).filter((k) => !keys.has(k)), [], 'reviewed templates no longer in the sources');
  for (const x of all) {
    const r = REVIEWED[keyOf(x)];
    if (!Array.isArray(r)) continue;
    const [s] = filled(x.tpl, r);
    assert.ok(translated(s), `${x.file}:${x.line}: ${JSON.stringify(s)} has no translation`);
  }
});

test('#8959 the templates found untranslated, in Portuguese', () => {
  const T = {
    'Changed since:\nsrc/a.vhd\n\nUndo / Redo anyway (those changes are lost)?': 'Alterado desde então:\nsrc/a.vhd\n\nAnular / Refazer mesmo assim (essas alterações perdem-se)?',
    'gates.ucf assigns 2 pin(s) that do not exist on the Basys2 (P1=A1, P2=B2).\n\nRegenerate the constraints from the Basys2 pin table now? (ports are matched by name: clk, led, sw, btn, seg, an…)':
      'gates.ucf atribui 2 pino(s) que não existem na Basys2 (P1=A1, P2=B2).\n\nRegenerar agora as restrições a partir da tabela de pinos da Basys2? (os portos são associados pelo nome: clk, led, sw, btn, seg, an…)',
    'gates: gates.ucf uses 2 pin(s) that are not on the Basys2 (constraints made for another board): P1=A1, P2=B2':
      'gates: gates.ucf usa 2 pino(s) que não existem na Basys2 (restrições feitas para outra placa): P1=A1, P2=B2',
    '\'gates\' is not the top-level module of the implementation.\nSet it as top and continue?': '\'gates\' não é o módulo de topo da implementação.\nDefini-lo como topo e continuar?',
    'The target changed to the Nexys2.\nPin locations (LOC) in the constraints file are board specific.\n\nRegenerate the UCF from the Nexys2 pin table? (ports are matched by name: clk, led, sw, btn, seg, an…)':
      'O alvo mudou para a Nexys2.\nAs localizações dos pinos (LOC) no ficheiro de restrições são próprias de cada placa.\n\nRegenerar o UCF a partir da tabela de pinos da Nexys2? (os portos são associados pelo nome: clk, led, sw, btn, seg, an…)',
    'Erase the XCF04S and write gates.mcs?\n\nThe design will then load automatically at power-up when the board\'s mode jumper is set to ROM (Basys2: JP3).\nTip: use "Back up PROM" first if it holds something you want to keep.':
      'Apagar a XCF04S e escrever gates.mcs?\n\nO projeto passa a carregar automaticamente ao ligar quando o jumper de modo da placa estiver em ROM (Basys2: JP3).\nSugestão: use primeiro "Copiar PROM" se ela tiver algo que queira manter.',
    'The symbol is out of date: module \'m\' has a new symbol.': 'O símbolo está desatualizado: o módulo \'m\' tem um símbolo novo.',
    'The symbol is out of date: module \'m\' changed its ports (added a; direction changed d).': 'O símbolo está desatualizado: o módulo \'m\' mudou os seus portos (acrescentados a; direção mudada d).',
    'Placing AND2': 'A colocar AND2',
    'Started : "Check Syntax" of gates.': 'Iniciado : "Verificar Sintaxe" de gates.',
    'Process "Check Syntax" failed': 'Processo "Verificar Sintaxe" falhou',
    'Process "Check Syntax" completed successfully': 'Processo "Verificar Sintaxe" concluído com sucesso',
    'Process "Check Syntax" completed successfully with 2 warning(s)': 'Processo "Verificar Sintaxe" concluído com sucesso com 2 aviso(s)',
    // the server's reasons the audit found English inside a translated line (server/board-identify-mcu.js, board-identify.js,
    // bench-program.js, projects.js)
    'Identify fpga: no Identify sign for the board basys2': 'Identificar fpga: nenhum sinal de Identificar para a placa basys2',
    'Identify fpga: the Silinx toolchain made no bitstream of the identifying design': 'Identificar fpga: a Toolchain Silinx não fez nenhum bitstream do projeto de identificação',
    'Programming uno failed: its upload needs arduino-cli on the local server: Install Silinx Tools… (Tools)':
      'A programação de uno falhou: o seu carregamento precisa do arduino-cli no servidor local: Install Silinx Tools… (Tools)',
    'project \'demo\' not found': 'projeto \'demo\' não encontrado',
  };
  for (const [en, pt] of Object.entries(T)) assert.equal(t(en), pt, en);
});

// (the console draws a process's header and result in the interface's language, whoever writes them, #9178: the
// browser's processes, the server's, ISE's own lines; their tool's lines between them as written)
test('#9178 a process\'s header and result, every form the processes write, in Portuguese', () => {
  const T = {
    'Started : "Check Syntax".': 'Iniciado : "Verificar Sintaxe".',
    'Started : "Behavioral Check Syntax".': 'Iniciado : "Verificar Sintaxe (Comportamental)".',
    'Started : "Simulate Behavioral Model".': 'Iniciado : "Simular Modelo Comportamental".',
    'Started : "Check Constraints" of basys2/constraints/stopwatch.ucf.': 'Iniciado : "Verificar Restrições" de basys2/constraints/stopwatch.ucf.',
    'Started : "Mutation Check".': 'Iniciado : "Verificação por Mutação".',
    'Process "Check Syntax" completed successfully': 'Processo "Verificar Sintaxe" concluído com sucesso',
    'Process "Synthesize - XST" completed successfully with 3 warning(s)': 'Processo "Sintetizar - XST" concluído com sucesso com 3 aviso(s)',
    'Process "Check Syntax" of <counter> completed successfully.': 'Processo "Verificar Sintaxe" de <counter> concluído com sucesso.',
    'Process "Check Constraints" failed (1 error(s), 0 warning(s))': 'Processo "Verificar Restrições" falhou (1 erro(s), 0 aviso(s))',
    'Process "Check Syntax" of <counter> failed (2 error(s), 1 warning(s)).': 'Processo "Verificar Sintaxe" de <counter> falhou (2 erro(s), 1 aviso(s)).',
    'Process "C Simulation" failed': 'Processo "Simulação de C" falhou',
    'Process "Identify" failed: project \'demo\' not found': 'Processo "Identify" falhou: projeto \'demo\' não encontrado',
    'Process "Generate Programming File" stopped: the constraints have errors.': 'Processo "Gerar Ficheiro de Programação" parado: as restrições têm erros.',
  };
  for (const [en, pt] of Object.entries(T)) assert.equal(t(en), pt, en);
});

test('#8959 templatesOf: the message forms\' templates with words of their own, their lines', () => {
  const src = 'toast(`${f}.png saved`);\nappLog(`${a} ${B}`);\nconfirmDlg(\'Delete\', `Delete ${x}?`);\nh(\'b\', { text: `${n}` });\nconst s = `not ${a} message`;';
  assert.deepEqual(templatesOf(src, 'a.js').map(({ line, tpl }) => [line, tpl]), [[1, '${f}.png saved'], [3, 'Delete ${x}?']]);
  assert.deepEqual(filled('Open ${a ? \'one\' : \'two\'}\\n', null), ['Open one\n', 'Open two\n']);
  assert.deepEqual(filled('ERROR: ${x} of ${y}', ['a', 'b']), ['a of b']);
});
