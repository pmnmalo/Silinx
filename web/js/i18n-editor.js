// Portuguese strings of the HDL editor's refactoring and quick fixes (merged into the dictionary of
// i18n.js): Rename Symbol (F2), the titles of the quick fixes of core/quickfix.js ("Fix: …"); Open in VS Code (#4017).

const KIND_PT = {
  'entity': 'entidade', 'architecture': 'arquitetura', 'package': 'pacote', 'configuration': 'configuração', 'component': 'componente', 'module': 'módulo',
  'port': 'porto', 'generic': 'genérico', 'parameter': 'parâmetro', 'signal': 'sinal', 'variable': 'variável', 'constant': 'constante', 'file': 'ficheiro',
  'alias': 'alias', 'type': 'tipo', 'subtype': 'subtipo', 'literal': 'literal', 'field': 'campo', 'attribute': 'atributo', 'argument': 'argumento',
  'function': 'função', 'procedure': 'procedimento', 'task': 'tarefa', 'label': 'etiqueta', 'instance': 'instância', 'loop variable': 'variável de ciclo',
  'genvar': 'genvar', 'name': 'nome',
};
const kindPt = k => KIND_PT[k] || k;
const places = (n, w) => `${n} ${{ place: 'sítio', places: 'sítios', file: 'ficheiro', files: 'ficheiros' }[w]}`;

export const EDITOR_PT = {
  // the Language Templates of a processor's C and assembly, Python, constraints (core/source-templates.js, #6532)
  'sketch (setup and loop)': 'sketch (setup e loop)', 'blink without delay (millis)': 'piscar sem delay (millis)',
  'button (INPUT_PULLUP)': 'botão (INPUT_PULLUP)', 'interrupt (attachInterrupt)': 'interrupção (attachInterrupt)', 'serial echo': 'eco na porta série',
  'main (avr-libc)': 'main (avr-libc)', 'interrupt (ISR)': 'interrupção (ISR)', 'main (XC16)': 'main (XC16)', 'Timer1 interrupt': 'interrupção do Timer1',
  'program (reset and loop)': 'programa (reset e ciclo)', 'delay loop': 'ciclo de espera', 'program (__reset)': 'programa (__reset)',
  'MicroPython: blink (Pin)': 'MicroPython: piscar (Pin)', 'MicroPython: button (Pin.PULL_UP)': 'MicroPython: botão (Pin.PULL_UP)',
  'MicroPython: timer (callback)': 'MicroPython: temporizador (callback)', 'MicroPython: PWM': 'MicroPython: PWM',
  'CircuitPython: blink (digitalio)': 'CircuitPython: piscar (digitalio)', 'CircuitPython: button (Pull.UP)': 'CircuitPython: botão (Pull.UP)',
  'pin (NET LOC)': 'pino (NET LOC)', 'clock (PERIOD)': 'relógio (PERIOD)', 'pin (set_io)': 'pino (set_io)', 'pin (PACKAGE_PIN)': 'pino (PACKAGE_PIN)',
  'clock (create_clock)': 'relógio (create_clock)', 'pin (LOCATE COMP)': 'pino (LOCATE COMP)', 'pin (IO_LOC)': 'pino (IO_LOC)', 'pin (Net Loc)': 'pino (Net Loc)',
  'pin (set_location_assignment)': 'pino (set_location_assignment)', 'Wi-Fi (CIRCUITPY_WIFI_SSID)': 'Wi-Fi (CIRCUITPY_WIFI_SSID)',
  // Format Document (web/js/editor-view.js, #6536)
  'Format Document': 'Formatar o Documento',
  // the text editor's navigation (web/js/editor-nav.js, #6518)
  'Go to Definition': 'Ir para a Definição', 'Go to Symbol…': 'Ir para um Símbolo…', 'Go to a symbol of this file': 'Ir para um símbolo deste ficheiro',
  'No symbol in this file': 'Nenhum símbolo neste ficheiro', 'No symbol of that name': 'Nenhum símbolo com esse nome',
  // the text editor's ⋮ menu and status line (web/js/editor-view.js, #6426)
  'Indentation': 'Indentação', 'Spaces: 2': 'Espaços: 2', 'Spaces: 4': 'Espaços: 4', 'Tabs': 'Tabulações', 'Show Whitespace': 'Mostrar os Espaços',
  'Indent Guides': 'Guias de Indentação', 'Word Wrap': 'Quebra de Linha', 'Indentation, whitespace and wrapping': 'Indentação, espaços e quebra de linha',
  'Rename Symbol…': 'Mudar o Nome do Símbolo…', 'Rename Symbol': 'Mudar o Nome do Símbolo', 'New name:': 'Novo nome:',
  'There is no name to rename here.': 'Não há aqui nenhum nome a mudar.',
  'Rename symbol': 'Mudar o nome do símbolo',
  // a document changed in the editor and on disk (#2843)
  'File Changed on Disk': 'Ficheiro Alterado no Disco', 'Which version do you keep?': 'Que versão mantém?',
  'This file was changed outside Silinx, and it has changes in the editor not saved yet.': 'Este ficheiro foi alterado fora do Silinx e tem alterações no editor ainda não guardadas.',
  'This file was deleted outside Silinx, and it has changes in the editor not saved yet.': 'Este ficheiro foi apagado fora do Silinx e tem alterações no editor ainda não guardadas.',
  'This file was changed by the restore, and it has changes in the editor not saved yet.': 'Este ficheiro foi alterado pelo restauro e tem alterações no editor ainda não guardadas.',
  'This file was deleted by the restore, and it has changes in the editor not saved yet.': 'Este ficheiro foi apagado pelo restauro e tem alterações no editor ainda não guardadas.',
  'This file was changed in another tab, and it has changes in the editor not saved yet.': 'Este ficheiro foi alterado noutro separador e tem alterações no editor ainda não guardadas.',
  'This file was deleted in another tab, and it has changes in the editor not saved yet.': 'Este ficheiro foi apagado noutro separador e tem alterações no editor ainda não guardadas.',
  'Keep the Editor\'s': 'Manter a do Editor', 'Load from Disk': 'Carregar do Disco', 'Close It': 'Fechá-lo',
  'Fix:': 'Corrigir:', 'No quick fix here.': 'Não há aqui nenhuma correção rápida.', 'Quick fix of an error': 'Correção rápida de um erro', 'Quick Fix…': 'Correção Rápida…',
};

