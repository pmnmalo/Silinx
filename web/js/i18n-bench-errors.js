// Portuguese of a System's own error texts (#6274, second part): its document read (core/bench-doc.js), edited
// (core/bench-edit.js: the System editor's and edit_system's refusals), its run made ready (core/bench-run.js,
// bench-models.js, bench-host.js, web/js/bench-open.js) and its stimulus file (core/bench-stimulus-file.js). They
// are the tail of a console line ("cannot open src/top.sys.json: …", "ERROR: Simulate Bench: …", "top: …"), each
// translated by its own pattern here. Merged into the dictionary of i18n.js.
import { t, diagText } from './i18n.js';   // (read only inside the patterns' functions: no cycle at load time)
import { reasons, theBoards } from './i18n-bench.js';
import { moveIntoPt } from './i18n-wizards.js';

// a data sheet's condition on a pin that takes 5 V (core/board-description.js TOLERANCE)
const when5V = (when) => when.replace('as a digital input', 'como entrada digital').replace('while its board is powered', 'com a sua placa alimentada').replace('not in analog mode', 'fora do modo analógico').replace('with its internal pull-up and pull-down off', 'com o pull-up e o pull-down internos desligados');

// what a mismatch of levels does (core/bench-ports.js notHigh; an overvoltage)
const levelPT = (why) => { const m = /\((at least|at most) ([\d.]+) V, it needs ([\d.]+) V\)/.exec(why); return m ? `a entrada pode não o ler como 1 (no ${m[1] === 'at least' ? 'mínimo' : 'máximo'} ${m[2]} V, precisa de ${m[3]} V); use um conversor de nível` : 'a placa real pode ficar danificada; use um conversor de nível ou um divisor'; };

// what holds a net at its level: a node's pin, a supply's rail, an IC (core/bench-circuit.js highPins)
const hotPT = (node, rail) => (node ? `de ${node}, ` : rail ? 'uma alimentação, ' : 'alimentado a ');

// a node's kind, an interface's kind (core/bench-layout.js KIND_TEXT, core/bench-edit.js kindText)
const KIND = { 'an FPGA': 'uma FPGA', 'a design': 'um projeto', 'a microcontroller': 'um microcontrolador', 'a terminal': 'um terminal',
  'a circuit': 'um circuito' };
const kind = k => KIND[k] ?? k;
// where a PS's program is (core/zynq-ps-memory.js)
const PS_MEM = { 'the DDR': 'a DDR', 'the on-chip memory': 'a memória interna do chip' };
const IFACE = { 'a UART': 'uma UART', GPIO: 'GPIO', 'an SPI bus': 'um barramento SPI', 'an I²C bus': 'um barramento I²C', 'an MQTT interface': 'uma interface MQTT' };
const iface = k => IFACE[k] ?? k;
const NODE_KIND = { fpga: 'FPGA', mcu: 'microcontrolador', microcontroller: 'microcontrolador', 'serial terminal': 'terminal série', circuit: 'circuito', broker: 'broker MQTT', 'mqtt broker': 'broker MQTT', design: 'projeto' };
// (a kind as a message names it: 'Microcontroller', mcu)
const kindName = k => NODE_KIND[k.toLowerCase()] ?? k;

export const SYSTEM_ERRORS_PT = {
  // (a cable's Properties, #5498)
  'Level shifter': 'Conversor de nível',
  'On the real bench the cable goes through a level shifter: Check Bench compares no levels on it': 'Na bancada real o cabo passa por um conversor de nível: Verificar a Bancada não compara níveis nele',
  'not a System document (no version)': 'não é um documento System (sem versão)',
  'the project does not compile: Check Syntax says why': 'o projeto não compila: Verificar Sintaxe diz porquê',
};

