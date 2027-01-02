// Portuguese of a bench's Build Plan and Build All (#9265): the plan's lines, one a device (core/bench-plan.js planLine), and
// why each is in its state; the build's own lines (server/bench-build-all.js, web/js/bench-build-ui.js; a device's own
// Build's, #9463: web/js/bench-firmware-ui.js): each device's start,
// its module or its program, its firmware, its result, the count. A compiler's messages stay as it wrote them. Loaded after
// start-up, merged into the dictionary of i18n.js (lateDictionaries).
import { t, diagText } from './i18n.js';   // (read only inside the patterns' functions: no cycle at load time)

const STATE = { 'up to date': 'atualizado', 'out of date': 'desatualizado', 'not built': 'não construído', given: 'dado',
  'nothing to build': 'nada para construir', 'not buildable': 'não se pode construir' };
// (each build's words, core/bench-plan.js BUILDS; each programmer's, PROGRAMMERS)
const BUILDS = { 'built by the Silinx toolchain': 'construído pelo toolchain do Silinx', "compiled by Silinx's avr-gcc": 'compilado pelo avr-gcc do Silinx',
  'compiled by arduino-cli': 'compilado pelo arduino-cli', "assembled by Silinx's AVR assembler": 'assemblado pelo assembler AVR do Silinx',
  'compiled by XC16': 'compilado pelo XC16', "assembled by silinx-pic24's assembler": 'assemblado pelo assembler do silinx-pic24',
  'compiled by arm-none-eabi-gcc (in the browser, clang)': 'compilado pelo arm-none-eabi-gcc (no navegador, clang)',
  "compiled by Silinx's msp430-elf-gcc": 'compilado pelo msp430-elf-gcc do Silinx',
  "compiled by Silinx's PIC16 C compiler": 'compilado pelo compilador de C do PIC16 do Silinx',
  "compiled by Silinx's mipsel-elf-gcc": 'compilado pelo mipsel-elf-gcc do Silinx',   // (a PIC32's C, #11103)
  "compiled by Silinx's clang": 'compilado pelo clang do Silinx',   // (a Raspberry Pi Pico's C, #9231)
  "made of its program and MicroPython's firmware": 'feito do seu programa e do firmware do MicroPython' };
const PROGRAMMERS = { 'over JTAG': 'por JTAG', 'into its SPI flash, over its USB': 'na sua flash SPI, por USB', 'by its DFU bootloader, over its USB': 'pelo seu bootloader DFU, por USB',
  'by avrdude (arduino-cli upload)': 'pelo avrdude (arduino-cli upload)', 'by its PKOB4 (MPLAB IPE)': 'pelo seu PKOB4 (MPLAB IPE)', 'by hand, with MPLAB IPE and a PICkit': 'à mão, com o MPLAB IPE e um PICkit', 'by hand, with MPLAB IPE and its PKOB4': 'à mão, com o MPLAB IPE e o seu PKOB4',
  'over its raw REPL': 'pelo seu REPL em bruto', 'onto its CIRCUITPY drive': 'na sua unidade CIRCUITPY', 'onto its MICROBIT drive': 'na sua unidade MICROBIT',
  'by an ST-Link (SWD)': 'por um ST-Link (SWD)', 'by its eZ-FET (Spy-Bi-Wire)': 'pelo seu eZ-FET (Spy-Bi-Wire)',
  'by its .uf2, copied by hand to its RPI-RP2 drive': 'pelo seu .uf2, copiado à mão para a sua unidade RPI-RP2' };
// (a field of the device's description, as `its board changed since its last build` names it)
const FIELD = { kind: 'o seu tipo', board: 'a sua placa', variant: 'a sua variante', module: 'o seu módulo', constraints: 'o seu ficheiro de restrições',
  firmware: 'o seu firmware', runtime: 'o seu Python', chip: 'o seu chip', 'logic analyzer': 'o seu analisador lógico', lang: 'a sua linguagem', 'PS–PL register map': 'o seu mapa de registos PS–PL', 'PL function': 'a sua função na PL', "PS's EMIO lines": 'as linhas EMIO do seu PS' };
const MEMORY = { Flash: 'Flash', 'File system': 'Sistema de ficheiros' }, UNIT = { bytes: 'bytes', 'program words': 'palavras de programa' };
const words = o => Object.keys(o).map(k => k.replace(/[()\\.]/g, '\\$&')).join('|');