// the titles of the quick fixes
const FIX_PT = [
  [/^Change '(.+)' to '(.+)'$/, "Mudar '$1' para '$2'"],
  [/^Declare '(.+)' as (reg|wire)$/, "Declarar '$1' como $2"],
  [/^Declare '(.+)'$/, "Declarar '$1'"],
  [/^Add ';' at the end of the line$/, "Acrescentar ';' no fim da linha"],
  [/^Add (.+) at the end$/, 'Acrescentar $1 no fim'],
  [/^Insert (.+)$/, 'Inserir $1'],
  [/^Write '(.+)'$/, "Escrever '$1'"],
  [/^Extend with zeros: (.+)$/, 'Estender com zeros: $1'],
  [/^Resize: (.+)$/, 'Redimensionar: $1'],
  [/^Keep the low bits: (.+)$/, 'Manter os bits de menor peso: $1'],
  [/^Add '(use .+)'$/, "Acrescentar '$1'"],
  [/^Use '(.+)' to assign \('=' compares\)$/, "Usar '$1' para atribuir ('=' compara)"],
  [/^Use ':=' to assign the variable '(.+)'$/, "Usar ':=' para atribuir a variável '$1'"],
  [/^Use an internal signal '(.+)' \(and (.+)\)$/, "Usar um sinal interno '$1' (e $2)"],
  [/^Use '(<=|=)' for '(.+)'$/, "Usar '$1' em '$2'"],
  [/^Add '(.+)' to the sensitivity list$/, "Acrescentar '$1' à lista de sensibilidade"],
  [/^Use 'always @\(\*\)': every signal read is in the list$/, "Usar 'always @(*)': todos os sinais lidos ficam na lista"],
  [/^Rename the label '(.+)' to '(.+)'$/, "Mudar o nome da etiqueta '$1' para '$2'"],
];
const fixPt = s => { for (const [re, r] of FIX_PT) if (re.test(s)) return s.replace(re, r); return s; };

// CodeMirror's own texts (its search and go-to-line panels, the folding), given to the editor as its
// phrases (web/js/editor.js): not merged into the dictionary, words such as 'all' or 'next' being
// translated there only
export const EDITOR_PHRASES_PT = {
  'Find': 'Procurar', 'Replace': 'Substituir', 'next': 'seguinte', 'previous': 'anterior', 'all': 'todos', 'match case': 'maiúsculas/minúsculas',
  'regexp': 'expressão regular', 'by word': 'palavra inteira', 'replace': 'substituir', 'replace all': 'substituir todos', 'close': 'fechar',
  'Go to line': 'Ir para a linha', 'go': 'ir', 'Fold line': 'Recolher a linha', 'Unfold line': 'Expandir a linha', 'folded code': 'código recolhido',
  'unfold': 'expandir',
};

