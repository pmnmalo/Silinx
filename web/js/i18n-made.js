// Portuguese texts of the messages the interface makes from pieces, a template or a choice (#9399), which the scan of plain
// strings did not see; merged into web/js/i18n.js after start-up. test/js-messages.js finds them.
import { t, diagText } from './i18n.js';

// the drawings' names after "from the" (web/js/drawings.js viewNoun)
const NOUN = { 'state machine': 'da máquina de estados', 'Boolean algebra': 'da álgebra booleana', 'state diagram': 'do diagrama de estados', 'Petri net': 'da rede de Petri', circuit: 'do circuito',
  'register map': 'do mapa de registos', schematic: 'do esquemático', sketch: 'do sketch', program: 'do programa' };
const MODEL = { 'post-synthesis': 'pós-síntese', 'post-translate': 'pós-Translate', 'post-map': 'pós-Map', 'post-place & route': 'pós-Place & Route', 'behavioral (rtl)': 'comportamental (RTL)' };
const PORTS = (v) => (v === 'none' ? 'nenhuma' : v);
const VECTOR_HINT = 'Valores: binário 0101, hexadecimal 0x1F, decimal d12 (ou 12: só 0s e 1s lê-se como binário); - ou x = bit não verificado; um valor esperado vazio não é verificado.';

// (a project's name before its line: none when a pattern of capitals, LAB3: …, took it off first)
const NAMED = (p) => (p ? `${p}: ` : '');
// (what a chip's bench line says after its parts, core/chip-bench.js chipBenchLine: those not wired and why, its pins chosen)
const BY = (v) => (v === "its device description's" ? 'da sua descrição de dispositivo' : v === "its package file's" ? 'do seu ficheiro de encapsulamento' : v.replace(/^those the (.+) wires$/, 'os que a $1 liga'));
const PLACE = "; coloque-as no Planeamento de Pinos de E/S e ligue-as depois aos pinos do chip";
const BENCH_REST = [
  [/; not wired, the (\d+) pin\(s\) Silinx knows of the (.+?) \((its device description's|its package file's|those the .+? wires)\) all taken: (.+?); place them in I\/O Pin Planning, then wire them to the chip's pins/,
    (m, n, chip, by, l) => `; não ligadas, os ${n} pino(s) que o Silinx conhece do ${chip} (${BY(by)}) todos ocupados: ${l}${PLACE}`],
  [/; not wired, its constraints placing them on no pin of the (.+?) \(an example's pins are its own board's device's\): (.+?); place them in I\/O Pin Planning, then wire them to the chip's pins/,
    (m, chip, l) => `; não ligadas, as suas restrições não as põem em nenhum pino do ${chip} (os pinos de um exemplo são os do dispositivo da sua própria placa): ${l}${PLACE}`],
  [/; its pins chosen by Silinx among the (.+?)'s free I\/O pins \(the example's are its own board's device's\), written to its constraints: change them in I\/O Pin Planning/,
    '; os seus pinos escolhidos pelo Silinx entre os pinos de E/S livres do $1 (os do exemplo são os do dispositivo da sua própria placa), escritos nas suas restrições: mude-os no Planeamento de Pinos de E/S'],
];

const LACKED = { switches: 'interruptores', buttons: 'botões', 'a 7-segment display': 'um mostrador de 7 segmentos' };   // (LEDs: the same)

