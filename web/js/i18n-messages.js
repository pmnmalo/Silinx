// Portuguese strings of the texts the label scan of test/web-i18n.test.js did not reach before #3539: toasts, dialogs'
// titles and messages, the errors a dialog returns, plain elements' texts (div, p, span, option) and texts set through
// textContent (merged into the dictionary of i18n.js); and (#4748) the messages written as template literals, which the
// scan reads since: the commands' errors, the documents' tab titles, the wizards' "created", SSim's status line, a
// schematic's title block. A part of a message that is a message of its own (an error's text) is translated too, by
// t(), read when a text is translated, never on load.
import { processPt, t } from './i18n.js';

// a register map's Try it step (core/regmap-try.js regmapTryText) in Portuguese: its accesses, a set, its strobes (#8654)
const regStepPt = (s) => s.replace(/^set (\w+) = (\S+) \(its input\)$/, 'definido $1 = $2 (a sua entrada)')
  .replace(/\b(write|read) at the (address|offset) (\S+), no register's/g, (m, op, w, a) => `${op === 'write' ? 'escrita' : 'leitura'} no ${w === 'address' ? 'endereço' : 'deslocamento'} ${a}, de nenhum registo`)
  .replace(/\b(write|read) (\w+) (=|→)/g, (m, op, r, x) => `${op === 'write' ? 'escrita' : 'leitura'} ${r} ${x}`)
  .replace(/ \(partial\)/g, ' (parcial)').replace(/; (\w+_wr(?:, \w+_wr)*) pulsed$/, '; $1 pulsado(s)');

export const MESSAGES_PT = {
  // toasts (web/js/app.js, viewers.js)
  // dialogs' titles (app.js, drawings.js, menus.js, wizards.js)
  'Undo / Redo': 'Anular / Refazer', 'Convert to State Machine': 'Converter para Máquina de Estados',
  'Open Project Bundle': 'Abrir Pacote do Projeto', 'Replace Project': 'Substituir Projeto',
  // dialogs' messages (app.js, implement.js, project.js, tbwizard.js, viewers.js, wizards.js)
  'Select a device, or a module of one, in the Design pane first.': 'Selecione primeiro um dispositivo, ou um módulo de um, no painel Projeto.',
  'Select a top-level module first.': 'Selecione primeiro um módulo de topo.',
  'Enter a folder path inside the project.': 'Escreva um caminho de pasta dentro do projeto.',
  'A folder cannot be moved into itself.': 'Uma pasta não pode ser movida para dentro de si mesma.',
  'In the browser edition, choose Silinx as the synthesis tool (Project > Design Properties): Synthesize then runs Yosys in the browser, and so does Implement Design.':
    'Na edição para o navegador, escolha o Silinx como ferramenta de síntese (Projeto > Propriedades do Desenho): Sintetizar corre então o Yosys no navegador, e o mesmo faz Implementar o Projeto.',
  'Process stopped by the user.': 'Processo parado pelo utilizador.',   // (Run Regression's, #9297)
  'Not done: another project was opened meanwhile.': 'Não foi feito: entretanto foi aberto outro projeto.',   // (web/js/project-gate.js, #9934)
  'Drop Module': 'Largar Módulo',
  'A process is running: stop it (or wait for it to finish) first.': 'Está um processo em curso: pare-o (ou espere que termine) primeiro.',
  'The project has no design modules to test.': 'O projeto não tem módulos de projeto para testar.',
  'The project has no board. Choose one in Project ▸ Design Properties (e.g. Digilent Basys2).':
    'O projeto não tem placa. Escolha uma em Projeto ▸ Propriedades do Desenho (p. ex. Digilent Basys2).',
  'Select the project folder or the .zip of the Silinx project.': 'Selecione a pasta do projeto ou o .zip do projeto Silinx.',
  // the errors a dialog returns (rename.js, tbwizard.js, tbwizard-vectors.js)
  'Enter a file path inside the project.': 'Escreva um caminho de ficheiro dentro do projeto.',
  'The module name must start with a letter and contain only letters, digits and _.': 'O nome do módulo tem de começar por uma letra e ter só letras, algarismos e _.',
  'Add at least one vector.': 'Acrescente pelo menos um vetor.',
  'Enter a valid test bench name (a letter, then letters, digits and _).': 'Escreva um nome de bancada de teste válido (uma letra, depois letras, algarismos e _).',
  'The clock and the reset must be different ports.': 'O relógio e o reset têm de ser portos diferentes.',
  'The clock period must be at least 2 ns.': 'O período do relógio tem de ser pelo menos 2 ns.',
  'The settling time must be at least 1 ns.': 'O tempo de estabilização tem de ser pelo menos 1 ns.',
  // plain elements' texts and textContent (asm-inspector.js, console.js, impact.js, pinplanner.js, tbwizard*.js)
  'asynchronous': 'assíncrono', 'synchronous': 'síncrono', 'default': 'predefinido', 'No messages.': 'Sem mensagens.',
  '(no board / generic JTAG)': '(sem placa / JTAG genérico)',
  'The wizard writes a self-checking test bench: it applies input vectors to the module and compares its outputs with the expected values, reporting each mismatch and TEST PASSED / TEST FAILED at the end.':
    'O assistente escreve uma bancada de teste que se verifica a si mesma: aplica vetores de entrada ao módulo e compara as suas saídas com os valores esperados, assinalando cada diferença e TEST PASSED / TEST FAILED no fim.',
  'One row per test vector: the inputs to apply and the outputs expected. Fill the expected values in by hand (what the design should do), or take them from a simulation of the current design (it then becomes a regression test: check them).':
    'Uma linha por vetor de teste: as entradas a aplicar e as saídas esperadas. Preencha os valores esperados à mão (o que o projeto deve fazer), ou tire-os de uma simulação do projeto atual (passa então a ser um teste de regressão: verifique-os).',
  'Simulating the current design…': 'A simular o projeto atual…',
  'Expected values filled in from the current design: check them!': 'Valores esperados preenchidos a partir do projeto atual: verifique-os!',
  // (#4748)
  // a schematic's title block (drawn in SVG: web/js/sch-render.js)
  SHEET: 'FOLHA', LANGUAGE: 'LINGUAGEM',
  // SSim's Force dialog's empty offset, its error (web/js/isim-dialogs.js), its console's button
  '(never)': '(nunca)', 'Clear console': 'Limpar a consola',
  'invalid time offset': 'desvio de tempo inválido',
  'Open Circuit': 'Abrir Circuito',
  // a page left open across an upgrade (#4754)
  'Silinx was updated': 'O Silinx foi atualizado', 'Later': 'Mais tarde',
};

// (an error's or a list's text, a name kept as it is)
const tr = s => t(s);
// (the device a job is of: "da FPGA", "da flash SPI", "da PROM", "de xc3s250e")
const of = x => ({ 'the FPGA': 'da FPGA', 'the SPI flash': 'da flash SPI', 'the PROM': 'da PROM' }[x] || `de ${x}`);
const failure = e => (e === 'see log' ? 'veja o registo' : tr(e));
export const MESSAGES_PT_PATTERNS = [
  // the commands' errors (their console lines: web/js/console.js logError, commandError)
  [/^cannot open (\S+): ([\s\S]*)$/, (m, p, e) => `não foi possível abrir ${p}: ${tr(e)}`],
  [/^Try it: cannot run (\S+): ([\s\S]*)$/, (m, p, e) => `Experimentar: não foi possível executar ${p}: ${tr(e)}`],   // (the bench's Try it, #5212, #8957)
  [/^Cannot open (.+) in (.+): ([\s\S]*)$/, (m, p, l, e) => `Não foi possível abrir ${p} em ${l}: ${tr(e)}`],
  [/^cannot parse (\S+): ([\s\S]*)$/, (m, p, e) => `não foi possível ler ${p}: ${tr(e)}`],
  // (SSim's Force dialog's note, #5034)
  [/^Time offsets are relative to the current simulation time \((.+)\); default unit is ns\.$/, 'Os desvios de tempo são relativos ao tempo de simulação atual ($1); a unidade por omissão é ns.'],
  [/^Cannot simulate the design: ([\s\S]*)$/, (m, e) => `Não foi possível simular o projeto: ${tr(e)}`],
  [/^'(.+)' cannot be shown as an ASM chart: ([\s\S]*)$/, (m, n, e) => `'${n}' não pode ser representado como fluxograma ASM: ${tr(e)}`],
  // (an editor's message, #4747: the command's name, then its error)
  // (Try it's one front door, #8051 phase 4: web/js/try-it.js, web/js/bench-emu-open.js, web/js/circuit-try-bench.js)
  [/^Try it: (bench: )?the design changed: run again\.$/, (m, b) => `Experimentar: ${b ? 'bancada: ' : ''}o projeto mudou: corre de novo.`],
  [/^the design changed: run again\.$/, 'o projeto mudou: corre de novo.'],
  [/^Try it: (bench: )?the design changed — the (.+) model tried is the one before; try it again to update it\.$/, (m, b, x) => `Experimentar: ${b ? 'bancada: ' : ''}o projeto mudou — o modelo ${tr(x)} experimentado é o anterior; experimente-o de novo para o atualizar.`],
  [/^Try it: (\S+): its board is not on its bench \(View\/Edit Bench\)$/, 'Experimentar: $1: a sua placa não está na sua bancada (Ver/Editar Bancada)'],
  [/^Try it: (\S+) uses (\d+) pin\(s\) that are not on the (.+) \(constraints made for another board\): (.+)$/, 'Experimentar: $1 usa $2 pino(s) que não existem na $3 (restrições feitas para outra placa): $4'],
  [/^Try it: not run: (\S+) is another board's; regenerate it for the (.+) \(Update Constraints\) or set its pins in I\/O Pin Planning\.$/, 'Experimentar: não corre: $1 é de outra placa; regenere-o para a $2 (Atualizar Restrições) ou defina os seus pinos no Planeamento de Pinos de E/S.'],
  // (a device's Try it, #7785: web/js/device-try.js)
  [/^Try it: (\S+) on its board$/, 'Experimentar: $1 na sua placa'],
  [/^Try it: (\S+) on its bench$/, 'Experimentar: $1 na sua bancada'],   // (a device with no board, its own chip, #8049)
  [/^Try it: (\S+): a device with no board is tried as its chip on its bench, with the circuit around it, and its bench holds no chip of it: place its chip on the bench, or choose its board \(Design Properties\)$/, 'Experimentar: $1: um dispositivo sem placa é experimentado como o seu chip na sua bancada, com o circuito à sua volta, e a sua bancada não tem nenhum chip dele: coloque o seu chip na bancada, ou escolha a sua placa (Propriedades do Desenho)'],
  [/^Try it: (\S+) on its board, its (.+) model$/, (m, d, x) => `Experimentar: ${d} na sua placa, o seu modelo ${tr(x)}`],
  [/^Try it: (\S+): a (\S+) has no Try it of its own \(its circuit's\)$/, 'Experimentar: $1: um $2 não tem Experimentar próprio (é o do seu circuito)'],
  [/^Save PNG: ([\s\S]*)$/, (m, e) => `${tr('Save PNG')}: ${tr(e)}`],
  // (a register map's Try it, #8654: web/js/regmap-try.js; its steps as core/regmap-try.js says them)
  [/^Try it: (\w+) on (SPI|I²C|AXI4-Lite) from its reset$/, 'Experimentar: $1 em $2 a partir do reset'],
  [/^Try it: (\w+): it cannot be tried: correct its errors first \(([\s\S]*)\)$/, (m, n, e) => `Experimentar: ${n}: não pode ser experimentado: corrija primeiro os seus erros (${e})`],
  [/^Try it: (\w+): ((?:write|read|set) [\s\S]*)$/, (m, n, s) => `Experimentar: ${n}: ${regStepPt(s)}`],
  [/^(\w+): a (write|read) at the (address|offset) (\S+), no register's(?:: (\S+) read)?$/, (m, n, op, w, a, v) => `${n}: ${op === 'write' ? 'uma escrita' : 'uma leitura'} no ${w === 'address' ? 'endereço' : 'deslocamento'} ${a}, de nenhum registo${v ? `: lido ${v}` : ''}`],
  [/^(\w+): (\w+) is read only: its (byte|word) written is not kept$/, (m, n, r, b) => `${n}: ${r} é só de leitura: o ${b === 'byte' ? 'byte' : 'valor'} escrito não fica`],
  // (an HDL source's Try it, #9243: core/hdl-try.js, its words after `Try it: `)
  [/^(\S+) has no module to try: a package, or a file with errors \(Check Syntax says them\)$/, '$1 não tem módulo para experimentar: é um pacote ou um ficheiro com erros (Verificar Sintaxe di-los)'],
  [/^(\S+) is a test bench: it is run by Simulate$/, '$1 é uma bancada de teste: corre com Simular'],
  [/^Try it: (?![\w$]+(?:, [\w$]+)*: )([\s\S]*)$/, (m, e) => `${tr('Try it')}: ${tr(e)}`],   // (a run's devices' lines: i18n-bench.js)
  [/^Cannot save the stimuli: ([\s\S]*)$/, (m, e) => `Não foi possível guardar os estímulos: ${tr(e)}`],
  // (iMPACT's and Program's jobs, web/js/impact.js, program-open.js)
  [/^(Programming|Verifying|Erasing|Backing up) (.+?) failed: ([\s\S]*)$/, (m, w, x, e) => `${{ Programming: 'A programação', Verifying: 'A verificação', Erasing: 'O apagamento', 'Backing up': 'A cópia de segurança' }[w]} ${of(x)} falhou: ${failure(e)}`],
  [/^Reloading the FPGA from the PROM failed: ([\s\S]*)$/, (m, e) => `O recarregamento da FPGA a partir da PROM falhou: ${failure(e)}`],
  [/^Scanning JTAG chain failed: ([\s\S]*)$/, (m, e) => `O varrimento da cadeia JTAG falhou: ${failure(e)}`],   // (#8494)
  [/^(Browse KiCad Libraries|KiCad catalogue|Export Parts as KiCad Package|Import KiCad Part|Edit Symbol|Rename Project|I\/O Pin Planning): ([\s\S]*?)(\.?)$/,
    (m, w, e, dot) => `${{ 'KiCad catalogue': 'Catálogo KiCad' }[w] || tr(w)}: ${tr(e + dot)}`],
  // (a bench has no HDL test bench, #8219: core/bench-hdl.js)
  [/^(\w+) is a module of the bench, which has no HDL test bench: it is simulated by Try it \(#8219\)\.$/, '$1 é um módulo da bancada, que não tem bancada de teste HDL: é simulado com Experimentar (#8219).'],
  [/^(.+) could not be saved\. Close it and lose the unsaved changes\?$/, '$1 não pôde ser guardado. Fechá-lo e perder as alterações não guardadas?'],
  [/^New path of the folder '(.+)':$/, "Novo caminho da pasta '$1':"],
  [/^(\S+) is too large: (\d+) bytes \(at most (\d+)\)$/, '$1 é demasiado grande: $2 bytes (no máximo $3)'],
  [/^'(.+)' is not a \.kicad_symdir folder$/, "'$1' não é uma pasta .kicad_symdir"],
  [/^'(.+)' is not a \.kicad_sym nor a \.kicad_mod file's name \(letters, digits, \. _ -\)$/, "'$1' não é o nome de um ficheiro .kicad_sym nem .kicad_mod (letras, algarismos, . _ -)"],
  [/^no module '(.+)' in the project's sources$/, "nenhum módulo '$1' nas fontes do projeto"],
  [/^module '(.+)' has no symbol of its own \(a followed project is read only\)$/, "o módulo '$1' não tem um símbolo seu (um projeto seguido é só de leitura)"],
  [/^(\d+) I\/Os assigned from (.+?)((?:; .*)?)\.?$/, (m, n, b, rest) => `${n} E/S atribuídas a partir de ${b}${rest.replace(/; not assigned: /, '; não atribuídas: ').replace(/ by direction /, ' pela direção ')}.`],
  // (a board's SPI flash behind its FPGA, #7480)
  [/^Write (\S+) into the (\S+) SPI flash\?\n\nThe FPGA then loads the design from it at every power-up\.$/, 'Escrever $1 na flash SPI $2?\n\nA FPGA carrega então o projeto a partir dela sempre que é ligada.'],
  [/^Programming the (\S+) SPI flash(\.\.\.)?$/, 'A programar a flash SPI $1$2'],
  [/^(\S+) SPI flash programmed( and verified)?\.$/, (m, n, v) => `Flash SPI ${n} programada${v ? ' e verificada' : ''}.`],
  [/^Erase the whole (.+)\? The board will no longer boot a design from flash\.$/, (m, w) => `Apagar toda a ${w === 'SPI flash' ? 'flash SPI' : w}? A placa deixa de arrancar um projeto a partir da flash.`],
  // asked before replacing
  [/^([\s\S]+?)\. Replace the files of the library\?$/, (m, e) => `${tr(e)}. Substituir os ficheiros da biblioteca?`],
  [/^(.+) is in the project already\. Replace it\?$/, '$1 já está no projeto. Substituí-lo?'],
  [/^(\S+) exists\. Replace it\?$/, '$1 existe. Substituí-lo?'],
  [/^(\S+) already exists in the project\. Replace it with the copy of (.+)\?$/, '$1 já existe no projeto. Substituí-lo pela cópia de $2?'],
  [/^([\s\S]+?)\. Replace it\?$/, (m, e) => `${tr(e)}. Substituí-lo?`],
  [/^Replace the contents of (\S+) by the truth table of '(.+)' \((\d+) input\(s\), (\d+) output\(s\)\)\?$/, "Substituir o conteúdo de $1 pela tabela de verdade de '$2' ($3 entrada(s), $4 saída(s))?"],
  // what was made (the wizards' toasts and console lines)
  [/^(Module|Schematic|Circuit|Petri net|Test bench|Project) (\S+) created$/, (m, k, n) => `${{ Module: 'Módulo', Schematic: 'Esquemático', Circuit: 'Circuito', 'Petri net': 'Rede de Petri', 'Test bench': 'Test bench', Project: 'Projeto' }[k]} ${n} criado`],
  [/^(\S+) created$/, '$1 criado'],
  // the documents' tab titles
  [/^(ASM chart|State diagram|Petri net|Circuit) (\S+)$/, (m, k, n) => `${{ 'ASM chart': 'Fluxograma ASM', 'State diagram': 'Diagrama de estados', 'Petri net': 'Rede de Petri', Circuit: 'Circuito' }[k]} ${n}`],
  [/^(\S+) \(Schematic\)$/, '$1 (Esquemático)'],
  [/^(\S+) \(compare\)$/, '$1 (comparação)'],
  [/^Source Properties - (.+)$/, 'Propriedades da Fonte - $1'],
  [/^as it was in the commit (\w+)$/, 'como estava no commit $1'],
  // the editors
  [/^(\d+) boxes selected$/, '$1 caixas selecionadas'],
  [/^(Undo|Redo) (?!Merge: )(.+)$/, (m, w, a) => `${w === 'Undo' ? 'Anular' : 'Refazer'} ${tr(a)}`],
  [/^(\S+) \((.+), (.+)\): click it to import it into the project$/, '$1 ($2, $3): clique para o importar para o projeto'],
  // SSim's status line
  [/^Sim Time: (.+)$/, 'Tempo de Simulação: $1'],
  // SSim's Force dialogs' note (#5018)
  // a page left open across an upgrade (#4754)
  [/^This page is Silinx (\S+); the server is Silinx (\S+)\. Reload the page\?$/, 'Esta página é do Silinx $1; o servidor é do Silinx $2. Recarregar a página?'],
  [/^This page is Silinx (\S+), the server Silinx (\S+): reload the page to use it \(its requests may be refused until then\)\.$/, 'Esta página é do Silinx $1, o servidor do Silinx $2: recarregue a página para o usar (até lá, os seus pedidos podem ser recusados).'],
  // the messages written as template literals that the stricter scan found untranslated (#8959)
  [/^Changed since:\n([\s\S]*)\n\nUndo \/ Redo anyway \(those changes are lost\)\?$/, 'Alterado desde então:\n$1\n\nAnular / Refazer mesmo assim (essas alterações perdem-se)?'],
  [/^Erase the (.+) and write (.+)\?\n\nThe design will then load automatically at power-up when the board's mode jumper is set to ROM \(Basys2: JP3\)\.\nTip: use "Back up PROM" first if it holds something you want to keep\.$/,
    'Apagar a $1 e escrever $2?\n\nO projeto passa a carregar automaticamente ao ligar quando o jumper de modo da placa estiver em ROM (Basys2: JP3).\nSugestão: use primeiro "Copiar PROM" se ela tiver algo que queira manter.'],
  [/^(\S+): (\S+) uses (\d+) pin\(s\) that are not on the (.+) \(constraints made for another board\): (.+)$/, '$1: $2 usa $3 pino(s) que não existem na $4 (restrições feitas para outra placa): $5'],
  [/^(\S+) assigns (\d+) pin\(s\) that do not exist on the (.+) \((.+)\)\.\n\nRegenerate the constraints from the (.+) pin table now\? \(ports are matched by name: clk, led, sw, btn, seg, an…\)$/,
    '$1 atribui $2 pino(s) que não existem na $3 ($4).\n\nRegenerar agora as restrições a partir da tabela de pinos da $5? (os portos são associados pelo nome: clk, led, sw, btn, seg, an…)'],
  [/^'(.+)' is not the top-level module of the implementation\.\nSet it as top and continue\?$/, "'$1' não é o módulo de topo da implementação.\nDefini-lo como topo e continuar?"],
  [/^The target changed to the (.+)\.\nPin locations \(LOC\) in the constraints file are board specific\.\n\nRegenerate (.+) from the (.+) pin table\? \(ports are matched by name: clk, led, sw, btn, seg, an…\)$/,
    (m, b, f, b2) => `O alvo mudou para a ${b}.\nAs localizações dos pinos (LOC) no ficheiro de restrições são próprias de cada placa.\n\nRegenerar ${f === 'the UCF' ? 'o UCF' : f} a partir da tabela de pinos da ${b2}? (os portos são associados pelo nome: clk, led, sw, btn, seg, an…)`],
  [/^Placing (.+)$/, (m, w) => `A colocar ${t(w)}`],
  // (a process's header and result, every form the processes write, drawn translated by the console, #9178)
  [/^Started : "(.+?)"(?: of (.+))?\.$/, (m, w, n) => `Iniciado : "${processPt(w)}"${n ? ` de ${n}` : ''}.`],
  [/^Process "(.+?)"(?: of (.+?))? failed(?: \((\d+) error\(s\), (\d+) warning\(s\)\))?(\.?)$/,
    (m, w, n, e, k, d) => `Processo "${processPt(w)}"${n ? ` de ${n}` : ''} falhou${e ? ` (${e} erro(s), ${k} aviso(s))` : ''}${d}`],
  [/^Process "([^"]+)" failed: ([\s\S]+)$/, (m, w, r) => `Processo "${processPt(w)}" falhou: ${t(r)}`],
  [/^Process "(.+?)"(?: of (.+?))? completed successfully(?: with (\d+) warning\(s\))?(\.?)$/,
    (m, w, n, k, d) => `Processo "${processPt(w)}"${n ? ` de ${n}` : ''} concluído com sucesso${k ? ` com ${k} aviso(s)` : ''}${d}`],
  // the server's reasons the audit found English inside translated lines (#8959; the others: the issue's follow-up)
  [/^no Identify sign for the board (\S+)$/, 'nenhum sinal de Identificar para a placa $1'],
  [/^project '(.+)' not found$/, "projeto '$1' não encontrado"],
  [/^the Silinx toolchain made no bitstream of the identifying design$/, 'a Toolchain Silinx não fez nenhum bitstream do projeto de identificação'],
];
