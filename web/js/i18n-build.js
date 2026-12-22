// Portuguese of a bench's Build Plan and Build All (#9265): the plan's lines, one a device (core/bench-plan.js planLine), and
// why each is in its state; the build's own lines (server/bench-build-all.js, web/js/bench-build-ui.js): each device's start,
// its module or its program, its firmware, its result, the count. A compiler's messages stay as it wrote them. Loaded after
// start-up, merged into the dictionary of i18n.js (lateDictionaries).
import { t } from './i18n.js';   // (read only inside the patterns' functions: no cycle at load time)

const STATE = { 'up to date': 'atualizado', 'out of date': 'desatualizado', 'not built': 'não construído', given: 'dado',
  'nothing to build': 'nada para construir', 'not buildable': 'não se pode construir' };
// (each build's words, core/bench-plan.js BUILDS; each programmer's, PROGRAMMERS)
const BUILDS = { 'built by the Silinx toolchain': 'construído pelo toolchain do Silinx', "compiled by Silinx's avr-gcc": 'compilado pelo avr-gcc do Silinx',
  'compiled by arduino-cli': 'compilado pelo arduino-cli', "assembled by Silinx's AVR assembler": 'assemblado pelo assembler AVR do Silinx',
  'compiled by XC16': 'compilado pelo XC16', "assembled by silinx-pic24's assembler": 'assemblado pelo assembler do silinx-pic24',
  'compiled by arm-none-eabi-gcc (in the browser, clang)': 'compilado pelo arm-none-eabi-gcc (no navegador, clang)',
  "compiled by Silinx's msp430-elf-gcc": 'compilado pelo msp430-elf-gcc do Silinx',
  "made of its program and MicroPython's firmware": 'feito do seu programa e do firmware do MicroPython' };
const PROGRAMMERS = { 'over JTAG': 'por JTAG', 'by avrdude (arduino-cli upload)': 'pelo avrdude (arduino-cli upload)', 'by a PICkit (MPLAB IPE)': 'por um PICkit (MPLAB IPE)',
  'over its raw REPL': 'pelo seu REPL em bruto', 'onto its CIRCUITPY drive': 'na sua unidade CIRCUITPY', 'onto its MICROBIT drive': 'na sua unidade MICROBIT',
  'by an ST-Link (SWD)': 'por um ST-Link (SWD)', 'by its eZ-FET (Spy-Bi-Wire)': 'pelo seu eZ-FET (Spy-Bi-Wire)' };
// (a field of the device's description, as `its board changed since its last build` names it)
const FIELD = { kind: 'o seu tipo', board: 'a sua placa', variant: 'a sua variante', module: 'o seu módulo', constraints: 'o seu ficheiro de restrições',
  firmware: 'o seu firmware', runtime: 'o seu Python', lang: 'a sua linguagem' };
const MEMORY = { Flash: 'Flash', 'File system': 'Sistema de ficheiros' }, UNIT = { bytes: 'bytes', 'program words': 'palavras de programa' };
const words = o => Object.keys(o).map(k => k.replace(/[()\\.]/g, '\\$&')).join('|');

// how a plan's line says the device is built and programmed: `<built…> to <image>, its image <file>, programmed <how>`
function how(s) {
  const m = new RegExp(`^(?:(${words(BUILDS)})(?: to (\\S+))?)?(?:(?:, )?its image (\\S+?))?(?:(?:, )?programmed (${words(PROGRAMMERS)}))?$`).exec(s);
  if (!m) return null;
  return [m[1] && `${BUILDS[m[1]]}${m[2] ? ` para ${m[2]}` : ''}`, m[3] && `a sua imagem ${m[3]}`, m[4] && `programado ${PROGRAMMERS[m[4]]}`].filter(Boolean).join(', ');
}
const list = l => (l ? ` (${l})` : '');