export const MADE_PT = {
  "Projects are now kept in this browser's storage.": 'Os projetos ficam agora no armazenamento deste navegador.',
  // (the browser edition's projects, where they are kept: web/js/storage-choice.js, storage-persist.js, #9860)
  "This browser can keep the projects in a folder on the disk, where clearing the browser's data does not lose them: choose a workspace folder, or keep them in this browser's storage.":
    'Este navegador pode guardar os projetos numa pasta no disco, onde não se perdem ao limpar os dados do navegador: escolha uma pasta de trabalho, ou mantenha-os no armazenamento deste navegador.',
  "Projects stay in this browser's storage (File > Open Workspace Folder… keeps them in a folder on the disk).":
    'Os projetos ficam no armazenamento deste navegador (Ficheiro > Abrir Pasta de Trabalho… guarda-os numa pasta no disco).',
  'The browser did not make its storage persistent: it may delete the projects kept in it when the disk runs short (File > Export Project (.zip)… keeps a copy).':
    'O navegador não tornou o seu armazenamento persistente: pode apagar os projetos lá guardados quando faltar espaço no disco (Ficheiro > Exportar Projeto (.zip)… guarda uma cópia).',
  '0-exit on the left side': 'Saída 0 do lado esquerdo', '→ output': '→ saída',
  'erased.': 'apagado.', 'written.': 'escrito.', 'verified.': 'verificado.',
  'the project has no bench of devices': 'o projeto não tem uma bancada de dispositivos',
  'the project has no device on its bench': 'o projeto não tem nenhum dispositivo na sua bancada', 'it does not elaborate': 'não elabora',
  'Open module source': 'Abrir a fonte do módulo', '(no connections)': '(sem ligações)', '(no file)': '(sem ficheiro)', 'Board default / auto': 'O da placa / automático',
  // Configure Target Device
  'Platform Flash PROM: holds the design across power cycles': 'PROM Platform Flash: guarda o projeto com a placa desligada',
  'FPGA (configuration is lost at power-off)': 'FPGA (a configuração perde-se ao desligar)',
  'No bitstream yet — run "Generate Programming File" first (or enter the path of an existing .bit file).':
    'Ainda não há bitstream — execute primeiro "Gerar Ficheiro de Programação" (ou escreva o caminho de um ficheiro .bit existente).',
  'The PROM image is build/<top>_prom.bit (generated with StartUpClk:CCLK by "Generate Programming File").': 'A imagem da PROM é build/<topo>_prom.bit (gerada com StartUpClk:CCLK por "Gerar Ficheiro de Programação").',
  'To boot from flash at power-up, set the mode jumper to ROM (Basys2: JP3).': 'Para arrancar da flash ao ligar, ponha o jumper de modo em ROM (Basys2: JP3).',
  "Programmed over the board's USB from the browser (WebUSB).": 'Programada pelo USB da placa a partir do navegador (WebUSB).',
  'Uses adepttool + scripts/xcf_prog.py over the on-board USB.': 'Usa o adepttool + scripts/xcf_prog.py pelo USB da placa.',
  "the board's USB (Digilent Adept), from the browser (WebUSB)": 'o USB da placa (Digilent Adept), a partir do navegador (WebUSB)',
  'Use JTAG Clock when programming over JTAG (iMPACT, xc3sprog, djtgcfg); CCLK when booting from the PROM/flash.':
    'Use JTAG Clock ao programar por JTAG (iMPACT, xc3sprog, djtgcfg); CCLK ao arrancar da PROM/flash.',
  // Rename
  'Renaming the module also updates its instances in the other sources, schematics, linked charts and the project top.':
    'Mudar o nome do módulo também atualiza as suas instâncias nas outras fontes, nos esquemáticos, nos fluxogramas ligados e no topo do projeto.',
  'References to this file in the project (synchronized schematics/charts, constraints) are updated.': 'As referências a este ficheiro no projeto (esquemáticos/fluxogramas sincronizados, restrições) são atualizadas.',
  // the wizards
  "This module was changed by hand since the wizard wrote it: Finish writes it again from the wizard's settings, and the changes are lost.":
    'Este módulo foi alterado à mão desde que o assistente o escreveu: Concluir escreve-o de novo a partir das definições do assistente, e as alterações perdem-se.',
  'Combinational test: each vector is applied, and the outputs are checked after the settling time.': 'Teste combinatório: cada vetor é aplicado, e as saídas são verificadas após o tempo de estabilização.',
};

