// Portuguese of why a tool cannot be used (#9542): the reasons of the tools' statuses (server/toolchain.js, quartus.js,
// vivado.js, avr-compile.js, xc16-compile.js, zynq-ps-*.js, pic24-program.js, msp430-program.js, image-remote.js, the Silinx
// toolchain's of a device), and the errors and job lines that say one (what needs the tool, the reason after it, translated
// apart); Program's and Connected Boards' own lines (#10298: core/bench-program.js, bench-usb.js, server/bench-program.js). A tool's own message and a path stay as they are. test/tool-reasons.test.js reads the messages from the code: a new one with
// no Portuguese fails. Loaded after start-up, merged into the dictionary of i18n.js (lateDictionaries).
import { t } from './i18n.js';   // (read only inside the patterns' functions: no cycle at load time)

const NO_INSTALL = 'o Silinx não o instala';
// (where a tool runs, or what it is called in a sentence: with its article)
const THE = { 'arduino-cli': 'do arduino-cli', OpenOCD: 'do OpenOCD', XC16: 'do XC16', 'MPLAB IPE': 'do MPLAB IPE', 'arm-none-eabi-gcc': 'do arm-none-eabi-gcc',
  'mspdebug or MSP430Flasher': 'do mspdebug ou do MSP430Flasher' };
const WHERE = { 'the local server': 'no servidor local', 'the local server or the ISE machine': 'no servidor local ou na máquina do ISE' };
const WHO = { 'its firmware': 'o seu firmware precisa', 'its upload': 'o seu carregamento precisa', 'its programming': 'a sua programação precisa', 'its sign': 'o seu sinal precisa',
  Build: 'Construir precisa', 'Compile PS Program': 'Compilar o Programa do PS precisa', 'Run PS Program': 'Correr o Programa do PS precisa',
  "Try it a PIC24's or a dsPIC33's C": 'Experimentar o C de um PIC24 ou de um dsPIC33 precisa' };
