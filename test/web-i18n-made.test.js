// The texts the interface makes from pieces are in Portuguese too (#9399): a template's, a joined string's, a choice's, and
// every line of the wizards' summaries. test/web-i18n.test.js's own scan reads the plain strings alone.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { textsOf, messagesOf } from './js-messages.js';
import { EXAMPLES } from './i18n-made-examples.js';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: k => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true });
const { t, tLines, lateDictionaries } = await import('../web/js/i18n.js');
await lateDictionaries;
const WEB = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'web', 'js');

// where a text is shown: the console's and the dialogs' calls, a label's property, an element's text; `lines`: a summary's
const SINKS = [
  { re: /(?<![\w.$])(?:toast|logError|logWarning|logInfo|appLog|uiLog|say|note|flash|commandError|commandWarning|commandInfo|confirmDlg|promptDlg)\(/g },
  { re: /(?<![\w.$])(?:commandError|commandWarning|commandInfo|confirmDlg|promptDlg)\(/g, nth: 1 },
  { re: /(?<![\w.$'?])(?:label|title|placeholder|text): /g }, { re: /'aria-label': /g }, { re: /\.textContent = /g }, { re: /\.title = /g },
  { re: /\bsummary\.textContent = /g, lines: true }, { re: /(?<![\w.$])h\('pre', /g, nth: 1, lines: true }, { re: /\bsummary: \(\w*\) => /g, lines: true },
  { re: /(?<![\w.$])h\('(?:h2|h3|h4|th|label|button|summary|caption|div|p|span|option|b|small|em|strong|li|legend|td)', /g, nth: 1, last: true },
];
const NOT_SHOWN = /^(i18n|schematic-demo-data|icons|editor-templates)/;
// what a hole is filled with, each tried at each place: a number, a name, a file, a value
const FILL = ['3', 'x1', 'top.vhd', 'x.y', 'a b', '1.5 ns'];
// the same in both languages, by template (¤: a hole), each with its reason
const SAME = new Set([
  'Pedro Maló — ', 'Silinx', 'Verilog', 'SSim>', 'SSim (¤)', 'SSim (¤, ¤)', 'Web Serial…', 'Quine-McCluskey', 'Ctrl K',   // names
  'Case', 'Virtual', 'Interface', 'Bitstream', 'Bin', 'Hex', 'Dec', 'Reset', 'labels', 'schematic', 'bypass', 'Reset: ¤', 'Cursor: ¤', 'Bit ¤', 'Firmware: ¤', '¤ baud', ' (¤ bits)', ' (latch)', '¤.png: ¤ × ¤ px', 'real (÷1)',   // the same word
  'else', 'integer', 'variable', 'std_logic', 'std_logic_vector(¤ downto 0)', 'kmap:¤',   // the languages' words, an id
  'silinx.json', 'silinx.json: ¤', '¤.silinx-part.json', 'build/¤¤ (¤ KB)', 'build/¤.bit (¤ KB)',   // files
  '¤:HDLCompiler - ', '"¤" Line ¤', '¤ - "¤" Line ¤: ¤',   // the tools' messages, as ISE writes them
  'Partilha', 'Em direto',   // Portuguese already, chosen by the language where they are made
]);

/** Every made text of web/js: [{ at: 'file.js:12', parts }], a summary's one per line. */
function madeTexts() {
  const out = [];
  for (const f of fs.readdirSync(WEB).filter(x => x.endsWith('.js') && !NOT_SHOWN.test(x))) {
    const src = fs.readFileSync(path.join(WEB, f), 'utf8');
    for (const sink of SINKS) for (const { parts, line } of messagesOf(src, [sink])) {
      const texts = sink.lines ? parts.join('\u0001').split('\n').map(l => l.split('\u0001')) : [parts];
      for (const p of texts) if (/[A-Za-z]{3}/.test(p.join(' ')) && /[a-z]{2}/.test(p.join(' '))) out.push({ at: `${f}:${line}`, parts: [p[0].replace(/^(ERROR|WARNING|INFO): ?/, ''), ...p.slice(1)] });
    }
  }
  return out;
}
/** `parts`' texts with the holes filled: every way up to three holes, else the same filler in all. */
function* filled(parts) {
  const holes = parts.length - 1;
  if (!holes) { yield parts[0]; return; }
  const ways = holes <= 3 ? FILL.length ** holes : FILL.length;
  for (let k = 0; k < ways; k++) yield parts.reduce((s, p, i) => s + (i ? FILL[holes <= 3 ? Math.floor(k / FILL.length ** (i - 1)) % FILL.length : k] : '') + p, '');
}
// an English word left in a translation: half translated (the names of KiCad's, GitHub's and logic's own not counted)
const NAMES = /Plugin and Content Manager|Only select repositories|Read and write|Read-only|\((?:is|for)\)|"[^"]*"/g;
const LEFT = /(?<![\p{L}'(-])(?:the|not|is|are|its|with|from|has|have|was|were|this|could|cannot|of|and|to|you|your|which|when|made|only|then)(?![\p{L}'-])/u;
const translated = s => { const v = t(s); return v !== s && !LEFT.test(v.replace(NAMES, '')); };
const reOf = parts => new RegExp(`^${parts.map(p => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[\\s\\S]*?')}$`);

test('#9399 the reader of the made texts: templates, joined strings, choices, a summary\'s lines', () => {
  const read = s => textsOf(s).map(p => p.join('¤'));
  assert.deepEqual(read("'plain'"), ['plain']);
  assert.deepEqual(read('`${n} file(s) of ${name}.`'), ['¤ file(s) of ¤.']);
  assert.deepEqual(read("'Delete ' + name + '?'"), ['Delete ¤?']);
  assert.deepEqual(read("ok ? 'Done' : `Failed: ${why}`"), ['Done', 'Failed: ¤']);
  assert.deepEqual(read("`${ok ? 'On' : 'Off'} now`"), ['On now', 'Off now']);
  assert.deepEqual(read('name'), ['¤']);
  const said = messagesOf("say(`a ${x}`);\nsay(y ? 'b' : 'c', 'err');", [{ re: /\bsay\(/g }]);
  assert.deepEqual(said.map(m => [m.parts.join('¤'), m.line]), [['a ¤', 1], ['b', 2], ['c', 2]]);
});

test('#9399 every text the interface makes from pieces has its Portuguese', () => {
  const texts = madeTexts();
  assert.ok(texts.length > 3000, `${texts.length} texts read`);
  const examples = EXAMPLES.map(x => ({ x, ok: translated(x) }));
  const missing = new Set(), used = new Set(), same = new Set();
  for (const { at, parts } of texts) {
    const name = parts.join('¤'), re = reOf(parts);
    let ok = false;
    for (const s of filled(parts)) if (translated(s)) { ok = true; break; }
    if (ok) continue;
    if (SAME.has(name)) { same.add(name); continue; }
    const fit = examples.filter(e => re.test(e.x));
    for (const e of fit) used.add(e.x);
    if (!fit.some(e => e.ok)) missing.add(`${at}: ${name}`);
  }
  assert.deepEqual([...missing], []);
  assert.deepEqual([...SAME].filter(s => !same.has(s)), [], 'the ones said the same that no text is');
  assert.deepEqual(EXAMPLES.filter(x => !used.has(x)), [], 'the examples no text needs');
});

test('#9399 the wizards\' summaries, line by line: New Project\'s last page in columns, a state diagram\'s, a test bench\'s', () => {
  assert.equal(tLines(['Project Navigator will create a new project with the following specifications.', '', 'Project Name: lab1', '  Template:     Blinking LED', '  Board:        Basys2',
    '  Family:       Spartan3E', '  Device:       XC3S100E', '  Package:      CP132', '  Speed:        -5', '  Preferred Language: VHDL-93'].join('\n')),
  ['O Project Navigator vai criar um projeto novo com as especificações seguintes.', '', 'Nome do Projeto: lab1', '  Modelo:          Blinking LED', '  Placa:          Basys2',
    '  Família:        Spartan3E', '  Dispositivo:    XC3S100E', '  Encapsulamento: CP132', '  Velocidade:     -5', '  Linguagem Preferida: VHDL-93'].join('\n'));
  assert.equal(tLines('Module: ctl, Mealy machine\nInputs: none\nStates: S0, S1 (initial: S0)\nClock: clk; reset: rst (asynchronous, active high)'),
    'Módulo: ctl, máquina de Mealy\nEntradas: nenhuma\nEstados: S0, S1 (inicial: S0)\nRelógio: clk; reset: rst (assíncrono, ativo a 1)');
  assert.equal(tLines("Unit under test: adder\nNo clock\nReset: rst, active '1' for 2 clock cycle(s)\nVectors: 8 (Random vectors)"),
    "Unidade em teste: adder\nSem relógio\nReset: rst, ativo a '1' durante 2 ciclo(s) de relógio\nVetores: 8 (Vetores aleatórios)");
});

test('#9399 a processor board\'s New Project page, in columns', () => {
  assert.equal(tLines('Project:\n  Project Name: lab1\n  Start with:   Single device\n\nBoard:\n  Board:        Arduino Uno\n  Processor:    ATmega328P\n\nFirmware:\n  Starter:      u1/main.c (its Build makes u1/build/main.hex)'),
    'Projeto:\n  Nome do Projeto: lab1\n  Começar com:     Dispositivo único\n\nPlaca:\n  Placa:          Arduino Uno\n  Processador:    ATmega328P\n\nFirmware:\n  Inicial:        u1/main.c (o seu Construir faz u1/build/main.hex)');
});

test('#10068 a PICDEM 4\'s parts\' tips', () => {
  for (const [en, pt] of [['LED D8 (RB4)', 'LED D8 (RB4)'], ['Button S1 (RA4)', 'Botão S1 (RA4)'], ['Button S2 (MCLR, the reset)', 'Botão S2 (MCLR, o reset)'], ['Potentiometer R33 (RA0): 0 to 5 V', 'Potenciómetro R33 (RA0): 0 a 5 V'],
    ['LCD 16x2: not simulated yet (a second PIC, U3, drives it)', 'LCD 16x2: ainda não simulado (um segundo PIC, U3, comanda-o)']]) assert.equal(tLines(en), pt);
});

test('#5506 a PICDEM 2 Plus\'s New Project page: its C not built by Silinx, said', () => {
  assert.equal(tLines('Firmware:\n  Starter:      pic16/main.c (Silinx does not build it: XC8 does, in MPLAB X, and its .hex is given as the Firmware)'),
    'Firmware:\n  Inicial:        pic16/main.c (o Silinx não o constrói: constrói-o o XC8, no MPLAB X, e o seu .hex é dado como o Firmware)');
});

test('#9399 a bench change\'s refusal: a chip whose package has no device', () => {
  assert.equal(t('bench.circ.json: chip:XC3S9-CP1: no device of the database in that package'), 'bench.circ.json: chip:XC3S9-CP1: nenhum dispositivo da base de dados nesse encapsulamento');
});

test('#9399 every wizard\'s summary is marked for its lines to be translated', () => {
  const marked = [];
  for (const f of fs.readdirSync(WEB).filter(x => /wizard/.test(x) && !NOT_SHOWN.test(x))) {
    const src = fs.readFileSync(path.join(WEB, f), 'utf8');
    for (const m of src.matchAll(/summary = h\('pre', \{([^}]*)\}/g)) { assert.match(m[1], /'data-i18n-lines': ''/, f); marked.push(f); }
  }
  assert.ok(marked.length >= 10, `${marked.length} summaries`);
});

test('#9540 the Clocking Wizard\'s summary: its outputs and its plan\'s notes, as each clock manager\'s plan writes them', async () => {
  const { clockPlanner, planClock } = await import('../core/clocking.js');
  const base = { wizard: 'clock', version: 1, name: 'clkgen', lang: 'vhdl', input: 'clk_in', inMHz: 50, reset: 'rst', locked: 'locked', ibufg: false };
  // (the lines as web/js/clock-wizard.js writes them)
  const lines = async (spec) => {
    await clockPlanner(spec);
    const plan = planClock({ ...base, ...spec });
    assert.deepEqual(plan.errors, [], spec.family);
    return [...plan.outputs.map(o => `Output ${o.port}: ${o.mhz} MHz (${o.pin}: ${o.note})${o.asked !== null && Math.abs(o.asked - o.mhz) > 1e-6 ? `, asked ${o.asked} MHz` : ''}`), ...plan.notes].map(t);
  };
  assert.deepEqual(await lines({ family: 'spartan3e', speed: '-5', div2: true, phaseShift: 32, outputs: [{ pin: 'CLK90', port: 'clk90' }, { pin: 'CLKDV', port: 'clkdv', mhz: 7 }] }), [
    'Saída clk90: 25 MHz (CLK90: CLKIN (CLKIN dividido por 2), 90°)', 'Saída clkdv: 7.142857 MHz (CLKDV: CLKIN / 3.5 (CLKIN dividido por 2)), pedida 7 MHz',
    'Desfasamento: 32 / 256 do período de CLKIN (45.0°, 5.000 ns), em todas as saídas.']);
  assert.deepEqual(await lines({ family: 'spartan6', speed: '-3', inMHz: 100, outputs: [{ port: 'a', mhz: 33.3, phase: 0 }, { port: 'b', mhz: 50, phase: 90 }] }), [
    'Saída a: 33.333333 MHz (CLKOUT0: VCO / 30), pedida 33.3 MHz', 'Saída b: 50 MHz (CLKOUT1: VCO / 20, 90.0°)', 'VCO: 100.000 MHz x 10 / 1 = 1000.000 MHz (a sua gama é de 400 a 1080 MHz).']);
  for (const spec of [{ family: 'gowin', outputs: [{ port: 'a', mhz: 25 }] }, { family: 'cyclone5', outputs: [{ port: 'a', mhz: 25 }] }]) {
    const [out, vco, ...rest] = await lines(spec);
    assert.match(out, /^Saída a: 25 MHz \((CLKOUT0|outclk\[0\]): VCO \/ \d+\)$/);
    assert.match(vco, /^VCO: 50\.000 MHz \/ \d+ x \d+ = [\d.]+ MHz \(a sua gama é de \d+ a \d+ MHz\)\.$/);
    assert.deepEqual(rest, []);
  }
  // (the outputs' page: an output's note alone, the plan's in one line)
  assert.equal(t('CLKIN / 3.5 (CLKIN divided by 2), 90°'), 'CLKIN / 3.5 (CLKIN dividido por 2), 90°');
  assert.equal(t('VCO: 50.000 MHz / 1 x 8.056000 = 402.800 MHz (its range 300 to 1600 MHz). Fractional-N: no whole multiplier makes these frequencies, a fractional one does.'),
    'VCO: 50.000 MHz / 1 x 8.056000 = 402.800 MHz (a sua gama é de 300 a 1600 MHz). N fracionário: nenhum multiplicador inteiro faz estas frequências, um fracionário faz.');
});

test('#8118 a run\'s lines on a netlist model name it in Portuguese as the choices do', () => {
  const NAMES = { 'post-synthesis': 'Pós-Síntese', 'post-translate': 'Pós-Translate', 'post-map': 'Pós-Map', 'post-place & route': 'Pós-Place & Route' };
  for (const [en, pt] of Object.entries(NAMES)) {
    assert.deepEqual([`Try it: bench: basys2's ${en} model is not made yet: its flow makes it first.`, `Try it: bench: basys2's ${en} model is out of date: its flow makes it again.`,
      `Try it: bench: not run (basys2's ${en} model has errors).`, `Try it: bench: basys2's ${en} model could not be made`, `Try it: bench: basys2's flow made no ${en} model`].map(x => t(x)),
    [`Experimentar: bancada: o modelo ${pt} de basys2 ainda não está feito: o seu fluxo fá-lo primeiro.`, `Experimentar: bancada: o modelo ${pt} de basys2 está desatualizado: o seu fluxo volta a fazê-lo.`,
      `Experimentar: bancada: não executado (o modelo ${pt} de basys2 tem erros).`, `Experimentar: bancada: o modelo ${pt} de basys2 não pôde ser feito`, `Experimentar: bancada: o fluxo de basys2 não fez nenhum modelo ${pt}`]);
  }
});