export const MADE_PT_PATTERNS = [
  [/^(bench\.circ\.json: )?(\S+): no device of the database in that package$/, (m, f = '', d) => `${f}${d}: nenhum dispositivo da base de dados nesse encapsulamento`],   // (core/bench-shape.js)
  [/^joined to the real board(?: of (\S+))? \((.+), (?:link (\S+)|its USB serial port)\) at (\d+) baud, (\S+), through Web Serial\.$/,
    (m, n, port, link, baud, frame) => `ligado à placa real${n ? ` de ${n}` : ''} (${port}, ${link ? `ligação ${link}` : 'a sua porta série USB'}) a ${baud} baud, ${frame}, por Web Serial.`],
  [/^the device: (.+)$/, (m, x) => `o dispositivo: ${t(x)}`],
  [/^(\S+) is not in version (.+)$/, '$1 não está na versão $2'],
  [/^(\S+) is in no processor's folder$/, '$1 não está na pasta de nenhum dispositivo com processador'],
  [/^no netlist of '(.+?)' \((.+)\): run Synthesize\.$/, "não há netlist de '$1' ($2): execute Sintetizar."],
  [/^About (\S+)$/, 'Acerca do $1'],
  [/^Button (\d+)$/, 'Botão $1'],
  [/^(?:(.+) \()?mine (.+), theirs (.+?)\)?$/, (m, l, a, b) => (l ? `${l} (meu ${a}, deles ${b})` : `meu ${a}, deles ${b}`)],
  [/^From (.+?)(?: \(([01]) branch\))? to (.+)\.$/, (m, a, b, to) => `De ${a}${b ? ` (ramo ${b})` : ''} para ${to}.`],
  [/^Show this signal on the oscilloscope's CH(\d)$/, 'Mostrar este sinal no CH$1 do osciloscópio'],
  // (a run's lines after its name, Simulate Bench: …, Try it: bench: …, translated apart by web/js/i18n-bench.js)
  [/^(\S+)'s (post-synthesis|post-translate|post-map|post-place & route) model: (.+)$/, (m, id, k, why) => `o modelo ${MODEL[k]} de ${id}: ${why.replace(/^(\S+?(?::\d+)?: )?([\s\S]+)$/, (x, at = '', e) => at + diagText(t(e)))}`],
  [/^not run \((\S+)'s (post-synthesis|post-translate|post-map|post-place & route) model has errors\)\.$/, (m, id, k) => `não executado (o modelo ${MODEL[k]} de ${id} tem erros).`],
  [/^([\d.]+ (?:ns|µs|ms|s)): a (\w+) error$/, (m, at, k) => `${at}: um erro de ${{ parity: 'paridade', framing: 'trama', frame: 'trama', stop: 'paragem' }[k] ?? k}`],
  [/^(\S+): its boards and cables follow (.+)$/, '$1: as suas placas e cabos seguem $2'],
  [/^(\S+): (\d+) part\(s\), (\d+) as ICs of the library(?: \((.+)\))?, (\d+) drawn only; (\d+) symbol\(s\) no part$/,
    (m, f, n, ics, how, d, no) => `${f}: ${n} peça(s), ${ics} como CIs da biblioteca${how ? ` (${how})` : ''}, ${d} só desenhada(s); ${no} símbolo(s) sem peça`],
  [/^(\S+) (added to|replaced in) your library(.*?): (.+)$/, (m, id, how, from, rest) => `${id} ${how === 'added to' ? 'adicionada à' : 'substituída na'} sua biblioteca${from}: ${rest}`],
  [/^(\S+\.json) is not read$/, '$1 não se lê'],
  [/^Generated from the ([\w ]+)$/, (m, n) => `Gerado a partir ${NOUN[n] ?? `de ${n}`}`],
  [/^Preferred Language: (\S+(?: \d+)?)(?: \((\d+) drawing\(s\) now in it, their HDL made again in it\))?\.$/, (m, l, n) => `Linguagem Preferida: ${l}${n ? ` (${n} desenho(s) agora nela, o seu HDL gerado de novo nela)` : ''}.`],
  [/^Preferred Language: (.+)$/, 'Linguagem Preferida: $1'],
  [/^Device set to (.+?)(?: \(board (\S+)\))?\.$/, (m, d, b) => `Dispositivo definido como ${d}${b ? ` (placa ${b})` : ''}.`],
  [/^(\S+) defines no module that can be the top\.$/, '$1 não define nenhum módulo que possa ser o topo.'],
  [/^(\S+) cannot be the top yet:$/, '$1 ainda não pode ser o topo:'],
  [/^Delete the folder '(.+)' and the (\d+) file\(s\) in it from the project\?(\n\n[\s\S]+)$/, "Apagar a pasta '$1' e o(s) $2 ficheiro(s) que contém do projeto?$3"],
  [/^(\S+) · (\S+)\n(.+) \(pin (\S+)\)$/, '$1 · $2\n$3 (pino $4)'],
  [/^(Program|Program FPGA|Program PROM|Verify PROM|Erase PROM|Back up PROM|Reload FPGA from PROM|Initialize Chain|Get Device ID) failed: (.+)$/, (m, what, why) => `${t(what)}: falhou: ${why === 'see log' ? 'veja o registo' : t(why)}`],
  [/^([\s\S]+\n)?Board default programmer: (\S+) \(falls back to an installed tool that uses the on-board USB\)\.\n([\s\S]*)$/,
    (m, first = '', tool, rest) => `${first}Programador da placa: ${tool} (na sua falta, uma ferramenta instalada que use o USB da placa).\n${rest.replace(/on-board USB/g, 'USB da placa').replace(/: cable /g, ': cabo ').replace(/\(unverified\)/g, '(não verificado)')}`],
  [/^(PROM|FPGA|ARM DAP|\w+) · position (\d+)$/, '$1 · posição $2'],
  [/^(.+) \(line (\d+)\)$/, (m, e, n) => `${t(e)} (linha ${n})`],
  [/^SSim - \[design\]$/, 'SSim - [projeto]'],
  [/^Pin used by (.+)$/, 'Pino usado por $1'],
  [/^(.+?) \(unverified\)(?:\nassigned to (.+))?$/, (m, l, w) => `${l} (não verificado)${w ? `\natribuído a ${w}` : ''}`],
  [/^(.+)\nassigned to (.+)$/, '$1\natribuído a $2'],
  [/^This file was (changed|deleted) (.+), and it has changes in the editor not saved yet\.$/, (m, k, where) => `Este ficheiro foi ${k === 'changed' ? 'alterado' : 'apagado'} ${where === 'outside Silinx' ? 'fora do Silinx' : t(where)}, e tem alterações no editor ainda não guardadas.`],
  [/^(.+) \(not yet\)$/, (m, l) => `${t(l)} (ainda não)`],
  // (a field's name for a screen reader, in the Properties of the state diagram, the ASM chart and the Petri net, #9861)
  [/^Width of (\S+)$/, 'Largura de $1'], [/^Default of (\S+)$/, 'Valor por omissão de $1'], [/^Reset value of (\S+)$/, 'Valor de reset de $1'],
  [/^Until (\d{4}-\d\d-\d\d.*)$/, 'Até $1'],
  [/^(\d+) vector\(s\)(?: \(the first (\d+) shown\))?, (\d+) with expected values\. Values: binary 0101, .+$/, (m, n, first, e) => `${n} vetor(es)${first ? ` (mostrados os primeiros ${first})` : ''}, ${e} com valores esperados. ${VECTOR_HINT}`],
  [/^Sequential test: inputs change at the falling edge of (\w+), the design reacts at the rising edge, and the outputs are checked at the next falling edge \(one vector per clock cycle\)\.$/,
    'Teste sequencial: as entradas mudam no flanco descendente de $1, o circuito reage no flanco ascendente, e as saídas são verificadas no flanco descendente seguinte (um vetor por ciclo de relógio).'],
  [/^Inputs \((.+?)\)(?:; (\w+) is the clock)?(?:; (\w+) is the reset \(applied first\))?\. Outputs checked: (.+)\.$/,
    (m, i, c, r, o) => `Entradas (${PORTS(i)})${c ? `; ${c} é o relógio` : ''}${r ? `; ${r} é o reset (aplicado primeiro)` : ''}. Saídas verificadas: ${PORTS(o)}.`],
  [/^— (\d+) input bit\(s\): (\d+) vectors, more than (\d+)$/, '— $1 bit(s) de entrada: $2 vetores, mais de $3'],
  [/^— (\d+) input bit\(s\): (\d+) vector\(s\)$/, '— $1 bit(s) de entrada: $2 vetor(es)'],
  [/^Generate and (.+)$/, (m, a) => `Gerar e ${t(a)}`],
  [/^Projects are now kept in the folder '(.+)' on the disk: each project is a folder in the format of the full Silinx application\.$/,
    "Os projetos ficam agora na pasta '$1' no disco: cada projeto é uma pasta no formato da aplicação Silinx completa."],
  // (the browser's projects copied or moved into a folder: web/js/storage-choice.js, #9860)
  [/^Kept (\d+) project\(s\) in this browser's storage too: (.+)\.$/, 'Mantido(s) também $1 projeto(s) no armazenamento deste navegador: $2.'],
  [/^Deleted (\d+) project\(s\) from this browser's storage: (.+) \(now in the folder '(.+)'\)\.$/, "Apagado(s) $1 projeto(s) do armazenamento deste navegador: $2 (agora na pasta '$3')."],
  [/^Copied (\d+) project\(s\) from the browser's storage into the folder '(.+)': (.+)\.$/, "Copiado(s) $1 projeto(s) do armazenamento do navegador para a pasta '$2': $3."],
  [/^No project copied into the folder '(.+)'\.$/, "Nenhum projeto copiado para a pasta '$1'."],
  // (a drawing's HDL in another language now: core/drawing-sync.js)
  [/^(\S+): its HDL is now in (.+), (\S+) \((\S+) removed\)$/, '$1: o seu HDL é agora em $2, $3 ($4 removido)'],
  // (a project made from an example in another language: core/example-language.js; its bench: core/chip-bench.js, #9860)
  [/^(?:(.+?): )?made from the example (\S+) in (.+?), the project's Preferred Language \(the example's own: (.+?)\)(?:; (\d+) drawing\(s\) made again in it)?\.$/,
    (m, p, ex, l, own, n) => `${NAMED(p)}feito a partir do exemplo ${ex} em ${l}, a Linguagem Preferida do projeto (a do exemplo: ${own})${n ? `; ${n} desenho(s) gerado(s) de novo nela` : ''}.`],
  [/^(?:(.+?): )?its HDL written by hand stays as the example has it: (.+); new sources are (.+)\.$/,
    (m, p, l, lang) => `${NAMED(p)}o seu HDL escrito à mão fica como o exemplo o tem: ${l.split('; ').map((x) => x.replace(/ in ([^,]+)$/, ' em $1')).join('; ')}; as fontes novas são em ${lang}.`],
  // (an FPGA example's bench on a board that lacks some of what it uses, #10324: core/board-example-bench.js boardBenchLine)
  [/^(?:(.+?): )?its bench bench\.circ\.json: the (.+?) and, wired to its header pins, what the example uses and the board lacks: (.+)\.$/,
    (m, p, board, l) => `${NAMED(p)}a sua bancada bench.circ.json: a ${board} e, ligado aos pinos dos seus conectores, o que o exemplo usa e a placa não tem: ${l.split(', ').map((x) => LACKED[x] ?? x).join(', ')}.`],
  [/^its bench bench\.circ\.json: the (.+?) alone, which has all the example uses\.$/, 'a sua bancada bench.circ.json: só a $1, que tem tudo o que o exemplo usa.'],
  [/^(?:(.+?): )?its bench bench\.circ\.json: the (.+?) and around it (\d+) part\(s\) on its ports, as a board would give them(.*)\.$/,
    (m, p, chip, n, rest) => `${NAMED(p)}a sua bancada bench.circ.json: o ${chip} e, à sua volta, ${n} componente(s) nas suas portas, como uma placa os daria${BENCH_REST.reduce((r, [re, to]) => r.replace(re, to), rest)}.`],
];