export const SYSTEM_ERRORS_PT_PATTERNS = [
  // its document read (core/bench-doc.js) and its stimulus file (core/bench-stimulus-file.js)
  [/^not a System document: ([\s\S]*)$/, 'não é um documento System: $1'],
  [/^not a System document \(its format is not '(.+)'\)$/, "não é um documento System (o seu formato não é '$1')"],
  [/^a (System document|stimulus file) of version (\d+): this Silinx reads version (\d+)$/,
    (m, w, v, r) => `${w === 'System document' ? 'um documento System' : 'um ficheiro de estímulos'} da versão ${v}: este Silinx lê a versão ${r}`],
  [/^device ([A-Za-z]\w*): ([\s\S]+)$/, (m, id, e) => `dispositivo ${id}: ${t(e)}`],
  // (a System document migrated onto its bench, #6433: core/bench-doc.js benchFromSystem)
  [/^(\S+): a circuit of no board, not on the bench \((.+)\)$/, '$1: um circuito sem placa, fora da bancada ($2)'],
  [/^(\S+): its board (\S+) has no part to place on the bench$/, '$1: a sua placa $2 não tem peça para pôr na bancada'],
  [/^(an FPGA|a design|a microcontroller|a terminal|a circuit|a \S+ device) has no base language$/, (m, k) => `${kind(k)} não tem linguagem de base`],
  [/^'(.+)' is not (an FPGA|a design|a microcontroller|a terminal|a circuit|a \S+ device)'s base language: (.+)$/,
    (m, l, k, ls) => `'${l}' não é a linguagem de base de ${kind(k)}: ${ls}`],
  [/^not JSON: ([\s\S]*)$/, 'não é JSON: $1'],
  [/^not a stimulus file \(its format is not '(.+)'\)$/, "não é um ficheiro de estímulos (o seu formato não é '$1')"],
  [/^(controls|type): a list$/, '$1: uma lista'],
  // (a firmware file damaged, #9288: core/avr-firmware.js, core/microbit-hex.js, silinx-cortexm's image.js and uf2.js)
  [/^([A-Za-z]\w*): its firmware (\S+): ((?:no end-of-file record|line \d+: ).*)$/, (m, id, f, e) => `${id}: o seu firmware ${f}: ${t(e)}`],
  [/^(\S.*\.(?:hex|elf|uf2)): ((?:no end-of-file record|a UF2 file with|line \d+: (?:not an Intel HEX|a record)).*)$/i, (m, f, e) => `${f}: ${t(e)}`],
  [/^no end-of-file record: the file is cut short$/, 'sem registo de fim de ficheiro: o ficheiro está cortado'],
  [/^line (\d+): not an Intel HEX record$/, 'linha $1: não é um registo Intel HEX'],
  [/^line (\d+): a record (shorter|longer) than its count$/, (m, n, w) => `linha ${n}: um registo mais ${w === 'shorter' ? 'curto' : 'longo'} do que o seu comprimento`],
  [/^a UF2 file with (\d+) of its (\d+) blocks missing \(the first, block (\d+)\): the file is cut short or damaged$/, 'um ficheiro UF2 com $1 dos seus $2 blocos em falta (o primeiro, o bloco $3): o ficheiro está cortado ou danificado'],
  // (several boards and a programmer that cannot pick one, #9287: core/bench-program.js firstFoundRefusal)
  [/^(?:(\w+): not programmed: )?(\d+) boards of its kind are connected \((.+)\) and (\S+) cannot pick one by its serial number: connect only this device's board$/,
    (m, id, n, l, tool) => `${id ? `${id}: não programado: ` : ''}${n} placas do seu tipo estão ligadas (${l}) e o ${tool} não consegue escolher uma pelo seu número de série: ligue só a placa deste dispositivo`],
  // its run made ready (core/bench-run.js, bench-models.js, bench-host.js, web/js/bench-open.js)
  [/^([A-Za-z]\w*): its (circuit|firmware|file|PS's program|PS–PL register map|PL function's source) (\S+) cannot be read: ([\s\S]*)$/,
    (m, id, w, p, e) => `${id}: ${{ circuit: 'o seu circuito', firmware: 'o seu firmware', file: 'o seu ficheiro', "PS's program": 'o programa do seu PS', 'PS–PL register map': 'o seu mapa de registos PS–PL', "PL function's source": 'a fonte da sua função na PL' }[w]} ${p} não pode ser lido: ${t(e)}`],
  // (a Zynq's compiled PS program, #4690: core/zynq-ps-compile.js psBuilt; core/zynq-ps.js psEngineError)
  [/^([A-Za-z]\w*): its PS's compiled program (is not there yet|has no record of its sources|is out of date \((\S+) (changed|is new|was removed)\)): Compile PS Program, then run it again$/,
    (m, id, why, f, how) => `${id}: o programa compilado do seu PS ${f ? `está desatualizado (${f} ${{ changed: 'mudou', 'is new': 'é novo', 'was removed': 'foi retirado' }[how]})`
      : why === 'is not there yet' ? 'ainda não existe' : 'não tem registo das suas fontes'}: Compilar o Programa do PS e correr outra vez`],
  [/^([A-Za-z]\w*): its breakpoints \((\S+:\d+)\) are not used: its firmware (\S+) is not its Build's of the sources as they are, so their lines are not known$/,
    '$1: os seus pontos de paragem ($2) não são usados: o seu firmware $3 não é o da sua Construção (Build) destas fontes, por isso as linhas não são conhecidas'],   // (a PIC32's, #12187)
  [/^([A-Za-z]\w*): the breakpoints of its PS's program \((\S+:\d+)\) are not used: its C is interpreted\. Set PS program simulated as to Compiled ARM code in its Properties$/,
    (m, id, at) => `${id}: os pontos de paragem do programa do seu PS (${at}) não são usados: o seu C é interpretado. Escolha Código ARM compilado em Programa do PS simulado como, nas suas Propriedades`],
  [/^([A-Za-z]\w*): its PS's engine is 'arm' \(its compiled program's instructions\), or '' \(its C, interpreted\), not '([^']*)'$/,
    "$1: o motor do seu PS é 'arm' (as instruções do seu programa compilado) ou '' (o seu C, interpretado), não '$2'"],
  // (its program's memory, #4692: core/zynq-ps.js psMemError; core/zynq-ps-compile.js psBuilt)
  [/^([A-Za-z]\w*): its PS program's memory is 'ddr' \(its board's DDR\), or '' \(the on-chip memory\), not '([^']*)'$/,
    "$1: a memória do programa do seu PS é 'ddr' (a DDR da sua placa) ou '' (a memória interna do chip), não '$2'"],
  [/^([A-Za-z]\w*): its board's DDR is not described in Silinx: its PS program runs in the on-chip memory$/,
    '$1: a DDR da sua placa não está descrita no Silinx: o programa do seu PS corre na memória interna do chip'],
  [/^([A-Za-z]\w*): its PS's compiled program was compiled for (the DDR|the on-chip memory), not for (the DDR|the on-chip memory): Compile PS Program, then run it again$/,
    (m, id, a, b) => `${id}: o programa compilado do seu PS foi compilado para ${PS_MEM[a]}, não para ${PS_MEM[b]}: Compilar o Programa do PS e correr outra vez`],
  [/^([A-Za-z]\w*): its register map (\S+) has an interrupt \((\w+)\), which its C interpreted cannot take: set PS program simulated as to Compiled ARM code in its Properties$/,
    '$1: o seu mapa de registos $2 tem uma interrupção ($3), que o seu C interpretado não pode receber: defina Programa do PS simulado como Código ARM compilado nas suas Propriedades'],
  [/^([A-Za-z]\w*): its PS's compiled program is out of date \(the interrupt of (\S+) changed\): Compile PS Program, then run it again$/,
    '$1: o programa compilado do seu PS está desatualizado (a interrupção de $2 mudou): Compilar o Programa do PS e correr outra vez'],
  [/^([A-Za-z]\w*): its PS–PL register map (\S+): ([\s\S]*)$/, (m, id, p, e) => `${id}: o seu mapa de registos PS–PL ${p}: ${t(e)}`],
  // (a Zynq's program's function in the PL, #9246: core/zynq-ps-map.js, core/zynq-pl-fn.js, core/zynq-pl-slaves.js)
  [/^([A-Za-z]\w*): its PL function's source (\S+): ([\s\S]*)$/, (m, id, p, e) => `${id}: a fonte da sua função na PL ${p}: ${t(e)}`],
  [/^it defines no function (\w+)$/, 'não define nenhuma função $1'],
  [/^(\w+)'s arguments and its return are all on s_axilite, with no other port \((#pragma .+?port=…)\)(?:: (.+))?$/,
    (m, f, p, ports) => `os argumentos de ${f} e o seu retorno estão todos em s_axilite, sem mais nenhum porto (${p})${ports ? `: ${ports}` : ''}`],
  [/^([A-Za-z]\w*): its PL function's source (\S+) is not in (\S+\/|the project)$/, (m, id, p, d) => `${id}: a fonte da sua função na PL ${p} não está em ${d === 'the project' ? 'o projeto' : d}`],
  [/^([A-Za-z]\w*): its PL function's source (\S+) is in the PS's program's folder: the program would define the function twice$/, '$1: a fonte da sua função na PL $2 está na pasta do programa do PS: o programa definiria a função duas vezes'],
  [/^([A-Za-z]\w*): its PL function's source (\S+) is not a \.c named as its function \(gcd\.c\)$/, '$1: a fonte da sua função na PL $2 não é um .c com o nome da sua função (gcd.c)'],
  [/^([A-Za-z]\w*): no PL function's source (\S+) in the project$/, '$1: não há nenhuma fonte de função na PL $2 no projeto'],
  [/^([A-Za-z]\w*): its PL function (\S+) has no PS program to call it$/, '$1: a sua função na PL $2 não tem nenhum programa do PS que a chame'],
  [/^the board (\S+) has no processing system \(its PL function (\S+)\)$/, 'a placa $1 não tem sistema de processamento (a sua função na PL $2)'],
  [/^([A-Za-z]\w*): its PL function (\w+) does not compile: ([\s\S]*)$/, (m, id, f, e) => `${id}: a sua função na PL ${f} não compila: ${t(e)}`],
  [/^the function (\w+) in the PL makes a module (\w+), (the name of the device's own|the register map's name): rename one of them((?:; [\s\S]+)?)$/,
    (m, f, mod, w, rest) => `a função ${f} na PL faz um módulo ${mod}, ${w[4] === 'n' ? 'o nome do próprio dispositivo' : 'o nome do mapa de registos'}: mude o nome a um deles${rest ? `; ${t(rest.slice(2))}` : ''}`],
  [/^the function (\w+)'s window, (\w+), is the register map (\S+)'s((?:; [\s\S]+)?)$/, (m, f, a, map, rest) => `a janela da função ${f}, ${a}, é a do mapa de registos ${map}${rest ? `; ${t(rest.slice(2))}` : ''}`],
  [/^([A-Za-z]\w*): (the function \w+(?: in the PL makes|'s window, ) ?[\s\S]+)$/, (m, id, e) => `${id}: ${t(e)}`],
  [/^([A-Za-z]\w*): (\w+), in the PL, had not finished when the run ended: started at (\S+) µs, its ap_done still 0 at (\S+) µs \(a function that never ends, or a run too short\)$/,
    '$1: $2, na PL, não tinha terminado quando a simulação terminou: iniciada aos $3 µs, o seu ap_done ainda a 0 aos $4 µs (uma função que nunca termina, ou uma simulação demasiado curta)'],
  [/^([A-Za-z]\w*): its module (\S+) does not compile: ([\s\S]*)$/, (m, id, mod, e) => `${id}: o seu módulo ${mod} não compila: ${diagText(t(e))}`],
  [/^([A-Za-z]\w*): its module (\S+) does not elaborate: ([\s\S]*)$/, (m, id, mod, e) => `${id}: o seu módulo ${mod} não elabora: ${diagText(t(e))}`],
  [/^its model (\S+) does not elaborate: ([\s\S]*)$/, (m, p, e) => `o seu modelo ${p} não elabora: ${e === 'it has errors' ? 'tem erros' : diagText(t(e))}`],
  [/^([A-Za-z]\w*): the event-driven engine runs it: its module (\S+) does not compile for the compiled engine \(([\s\S]*)\)$/,
    (m, id, mod, e) => `${id}: corre no motor por eventos: o seu módulo ${mod} não compila para o motor compilado (${diagText(t(e))})`],
  [/^no module '(.+)' that elaborates \(Check Syntax says why\)$/, "nenhum módulo '$1' que elabore (Verificar Sintaxe diz porquê)"],
  [/^([A-Za-z]\w*): no such device in (.+)$/, '$1: não há esse dispositivo em $2'],
  [/^its stimulus file: ([\s\S]*)$/, (m, e) => `o seu ficheiro de estímulos: ${t(e)}`],
  // its run's warnings and refusals (core/bench-build.js, bench-alone.js, bench-check.js, bench-circuit.js: the tail of
  // "Emulate Bench: …", "Simulate Bench: …", Check Bench's lines, #6428)
  [/^([A-Za-z]\w*): no (firmware|program): a \.(hex|py)(?: or an \.elf)? of the project(?: \((.+)\))?( or an \.elf)?$/, (m, id, w, ext, x, own) => `${id}: sem ${w === 'firmware' ? 'firmware' : 'programa'}: um .${ext}${m.includes(' or an .elf of') ? ' ou um .elf' : ''} do projeto${x ? ` (${x.replace('made outside Silinx', 'feito fora do Silinx').replace("XC16's", 'do XC16').replace("XC32's", 'do XC32').replace("XC8's", 'do XC8').replace("its Build's", 'o do seu Construir').replace(' or ', ' ou ')})` : ''}${own ? ' ou um .elf' : ''}`],
  // (an Arduino's USART's and its sleep's, #10192: core/bench-sim-avr*.js; a UART cable's: core/bench-decode.js)
  [/^([A-Za-z]\w*): (\w+) \(RX\): a framing error \(no stop bit\) at (\d+) baud$/, '$1: $2 (RX): um erro de trama (sem bit de paragem) a $3 baud'],
  [/^([A-Za-z]\w*): (\w+) \(RX\): a byte lost \(the one before it not read\)$/, '$1: $2 (RX): um byte perdido (o anterior não foi lido)'],
  [/^([A-Za-z]\w*): (\w+) \(RX\): a parity error \((even|odd) parity\) at (\d+) baud: (0x[0-9A-F]+) received$/,
    (m, id, pin, p, baud, x) => `${id}: ${pin} (RX): um erro de paridade (paridade ${p === 'even' ? 'par' : 'ímpar'}) a ${baud} baud: recebido ${x}`],
  [/^([A-Za-z]\w*): (\w+) \((INT\d)\): an edge does not wake the (\w+) from (power-down|power-save|standby|extended standby|ADC noise reduction) \(its datasheet: only a low level, or a pin change interrupt\)$/,
    (m, id, pin, int, chip, mode) => `${id}: ${pin} (${int}): um flanco não acorda o ${chip} do modo ${mode} (a sua folha de dados: só um nível baixo, ou uma interrupção de mudança de pino)`],
  [/^(\S+): a framing error at (\S+ \S+) \(no stop bit at (\S+) baud, (\w+)\): (0x[0-9A-F]+) received$/, '$1: um erro de trama aos $2 (sem bit de paragem a $3 baud, $4): recebido $5'],
  [/^(\S+): a parity error at (\S+ \S+) \((\w+)\): (0x[0-9A-F]+) received$/, '$1: um erro de paridade aos $2 ($3): recebido $4'],
  // (an Arduino's watchdog's reset, #9393: core/bench-sim-avr.js)
  [/^([A-Za-z]\w*): the watchdog reset the program \(no wdr within (\d+) ms\): it starts again, the watchdog on at 16 ms until it clears WDRF and turns it off \(said once\)$/,
    '$1: o watchdog reiniciou o programa (nenhum wdr em $2 ms): começa de novo, com o watchdog ligado a 16 ms até limpar WDRF e o desligar (dito uma vez)'],
  [/^([A-Za-z]\w*): the watchdog reset the program \(no wdr within (\d+) ms\): it starts again, the watchdog off and MCUSR 0, as the board's bootloader leaves them \(said once\)$/,
    '$1: o watchdog reiniciou o programa (nenhum wdr em $2 ms): começa de novo, com o watchdog desligado e MCUSR a 0, como o bootloader da placa os deixa (dito uma vez)'],
  [/^([A-Za-z]\w*): the watchdog reset the program \(no wdr within (\d+) ms\): the board's bootloader leaves the watchdog on at 16 ms, which resets it again before the program starts, until its power is cut; wdt_disable\(\) does not help, the program never reaches it: on the real board, cut its power, then load a program that keeps to its watchdog$/,
    '$1: o watchdog reiniciou o programa (nenhum wdr em $2 ms): o bootloader da placa deixa o watchdog ligado a 16 ms, que a reinicia outra vez antes de o programa começar, até se lhe cortar a alimentação; wdt_disable() não ajuda, o programa nunca lá chega: na placa real, corte-lhe a alimentação e depois carregue um programa que cumpra o seu watchdog'],
  [/^([A-Za-z]\w*): no circuit: a \.circ\.json of the project$/, '$1: sem circuito: um .circ.json do projeto'],
  [/^([A-Za-z]\w*): its circuit (\S+) not read$/, '$1: o seu circuito $2 não lido'],
  [/^(\S+): an end unknown$/, '$1: um extremo desconhecido'],
  [/^([A-Za-z]\w*) joins nothing: no link reaches it$/, '$1 não se junta a nada: nenhuma ligação chega a ele'],
  [/^([A-Za-z]\w*)\.(\S+): (\d+) baud is no standard rate \((.+)\)$/, '$1.$2: $3 baud não é uma velocidade normalizada ($4)'],
  [/^(\S+): ([A-Za-z]\w*) has no PS program: Simulate and Try it leave the link out \(its terminal's Real Board reaches it\)$/,
    '$1: $2 não tem programa do PS: Simular e Experimentar deixam a ligação de fora (o Real Board do seu terminal chega a ela)'],
  [/^(\S+): (.+) and (.+) are both inputs: nothing drives the wire$/, '$1: $2 e $3 são ambos entradas: nada conduz o fio'],
  [/^circuit ([A-Za-z]\w*) is not run: its boards? (.+) (?:are|is) not run$/, (m, id, l) => `o circuito ${id} não corre: ${l.includes(', ') ? `as suas placas ${l} não correm` : `a sua placa ${l} não corre`}`],
  [/^circuit ([A-Za-z]\w*): ([A-Za-z]\w*) is not run, what is wired to it is left open$/, 'circuito $1: $2 não corre, o que está ligado a ele fica em aberto'],
  [/^link (\S+): ([A-Za-z]\w*) is not run, its end (\S+) (is the terminal (\S+) here \((\d+) baud, (\S+)\)|is held at 0: its inputs? (.+)|is left open)$/,
    (m, l, far, end, w, id, baud, frame, pins) => `ligação ${l}: ${far} não corre, o seu extremo ${end} ${id ? `é aqui o terminal ${id} (${baud} baud, ${frame})` : pins ? `fica a 0: ${pins.includes(', ') ? 'as suas entradas' : 'a sua entrada'} ${pins}` : 'fica em aberto'}`],
  [/^([A-Za-z]\w*): (\S+) (\S+) \(pin (\S+)\) is ([A-Za-z]\w*)'s PS's EMIO line (\d+), but it has no PS program: not simulated$/,
    '$1: $2 $3 (pino $4) é a linha EMIO $6 do PS de $5, mas este não tem programa do PS: não é simulada'],
  [/^([A-Za-z]\w*): (\S+) (\S+) is wired in the circuit, but no pin of ([A-Za-z]\w*)'s (\S+) is on it$/, '$1: $2 $3 está ligado no circuito, mas nenhum pino do $5 de $4 lhe chega'],
  [/^([A-Za-z]\w*): (\S+) (\S+) \(pin (\S+)\) is wired in the circuit, but no port of ([A-Za-z]\w*)'s module is on that pin$/,
    "$1: $2 $3 (pino $4) está ligado no circuito, mas nenhum porto do módulo de $5 está nesse pino"],
  [/^([A-Za-z]\w*): (\S+) (\S+) is ([A-Za-z]\w*)'s (\S+) \(pin (\S+)\), no port of (\S+)$/, '$1: $2 $3 é o $5 de $4 (pino $6), nenhum porto de $7'],
  [/^([A-Za-z]\w*): (\S+) (\S+) is ([A-Za-z]\w*)'s (\S+), an inout port: not joined to the circuit yet \(an input or an output\)$/,
    '$1: $2 $3 é o $5 de $4, um porto inout: ainda não junta ao circuito (uma entrada ou uma saída)'],
  // (a bench's shorts, which stop its run, one a run came to, #11303; a pin of a cable's and of the circuit's)
  [/^([A-Za-z]\w*): (Short circuit: .+)$/, (m, n, q) => `${n}: ${t(q)}`],
  [/^(?:([A-Za-z]\w*): )?a short circuit at (\S+) µs: (.+) driven to 0 and 1 at once$/, (m, n, at, q) => `${n ? `${n}: ` : ''}um curto-circuito aos ${at} µs: ${q.replace(/ pin (\d+) \(/g, ' pino $1 (')} levado a 0 e a 1 ao mesmo tempo`],
  [/^([A-Za-z]\w*)'s (\S+) is both the link (\S+)'s and the circuit's \((\S+) (\S+)\)$/, '$2 de $1 é da ligação $3 e também do circuito ($4 $5)'],
  [/^([A-Za-z]\w*): (\S+) (\S+) \((?:([A-Za-z]\w*)'s, |(a supply, )|(powered at ))([\d.]+) V\) and (\S+) (\S+) \((?:([A-Za-z]\w*)'s(?: (\S+), pin (\S+))?, )?a ([\d.]+) V input\) are on one net: (?:if (\S+ \S+) drives it, )?(the real board may be damaged; use a level shifter or a divider|the input may not read it high .+)$/,
    (m, c, p, n, d, rail, ic, v, p2, n2, d2, port, loc, v2, by, why) => `${c}: ${p} ${n} (${hotPT(d, rail)}${v} V) e ${p2} ${n2} (${port ? `porto ${port} de ${d2}, pino ${loc}, ` : d2 ? `de ${d2}, ` : ''}uma entrada de ${v2} V) estão numa só rede: ${by ? `se ${by} a conduzir, ` : ''}${levelPT(why)}`],
  // (a 5 V output on an input of less, #9910: its level, its board or the FPGA, an FPGA's pin and its I/O standard)
  [/^(\S+): ([A-Za-z]\w*)'s (\S+)(?: \(pin (\S+)\))?, a ([\d.]+) V output, drives ([A-Za-z]\w*)'s (\S+)(?: \(pin (\S+)\))?, a ([\d.]+) V input of the (.+?)(?: \((.+)\))?: (the real board may be damaged; use a level shifter or a divider|the input may not read it high .+)$/,
    (m, l, n, p, loc, out, n2, p2, loc2, v, b, std, why) => `${l}: ${p} de ${n}${loc ? ` (pino ${loc})` : ''}, uma saída de ${out} V, conduz ${p2} de ${n2}${loc2 ? ` (pino ${loc2})` : ''}, uma entrada de ${v} V da ${b}${std ? ` (${std})` : ''}: ${levelPT(why)}`],
  // (a pin's tip: on its data sheet's condition, #5498: core/board-description.js takes5V)
  [/^takes 5 V only (.+)$/, (m, when) => `só aceita 5 V ${when5V(when)}`],
  // its edits (core/bench-edit.js: the System editor's, edit_system's)
  [/^no device kind '(.+)': (.+)$/, "nenhum tipo de dispositivo '$1': $2"],
  [/^no microcontroller board '(.+)': (.+)$/, "nenhuma placa de microcontrolador '$1': $2"],
  // (with its device's name, Check Bench's and Properties'; its Build's and its plan's, what to do with it, #9619)
  [/^(?:([A-Za-z]\w*): )?the (.+) runs (.+), not (.+?)(: set its Base language in its Properties)?$/, (m, id, b, l, no, set) => `${id ? `${id}: ` : ''}a ${b} corre ${l.replace(/ or /g, ' ou ')}, não ${no}${set ? ': escolha a sua Linguagem de base nas suas Propriedades' : ''}`],
  [/^no cable '(.+)' on the bench$/, "nenhum cabo '$1' na bancada"],   // (a node's: i18n-bench.js's)
  [/^([A-Za-z]\w*): vhdlStandard: '93' or '2008', not '(.*)'$/, "$1: vhdlStandard: '93' ou '2008', não '$2'"],   // (a device's VHDL standard, #7191)
  [/^([A-Za-z]\w*): verilogStandard: '2001' or 'sv', not '(.*)'$/, "$1: verilogStandard: '2001' ou 'sv', não '$2'"],   // (a device's Verilog's, SystemVerilog, #8034)
  [/^([A-Za-z]\w*): its sources (.+) cannot run in (.+): not changed \(rewrite them, or remove them, first\)$/, '$1: as suas fontes $2 não correm em $3: não mudada (reescreva-as, ou retire-as, primeiro)'],   // (a device's language changed, #7192)
  [/^([A-Za-z]\w*) \((.+?)\) has no field '(.+)' \((.+)\)$/, (m, id, k, f, l) => `${id} (${kindName(k)}) não tem o campo '${f}' (${l})`],
  // (an STM32's .hex its Build makes, #6647)
  [/^([A-Za-z]\w*): its board (\S+) is not a PIC16 board$/, '$1: a sua placa $2 não é uma placa PIC16'],
  [/^([A-Za-z]\w*): its board (\S+) is not a PIC32 board$/, '$1: a sua placa $2 não é uma placa PIC32'],   // (#11103)
  [/^([A-Za-z]\w*): its board (\S+) is not an STM32 board$/, '$1: a sua placa $2 não é uma placa STM32'],
  [/^([A-Za-z]\w*): no C in its folder (\S+) \(its main\.c: write one\)$/, '$1: nenhum C na sua pasta $2 (o seu main.c: escreva um)'],
  // (an Arduino Uno R4's, #10124; a board Silinx does not program yet, core/bench-plan.js programRefusal)
  [/^([A-Za-z]\w*): its board (\S+) is not an Arduino Uno R4$/, '$1: a sua placa $2 não é um Arduino Uno R4'],
  [/^Silinx does not program its board yet \(its firmware is (\S+)\)$/, 'O Silinx ainda não programa a sua placa (o seu firmware é $1)'],
  [/^([A-Za-z]\w*): Silinx does not program its board yet \(its firmware is (\S+)\)$/, '$1: o Silinx ainda não programa a sua placa (o seu firmware é $2)'],
  // (a UART its board's USB alone reaches: a Zynq's PS's, #4687, an Uno R4 WiFi's SCI9, #10124)
  [/^([A-Za-z]\w*): (\S+) is its board's USB serial port: link it to a serial terminal \((\S+) is an? (\S+) device's\)$/, (m, l, e, o, k) => `${l}: ${e} é a porta série USB da sua placa: ligue-a a um terminal série (${o} é de um dispositivo ${kindName(k)})`],
  // (an MSP430 LaunchPad's, #6648)
  [/^([A-Za-z]\w*): its board (\S+) is not an MSP430 LaunchPad$/, '$1: a sua placa $2 não é uma LaunchPad MSP430'],
  [/^([A-Za-z]\w*): no C or assembly in its folder (\S+) \(its main\.c: write one\)$/, '$1: nenhum C nem assembly na sua pasta $2 (o seu main.c: escreva um)'],
  // (XC16's, #11044: core/xc16-compile.js nodeProgram, core/try-c-pic24.js; Try it's of a C function are the other compilers' too)
  [/^([A-Za-z]\w*): no C or assembly in its folder (\S+) \(a \.c or a \.s: write one\)$/, '$1: nenhum C nem assembly na sua pasta $2 (um .c ou um .s: escreva um)'],
  [/^([A-Za-z]\w*): XC16 has no device for its board (\S+)$/, '$1: o XC16 não tem dispositivo para a sua placa $2'],
  [/^a C function of XC16's is tried on a PIC24's or a dsPIC33's device \(not (\S+)\)$/, 'uma função em C do XC16 experimenta-se num dispositivo PIC24 ou dsPIC33 (não em $1)'],
  [/^no function '(\w+)' of scalar parameters in (.+?) \(its functions: (.+)\)$/, (m, f, file, of) => `nenhuma função '${f}' de parâmetros escalares em ${file} (as suas funções: ${of === 'none' ? 'nenhuma' : of})`],
  [/^(\w+) takes (\d+) argument\(s\) \((.+)\), not (\d+)$/, (m, f, n, of, got) => `${f} recebe ${n} argumento(s) (${of === 'none' ? 'nenhum' : of}), não ${got}`],
  [/^its program does not build: (.+)$/, 'o seu programa não se constrói: $1'],
  [/^(\w+): not in its program \(inlined or left out by the linker\)$/, '$1: não está no seu programa (expandida onde é chamada, ou deixada de fora pelo linker)'],
  [/^its program cannot be run: (.+)$/, 'o seu programa não pode ser executado: $1'],
  [/^its program did not reach the function within (\d+) cycles$/, 'o seu programa não chegou à função em $1 ciclos'],
  [/^([A-Za-z]\w*): its firmware (\S+) is not built yet \(Implement's Build makes it from its C\)$/, '$1: o seu firmware $2 ainda não foi construído (o Construir da Implementação fá-lo a partir do seu C)'],
  [/^(\S+): its program is in C: no Python firmware to choose \(its Base language, in its Properties\)$/, '$1: o seu programa é em C: não há firmware Python para escolher (a sua Linguagem de base, nas suas Propriedades)'],
  [/^([A-Za-z]\w*): it is not a Raspberry Pi Pico's C program \(its board (.+), its language (.+)\)$/, '$1: não é um programa em C de um Raspberry Pi Pico (a sua placa $2, a sua linguagem $3)'],
  [/^([A-Za-z]\w*): its program is in C, but its firmware (.+) is a Python program: clear its Firmware \(Implement's Build makes its \.hex from its C\), or set its Base language to MicroPython, in its Properties$/, '$1: o seu programa é em C, mas o seu firmware $2 é um programa Python: apague o seu Firmware (o Construir de Implementar faz o seu .hex a partir do C), ou mude a sua Linguagem de base para MicroPython, nas suas Propriedades'],
  // (a Raspberry Pi Pico's C program on the bench, #9231: core/bench-plan.js mqttRefusal, core/bench-sim-rp2040-c.js)
  [/^([A-Za-z]\w*): its program is in C, which has no Wi-Fi in Silinx yet: its MQTT link needs its Base language to be MicroPython, in its Properties$/, '$1: o seu programa é em C, que ainda não tem Wi-Fi no Silinx: a sua ligação MQTT precisa que a sua Linguagem de base seja MicroPython, nas suas Propriedades'],
  [/^([A-Za-z]\w*): (UART\d) TX: a byte written with its FIFO full, lost \(wait while UART_FR_TXFF is set\)$/, '$1: $2 TX: um byte escrito com o seu FIFO cheio, perdido (espere enquanto UART_FR_TXFF está a 1)'],
  // (its .uf2, Program's: core/bench-program.js uf2Lines, core/rp2040-compile.js rp2040HexUf2)
  [/^([A-Za-z]\w*): (\S+\.uf2) made \((\d+) blocks of 256 bytes\): Silinx does not write it on the board, you copy it there\.$/, '$1: $2 feito ($3 blocos de 256 bytes): o Silinx não o escreve na placa, é você que o copia para lá.'],
  [/^([A-Za-z]\w*): hold the board's BOOTSEL button while you plug in its USB cable, then copy (\S+) to the RPI-RP2 drive that appears: the board starts the program\.$/, '$1: mantenha premido o botão BOOTSEL da placa enquanto liga o seu cabo USB, depois copie $2 para a unidade RPI-RP2 que aparece: a placa começa o programa.'],
  [/^([A-Za-z]\w*): the program takes the place of the board's MicroPython or CircuitPython, if it has one: copying that one's own \.uf2 the same way puts it back\.$/, '$1: o programa toma o lugar do MicroPython ou CircuitPython da placa, se o tiver: copiar o .uf2 desse da mesma forma repõe-no.'],
  [/^([A-Za-z]\w*): (\S+\.uf2) downloaded\.$/, '$1: $2 descarregado.'],
  [/^([A-Za-z]\w*): its capture is not a logic analyzer's settings$/, '$1: a sua captura não são definições de um analisador lógico'],
  [/^([A-Za-z]\w*): out of date \((.+)\): its \.uf2 is its last build's$/, (m, id, w) => `${id}: desatualizado (${t(w)}): o seu .uf2 é o da sua última construção`],
  [/^([A-Za-z]\w*): its firmware (\S+): nothing to load$/, '$1: o seu firmware $2: nada para carregar'],
  [/^([A-Za-z]\w*): its firmware (\S+): its boot2's CRC-32 is wrong \((\w+)\): the bootrom would not run it$/, '$1: o seu firmware $2: o CRC-32 do seu boot2 está errado ($3): a bootrom não o executaria'],
  [/^([A-Za-z]\w*): its firmware (\S+): no boot2 at the flash's start (\w+) and vector table at (\w+) \(its linker script\)$/, '$1: o seu firmware $2: não tem boot2 no início da flash $3 nem tabela de vetores em $4 (o seu linker script)'],
  [/^([A-Za-z]\w*): its firmware (\S+): a segment at (\S+), outside the (\S+)'s flash (\S+) \(its linker script\)$/, '$1: o seu firmware $2: um segmento em $3, fora da flash $5 do $4 (o seu linker script)'],
  // (an ESP32-C3's C program, #9232: core/bench-plan.js nodeEsp32c3, core/esp32c3-compile.js; its run's messages, silinx-riscv's: i18n-fidelity.js WARNINGS)
  [/^([A-Za-z]\w*): it is not an ESP32-C3's C program \(its board (.+), its language (.+)\)$/, '$1: não é um programa em C de um ESP32-C3 (a sua placa $2, a sua linguagem $3)'],
  [/^([A-Za-z]\w*): its firmware (\S+): no entry point$/, '$1: o seu firmware $2: sem ponto de entrada'],
  [/^([A-Za-z]\w*): its firmware (\S+): a segment at (\S+), outside the SRAM a program is loaded in, (\S+) and (\S+) \(its linker script\)$/, '$1: o seu firmware $2: um segmento em $3, fora da SRAM onde um programa é carregado, $4 e $5 (o seu linker script)'],
  [/^([A-Za-z]\w*): its firmware (\S+): the segments at (\w+) and (\w+) are the same part of the SRAM \(its linker script\)$/, '$1: o seu firmware $2: os segmentos em $3 e $4 são a mesma parte da SRAM (o seu linker script)'],
  [/^([A-Za-z]\w*): its firmware (\S+): its entry (\w+) is not in its code \(its linker script\)$/, '$1: o seu firmware $2: a sua entrada $3 não está no seu código (o seu linker script)'],
  [/^(\w+: )?the (.+)'s chip is (PIC.+), not (.+)$/, (m, id, b, l, no) => `${id ?? ''}o chip da ${b} é ${l}, não ${no}`],
  [/^(\w+: )?the (.+) has no chip to choose \(mcu (.+)\)$/, (m, id, b, c) => `${id ?? ''}a ${b} não tem chip para escolher (mcu ${c})`],
  [/^([A-Za-z]\w*): the (.+)'s firmware is (.+), not (.+)$/, "$1: o firmware da $2 é $3, não $4"],
  [/^([A-Za-z]\w*): the (.+) has no Python firmware to choose$/, '$1: a $2 não tem firmware Python para escolher'],
  [/^([A-Za-z]\w*): its SPI clock is a frequency from 1 Hz to 100 MHz, not '(.*)'$/, "$1: o seu relógio SPI é uma frequência de 1 Hz a 100 MHz, não '$2'"],
  [/^([A-Za-z]\w*): a PS UART is a Zynq board's \((the [^()]+)\)$/, (m, id, bs) => `${id}: uma UART do PS é de uma placa Zynq (${theBoards(bs)})`],
  [/^([A-Za-z]\w*): a PS interface is a UART \(its PS's UART(\d+)\)$/, '$1: uma interface do PS é uma UART (a UART$2 do seu PS)'],
  [/^([A-Za-z]\w*): a PS UART's pins are its board's MIO (\d+) \(TX\) and (\d+) \(RX\), not tx and rx ports$/,
    '$1: os pinos de uma UART do PS são os MIO $2 (TX) e $3 (RX) da sua placa, não portos tx e rx'],
  [/^([A-Za-z]\w*): its PS UART is there already \((.+)\)$/, '$1: a UART do seu PS já lá está ($2)'],
  // (an MSP430's, #10565)
  [/^([A-Za-z]\w*): (.+) is its (.+) already, and one module is one of them at a time: remove its (.+) first$/, (m, id, x, is, first) => `${id}: ${x} já é ${{ UART: 'a UART', 'SPI bus': 'o barramento SPI', 'I²C bus': 'o barramento I²C' }[is] ?? is} dela, e um módulo é um só de cada vez: retire primeiro ${first === 'cable' ? 'o seu cabo' : 'a sua interface'}`],
  [/^([A-Za-z]\w*): an interface named '(.+)' is there already$/, "$1: já há uma interface chamada '$2'"],
  // (an Explorer 16/32's bus its module cannot serve, #5506)
  [/^([A-Za-z]\w*): the (.+) has no (SPI|I²C) bus (\w+): its MISO is on VBUS, no port of the (\w+)$/, '$1: a $2 não tem barramento $3 $4: o seu MISO está em VBUS, que não é um porto do $5'],
  [/^([A-Za-z]\w*): the (.+) has no (SPI|I²C) bus (\w+): its sockets' SCL and SDA are on (\w+) and (\w+), inputs only on the (\w+)$/, '$1: a $2 não tem barramento $3 $4: SCL e SDA dos seus sockets estão em $5 e $6, só entradas no $7'],
  [/^([A-Za-z]\w*): the (.+) has no (SPI|I²C) bus (\w+): Silinx does not emulate the (\w+)'s I²C modules yet$/, '$1: a $2 não tem barramento $3 $4: o Silinx ainda não emula os módulos I²C do $5'],
  [/^([A-Za-z]\w*): a microcontroller's (UARTs are|SPI bus is|I²C bus is) its board's \((.+)\)$/,
    (m, id, w, l) => `${id}: ${{ 'UARTs are': 'as UARTs de um microcontrolador são', 'SPI bus is': 'o barramento SPI de um microcontrolador é', 'I²C bus is': 'o barramento I²C de um microcontrolador é' }[w]} os da sua placa (${l === 'none' ? 'nenhum' : l})`],
  [/^([A-Za-z]\w*): a serial terminal has one UART, its own$/, '$1: um terminal série tem uma UART, a sua'],
  [/^([A-Za-z]\w*): an MQTT broker has one interface, its own$/, '$1: um broker MQTT tem uma interface, a sua'],
  [/^([A-Za-z]\w*): an MQTT interface is a network's: a Pico W's, a Pico 2 W's or an ESP32's$/, '$1: uma interface MQTT é de uma rede: a de um Pico W, de um Pico 2 W ou de um ESP32'],
  // (the bench's circuit's boards against its devices: core/bench-circuit.js, #10939)
  [/^([A-Za-z]\w*): its circuit's (\S+) \((.+)\) names no device: its label, (.*), is to be a device's id$/, '$1: $2 ($3) do seu circuito não nomeia nenhum dispositivo: a sua etiqueta, $4, tem de ser o nome de um dispositivo'],
  [/^([A-Za-z]\w*): its circuit's (\S+) is an? (.+), the device (\S+) is (on no board|on its chip \S+|on \S+|a \S+)$/,
    (m, id, p, d, n, w) => `${id}: ${p} do seu circuito é ${d}, mas o dispositivo ${n} ${w === 'on no board' ? 'não tem placa' : w.startsWith('on its chip ') ? `está no seu chip ${w.slice(12)}` : w.startsWith('on ') ? `está em ${w.slice(3)}` : `é um ${kindName(w.slice(2))}`}`],
  [/^([A-Za-z]\w*): a circuit has no interfaces: its boards' pins it wires are its links$/, '$1: um circuito não tem interfaces: os pinos das placas que liga são as suas ligações'],
  [/^([A-Za-z]\w*)\.(\S+): this interface has no field '(.+)' to change \((.+)\)$/, "$1.$2: esta interface não tem o campo '$3' para mudar ($4)"],
  [/^([A-Za-z]\w*)\.(\S+): the (board's|terminal's) UART stays \(remove the device instead\)$/,
    (m, id, n, w) => `${id}.${n}: a UART ${w === "board's" ? 'da placa' : 'do terminal'} fica (remova antes o dispositivo)`],
  [/^'(.+)' is not a link's end: device\.interface$/, "'$1' não é o extremo de uma ligação: dispositivo.interface"],
  [/^(\S+) is linked already \((\S+)\): an interface joins one link$/, '$1 já está ligada ($2): uma interface junta-se a uma ligação'],
  [/^a link joins two devices: (\S+) and (\S+) are both of ([A-Za-z]\w*)$/, 'uma ligação junta dois dispositivos: $1 e $2 são ambos de $3'],
  [/^(\S+) is (a UART|GPIO|an SPI bus|an I²C bus|an MQTT interface|\S+), (\S+) is (a UART|GPIO|an SPI bus|an I²C bus|an MQTT interface|\S+): a link joins two interfaces of one kind$/,
    (m, a, ka, b, kb) => `${a} é ${iface(ka)}, ${b} é ${iface(kb)}: uma ligação junta duas interfaces do mesmo tipo`],
  [/^(\S+) and (\S+): an MQTT link joins a client and a broker$/, '$1 e $2: uma ligação MQTT junta um cliente e um broker'],
  [/^([A-Za-z]\w*): a link has no field '(.+)' to change \(id; its ends: remove it and add another\)$/, "$1: uma ligação não tem o campo '$2' para mudar (id; os seus extremos: remova-a e acrescente outra)"],
  [/^(\S+): which (.+)\? \(\2\)$/, '$1: qual $2? ($2)'],
  [/^no action '(.+)': (.+)$/, "nenhuma ação '$1': $2"],
  // (a node or a link renamed, core/bench-edit.js idError; its folder moved, web/js/bench-folders-ui.js, #6683)
  [/^'(.*)' is not an id: a letter, then letters, digits and _$/, "'$1' não é um identificador: uma letra, depois letras, algarismos e _"],
  [/^the id '(.+)' is used already$/, "o identificador '$1' já está a ser usado"],
  // (a device's name one of the root's own folders, #7426, #8610: core/bench-layout.js reservedNameError, core/reserved-names.js)
  [/^(\S+) is a reserved name of the project \(its root's src, sim, lib, constraints, build, labs\): name the device otherwise$/, '$1 é um nome reservado do projeto (as pastas src, sim, lib, constraints, build e labs da sua raiz): dê outro nome ao dispositivo'],
  [/^the device (\S+) renamed (\S+): (\S+) is a reserved name of the project \(its root's src, sim, lib, constraints, build, labs\); its folder (\S+)\/ is (\S+)\/ now$/, 'o dispositivo $1 passou a chamar-se $2: $3 é um nome reservado do projeto (as pastas src, sim, lib, constraints, build e labs da sua raiz); a sua pasta $4/ é agora $5/'],
  [/^the device (\S+): (\S+) is a reserved name of the project, and it could not be renamed: (.+)$/, (m, a, b, c) => `o dispositivo ${a}: ${b} é um nome reservado do projeto, e não foi possível mudar-lhe o nome: ${t(c)}`],
  [/^the device (\S+) renamed (\S+): its folder cannot be renamed, '(.+)' already exists$/, "o dispositivo $1 mudado para $2: a sua pasta não pode mudar de nome, '$3' já existe"],
  [/^the device (\S+) renamed (\S+): its folder (\S+) could not be renamed$/, 'o dispositivo $1 mudado para $2: a sua pasta $3 não pôde mudar de nome'],
  // (why it was not, #9590: core/bench-migrate.js, in web/js/bench-doc-note.js's line)
  [/^(\S+): its circuit cannot be read$/, '$1: o seu circuito não pôde ser lido'],
  [/^its bench (\S+) is not a project's bench \((\S+)\)$/, 'a sua bancada $1 não é a bancada de um projeto ($2)'],
  [/^(\S+\.sys\.json): ([\s\S]+): kept as it is$/, (m, p, e) => `${p}: ${reasons(e)}: fica como está`],
  // (a part gone when its Properties set it, core/bench-node.js; an Implement of a bench with no device, core/bench-fpga-build.js, #9590)
  [/^no part (\S+) in the circuit$/, 'não há nenhuma peça $1 no circuito'],
  [/^the project '(.+)' has no device on its bench: implement its FPGA$/, "o projeto '$1' não tem nenhum dispositivo na bancada: implemente a sua FPGA"],
  // (a device's top unset, #7533)
  [/^(Unset as Top Module: )?'(.+)' is no longer (\S+)'s top module: (\S+) has none \(Set as Top Module makes one; the bench stays the project's top\)\.?$/,
    (m, p, mod, n, n2) => `${p ? 'Retirar como Módulo de Topo: ' : ''}'${mod}' deixou de ser o módulo de topo de ${n}: ${n2} não tem nenhum (Definir como Módulo de Topo define um; a bancada continua o topo do projeto)${m.endsWith('.') ? '.' : ''}`],
  [/^'(.+)' is the top module of no FPGA board of the bench: (.+)$/, (m, mod, why) => `'${mod}' não é o módulo de topo de nenhuma placa FPGA da bancada: ${t(why)}`],
  // (a device's top chosen by its row, a Library module's too, #8228)
  [/^no board '(\S+)' on the bench \((.+)\)$/, "nenhuma placa '$1' na bancada ($2)"],
  // (an Implement's refusal, its device before it: its top module on the bench, #10770)
  [/^([A-Za-z]\w*): ('.+' is in no board's folder of the bench: .+)$/, (m, id, why) => `${id}: ${t(why)}`],
  [/^'(.+)' is neither in (\S+)'s folder nor in the Library(; (?:move it into|a circuit) .+)?$/, (m, mod, n, move) => `'${mod}' não está na pasta de ${n} nem na Biblioteca${moveIntoPt(move)}`],
  [/^'(.+)' is a Library module: say which board's top it is \((.+)\)$/, (m, a, b) => `'${a}' é um módulo da Biblioteca: diga de que placa é o topo (${b === 'none lists it' ? 'nenhuma o lista' : b})`],
  [/^'(.+)' is the top module of (.+): say which board's top it is no longer$/, "'$1' é o módulo de topo de $2: diga de que placa deixa de o ser"],
  [/^'(.+)' is not (\S+)'s top module \(it is (.+)'s\)$/, "'$1' não é o módulo de topo de $2 (é o de $3)"],
  [/^with several devices on the bench the project's top is its bench: Unset as Top Module unsets an FPGA board's top module$/, 'com vários dispositivos na bancada o topo do projeto é a sua bancada: Retirar como Módulo de Topo retira o módulo de topo de uma placa FPGA'],
];