// (what else to do, after the reason)
const OR = [[/^program it from the browser, over (WebUSB|Web Serial)$/, 'programe-a a partir do navegador, por $1'], [/^load its (\S+) with (UniFlash|MPLAB IPE)$/, 'carregue o seu $1 com o $2']];
const orElse = s => { const o = OR.find(([re]) => re.test(s)); return o ? s.replace(...o) : s; };
const list = o => Object.keys(o).join('|');
const NEEDS = new RegExp(`^(${list(WHO)}) needs (${list(THE)}) on (${list(WHERE)}): ([\\s\\S]+?)(?:; or ((?:program it from the browser,|load its) .+))?$`);
// (a reason's end, on macOS)
const mac = s => (s ? ` O ${s} não corre no macOS; use o modo docker ou ssh.` : '');
const FLOW = { ISE: 'O ISE', Vivado: 'O Vivado', Quartus: 'O Quartus' };
const PART_OF = s => s.replace(/^an? (.+) part of Mistral's e50f or sx120f$/, 'um dispositivo $1 do e50f ou do sx120f do Mistral').replace(/^an? (.+) part$/, 'um dispositivo $1');
const NAMED = s => s.replace(/^Silinx's (\S+(?: v?[\d.]+)?)/, 'o $1 do Silinx').replace("(Arduino's toolchain in WebAssembly,", '(o toolchain do Arduino em WebAssembly,')
  .replace("(Microchip's XC16 in WebAssembly,", '(o XC16 da Microchip em WebAssembly,');

// (a reason whose last full stop the line that carries it took: looked up with it too)
const stopped = r => { const pt = t(r), s = pt === r ? t(`${r}.`) : pt; return pt === r && s !== `${r}.` ? s.replace(/\.$/, '') : pt; };

// Program's and Connected Boards' lines (#10298)
const words = o => Object.keys(o).map(k => k.replace(/[()\\.]/g, '\\$&')).join('|');
// (connected boards, core/bench-usb.js deviceText, in any text)
const usb = s => s.replace(/, serial (\S+?)(?=[ ;)]|$)/g, ', número de série $1').replace(/, no serial number/g, ', sem número de série').replace(/([(,] ?)port (\S+?)(?=\))/g, '$1porta $2').replace(/(\w{4}:\w{4}) or (?=\w{4}:)/g, '$1 ou ');
// (what programs a device: core/device-classes.js PROGRAMMERS' `tool`, the browser's)
const TOOL = { "the board's JTAG programmer": 'pelo programador JTAG da placa', 'its raw REPL (arduino-cli monitor)': 'pelo seu REPL em bruto (arduino-cli monitor)', 'a copy to CIRCUITPY': 'por cópia para CIRCUITPY',
  'a copy to MICROBIT': 'por cópia para MICROBIT', 'mspdebug or MSP430Flasher (eZ-FET)': 'por mspdebug ou MSP430Flasher (eZ-FET)', 'Web Serial (its bootloader)': 'por Web Serial (o seu bootloader)', 'its .uf2': 'pelo seu .uf2',
  "the board's USB (WebUSB)": 'pela USB da placa (WebUSB)', 'its serial bootloader (Web Serial)': 'pelo seu bootloader série (Web Serial)', 'its raw REPL (Web Serial)': 'pelo seu REPL em bruto (Web Serial)' };
// (how a step programs it, core/bench-program.js stepLine)
const HOW = { 'over JTAG': 'por JTAG', 'into its SPI flash, over its USB': 'na sua flash SPI, por USB', 'by its DFU bootloader, over its USB': 'pelo seu bootloader DFU, por USB', 'by OpenOCD over its ST-Link': 'pelo OpenOCD através do seu ST-Link',
  'by mspdebug or MSP430Flasher over its eZ-FET': 'pelo mspdebug ou MSP430Flasher através do seu eZ-FET', 'by MPLAB IPE (ipecmd) over its PKOB4': 'pelo MPLAB IPE (ipecmd) através do seu PKOB4', 'by avrdude (arduino-cli upload)': 'pelo avrdude (arduino-cli upload)' };
// (`<image> by <tool> on <board>`, its parts missing or not)
const done = s => { const [, i, w, d] = /^(\S+)?(?: ?by (.+?))?(?: ?on (USB .+))?$/.exec(s) ?? []; return [i, w && (TOOL[w] ?? `por ${w}`), d && `em ${usb(d)}`].filter(Boolean).join(' ') || s; };
// (the end of a device with no board: one of its kind waiting in BOOTSEL mode)
const boot = s => (s ? s.replace(/^; in BOOTSEL mode: (.+): copy a \.uf2 to its drive, or plug it in again without BOOTSEL held to run what it has$/, (m, l) => `; em modo BOOTSEL: ${usb(l)}: copie um .uf2 para a sua unidade, ou volte a ligá-la sem premir BOOTSEL para correr o que ela tem`) : '');
const PROGRAM_LINES = [
  // (a device's program set as its top deleted in Silinx, #11753: core/file-delete.js)
  [/^(\w+): its program (\S.*) is deleted: no program is set as its top now\.$/, '$1: o seu programa $2 foi apagado: agora nenhum programa está definido como o seu topo.'],
  [/^bench\.circ\.json is not written, a program deleted is still set as its device's top: (.+)$/, 'bench.circ.json não foi escrito, um programa apagado continua definido como o topo do seu dispositivo: $1'],
  [/^([A-Za-z]\w*): (\S+) as main\.py on (USB .+), over its raw REPL$/, (m, id, i, d) => `${id}: ${i} como main.py em ${usb(d)}, pelo seu REPL em bruto`],
  [new RegExp(`^([A-Za-z]\\w*): (\\S+) on (USB .+), (${words(HOW)})$`), (m, id, i, d, h) => `${id}: ${i} em ${usb(d)}, ${HOW[h]}`],
  [/^([A-Za-z]\w*): (\S+) as code\.py onto the Pico's CIRCUITPY drive$/, '$1: $2 como code.py na unidade CIRCUITPY do Pico'],
  [/^([A-Za-z]\w*): (\S+) onto the micro:bit's MICROBIT drive$/, '$1: $2 na unidade MICROBIT do micro:bit'],
  [/^([A-Za-z]\w*): (\S+) made from (\S+), for you to copy to its RPI-RP2 drive$/, '$1: $2 feito de $3, para copiar para a sua unidade RPI-RP2'],
  [/^([A-Za-z]\w*): programming (\S+)\.$/, '$1: a programar $2.'], [/^([A-Za-z]\w*): programmed\.$/, '$1: programado.'],
  [/^([A-Za-z]\w*): programmed, (.+)$/, (m, id, h) => `${id}: programado, ${done(h)}`],
  [/^([A-Za-z]\w*): failed, (.+?): ([\s\S]+)$/, (m, id, h, r) => `${id}: falhou, ${done(h)}: ${t(r)}`],
  [/^([A-Za-z]\w*): (\S+) made, not written on its board: copy it to its RPI-RP2 drive$/, '$1: $2 feito, não escrito na sua placa: copie-o para a sua unidade RPI-RP2'],
  [/^Program: (\d+) device\(s\) programmed( \(.+?\))?, (\d+) failed( \(.+?\))?, (\d+) not programmed( \(.+?\))?(?:, (\d+) given as a \.uf2( \(.+?\)))?\.$/,
    (m, a, al = '', f, fl = '', r, rl = '', g, gl = '') => `Programar: ${a} dispositivo(s) programado(s)${al}, ${f} falhado(s)${fl}, ${r} não programado(s)${rl}${g ? `, ${g} dado(s) como .uf2${gl}` : ''}.`],
  [/^([A-Za-z]\w*): (out of date \(.+\): its last build is programmed|its board chosen by hand: USB .+)$/, (m, id, w) => `${id}: ${t(w)}`],
  [/^(its board chosen by hand: .+?); (out of date .+)$/, (m, a, b) => `${t(a)}; ${t(b)}`],
  [/^its board chosen by hand: (USB .+)$/, (m, d) => `a sua placa escolhida à mão: ${usb(d)}`],
  [/^out of date \((.+)\): its last build is programmed$/, (m, r) => `desatualizado (${t(r)}): é programada a sua última construção`],
  [/^Building (\w+)'s bitstream first \((.+)\)$/, (m, id, r) => `A construir primeiro o bitstream de ${id} (${t(r)})`],
  // (why it is not programmed)
  [/^it has nothing to program \((.+)\)$/, (m, r) => `não tem nada para programar (${t(r)})`],
  [/^not built yet \((.+)\): Build All first$/, (m, r) => `ainda não construído (${t(r)}): primeiro, Construir Tudo`],
  // (its program set as its top not there, #11753: a run's, a Build's; its reason alone, the plan's)
  [/^((?:\w+: )?)its program '(.+)' is not in its folder (\S+)\/(?: \(its firmware is (\S+)\))?: put it back, or set another program as its top$/,
    (m, id, p, dir, fw) => `${id}o seu programa '${p}' não está na sua pasta ${dir}/${fw ? ` (o seu firmware é ${fw})` : ''}: reponha-o, ou defina outro programa como o seu topo`],
  [/^it cannot be programmed: ([\s\S]+)$/, (m, r) => `não pode ser programado: ${t(r)}`],
  [/^no connected board with the serial number or port (.+)$/, 'nenhuma placa ligada com o número de série ou a porta $1'],
  [/^its board's serial number (\S+) is another connected board's too: its programmer cannot pick it \((.+)\)$/, (m, n, d) => `o número de série ${n} da sua placa é também o de outra placa ligada: o seu programador não a consegue escolher (${usb(d)})`],
  [/^its board \((.+)\) has no serial port: arduino-cli's board list does not see it$/, (m, d) => `a sua placa (${usb(d)}) não tem porta série: a lista de placas do arduino-cli não a vê`],
  [/^the browser edition reaches no eZ-FET: load its (\S+) with UniFlash, or program it from the local server$/, 'a edição para navegador não chega ao eZ-FET: carregue o seu $1 com o UniFlash, ou programe-a a partir do servidor local'],
  [/^the browser edition writes no drive: copy (\S+) as code\.py, with its folder's other \.py files, to the Pico's CIRCUITPY drive$/, 'a edição para navegador não escreve em nenhuma unidade: copie $1 como code.py, com os outros ficheiros .py da sua pasta, para a unidade CIRCUITPY do Pico'],
  [/^the browser edition writes no drive: copy (\S+) to the micro:bit's MICROBIT drive$/, 'a edição para navegador não escreve em nenhuma unidade: copie $1 para a unidade MICROBIT do micro:bit'],
  // (what the server's programmers say themselves)
  [/^([A-Za-z]\w*): (\S+) cannot pick a (?:board|LaunchPad) by its serial number: it programs the first (.+) it finds\.$/, (m, id, w, b) => `${id}: o ${w} não consegue escolher uma placa pelo seu número de série: programa a primeira${b === 'one' ? '' : ` ${b}`} que encontrar.`],
  [/^([A-Za-z]\w*): its PKOB4 gives no serial number: ipecmd programs the first one it finds\.$/, '$1: o seu PKOB4 não dá número de série: o ipecmd programa o primeiro que encontrar.'],
  [/^([A-Za-z]\w*): (.+) written on (.+): CircuitPython runs code\.py again\.$/, '$1: $2 escrito(s) em $3: o CircuitPython corre o code.py de novo.'],
  [/^([A-Za-z]\w*): (\S+) written on (.+): the micro:bit writes it into its flash and starts its program again\.$/, '$1: $2 escrito em $3: o micro:bit escreve-o na sua flash e recomeça o seu programa.'],
  [/^([A-Za-z]\w*): (\S+) not written: its program (\S+) is written as main\.py$/, '$1: $2 não escrito: o seu programa $3 é escrito como main.py'],
  [/^([A-Za-z]\w*): writing (.+) on (.+) over its raw REPL \((\d+) baud(, Web Serial)?\)\.$/, (m, id, f, p, b, w = '') => `${id}: a escrever ${f.replace(/ as main\.py/, ' como main.py')} em ${p} pelo seu REPL em bruto (${b} baud${w}).`],
  [/^([A-Za-z]\w*): (\S+) written \((\d+) bytes, read back the same\)\.$/, '$1: $2 escrito ($3 bytes, relidos iguais).'],
  [/^([A-Za-z]\w*): the board soft-reset: MicroPython runs its main\.py\.$/, '$1: a placa reiniciada (soft reset): o MicroPython corre o seu main.py.'],
  [/^([A-Za-z]\w*): ((?:no|\d+) (?:CIRCUITPY|MICROBIT) drives? mounted[\s\S]*|(?:OpenOCD|mspdebug|MSP430Flasher|ipecmd) did not program it [\s\S]*|arduino-cli upload failed [\s\S]*)$/, (m, id, r) => `${id}: ${t(r)}`],
  [/^(?:no (\w+) drive mounted|(\d+) (\w+) drives mounted \((.+)\): connect only the device's (Pico|micro:bit)): (copy .+)$/, (m, a, n, b, l, w, h) => `${a ? `nenhuma unidade ${a} montada` : `${n} unidades ${b} montadas (${l}): ligue só o ${w} do dispositivo`}: ${t(h)}`],
  [/^copy (\S+) as code\.py(?:, and (.+) at their places in its folder,)? to the Pico's CIRCUITPY drive \(the Pico running CircuitPython, connected by USB\)$/, (m, p, o) => `copie ${p} como code.py${o ? `, e ${o} para os seus lugares na sua pasta,` : ''} para a unidade CIRCUITPY do Pico (o Pico a correr CircuitPython, ligado por USB)`],
  [/^copy (\S+) to the micro:bit's MICROBIT drive \(the micro:bit connected by its USB cable\), or drag it there$/, 'copie $1 para a unidade MICROBIT do micro:bit (o micro:bit ligado pelo seu cabo USB), ou arraste-o para lá'],
  [/^(OpenOCD|mspdebug|MSP430Flasher|ipecmd) did not program it \(exit code (.+?)\)(: [\s\S]+)?$/, (m, w, c, e = '') => `o ${w} não o programou (código de saída ${c})${e}`],
  [/^arduino-cli upload failed \(exit code (.+?)\): ([\s\S]+)$/, (m, c, e) => `o arduino-cli upload falhou (código de saída ${c}): ${e === 'no message' ? 'sem mensagem' : e}`],
  // Connected Boards, and a device with no board (core/bench-usb.js matchBoards)
  [/^Connected USB devices \((\d+)\):$/, 'Dispositivos USB ligados ($1):'],
  [/^(?:([A-Za-z]\w*): )?(USB \w{4}:\w{4}, (?:serial \S+|no serial number)(?: \(.+\))?)$/, (m, id, d) => `${id ? `${id}: ` : ''}${usb(d)}`],
  [/^([A-Za-z]\w*(?:, \w+)*): ((?:no board connected for it|\d+ connected boards|one connected board|the same board is given|the same programmer is given|the board \S+ is|its board \(serial|no USB-serial adapter connected for it|\d+ connected USB-serial adapters|its adapter \(serial|Silinx knows no USB id|the bench's devices were renamed) [\s\S]+)$/, (m, id, r) => `${id}: ${t(r)}`],
  [/^no board connected for it \((.+?)\)(; in BOOTSEL mode: .+)?$/, (m, w, b) => `nenhuma placa ligada para ele (${usb(w)})${boot(b)}`],
  // (an Arduino Pro Mini, #10121: its adapter, never its board; core/bench-usb.js adapterNote)
  [/^no USB-serial adapter connected for it \((.+?)\); (the .+ has no USB: .+)$/, (m, w, a) => `nenhum adaptador USB-série ligado para ele (${usb(w)}); ${t(a)}`],
  [/^(\d+) connected USB-serial adapters could be its \((.+)\): give it its adapter's serial number$/, (m, n, l) => `${n} adaptadores USB-série ligados podem ser o seu (${usb(l)}): dê-lhe o número de série do seu adaptador`],
  [/^its adapter \(serial (\S+)\) is not connected; another USB-serial adapter is \((.+)\): use it if its board is on it$/, (m, s, d) => `o seu adaptador (número de série ${s}) não está ligado; está outro adaptador USB-série (${usb(d)}): use-o se a sua placa estiver nele`],
  [/^its adapter \(serial (\S+)\) is not connected; (\d+) other USB-serial adapters are \((.+)\): use the one its board is on$/, (m, s, n, l) => `o seu adaptador (número de série ${s}) não está ligado; estão ${n} outros adaptadores USB-série (${usb(l)}): use aquele em que está a sua placa`],
  [/^(?:([A-Za-z]\w*): )?a USB-serial adapter, (USB .+)$/, (m, id, d) => `${id ? `${id}: ` : ''}um adaptador USB-série, ${usb(d)}`],
  [/^(?:([A-Za-z]\w*): )?the (.+) has no USB: its programs go in through a USB-serial adapter on its serial header, the adapter's DTR joined to its DTR; an adapter does not say which board is on it: it is taken for the project's(\.?)$/, (m, id, b, dot) => `${id ? `${id}: ` : ''}o ${b} não tem USB: os seus programas entram por um adaptador USB-série no seu conector série, com o DTR do adaptador ligado ao seu DTR; um adaptador não diz que placa está nele: toma-se pela do projeto${dot}`],
  [/^(\d+) connected boards share the serial number (\S+) \((.+)\): identify the one to use \(by its port\)$/, (m, n, s, l) => `${n} placas ligadas têm o mesmo número de série ${s} (${usb(l)}): identifique a que quer usar (pela sua porta)`],
  [/^(\d+) connected boards could be it \((.+)\): give it its board's serial number$/, (m, n, l) => `${n} placas ligadas podem ser a sua (${usb(l)}): dê-lhe o número de série da sua placa`],
  [/^one connected board could be any of them \((.+)\): give each its board's serial number$/, (m, d) => `uma placa ligada pode ser a de qualquer deles (${usb(d)}): dê a cada um o número de série da sua placa`],
  [/^the same board is given to each \((.+)\): identify each one's board, or give each its own serial number$/, (m, d) => `a mesma placa está dada a cada um (${usb(d)}): identifique a placa de cada um, ou dê a cada um o seu número de série`],
  [/^the same programmer is given to each \((.+)\), which does not say whose board is on it: move it to each one's board and program each alone$/, (m, d) => `o mesmo programador está dado a cada um (${usb(d)}), e não diz de quem é a placa ligada a ele: mude-o para a placa de cada um e programe cada um sozinho`],
  [/^its programmer \((.+)\) is (\w+)'s in this run: move it to this device's board and program it alone$/, (m, d, w) => `o seu programador (${usb(d)}) é o de ${w} nesta execução: mude-o para a placa deste dispositivo e programe-o sozinho`],
  [/^no board left for it: (.+)$/, (m, l) => `nenhuma placa sobra para ele: ${usb(l).replace(/(^|; )(\w+) has USB /g, '$1$2 tem USB ')}`],
  [/^the board (\S+) is (\w+)'s already: a board is one device's \(forget it in \w+ first\)$/, (m, s, w) => `a placa ${s} já é a de ${w}: uma placa é de um só dispositivo (esqueça-a primeiro em ${w})`],
  [/^its board \((.+)\) is (\w+)'s already: a board holds one device's program$/, (m, d, w) => `a sua placa (${usb(d)}) já é a de ${w}: uma placa tem o programa de um só dispositivo`],
  [/^its board \(serial (\S+)\) is not connected; another (.+?) is \((.+)\): use it, or identify it$/, (m, s, b, d) => `a sua placa (número de série ${s}) não está ligada; está outra ${b} (${usb(d)}): use-a, ou identifique-a`],
  [/^its board \(serial (\S+)\) is not connected; (\d+) other boards of its kind are \((.+)\): identify the one to use$/, (m, s, n, l) => `a sua placa (número de série ${s}) não está ligada; estão ${n} outras do seu tipo (${usb(l)}): identifique a que quer usar`],
  [/^the bench's devices were renamed since its board was stored \(connected: (.+)\): identify it, or give its board's serial number again$/, (m, l) => `os dispositivos da bancada mudaram de nome desde que a sua placa foi guardada (ligadas: ${usb(l)}): identifique-a, ou dê de novo o número de série da sua placa`],
  [/^Silinx knows no USB id of its board (.+): give it its board's \(its usb vendor and product\)$/, 'o Silinx não conhece nenhum identificador USB da sua placa $1: dê-lhe o da sua placa (o fabricante e o produto do seu usb)'],
];

export const TOOLS_PT = {
  'nothing to build': 'nada para construir',
  'Program plan (the FPGA devices first, then the microcontrollers):': 'Plano de programação (primeiro as FPGAs, depois os microcontroladores):',
  'Program summary (each board in turn):': 'Resumo da programação (cada placa por sua vez):',
  'it has no program (a .py of its folder, its Program)': 'não tem programa (um .py da sua pasta, o seu Programa)',
  'No USB device connected.': 'Nenhum dispositivo USB ligado.', "The bench's devices:": 'Os dispositivos da bancada:',
  "the USB-Blaster II's firmware (Quartus's blaster_6810.hex) was not found with a local Quartus: openFPGALoader loads it only if it was built with its folder (BLASTERII_PATH), or once Quartus's driver has.":
    'o firmware do USB-Blaster II (o blaster_6810.hex do Quartus) não foi encontrado num Quartus local: o openFPGALoader só o carrega se foi compilado com a sua pasta (BLASTERII_PATH), ou depois de o driver do Quartus o ter carregado.',
  'Install git (https://git-scm.com) and start Silinx again.': 'Instale o git (https://git-scm.com) e inicie o Silinx de novo.',
  // a command of the system
  'bash not found (the flow script run.sh needs bash)': 'bash não encontrado (o script do fluxo, run.sh, precisa do bash)',
  'ssh not found': 'ssh não encontrado', 'tar not found (used to copy the build directory over ssh)': 'tar não encontrado (usado para copiar a pasta de build por ssh)',
  'docker not found on this computer': 'docker não encontrado neste computador',
  // how ISE, Vivado and Quartus run
  'no docker image configured (docker.image)': 'nenhuma imagem Docker configurada (docker.image)',
  'no Quartus docker image configured (quartus.image)': 'nenhuma imagem Docker do Quartus configurada (quartus.image)',
  'no Vivado docker image configured (vivado.image)': 'nenhuma imagem Docker do Vivado configurada (vivado.image)',
  'no ssh host configured (ssh.host)': 'nenhuma máquina ssh configurada (ssh.host)',
  'ISE tools found on PATH': 'ferramentas do ISE encontradas no PATH', 'Vivado found on PATH': 'Vivado encontrado no PATH',
  'The build directory, the Quartus project and run.sh are still generated so they can be run on a machine with Quartus Prime Lite. Configure it in Toolchain Settings (quartus in ~/.silinx/config.json).':
    'A pasta de build, o projeto do Quartus e o run.sh são gerados na mesma, para correrem numa máquina com o Quartus Prime Lite. Configure-o nas Definições da Toolchain (quartus em ~/.silinx/config.json).',
  'The build directory, run.tcl and run.sh are still generated so they can be run on a machine with Vivado 2025.2. Configure it in Toolchain Settings (the gear in the toolbar).':
    'A pasta de build, o run.tcl e o run.sh são gerados na mesma, para correrem numa máquina com o Vivado 2025.2. Configure-o nas Definições da Toolchain (a roda dentada da barra de ferramentas).',
  // the processors' tools
  'arduino-cli not found (install it and its Arduino AVR core: arduino-cli core install arduino:avr)': 'arduino-cli não encontrado (instale-o, com o seu core Arduino AVR: arduino-cli core install arduino:avr)',
  "OpenOCD not found (install it: on the PATH or in config.json's paths.openocd; Silinx does not install it)": `OpenOCD não encontrado (instale-o: no PATH ou em paths.openocd do config.json; ${NO_INSTALL})`,
  "MPLAB IPE's ipecmd not found (install MPLAB X IDE with MPLAB IPE: its ipecmd on the PATH, in MPLAB X's folder, or in config.json's paths.ipecmd; Silinx does not install it)":
    `ipecmd do MPLAB IPE não encontrado (instale o MPLAB X IDE com o MPLAB IPE: o seu ipecmd no PATH, na pasta do MPLAB X ou em paths.ipecmd do config.json; ${NO_INSTALL})`,
  "neither mspdebug nor MSP430Flasher found (install one: on the PATH or in config.json's paths.mspdebug or paths.msp430flasher; Silinx installs neither)":
    'nem o mspdebug nem o MSP430Flasher encontrados (instale um deles: no PATH ou em paths.mspdebug ou paths.msp430flasher do config.json; o Silinx não instala nenhum)',
  "no XC16 installed here (MPLAB XC16: its bin folder on the PATH or in config.json's paths.xc16)": 'nenhum XC16 instalado aqui (MPLAB XC16: a sua pasta bin no PATH ou em paths.xc16 do config.json)',
  "config.json's paths.xc16 is not a bin folder of XC16 (its xc16-gcc and xc16-bin2hex)": 'paths.xc16 do config.json não é uma pasta bin do XC16 (com o xc16-gcc e o xc16-bin2hex)',
  "not used (Silinx's XC16 builds)": 'não usado (constrói o XC16 do Silinx)',
  'no ISE machine (no ssh host in the toolchain settings)': 'nenhuma máquina do ISE (sem máquina ssh nas definições da toolchain)',
  "a real board's serial port needs arduino-cli on the local server (its monitor opens the port; install it from arduino.cc)":
    'a porta série de uma placa real precisa do arduino-cli no servidor local (é o seu monitor que abre a porta; instale-o de arduino.cc)',
  "its programming needs arduino-cli on the local server (its monitor opens the board's serial port; install it from arduino.cc); or program it from the browser, over Web Serial":
    'a sua programação precisa do arduino-cli no servidor local (é o seu monitor que abre a porta série da placa; instale-o de arduino.cc); ou programe-a a partir do navegador, por Web Serial',
  // the boards' programmers
  'The capture reads the board through adepttool, which is not installed: run scripts/install-adepttool.sh.': 'A captura lê a placa pelo adepttool, que não está instalado: corra scripts/install-adepttool.sh.',
  'PROM programming uses adepttool, which is not installed: run scripts/install-adepttool.sh': 'A programação da PROM usa o adepttool, que não está instalado: corra scripts/install-adepttool.sh',
  'iMPACT not found: install ISE 14.7 / LabTools locally (programming needs local USB access), or put impact on PATH.':
    'iMPACT não encontrado: instale o ISE 14.7 / LabTools neste computador (a programação precisa de acesso à USB local), ou ponha o impact no PATH.',
  "openFPGALoader's spiOverJtag bitstreams were not found: install openFPGALoader (make install), or set OPENFPGALOADER_SOJ_DIR to its spiOverJtag/ folder before starting Silinx.":
    'Os bitstreams spiOverJtag do openFPGALoader não foram encontrados: instale o openFPGALoader (make install), ou defina OPENFPGALOADER_SOJ_DIR como a sua pasta spiOverJtag/ antes de iniciar o Silinx.',
  // git, GitHub, the user's editor
  "your repositories are not listed: GitHub's command line (gh) is not installed": 'os seus repositórios não são listados: a linha de comandos do GitHub (gh) não está instalada',
  'Open in editor is turned off in the configuration (config.json: "editor": "off")': 'Abrir no editor está desligado na configuração (config.json: "editor": "off")',
  'the Silinx server runs on another computer: its editor would open there': 'o servidor do Silinx corre noutro computador: o editor abrir-se-ia lá',
  // how to set each up (Toolchain Settings, a job's "How to fix")
  'Install Xilinx ISE 14.7 (WebPACK) on a Linux/Windows machine and either put its bin directory on PATH or set "local.settings" to .../14.7/ISE_DS/settings64.sh via PUT /api/toolchain. On macOS use mode "docker" (an x86-64 image containing ISE 14.7 at /opt/Xilinx/14.7/ISE_DS) or mode "ssh" (a Linux host with ISE). You can also choose "generate scripts only" and run build/run.sh on any machine with ISE.':
    'Instale o Xilinx ISE 14.7 (WebPACK) numa máquina Linux/Windows e ponha a sua pasta bin no PATH ou defina "local.settings" como .../14.7/ISE_DS/settings64.sh por PUT /api/toolchain. No macOS use o modo "docker" (uma imagem x86-64 com o ISE 14.7 em /opt/Xilinx/14.7/ISE_DS) ou o modo "ssh" (uma máquina Linux com o ISE). Também pode gerar só os scripts e correr build/run.sh em qualquer máquina com o ISE.',
  'Set {"mode":"docker","docker":{"image":"<your-ise-image>","settings":"/opt/Xilinx/14.7/ISE_DS/settings64.sh"}} via PUT /api/toolchain. The image must already exist locally (Silinx never pulls/builds images). The build directory is mounted at /work and run.sh is executed there.':
    'Defina {"mode":"docker","docker":{"image":"<your-ise-image>","settings":"/opt/Xilinx/14.7/ISE_DS/settings64.sh"}} por PUT /api/toolchain. A imagem já tem de existir neste computador (o Silinx nunca descarrega nem constrói imagens). A pasta de build é montada em /work e o run.sh é executado lá.',
  'Set {"mode":"ssh","ssh":{"host":"build-box","user":"me","remoteDir":"silinx-build","settings":"/opt/Xilinx/14.7/ISE_DS/settings64.sh"}} via PUT /api/toolchain. Password-less (key) authentication is required; the build directory is streamed with tar over ssh into <remoteDir>/<project> and the results are copied back the same way. With "image" (a docker image with ISE 14.7 on the host, e.g. on an Intel Mac) the flow runs in that image instead of an ISE installed on the host.':
    'Defina {"mode":"ssh","ssh":{"host":"build-box","user":"me","remoteDir":"silinx-build","settings":"/opt/Xilinx/14.7/ISE_DS/settings64.sh"}} por PUT /api/toolchain. É necessária autenticação sem palavra-passe (por chave); a pasta de build é enviada com tar por ssh para <remoteDir>/<project> e os resultados são copiados de volta da mesma forma. Com "image" (uma imagem Docker com o ISE 14.7 na máquina, p. ex. num Mac Intel) o fluxo corre nessa imagem em vez de num ISE instalado na máquina.',
  'Install Intel Quartus Prime Lite Edition (free; its MAX 10, Cyclone IV and Cyclone V device support) on this Linux or Windows machine and put its quartus/bin on PATH, or set {"quartus":{"mode":"local","path":"/path/to/quartus/bin"}} in ~/.silinx/config.json or via PUT /api/toolchain.':
    'Instale o Intel Quartus Prime Lite Edition (gratuito; com o suporte dos dispositivos MAX 10, Cyclone IV e Cyclone V) nesta máquina Linux ou Windows e ponha a sua quartus/bin no PATH, ou defina {"quartus":{"mode":"local","path":"/path/to/quartus/bin"}} em ~/.silinx/config.json ou por PUT /api/toolchain.',
  'Set {"quartus":{"mode":"docker","image":"<your-quartus-image>"}}: an x86-64 image with Quartus Prime Lite and its device support, quartus_sh on PATH (or "path" its quartus/bin). Silinx never pulls or builds images; the build directory is mounted at /work.':
    'Defina {"quartus":{"mode":"docker","image":"<your-quartus-image>"}}: uma imagem x86-64 com o Quartus Prime Lite e o suporte dos seus dispositivos, o quartus_sh no PATH (ou "path" a sua quartus/bin). O Silinx nunca descarrega nem constrói imagens; a pasta de build é montada em /work.',
  'Set {"quartus":{"mode":"ssh","image":"<image on the host, or empty>"}} with the ssh host of Toolchain Settings (ssh.host, ssh.user, ssh.remoteDir): the build directory is streamed with tar over ssh, Quartus runs there, and the results come back.':
    'Defina {"quartus":{"mode":"ssh","image":"<imagem na máquina, ou vazio>"}} com a máquina ssh das Definições da Toolchain (ssh.host, ssh.user, ssh.remoteDir): a pasta de build é enviada com tar por ssh, o Quartus corre lá e os resultados voltam.',
  'Set {"vivado":{"mode":"docker","image":"<your-vivado-image>"}} in ~/.silinx/config.json or via PUT /api/toolchain: an x86-64 image with AMD Vivado ML Standard 2025.2 (free for the small 7-series parts) under /tools/Xilinx, such as scripts/vitis-hls-image/ makes. Silinx never pulls or builds images; the build directory is mounted at /work.':
    'Defina {"vivado":{"mode":"docker","image":"<your-vivado-image>"}} em ~/.silinx/config.json ou por PUT /api/toolchain: uma imagem x86-64 com o AMD Vivado ML Standard 2025.2 (gratuito para os dispositivos pequenos da série 7) em /tools/Xilinx, como a que scripts/vitis-hls-image/ faz. O Silinx nunca descarrega nem constrói imagens; a pasta de build é montada em /work.',
  'Set {"vivado":{"mode":"ssh","image":"<image on the host, or empty>"}} with the ssh host of Toolchain Settings (ssh.host, ssh.user, ssh.remoteDir): the build directory is streamed with tar over ssh, Vivado runs there (in that docker image, or installed on the host), and the results come back.':
    'Defina {"vivado":{"mode":"ssh","image":"<imagem na máquina, ou vazio>"}} com a máquina ssh das Definições da Toolchain (ssh.host, ssh.user, ssh.remoteDir): a pasta de build é enviada com tar por ssh, o Vivado corre lá (nessa imagem Docker, ou instalado na máquina) e os resultados voltam.',
  'Install AMD Vivado ML Standard 2025.2 on this Linux or Windows machine and put it on PATH, or set "vivado.settings" to its settings64.sh, with {"vivado":{"mode":"local"}}.':
    'Instale o AMD Vivado ML Standard 2025.2 nesta máquina Linux ou Windows e ponha-o no PATH, ou defina "vivado.settings" como o seu settings64.sh, com {"vivado":{"mode":"local"}}.',
};

export const TOOLS_PT_PATTERNS = [
  // what needs the tool: the reason after it
  [NEEDS, (m, who, tool, where, r, or) => `${WHO[who]} ${THE[tool]} ${WHERE[where]}: ${t(r)}${or ? `; ou ${orElse(or)}` : ''}`],
  [/^an STM32's Build needs arm-none-eabi-gcc on this computer \(the Arm GNU Toolchain\): ([\s\S]+)$/, (m, r) => `o Construir de um STM32 precisa do arm-none-eabi-gcc neste computador (o Arm GNU Toolchain): ${t(r)}`],
  [/^(Xilinx ISE|AMD Vivado|Intel Quartus Prime) not available \((\S+) mode\): ([\s\S]+?)(?:\. Configure it (?:in Toolchain Settings|via the Toolchain settings)(?: \((?:(\w+) in (\S+), )?(PUT \S+)\))?(?:, or run (.+) on a machine with .+?)?\.)?$/,
    (m, w, mode, r, key, file, put, run) => `${w} não disponível (modo ${mode}): ${stopped(r)}${/ Configure it /.test(m) ? `${/\.$/.test(r) ? '' : '.'} Configure-o nas Definições da Toolchain${put ? ` (${key ? `${key} em ${file}, ` : ''}${put})` : ''}${run ? `, ou corra ${run} numa máquina com o ${{ 'Xilinx ISE': 'ISE 14.7', 'AMD Vivado': 'Vivado', 'Intel Quartus Prime': 'Quartus' }[w]}` : ''}.` : ''}`],
  [/^(ISE|Vivado|Quartus) is not available in mode '(.+?)': ([\s\S]+)$/, (m, w, mode, r) => `${FLOW[w]} não está disponível no modo '${mode}': ${t(r)}`],
  [/^Toolchain settings saved \(([^:]+): (.+)\)\.$/, (m, mode, r) => `Definições da Toolchain guardadas (${mode}: ${t(r).replace(/\.$/, '')}).`],
  [/^How to fix: ([\s\S]+)$/, (m, h) => `Como resolver: ${t(h)}`],
  // (a device's: in a build of several, in Program's summary)
  [/^([A-Za-z]\w*): not programmed: (?!\d+ boards of its kind )([\s\S]+)$/, (m, id, r) => `${id}: não programado: ${r === 'skipped' ? 'saltado' : t(r)}`],
  ...PROGRAM_LINES,
  [/^([A-Za-z]\w*): ((?:its (?:firmware|upload|programming|sign) needs|an STM32's Build needs|\S+ not found on PATH|iMPACT not found|adepttool is not installed|PROM programming uses|\S+ is not in this installation) [\s\S]+)$/,
    (m, id, r) => `${id}: ${t(r)}`],
  // two places, neither with the tool (this computer; the ISE machine or its Docker)
  [/^((?:no XC16|XC16|config\.json's|not used|arm-none-eabi-gcc|\S+ did not run)[\s\S]*?); ((?:not used|no ISE machine|ssh not found|config\.json's|docker not|the image|this computer's)[\s\S]*)$/, (m, a, b) => `${t(a)}; ${t(b)}`],
  [/^(XC16|arm-none-eabi-gcc) in (the image \S+ (?:in this computer's Docker|on the ISE machine, over ssh)) \(([\s\S]+)\)$/, (m, w, a, b) => `${w} n${t(a)} (${t(b)})`],
  [/^([\s\S]+) \(the ISE machine's image not used\)$/, (m, r) => `${t(r)} (a imagem da máquina do ISE não é usada)`],
  [/^not used \(config\.json's (\S+) is (\S+)\)$/, 'não usado ($1 do config.json é $2)'],
  [/^config\.json's (\S+) is not an image's name$/, '$1 do config.json não é o nome de uma imagem'],
  [/^config\.json's paths\.ipecmd \((.+)\) is not MPLAB IPE's ipecmd$/, 'paths.ipecmd do config.json ($1) não é o ipecmd do MPLAB IPE'],
  [/^the image (\S+) in this computer's Docker$/, 'a imagem $1 no Docker deste computador'],
  [/^the image (\S+) is not in this computer's Docker$/, 'a imagem $1 não está no Docker deste computador'],
  [/^the image (\S+) on the ISE machine, over ssh$/, 'a imagem $1 na máquina do ISE, por ssh'],
  [/^this computer's Docker did not answer \(docker image inspect: ([\s\S]*)\)$/, (m, e) => `o Docker deste computador não respondeu (docker image inspect: ${t(e)})`],
  [/^exit code (-?\w+)$/, 'código de saída $1'],
  // a tool found, or found without what it needs
  [/^(arduino-cli(?: \S+)?) found, without its Arduino AVR core \((.+)\)$/, '$1 encontrado, sem o seu core Arduino AVR ($2)'],
  [/^(arduino-cli(?: \S+)?) with the Arduino AVR core (\S+)$/, '$1 com o core Arduino AVR $2'],
  [/^(Silinx's .+), kept on this computer$/, (m, n) => `${NAMED(n)}, guardado neste computador`],
  [/^(Silinx's .+), downloaded from npm's registry on its first use$/, (m, n) => `${NAMED(n)}, descarregado do registo do npm na primeira utilização`],
  [/^(Silinx's XC16 .+?)(, downloaded by its first build)?$/, (m, n, d) => `${NAMED(n)}${d ? ', descarregado pela sua primeira construção' : ''}`],
  [/^(XC16(?: \S+)?) installed here, without the (\S+)'s or the (\S+)'s linker script \(its (\S+) or (\S+) support\)$/, '$1 instalado aqui, sem o script de ligação do $2 nem o do $3 (o seu suporte do $4 ou do $5)'],
  [/^((?:XC16|arm-none-eabi-gcc)(?: \S+)?) installed here$/, '$1 instalado aqui'],
  [/^(.+) did not run \((.+): exit code (-?\w+)\)$/, '$1 não correu ($2: código de saída $3)'],
  [/^(OpenOCD(?: \S+)?|ipecmd|mspdebug|MSP430Flasher) found(?: \((?:config\.json's (paths\.\S+)|(MPLAB X \S+))\))?$/, (m, w, p, x) => `${w} encontrado${p ? ` (${p} do config.json)` : x ? ` (${x})` : ''}`],
  // the user's QEMU, a bench device's engine (#5501)
  [/^(\S+): config\.json's path \((paths\["\S+"\])\) is no program's absolute path$/, '$1: o caminho do config.json ($2) não é o caminho absoluto de um programa'],
  [/^(\S+) not found \(install QEMU from (qemu\.org\/download)\)$/, '$1 não encontrado (instale o QEMU de $2)'],
  [/^(\S+) not found \(install Espressif's QEMU: (idf_tools\.py install \S+)\)$/, '$1 não encontrado (instale o QEMU da Espressif: $2)'],
  [/^(\S+) found \((.+)\), but it does not say its version \((.+)\)$/, (m, p, bin, why) => `${p} encontrado (${bin}), mas não diz a sua versão (${t(why)})`],
  [/^(\S+ \S+) found \((.+)\) is not Espressif's: it has no ESP32 \(install Espressif's QEMU: (idf_tools\.py install \S+)\)$/, '$1 encontrado ($2) não é o da Espressif: não tem o ESP32 (instale o QEMU da Espressif: $3)'],
  [/^(\S+ \S+), Espressif's$/, '$1, da Espressif'], [/^(\S+ \w[\w.]*) installed here$/, '$1 instalado aqui'],
  // ISE, Vivado and Quartus: where they were looked for, how they run
  [/^'(.+)' command not found$/, "comando '$1' não encontrado"], [/^command not found: (.+)$/, 'comando não encontrado: $1'],
  [/^Xilinx ISE 14\.7 not found \(looked for (\S+) on PATH and settings64\.sh under (.+)\)\.( Xilinx ISE does not run natively on macOS; use the docker or ssh mode\.)?$/,
    (m, w, dirs, x) => `Xilinx ISE 14.7 não encontrado (procurou-se ${w} no PATH e settings64.sh em ${dirs}).${mac(x && 'Xilinx ISE')}`],
  [/^(Intel Quartus Prime|AMD Vivado) not found \(looked for (\w+) on PATH and (?:(settings64\.sh) )?under (.+)\)\.(?: (Quartus|Vivado) does not run on macOS; use the docker or ssh mode\.)?$/,
    (m, n, w, s, dirs, x) => `${n} não encontrado (procurou-se ${w} no PATH e ${s ? `${s} ` : ''}em ${dirs}).${mac(x)}`],
  [/^(ISE|Vivado) found via (.+)$/, '$1 encontrado por $2'], [/^Quartus found in (.+)$/, 'Quartus encontrado em $1'],
  [/^docker image '(.+)' not present locally \(docker image inspect failed\)\. (Build it|Build or pull it) yourself; Silinx never pulls images\.$/,
    (m, i, b) => `a imagem Docker '${i}' não está neste computador (docker image inspect falhou). ${b === 'Build it' ? 'Construa-a' : 'Construa-a ou descarregue-a'}; o Silinx nunca descarrega imagens.`],
  [/^docker image (\S+)$/, 'imagem Docker $1'],
  [/^(remote host \S+|the ssh host)(?: \(docker image (\S+)\))?$/, (m, w, i) => `${w === 'the ssh host' ? 'a máquina ssh' : `máquina remota ${w.slice(12)}`}${i ? ` (imagem Docker ${i})` : ''}`],
  [/^unknown (?:(Quartus|Vivado) )?mode '(.*)'$/, (m, w, x) => `modo ${w ? `do ${w} ` : ''}desconhecido '${x}'`],
  // (run.sh's own, on the machine it runs on)
  [/^(Xilinx ISE tools|AMD Vivado|Intel Quartus Prime) \((\w+)\) not found\. Put (.+?) on PATH or set (\w+) to (?:(?:its )?(settings64\.sh)|it)\.$/,
    (m, w, x, what, v, s) => `${w === 'Xilinx ISE tools' ? 'Ferramentas do Xilinx ISE' : w} (${x}) não encontrad${w === 'Xilinx ISE tools' ? 'as' : 'o'}. Ponha ${what === 'its quartus/bin' ? 'a sua quartus/bin' : `o ${what}`} no PATH ou defina ${v} como ${s ? `o ${s}` : 'essa pasta'}.`],
  // the boards' programmers, the serial port
  [/^(\S+) not found on PATH(?: \(configured path (.+) is not executable\))?\. Install it or set its path in the toolchain settings\.$/,
    (m, w, p) => `${w} não encontrado no PATH${p ? ` (o caminho configurado ${p} não é executável)` : ''}. Instale-o ou defina o seu caminho nas definições da toolchain.`],
  [/^adepttool is not installed \(expected (.+) and (.+)\)\. Run (\S+)\.$/, 'O adepttool não está instalado (esperavam-se $1 e $2). Corra $3.'],
  [/^the board (.+) has no serial port found \(the ports are arduino-cli's board list's: is arduino-cli installed\?\)$/, 'não se encontrou nenhuma porta série da placa $1 (as portas são as que o arduino-cli lista: o arduino-cli está instalado?)'],
  // git, the user's editor
  [/^(\S+) is not installed \(or not on the PATH\)$/, 'o $1 não está instalado (ou não está no PATH)'],
  [/^(.+) was not found on this computer \(its '(.+)' command\): install it, or put its command on PATH$/, "o $1 não foi encontrado neste computador (o seu comando '$2'): instale-o, ou ponha o seu comando no PATH"],
  [/^(\S+) is not a program this server can run$/, '$1 não é um programa que este servidor possa correr'],
  // a package of the Silinx toolchain
  [/^(\S+) is not (?:installed|in this installation): npm install (\S+)$/, 'o $1 não está nesta instalação: npm install $2'],
  [/^(\S+) is not in this edition: use the local server$/, 'o $1 não está nesta edição: use o servidor local'],
  [/^(.+?) is not in this installation( \(the release zip leaves it out, #2329\))? and could not be downloaded from (\S+) \(([\s\S]+)\): connect to the Internet once(, or choose the Silinx engine \(Process Properties ▸ Place & Route Engine\))?$/,
    (m, w, zip, url, e, or) => `${w.replace(/^nextpnr's chip database of (\S+)$/, 'a base de dados do dispositivo $1 do nextpnr')} não está nesta instalação${zip ? ' (o zip da versão não a traz, #2329)' : ''} e não foi possível descarregar de ${url} (${e}): ligue-se à Internet uma vez${or ? ', ou escolha o motor Silinx (Propriedades do Processo ▸ Motor de Place & Route)' : ''}`],
  // the Silinx toolchain, for a device
  [/^the Silinx toolchain cannot implement this design: ([\s\S]+?)\.?$/, (m, r) => `a Toolchain Silinx não pode implementar este projeto: ${t(r).replace(/\.$/, '')}.`],
  [/^Silinx toolchain not available for (.+?): ([\s\S]+)$/, (m, p, r) => `Toolchain Silinx não disponível para ${p === 'this device' ? 'este dispositivo' : p}: ${t(r)}`],
  [/^([\s\S]+) \(in the browser\)$/, (m, r) => `${t(r)} (no navegador)`],
  [/^(\S+): device description and bit database$/, '$1: descrição do dispositivo e base de dados de bits'],
  [/^(\S+): ((?:nextpnr|yosys)\S*)(?: and (\S+))?( \(downloaded by the first run, #2444\))?$/, (m, p, a, b, d) => `${p}: ${a}${b ? ` e ${b}` : ''}${d ? ' (descarregado pela primeira execução, #2444)' : ''}`],
  [/^(\S+): nextpnr-himbaechel \(xilinx\) and Project X-Ray's bit database \((in the browser; )?the 7-series, an experimental family(, #\d+)?\)$/,
    (m, p, b, n) => `${p}: nextpnr-himbaechel (xilinx) e a base de dados de bits do Project X-Ray (${b ? 'no navegador; ' : ''}a série 7, uma família experimental${n ?? ''})`],
  [/^no 7-series bit database for the (\S+) yet \(only (.+)\): use AMD Vivado(?: for this device|(, in the full application))$/,
    (m, p, l, full) => `ainda não há base de dados de bits da série 7 para o ${p} (só ${l === 'none' ? 'nenhuma' : l}): use o AMD Vivado${full ? ', na aplicação completa' : ' para este dispositivo'}`],
  [/^no device description of the (\S+) in the (\S+) package yet \(only (.+)\)$/, 'ainda não há descrição do dispositivo $1 no encapsulamento $2 (só $3)'],
  [/^the Silinx toolchain supports the Spartan-3E and the Nexys3's, Atlys's, Mimas V2's and EDGE Spartan 6's Spartan-6 \((.+)\), and the Artix-7, only$/,
    'a toolchain Silinx suporta só a Spartan-3E, a Spartan-6 da Nexys3, da Atlys, da Mimas V2 e da EDGE Spartan 6 ($1) e a Artix-7'],
  [/^the Silinx toolchain has no back end for the (.+): (AMD Vivado|Intel Quartus Prime) implements it \(Synthesis Tool: (\w+), on the local server\)$/,
    'a toolchain Silinx não tem back end para o $1: implementa-o o $2 (Ferramenta de Síntese: $3, no servidor local)'],
  [/^the Silinx toolchain for the Spartan-6 is for the (.+) only: not the (\S+)$/, 'a toolchain Silinx da Spartan-6 é só para: $1; não para o $2'],
  [/^the Silinx toolchain for the Spartan-6 has the (\S+) in the (.+) packages? only: not the (\S+)$/, (m, d, p, x) => `a toolchain Silinx da Spartan-6 só tem o ${d} em ${p.replace(/ and /g, ' e ')}: não em ${x}`],
  [/^(\S+): the Spartan-6: (.+)$/, (m, p, l) => `${p}: a Spartan-6: ${l.split(', ').map(x => t(x)).join(', ')}`],
  [/^(\S+): not (an? .+? part(?: of Mistral's e50f or sx120f)?) of (\S+)$/, (m, d, p, w) => `${d}: não é ${PART_OF(p)} do ${w}`],
  [/^(\S+): not an? (.+?) (part|device|part and package|part, package and speed) of (\S+)( here)? \((.+)\)$/,
    (m, d, f, k, w, here, l) => `${d}: não é um ${{ part: 'dispositivo', device: 'dispositivo', 'part and package': 'dispositivo e encapsulamento', 'part, package and speed': 'dispositivo, encapsulamento e velocidade' }[k]} ${f} do ${w}${here ? ' aqui' : ''} (${l})`],
];