export const BUILD_PT = {
  'Build plan (the FPGA nodes first, then the microcontrollers):': 'Plano de construção (primeiro as FPGAs, depois os microcontroladores):',
  'The bench has no FPGA or microcontroller to build.': 'A bancada não tem nenhuma FPGA nem microcontrolador para construir.',
  // (why a device is in its state)
  'a CircuitPython program runs as it is': 'um programa em CircuitPython corre tal como está', 'a MicroPython program runs as it is': 'um programa em MicroPython corre tal como está',
  "an assembly program's is what it uses at run time": 'a de um programa em assembly é a que ele usa ao correr', 'not reported by its build': 'a sua construção não a diz',
  'its static data (its global variables)': 'os seus dados estáticos (as suas variáveis globais)',
  'an FPGA node with no module': 'um nó FPGA sem módulo', 'an FPGA node with no board': 'um nó FPGA sem placa',
  "its module's ports are on no pin of its board (its I/O Pin Planning)": 'os portos do seu módulo não estão em nenhum pino da sua placa (o seu Planeamento de Pinos de E/S)',
};
export const BUILD_PT_PATTERNS = [
  // the plan's line
  [new RegExp(`^([A-Za-z]\\w*): (${words(STATE)})(?: \\((.+?)\\))?(?:; ((?:${words(BUILDS)}|its image \\S+|programmed )(?:.*)))?$`),
    (m, id, state, why, h) => `${id}: ${STATE[state]}${why ? ` (${t(why)})` : ''}${h ? `; ${how(h) ?? h}` : ''}`],
  [/^([A-Za-z]\w*): nothing to build: (.+)$/, (m, id, rest) => `${id}: nada para construir: ${t(`${id}: ${rest}`).slice(id.length + 2)}`],   // (a device's own Build, refused)
  [/^no (\S+\.\w+) yet$/, 'ainda não há $1'],
  [new RegExp(`^its (${words(FIELD)}) changed since its last build$`), (m, k) => `${FIELD[k]} mudou desde a sua última construção`],
  [/^no \.py in its folder (\S+)\/ yet$/, 'ainda não há nenhum .py na sua pasta $1/'],
  [/^its firmware (\S+), no (C to build|sketch to compile)$/, (m, f, w) => `o seu firmware ${f}, sem ${w[0] === 'C' ? 'C para construir' : 'sketch para compilar'}`],
  [/^its firmware (\S+) is missing and there is no (C to build|sketch to compile)$/, (m, f, w) => `falta o seu firmware ${f} e não há ${w[0] === 'C' ? 'C para construir' : 'sketch para compilar'}`],
  [/^its \.hex (\S+), made outside Silinx$/, 'o seu .hex $1, feito fora do Silinx'],
  [/^no C or assembly in its folder (\S+)\/ and no \.hex for its firmware(?: \((\S+) is missing\))?: write its C, or give it the \.hex XC16 made$/,
    (m, id, f) => `sem C nem assembly na sua pasta ${id}/ e sem .hex para o seu firmware${f ? ` (falta ${f})` : ''}: escreva o seu C, ou dê-lhe o .hex que o XC16 fez`],
  [/^no (C|C or assembly) in its folder (\S+)\/ \(its main\.c: write one\)$/, (m, w, id) => `sem ${w === 'C' ? 'C' : 'C nem assembly'} na sua pasta ${id}/ (o seu main.c: escreva um)`],
  [/^no sketch in its folder (\S+)\/ \(an \.ino: write one, its program, calling its drawings' (<module>_init\(\)) and (<module>_tick\(\))\)$/,
    'sem sketch na sua pasta $1/ (um .ino: escreva um, o seu programa, que chama $2 e $3 dos seus desenhos)'],
  [/^no compiler for its board (\S+)$/, 'nenhum compilador para a sua placa $1'],
  [/^no microcontroller board '(.*)'$/, "nenhuma placa de microcontrolador '$1'"],
  [/^no FPGA board '(.*)'(?: \(variant (\S+)\))?$/, (m, b, v) => `nenhuma placa FPGA '${b}'${v ? ` (variante ${v})` : ''}`],
  // Build All's
  [new RegExp(`^([A-Za-z]\\w*): building \\((${words(STATE)})\\)\\.$`), (m, id, state) => `${id}: a construir (${STATE[state]}).`],
  [/^([A-Za-z]\w*): built, (\S+)\.$/, '$1: construído, $2.'],
  [/^([A-Za-z]\w*): done\.$/, '$1: feito.'],
  [/^Build: (\d+) node\(s\) built(?: \((.+?)\))?, (\d+) failed(?: \((.+?)\))?, (\d+) left as they were(?: \((.+?)\))?\.$/,
    (m, a, as, b, bs, c, cs) => `Construção: ${a} dispositivo(s) construído(s)${list(as)}, ${b} falhado(s)${list(bs)}, ${c} deixado(s) como estava(m)${list(cs)}.`],
  [/^the device\(s\) (.+) failed$/, 'o(s) dispositivo(s) $1 falhou(aram)'],
  [/^(.+): a bench of several devices is built by the local server for now \(the browser edition implements a lone FPGA and takes a microcontroller's \.hex made elsewhere\)$/,
    (m, n) => `${t(n)}: uma bancada de vários dispositivos é construída pelo servidor local, por agora (a edição do navegador implementa uma FPGA sozinha e aceita o .hex de um microcontrolador feito noutro lado)`],
  [/^the bench of '(.+)' has no FPGA or microcontroller to build$/, "a bancada de '$1' não tem nenhuma FPGA nem microcontrolador para construir"],
  [/^a build of '(.+)' is already running \(job (\S+)\); wait for it or cancel it$/, "já está em curso uma construção de '$1' (tarefa $2); espere por ela ou cancele-a"],
  // a device's build: what it builds, by what, what it made
  [/^([A-Za-z]\w*): its module (\S+) on (\S+)(?: \((\S+)\))?, its constraints (\S+)( from its pins)?, built in (\S+)\.$/,
    (m, id, mod, b, v, c, pins, dir) => `${id}: o seu módulo ${mod} na ${b}${list(v)}, as suas restrições ${c}${pins ? ' feitas dos seus pinos' : ''}, construído em ${dir}.`],
  [/^([A-Za-z]\w*): its program (\S+) for (?:the )?(.+), by (Silinx's AVR|silinx-pic24's) assembler\.$/,
    (m, id, f, b, by) => `${id}: o seu programa ${f} para ${b}, pelo assembler ${by.startsWith('Silinx') ? 'AVR do Silinx' : 'do silinx-pic24'}.`],
  [/^([A-Za-z]\w*): its sketch (\S+) \((\d+) file\(s\) of (\S+)\/\) for (.+?), by (.+?)(?:, in (\S+))?\.$/,
    (m, id, f, n, dir, b, by, out) => `${id}: o seu sketch ${f} (${n} ficheiro(s) de ${dir}/) para ${b}, por ${by}${out ? `, em ${out}` : ''}.`],
  [/^([A-Za-z]\w*): its program \((\d+) C and assembly file\(s\) of (\S+)\/\) for the (.+?), by (.+?)(?:, in (build\/\S+))?\.$/,
    (m, id, n, dir, b, by, out) => `${id}: o seu programa (${n} ficheiro(s) C e assembly de ${dir}/) para o ${b}, por ${by}${out ? `, em ${out}` : ''}.`],
  [/^([A-Za-z]\w*): its firmware (\S+), (\d+) bytes? of the (flash|FRAM)\.$/, '$1: o seu firmware $2, $3 bytes da $4.'],
  [/^([A-Za-z]\w*): its firmware (\S+), (\d+) byte\(s\) of flash\.$/, '$1: o seu firmware $2, $3 byte(s) da flash.'],
  [/^([A-Za-z]\w*): its firmware (\S+), (\d+) program word\(s\)\.$/, '$1: o seu firmware $2, $3 palavra(s) de programa.'],
  [/^([A-Za-z]\w*): its firmware set to (\S+) in (\S+)\.$/, '$1: o seu firmware definido como $2 em $3.'],
  [/^([A-Za-z]\w*): its (sketch|program) did not (compile|build|assemble) \((\d+) error\(s\), (\d+) warning\(s\)\)$/,
    (m, id, w, v, e, a) => `${id}: o seu ${w === 'sketch' ? 'sketch' : 'programa'} não ${{ compile: 'compilou', build: 'foi construído', assemble: 'foi assemblado' }[v]} (${e} erro(s), ${a} aviso(s))`],
  [/^([A-Za-z]\w*): (\1: .+)$/, (m, id, e) => `${id}: ${t(e)}`],   // (the reason names its device too)
  // its memory report (core/mcu-memory.js memoryLines; the RAM's after its name, a capitals' label's own pattern in i18n.js)
  [/^Memory of ([A-Za-z]\w*) \((.+)\):$/, 'Memória de $1 ($2):'],
  [/^(?:(Flash|File system): )?(\d+) of (\d+) (bytes|program words) \((\d+)%\)(?:, (.+))?$/,
    (m, n, a, b, u, p, note) => `${n ? `${MEMORY[n]}: ` : ''}${a} de ${b} ${UNIT[u]} (${p}%)${note ? `, ${t(note)}` : ''}`],
  [/^(?:(Flash|File system): )?not known \((\d+) (bytes|program words)\)(?:: (.+))?$/, (m, n, b, u, note) => `${n ? `${MEMORY[n]}: ` : ''}desconhecida (${b} ${UNIT[u]})${note ? `: ${t(note)}` : ''}`],
  [/^([A-Za-z]\w*): its program takes (\d+) (bytes|program words) of (flash|RAM), more than the (\d+) the (.+) has \((.+)\)$/,
    (m, id, a, u, n, b, mcu, board) => `${id}: o seu programa ocupa ${a} ${UNIT[u]} da ${n}, mais do que o que o ${mcu} tem, ${b} (${board})`],
  [/^([A-Za-z]\w*): its static data take (\d+)% of the RAM \((\d+) of (\d+) bytes\): little is left for the stack and the local variables$/,
    '$1: os seus dados estáticos ocupam $2% da RAM ($3 de $4 bytes): sobra pouco para a pilha e as variáveis locais'],
  [/^Process failed: ([\s\S]+)$/, (m, e) => `O processo falhou: ${e === 'see log' ? 'ver o registo' : t(e)}`],
];