// how a plan's line says the device is built and programmed: `<built…> to <image>, its image <file>, programmed <how>`
function how(s) {
  const m = new RegExp(`^(?:(${words(BUILDS)})(?: to (\\S+))?)?(?:(?:, )?its image (\\S+?))?(?:(?:, )?programmed (${words(PROGRAMMERS)}))?$`).exec(s);
  if (!m) return null;
  return [m[1] && `${BUILDS[m[1]]}${m[2] ? ` para ${m[2]}` : ''}`, m[3] && `a sua imagem ${m[3]}`, m[4] && `programado ${PROGRAMMERS[m[4]]}`].filter(Boolean).join(', ');
}
// (the tool a device's program is built by, and where it runs)
const by = s => s.replace(/^clang and lld /, 'clang e lld ').replace(/^Arduino's avr-gcc/, 'avr-gcc do Arduino').replace(/^Silinx's ([\w-]+)/, '$1 do Silinx')
  .replace("(Arduino's toolchain in WebAssembly,", '(o toolchain do Arduino em WebAssembly,').replace(/ in WebAssembly/, ' em WebAssembly').replace(/ in this browser$/, ' neste navegador')
  .replace(/ in the image (\S+)/, ' na imagem $1').replace(/ in this computer's Docker/, ' no Docker deste computador').replace(/ on this computer/, ' neste computador')
  .replace(/ on the ISE machine/, ' na máquina do ISE').replace("(XC16's free licence: -O0 to -O2)", '(a licença gratuita do XC16: -O0 a -O2)');
const tool = e => (e === 'no message' ? 'sem mensagem' : e);   // (a tool's own words)
// (a register of a register map, or its strobe; the reasons after the first)
const regOf = (map, r, strobe) => `${strobe ? 'o strobe de ' : ''}${r} do mapa de registos ${map}`;
const more = rest => (rest ? `; ${t(rest.slice(2))}` : '');
// (a Zynq's EMIO lines on its board's pins: 0 on led[0], 1 on sw[0])
const emioOn = l => l.replace(/(\d+) on (\S+?)(?=,|$)/g, '$1 em $2');
const list = l => (l ? ` (${l})` : '');

export const BUILD_PT = {
  'Build plan (the FPGA devices first, then the microcontrollers):': 'Plano de construção (primeiro as FPGAs, depois os microcontroladores):',
  'The bench has no FPGA or microcontroller to build.': 'A bancada não tem nenhuma FPGA nem microcontrolador para construir.',
  // (why a device is in its state)
  'a CircuitPython program runs as it is': 'um programa em CircuitPython corre tal como está', 'a MicroPython program runs as it is': 'um programa em MicroPython corre tal como está',
  "an assembly program's is what it uses at run time": 'a de um programa em assembly é a que ele usa ao correr', 'not reported by its build': 'a sua construção não a diz',
  "its objects live in MicroPython's heap at run time": 'os seus objetos vivem na heap do MicroPython ao correr', "its objects live in CircuitPython's heap at run time": 'os seus objetos vivem na heap do CircuitPython ao correr',
  "its variables, its functions' own among them": 'as suas variáveis, com as das suas funções',
  'its static data (its global variables)': 'os seus dados estáticos (as suas variáveis globais)',
  'an FPGA with no module': 'uma FPGA sem módulo', 'an FPGA with no board': 'uma FPGA sem placa',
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
  [/^its \.(hex|elf) (\S+), made outside Silinx$/, 'o seu .$1 $2, feito fora do Silinx'],
  // (a PIC16's, #5506: core/bench-plan.js, core/bench-program.js)
  [/^Silinx does not program its board: use MPLAB IPE, the board's own debugger \(PKOB4\)$/, 'o Silinx não programa a sua placa: use o MPLAB IPE, o depurador da própria placa (PKOB4)'],
  [/^Silinx does not program its board: load (\S+) with MPLAB IPE, the board's own debugger \(PKOB4\)$/, 'o Silinx não programa a sua placa: carregue $1 com o MPLAB IPE, o depurador da própria placa (PKOB4)'],
  [/^Silinx does not program its board: use MPLAB IPE, a PICkit on the board's ICD connector$/, 'o Silinx não programa a sua placa: use o MPLAB IPE, um PICkit no conector ICD da placa'],
  [/^Silinx does not program its board: load (\S+) with MPLAB IPE, a PICkit on the board's ICD connector$/, 'o Silinx não programa a sua placa: carregue $1 com o MPLAB IPE, um PICkit no conector ICD da placa'],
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
  [/^Build: (\d+) device\(s\) built(?: \((.+?)\))?, (\d+) failed(?: \((.+?)\))?, (\d+) left as they were(?: \((.+?)\))?\.$/,
    (m, a, as, b, bs, c, cs) => `Construção: ${a} dispositivo(s) construído(s)${list(as)}, ${b} falhado(s)${list(bs)}, ${c} deixado(s) como estava(m)${list(cs)}.`],
  [/^the device\(s\) (.+) failed$/, 'o(s) dispositivo(s) $1 falhou(aram)'],
  [/^the project '(.+)' has no device on its bench: a build plan is a bench's$/, "o projeto '$1' não tem nenhum dispositivo na bancada: um plano de construção é de uma bancada"],
  // (a device the browser edition cannot build, #7988)
  [/^(?:([A-Za-z]\w*): )?MicroPython's firmware for the micro:bit is the local server's \((.+)\)$/, (m, id, e) => `${id ? `${id}: ` : ''}o firmware do MicroPython para o micro:bit é do servidor local (${e})`],
  [/^the (\S+) \((.+), an experimental family\) has no implementation flow yet: its boards and its (\S+) constraints only(?: \((.+?) implements it on the local server\))?$/,
    (m, part, fam, c, who) => `a ${part} (${fam}, uma família experimental) ainda não tem fluxo de implementação: só as suas placas e as suas restrições ${c}${who ? ` (o ${who} implementa-a no servidor local)` : ''}`],
  [/^the bench of '(.+)' has no FPGA or microcontroller to build$/, "a bancada de '$1' não tem nenhuma FPGA nem microcontrolador para construir"],
  [/^no device '(.*)' to build on the bench of '(.+)' \((.+)\)$/, "nenhum dispositivo '$1' para construir na bancada de '$2' ($3)"],
  [/^([A-Za-z]\w*): no program in its folder (\S+)\/$/, '$1: não tem nenhum programa na sua pasta $2/'],
  [/^a build of '(.+)' is already running \(job (\S+)\); wait for it or cancel it$/, "já está em curso uma construção de '$1' (tarefa $2); espere por ela ou cancele-a"],
  // a device's build: what it builds, by what, what it made
  // (a Zynq with no module of its own, #9657)
  [/^([A-Za-z]\w*): no module of its own on (\S+)(?: \((\S+)\))?, its constraints (\S+) from its EMIO lines, built in (\S+)\.$/,
    (m, id, b, v, c, dir) => `${id}: sem módulo próprio na ${b}${list(v)}, as suas restrições ${c} feitas das suas linhas EMIO, construído em ${dir}.`],
  [/^([A-Za-z]\w*): its PL's top (\S+) \((\S+)\), written by Silinx: the PS7(?:(?: and|,) its program's function (\w+ \(\S+?\)))?(?:(?: and|,) its GPIO's EMIO (.+?))?; the device has no module of its own\.$/,
    (m, id, top, f, fn, emio) => `${id}: o topo da sua PL ${top} (${f}), escrito pelo Silinx: o PS7${fn ? `, a função do seu programa ${fn}` : ''}${emio ? `, o EMIO do seu GPIO ${emioOn(emio)}` : ''}; o dispositivo não tem módulo próprio.`],
  [/^([A-Za-z]\w*): its module (\S+) on (\S+)(?: \((\S+)\))?, its constraints (\S+)( from its pins)?, built in (\S+)\.$/,
    (m, id, mod, b, v, c, pins, dir) => `${id}: o seu módulo ${mod} na ${b}${list(v)}, as suas restrições ${c}${pins ? ' feitas dos seus pinos' : ''}, construído em ${dir}.`],
  [/^([A-Za-z]\w*): its program (\S+) for (?:the )?(.+), by (Silinx's AVR|silinx-pic24's) assembler\.$/,
    (m, id, f, b, tool) => `${id}: o seu programa ${f} para ${b}, pelo assembler ${tool.startsWith('Silinx') ? 'AVR do Silinx' : 'do silinx-pic24'}.`],
  [/^([A-Za-z]\w*): its sketch (\S+) \((\d+) file\(s\) of (\S+)\/\) for (.+?), by (.+?)(?:, in (\S+))?\.$/,
    (m, id, f, n, dir, b, tool, out) => `${id}: o seu sketch ${f} (${n} ficheiro(s) de ${dir}/) para ${b}, por ${by(tool)}${out ? `, em ${out}` : ''}.`],
  [/^([A-Za-z]\w*): its program \((\d+) C file\(s\) of (\S+)\/\) for the (.+), by Silinx's PIC16 C compiler\.$/,
    '$1: o seu programa ($2 ficheiro(s) C de $3/) para o $4, pelo compilador de C do PIC16 do Silinx.'],
  [/^([A-Za-z]\w*): its program \((\d+) C file\(s\) of (\S+)\/\) for the (.+), by Silinx's mipsel-elf-gcc (\S+) \(GNU GCC in WebAssembly, (@silinx\/mips-gcc \S+)\)\.$/,   // (a PIC32's, #11103)
    '$1: o seu programa ($2 ficheiro(s) C de $3/) para o $4, pelo mipsel-elf-gcc $5 do Silinx (o GCC da GNU em WebAssembly, $6).'],
  [/^([A-Za-z]\w*): its program \((\d+) C and assembly file\(s\) of (\S+)\/\) for the (.+?), by (.+?)(?:, in (build\/\S+))?\.$/,
    (m, id, n, dir, b, tool, out) => `${id}: o seu programa (${n} ficheiro(s) C e assembly de ${dir}/) para o ${b}, por ${by(tool)}${out ? `, em ${out}` : ''}.`],
  [/^([A-Za-z]\w*): its firmware (\S+), (\d+) bytes? of the (flash|FRAM)\.$/, '$1: o seu firmware $2, $3 bytes da $4.'],
  [/^([A-Za-z]\w*): its firmware (\S+), (\d+) byte\(s\) of flash\.$/, '$1: o seu firmware $2, $3 byte(s) da flash.'],
  [/^([A-Za-z]\w*): its firmware (\S+), (\d+) byte\(s\) of flash, loaded into the SRAM\.$/, '$1: o seu firmware $2, $3 byte(s) da flash, carregado na SRAM.'],   // (an ESP32-C3's C, #9232)
  [/^([A-Za-z]\w*): its firmware (\S+), (\d+) program word\(s\)\.$/, '$1: o seu firmware $2, $3 palavra(s) de programa.'],
  [/^([A-Za-z]\w*): its firmware is now (\S+); (.+), made outside Silinx, is left as it is$/, '$1: o seu firmware é agora $2; $3, feito fora do Silinx, fica como está'],   // (#10453)
  [/^([A-Za-z]\w*): (\S+), made outside Silinx, is left as it is$/, '$1: $2, feito fora do Silinx, fica como está'],
  [/^([A-Za-z]\w*): its firmware set to (\S+) in (\S+)\.$/, '$1: o seu firmware definido como $2 em $3.'],
  // (a PIC24's assembler's errors and warnings, #10421: web/js/i18n-pic24-asm.js)
  [/^(.+?\.(?:s|asm)): the watchdog is on \(its configuration word erased\): it resets a program that does not clear it \((config __FWDT, FWDTEN_OFF) turns it off\)$/i,
    '$1: o watchdog está ligado (a sua palavra de configuração apagada): reinicia um programa que não o limpa ($2 desliga-o)'],
  [/^(.+?\.(?:s|asm):\d+: )([\s\S]+)$/i, (m, at, e) => at + diagText(e)],
  // (a refused Try it's, core/try-routine.js, after its name)
  [/^(.+) does not assemble: (\d+) error\(s\), the first: line (\d+): ([\s\S]+)$/,
    (m, f, n, line, e) => (diagText(e) === e ? m : `${f === 'the program' ? 'o programa' : f} não foi assemblado: ${n} erro(s), o primeiro: linha ${line}: ${diagText(e)}`)],   // (an AVR's, with no Portuguese yet: whole in English)
  [/^([A-Za-z]\w*): its (sketch|program) did not (compile|build|assemble) \((\d+) error\(s\), (\d+) warning\(s\)\)$/,
    (m, id, w, v, e, a) => `${id}: o seu ${w === 'sketch' ? 'sketch' : 'programa'} não ${{ compile: 'compilou', build: 'foi construído', assemble: 'foi assemblado' }[v]} (${e} erro(s), ${a} aviso(s))`],
  [/^([A-Za-z]\w*): (\1: .+)$/, (m, id, e) => `${id}: ${t(e)}`],   // (the reason names its device too)
  // (a device's own Build's, #9463: its process's name, a Python device's program, a micro:bit's .hex, the Library modules it
  // lists, its drawings' pins, a tool that failed)
  [/^Build \(([A-Za-z]\w*)\)$/, 'Construir ($1)'],
  [/^([A-Za-z]\w*): its (MicroPython|CircuitPython) program \((\d+) file\(s\) of (\S+)\/\) for the (.+), checked by MicroPython's compiler \(a Python program is not compiled: the board runs it as it is\)\.$/,
    '$1: o seu programa em $2 ($3 ficheiro(s) de $4/) para a $5, verificado pelo compilador do MicroPython (um programa em Python não é compilado: a placa corre-o tal como está).'],
  [/^([A-Za-z]\w*): MicroPython's compiler is not here: (\S+) was not checked$/, '$1: o compilador do MicroPython não está aqui: $2 não foi verificado'],
  [/^([A-Za-z]\w*): its program has (\d+) error\(s\)$/, '$1: o seu programa tem $2 erro(s)'],
  [/^([A-Za-z]\w*): (no \.py in its folder \S+\/ yet)$/, (m, id, why) => `${id}: ${t(why)}`],
  [/^([A-Za-z]\w*): a module it lists is not made \((\d+) error\(s\)\)$/, '$1: um módulo da sua lista não foi feito ($2 erro(s))'],
  [/^([A-Za-z]\w*): its Library modules, made for its pins: (.+)$/, '$1: os seus módulos da Biblioteca, feitos para os seus pinos: $2'],
  [/^([A-Za-z]\w*): its module (\S+) \(its Modules\) is no drawing of the Library \(lib\/\)$/, '$1: o seu módulo $2 (os seus Módulos) não é nenhum desenho da Biblioteca (lib/)'],
  [/^([A-Za-z]\w*): (\S+): a drawing's code for CircuitPython is not made yet: only MicroPython's is$/, '$1: $2: o código de um desenho em CircuitPython ainda não se faz: só em MicroPython'],
  [/^([A-Za-z]\w*): (\S+): a drawing's MicroPython for the (.+) is not made yet: only an ESP32's and a Pico's are$/, '$1: $2: o MicroPython de um desenho para a placa $3 ainda não se faz: só para um ESP32 e um Pico'],
  [/^([A-Za-z]\w*): (.+) (?:is|are) (\w+)'s (\S+) and (\w+)'s (\S+): give one of them its pins \(a GPIO interface of the device named as its port\)$/,
    (m, id, pins, a, p, b, q) => `${id}: ${pins} ${pins.includes(' ') ? 'são' : 'é'} ${p} de ${a} e ${q} de ${b}: dê a um deles os seus pinos (uma interface GPIO do dispositivo com o nome do seu porto)`],
  [/^([A-Za-z]\w*): its program leaves the JTAG port on \(FICD's JTAGEN, erased\) and (\S+) uses port A: RA0, RA1, RA4 and RA5 \(the LEDs D3, D4, D7, D8\) are the JTAG port's TMS, TCK, TDI and TDO, not the program's \((#pragma config JTAGEN = OFF); in assembly (config __FICD, JTAGEN_OFF)\)$/,
    '$1: o seu programa deixa o porto JTAG ligado (o JTAGEN de FICD, apagado) e $2 usa o porto A: RA0, RA1, RA4 e RA5 (os LEDs D3, D4, D7, D8) são TMS, TCK, TDI e TDO do porto JTAG, não do programa ($3; em assembly $4)'],
  [/^([A-Za-z]\w*): its \.hex for the micro:bit's USB drive, (\S+): (.+) and (.+) in its file system \((\d+) of (\d+) bytes\)\.$/,
    '$1: o seu .hex para a unidade USB do micro:bit, $2: $3 e $4 no seu sistema de ficheiros ($5 de $6 bytes).'],
  [/^([A-Za-z]\w*): its \.hex needs MicroPython's firmware: ([\s\S]+)$/, (m, id, e) => `${id}: o seu .hex precisa do firmware do MicroPython: ${t(e)}`],
  [/^([A-Za-z]\w*): two (\S+\.\w+)$/, '$1: dois $2'],
  [/^([A-Za-z]\w*): its module (\S+) is (\S+) in its file system, and its folder has one too: rename one$/, '$1: o seu módulo $2 é $3 no seu sistema de ficheiros, e a sua pasta também tem um: mude o nome a um'],
  [/^([A-Za-z]\w*): its program (\S+) is its main\.py, and (\S+) is one too: rename one$/, '$1: o seu programa $2 é o seu main.py, e $3 também é: mude o nome a um'],
  [/^([A-Za-z]\w*): its files take (\d+) bytes, more than the (\d+) of (.+) on the (.+)$/, '$1: os seus ficheiros ocupam $2 bytes, mais do que os $3 de $4 na $5'],
  [/^([A-Za-z]\w*): (\S+) has no instruction$/, '$1: $2 não tem nenhuma instrução'],
  [/^([A-Za-z]\w*): the build failed: ([\s\S]+)$/, (m, id, e) => `${id}: a construção falhou: ${tool(e)}`],
  [/^([A-Za-z]\w*): (arduino-cli|XC16) failed(?: \(exit code (-?\w+)\))?: ([\s\S]+)$/, (m, id, w, code, e) => `${id}: o ${w} falhou${code ? ` (código de saída ${code})` : ''}: ${tool(e)}`],
  [/^([A-Za-z]\w*): (arduino-cli|xc16-bin2hex) made no (\S+)$/, '$1: o $2 não fez $3'],
  [/^arm-none-eabi-gcc not found \(the Arm GNU Toolchain: on the PATH or in (config\.json's paths\['arm-none-eabi-gcc'\])\)$/, "arm-none-eabi-gcc não encontrado (o Arm GNU Toolchain: no PATH ou em paths['arm-none-eabi-gcc'] do config.json)"],
  // its memory report (core/mcu-memory.js memoryLines; the RAM's after its name, a capitals' label's own pattern in i18n.js)
  [/^Memory of ([A-Za-z]\w*) \((.+)\):$/, 'Memória de $1 ($2):'],
  [/^(?:(Flash|File system): )?(\d+) of (\d+) (bytes|program words) \((\d+)%\)(?:, (.+))?$/,
    (m, n, a, b, u, p, note) => `${n ? `${MEMORY[n]}: ` : ''}${a} de ${b} ${UNIT[u]} (${p}%)${note ? `, ${t(note)}` : ''}`],
  [/^(?:(Flash|File system): )?not known \((\d+) (bytes|program words)\)(?:: (.+))?$/, (m, n, b, u, note) => `${n ? `${MEMORY[n]}: ` : ''}desconhecida (${b} ${UNIT[u]})${note ? `: ${t(note)}` : ''}`],
  [/^([A-Za-z]\w*): its program takes (\d+) (bytes|program words) of (flash|RAM), more than the (\d+) the (.+) has \((.+)\)$/,
    (m, id, a, u, n, b, mcu, board) => `${id}: o seu programa ocupa ${a} ${UNIT[u]} da ${n}, mais do que o que o ${mcu} tem, ${b} (${board})`],
  [/^([A-Za-z]\w*): its static data take (\d+)% of the RAM \((\d+) of (\d+) bytes\): little is left for the stack and the local variables$/,
    '$1: os seus dados estáticos ocupam $2% da RAM ($3 de $4 bytes): sobra pouco para a pilha e as variáveis locais'],
  // (why a process failed, Silinx's own words, #9493: a flow's step, the devices not programmed)
  [/^the device\(s\) (.+) not programmed$/, 'o(s) dispositivo(s) $1 não programado(s)'],
  [/^Silinx toolchain failed(?: in step '(\S+)')?: see the messages above\.$/, (m, s) => `a Toolchain Silinx falhou${s ? ` no passo '${s}'` : ''}: veja as mensagens acima.`],
  [/^Silinx toolchain failed(?:: ([\s\S]+))?$/, (m, e) => `a Toolchain Silinx falhou${e ? `: ${t(e)}` : ''}`],   // (the browser edition's)
  [/^(ISE|Vivado|Quartus) flow failed(?: in step '(\S+)')? \(exit code (-?\w+)\)$/, (m, w, s, c) => `o fluxo do ${w} falhou${s ? ` no passo '${s}'` : ''} (código de saída ${c})`],
  // (Write PYNQ Overlay's refusals, #9247: core/pynq-overlay.js, core/zynq-ps-boot.js bootBitstream)
  [/^([A-Za-z]\w*): no PYNQ overlay: ([\s\S]+)$/, (m, id, why) => `${id}: sem overlay PYNQ: ${t(why)}`],
  [/^it has no PS register map \(its properties' PS register map, an AXI4-Lite one\): the overlay's Python reads and writes its registers$/,
    'não tem mapa de registos do PS (nas suas propriedades, Mapa de registos do PS, um em AXI4-Lite): o Python do overlay lê e escreve os seus registos'],
  [/^it has no bitstream yet: run Generate Programming File, then Write PYNQ Overlay$/, 'ainda não tem bitstream: corra Gerar Ficheiro de Programação e depois Escrever o Overlay PYNQ'],
  [/^its bitstream is out of date \((.+)\): run Generate Programming File, then Write PYNQ Overlay$/, (m, why) => `o seu bitstream está desatualizado (${t(why)}): corra Gerar Ficheiro de Programação e depois Escrever o Overlay PYNQ`],
  [/^its PS program did not compile \((\d+) error\(s\), (\d+) warning\(s\)\)$/, 'o seu programa do PS não compilou ($1 erro(s), $2 aviso(s))'],
  [/^its PS program was not started \(is the board connected and on, its boot jumper on JTAG\?\)$/, 'o seu programa do PS não arrancou (a placa está ligada ao computador e à corrente, com o jumper de arranque em JTAG?)'],
  [/^Process failed: ([\s\S]+)$/, (m, e) => `O processo falhou: ${e === 'see log' ? 'ver o registo' : t(e)}`],
  // an FPGA device's Implement (#9611: server/bench-implement.js, web/js/api-local-device.js): why it is refused
  [/^no FPGA '(.*)' on the bench of '(.+)' \((.+)\)$/, (m, id, p, ids) => `nenhuma FPGA '${id}' na bancada de '${p}' (${ids === 'none' ? 'nenhuma' : ids})`],
  [/^the bench of '(.+)' has no FPGA$/, "a bancada de '$1' não tem nenhuma FPGA"],
  [/^an implementation of '(.+)' is already running \(job (\S+)\); wait for it or cancel it$/, "já está em curso uma implementação de '$1' (tarefa $2); espere por ela ou cancele-a"],
  [/^an FPGA of a bench of several devices is implemented by the Silinx toolchain, for now$/, 'uma FPGA de uma bancada com vários dispositivos é implementada pela Toolchain Silinx, por agora'],
  [/^path escapes project$/, 'o caminho sai do projeto'],
  [/^cancelled by user$/, 'cancelado pelo utilizador'],
  // why one failed: its device named before, the reason one of those below or of the dictionary's
  [/^([A-Za-z]\w*): ((?:the )?Silinx toolchain [\s\S]+|the \S+ \(.+, an experimental family\) [\s\S]+|the (?:module|register map) [\s\S]+|the PS's EMIO lines? [\s\S]+|the board \S+ has no processing system[\s\S]*|\w+'s port \S+ has the name of [\s\S]+|an FPGA with [\s\S]+|no FPGA board '[\s\S]+|\w+'s \w+ is [\s\S]+|'.*' is not a device's id: [\s\S]+|\S+: not a register map[\s\S]*)$/,
    (m, id, e) => `${id}: ${t(e)}`],
  [/^'(.*)' is not a device's id: a letter, then letters, digits and _$/, "'$1' não é um nome de dispositivo: uma letra, depois letras, algarismos e _"],
  [/^(\S+): only an FPGA is implemented on a board$/, '$1: só uma FPGA é implementada numa placa'],
  [/^the module '(.+)' does not elaborate: ([\s\S]+)$/, (m, mod, e) => `o módulo '${mod}' não elabora: ${e === 'it has errors' ? 'tem erros' : diagText(t(e))}`],
  // (a Zynq's register map and its module's ports: core/regmap.js, core/zynq-pl-top.js)
  [/^(\S+): not a register map(?: \((?:its format is not '(.+)'|(no version))\))?(?:: ([\s\S]+))?$/,
    (m, p, f, v, e) => `${p}: não é um mapa de registos${f ? ` (o seu formato não é '${f}')` : v ? ' (sem versão)' : ''}${e ? `: ${e}` : ''}`],
  [/^the register map (.*) is not on AXI4-Lite: its bus is (.*)$/, 'o mapa de registos $1 não está em AXI4-Lite: o seu barramento é $2'],
  [/^the module (\S+) has no port (?!interrupt )(\S+) for the register map (\S+)'s interrupt((?:; [\s\S]+)?)$/, (m, mod, p, map, rest) => `o módulo ${mod} não tem nenhum porto ${p} para a interrupção do mapa de registos ${map}${more(rest)}`],   // (not a register named interrupt)
  [/^the module (\S+) has no port (\S+) for the register map (\S+)'s (\w+)('s strobe)?((?:; [\s\S]+)?)$/,
    (m, mod, p, map, r, st, rest) => `o módulo ${mod} não tem nenhum porto ${p} para ${regOf(map, r, st)}${more(rest)}`],
  [/^(\w+)'s (\w+) is not an output of 1 bit: the register map (\S+)'s interrupt((?:; [\s\S]+)?)$/, (m, mod, p, map, rest) => `${p} de ${mod} não é uma saída de 1 bit: a interrupção do mapa de registos ${map}${more(rest)}`],
  [/^(\w+)'s (\w+) is an (input|output): the register map (\S+)'s (\w+)('s strobe)? is (written by the PS, an input|read by the PS, an output) of the module((?:; [\s\S]+)?)$/,
    (m, mod, p, d, map, r, st, w, rest) => `${p} de ${mod} é uma ${d === 'input' ? 'entrada' : 'saída'}: ${regOf(map, r, st)} é ${w[0] === 'w' ? 'escrito pelo PS, uma entrada' : 'lido pelo PS, uma saída'} do módulo${more(rest)}`],
  [/^(\w+)'s (\w+) is (\d+) bit\(s\), the register map (\S+)'s (\w+)('s strobe)? (\d+)((?:; [\s\S]+)?)$/,
    (m, mod, p, w, map, r, st, n, rest) => `${p} de ${mod} tem ${w} bit(s), ${regOf(map, r, st)} ${n}${more(rest)}`],
  // (its PS's GPIO lines over EMIO, #9245: core/zynq-ps-map.js, core/zynq-pl-top.js; Check Bench's and an edit's too)
  [/^the PS's EMIO line (\S+) is not one of its GPIO's 0 to 63((?:; [\s\S]+)?)$/, (m, l, rest) => `a linha EMIO ${l} do PS não é uma das do seu GPIO, 0 a 63${more(rest)}`],
  [/^the PS's EMIO line (\d+) is on ([^;]+), no pin of the ([^\s;]+)(?: \(its (\w+): (\S+) to (\S+)\))?((?:; [\s\S]+)?)$/,
    (m, l, p, b, r, from, to, rest) => `a linha EMIO ${l} do PS está em ${p}, que não é um pino da ${b}${r ? ` (os seus ${r}: ${from} a ${to})` : ''}${more(rest)}`],
  [/^the PS's EMIO line (\d+) is on ([^;]+), a clock of the ([^\s;]+)((?:; [\s\S]+)?)$/, (m, l, p, b, rest) => `a linha EMIO ${l} do PS está em ${p}, um relógio da ${b}${more(rest)}`],
  [/^the PS's EMIO lines (\d+) and (\d+) are both on ([^\s;]+)((?:; [\s\S]+)?)$/, (m, a, b, p, rest) => `as linhas EMIO ${a} e ${b} do PS estão ambas em ${p}${more(rest)}`],
  [/^the PS's EMIO line (\d+) is on (\S+) \(pin (\S+)\), where its module's port (\S+) is((?:; [\s\S]+)?)$/,
    (m, l, p, loc, port, rest) => `a linha EMIO ${l} do PS está em ${p} (pino ${loc}), onde está o porto ${port} do seu módulo${more(rest)}`],
  [/^the board (\S+) has no processing system \(its PS's EMIO lines\)$/, 'a placa $1 não tem sistema de processamento (as linhas EMIO do seu PS)'],
  [/^(\w+)'s port (\S+) has the name of the PS's EMIO line (\d+) in the PL's top((?:; [\s\S]+)?)$/,
    (m, mod, p, l, rest) => `o porto ${p} de ${mod} tem o nome da linha EMIO ${l} do PS no topo da PL${more(rest)}`],
  [/^its PS's EMIO lines are \{ line: pin \}, as ([\s\S]+)$/, 'as linhas EMIO do seu PS são { linha: pino }, como $1'],
  // its lines
  [/^([A-Za-z]\w*): its PL's top (\S+) \((\S+)\), written by Silinx: the PS7(?:, its M_AXI_GP0 on the registers of (\S+?))?(?:, its program's function (\w+ \(\S+?\)))?(?:, its GPIO's EMIO (.+?))?, and (\S+)\.$/,
    (m, id, top, f, map, fn, emio, mod) => `${id}: o topo da sua PL ${top} (${f}), escrito pelo Silinx: o PS7${map ? `, o seu M_AXI_GP0 nos registos de ${map}` : ''}${fn ? `, a função do seu programa ${fn}` : ''}${emio ? `, o EMIO do seu GPIO ${emioOn(emio)}` : ''}, e ${mod}.`],
  [/^([A-Za-z]\w*): (\S+) \((\S+)\) made in (\S+), its language: (\S+?)(?: in place of (\S+))?$/,
    (m, id, mod, d, l, f, was) => `${id}: ${mod} (${d}) feito em ${l}, a sua linguagem: ${f}${was ? ` em vez de ${was}` : ''}`],
  [/^([A-Za-z]\w*): (\S+) not made in (\S+), (\S+) built as it is: ([\s\S]+)$/, (m, id, d, l, f, e) => `${id}: ${d} não foi feito em ${l}, ${f} construído tal como está: ${t(e)}`],
  [/^(build\/\S+) was not written into the workspace folder: ([\s\S]+)$/, '$1 não foi escrito na pasta da área de trabalho: $2'],
  [/^(\S+), of the build before, was not removed from the workspace folder: ([\s\S]+)$/, '$1, da compilação anterior, não foi removido da pasta da área de trabalho: $2'],
];