export const EDITOR_PT_PATTERNS = [
  // Open in VS Code (#4017, web/js/open-editor.js): the menus' items and the console's lines
  [/^Open in (VS Code|VS Code Insiders|VSCodium|Cursor|[\w .+-]+)$/, 'Abrir no $1'],
  [/^Open Folder in (.+)$/, 'Abrir a Pasta no $1'],
  [/^Opened (.+) in (VS Code|VS Code Insiders|VSCodium|Cursor)\.$/, '$1 aberto no $2.'],
  [/^Ln (\d+), Col (\d+)$/, 'Lin $1, Col $2'],   // (the status line's, #2763)
  [/^(\d+) line\(s\)$/, '$1 linha(s)'], [/^Clock: ([\d.]+) ns$/, 'Relógio: $1 ns'],   // (a text report's, #10568)
  [/^(\d+) selections$/, '$1 seleções'],   // (its selections, #6426)
  [/^Fix: (.+)$/, (m, x) => `Corrigir: ${fixPt(x)}`],
  ...FIX_PT,
  [/^Renames the (.+?) '(.+)' everywhere it is used in this file: (\d+) (places?)\.$/, (m, k, n, c, w) => `Muda o nome de '${n}' (${kindPt(k)}) em todos os sítios onde é usado neste ficheiro: ${places(c, w)}.`],
  [/^Also in the instances of '(.+)' in the other files \((.+)\)$/, "Também nas instâncias de '$1' nos outros ficheiros ($2)"],
  [/^Also in the files that use the package '(.+)' \((.+)\)$/, "Também nos ficheiros que usam o pacote '$1' ($2)"],
  [/^'(.+)' is already used for another object in (.+), where '(.+)' is visible: choose another name\.$/, "'$1' já é usado para outro objeto em $2, onde '$3' é visível: escolha outro nome."],
  [/^No other file of the project instantiates '(.+)'\.$/, "Nenhum outro ficheiro do projeto instancia '$1'."],
  [/^Not changed: the instances of '(.+)' in (.+) \(made from the drawing: change them there\)\.$/, "Não mudam: as instâncias de '$1' em $2 (feitas a partir do desenho: mude-as lá)."],
  [/^'(.+)' is a port of '(.+)', declared in another file: rename it there\.$/, "'$1' é um porto de '$2', declarado noutro ficheiro: mude-lhe o nome lá."],
  [/^'(.+)' is not declared in this file: rename it where it is declared\.$/, "'$1' não está declarado neste ficheiro: mude-lhe o nome onde está declarado."],
  [/^'(.*)' is not a valid Verilog name: a letter or _ first, then letters, digits, _ or \$\.$/, "'$1' não é um nome Verilog válido: primeiro uma letra ou _, depois letras, algarismos, _ ou $$."],
  [/^'(.*)' is not a valid VHDL name: a letter first, then letters, digits and single underscores \(not at the end\)\.$/, "'$1' não é um nome VHDL válido: primeiro uma letra, depois letras, algarismos e _ simples (não no fim)."],
  [/^'(.+)' is a reserved word of (VHDL|Verilog)\.$/, "'$1' é uma palavra reservada do $2."],
  [/^'(.+)' is already declared here \((.+?) '(.+)'\): choose another name\.$/, (m, n, k, o) => `'${n}' já está declarado aqui (${kindPt(k)} '${o}'): escolha outro nome.`],
  [/^'(.+)' is already used for another object where '(.+)' is visible: choose another name\.$/, "'$1' já é usado para outro objeto onde '$2' é visível: escolha outro nome."],
  [/^Renamed '(.+)' to '(.+)' \((\d+) (places?)\)\.$/, (m, a, b, n, w) => `'${a}' passou a '${b}' (${places(n, w)}).`],
  [/^Renamed '(.+)' to '(.+)': (\d+) in this file, and in (\d+) other (files?)\.$/, (m, a, b, n, f, w) => `'${a}' passou a '${b}': ${n} neste ficheiro, e em mais ${places(f, w)}.`],
];
